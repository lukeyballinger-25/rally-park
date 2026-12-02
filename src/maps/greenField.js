// Map 1: Green Field — a big free-drive meadow. The shapes (heights, jumps, zones) live in
// greenFieldLayout.js; this file turns them into meshes, trees, grass and props.
//
// The map is split into 192 m tiles so far-away grass and trees can be skipped each frame.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm, smoothstep, makeRng } from '../noise.js';
import * as TX from '../textures.js';
import { generate, SIZE, HALF, N, HUB, BOWL, WOOD_RAMPS } from './greenFieldLayout.js';

const TILE = 192, TN = SIZE / TILE;
const superR = (x, z) => Math.cbrt(Math.abs(x) ** 3 + Math.abs(z) ** 3);
const tileOf = (x, z) => {
  const tx = Math.min(TN - 1, Math.max(0, Math.floor((x + HALF) / TILE)));
  const tz = Math.min(TN - 1, Math.max(0, Math.floor((z + HALF) / TILE)));
  return tz * TN + tx;
};
const tileCentre = (t) => [-HALF + (t % TN + 0.5) * TILE, -HALF + (Math.floor(t / TN) + 0.5) * TILE];

export function buildGreenField({ quality = 'high' } = {}) {
  const low = quality === 'low';
  const L = generate();
  const { heights, dirt, heightAt, gridIndex } = L;
  const rng = makeRng(2024);
  const group = new THREE.Group();
  const Hg = (j, i) => heights[Math.min(N - 1, Math.max(0, i)) * N + Math.min(N - 1, Math.max(0, j))];
  const slopeAt = (j, i) => {
    const nx = -(Hg(j + 1, i) - Hg(j - 1, i)) / 2, nz = -(Hg(j, i + 1) - Hg(j, i - 1)) / 2;
    return 1 - 1 / Math.hypot(nx, 1, nz);
  };

  // ---------------------------------------------------------------- terrain tiles
  // Each tile has a detailed mesh for close up and a coarse one for far away. A short skirt
  // hangs off every tile edge so you never see gaps where a detailed tile meets a coarse one.
  const terrainMat = makeTerrainMaterial();
  const terrainTiles = [];
  function tileMesh(tx, tz, step) {
    const seg = TILE / step, row = seg + 1, count = row * row + row * 4;
    const pos = new Float32Array(count * 3), nrm = new Float32Array(count * 3), splat = new Float32Array(count * 3);
    const index = [];
    const vert = (v, j, i, drop = 0) => {
      const x = -HALF + j, z = -HALF + i, k = i * N + j;
      pos[v * 3] = x; pos[v * 3 + 1] = heights[k] - drop; pos[v * 3 + 2] = z;
      let nx = -(Hg(j + 1, i) - Hg(j - 1, i)) / 2, ny = 1, nz = -(Hg(j, i + 1) - Hg(j, i - 1)) / 2;
      const l = Math.hypot(nx, ny, nz);
      nrm[v * 3] = nx / l; nrm[v * 3 + 1] = ny / l; nrm[v * 3 + 2] = nz / l;
      const slope = 1 - ny / l;
      const rock = smoothstep(0.22, 0.4, slope + fbm(x * 0.05, z * 0.05, 2, 71) * 0.08) * smoothstep(640, 700, superR(x, z)) * (1 - dirt[k]);
      splat[v * 3] = dirt[k];
      splat[v * 3 + 1] = rock;
      splat[v * 3 + 2] = smoothstep(-0.1, 0.45, fbm(x * 0.012, z * 0.012, 3, 81));
    };
    for (let r = 0; r <= seg; r++) for (let c = 0; c <= seg; c++) vert(r * row + c, tx * TILE + c * step, tz * TILE + r * step);
    for (let r = 0; r < seg; r++) for (let c = 0; c < seg; c++) {
      const a = r * row + c, b = a + 1, d = a + row, e = d + 1;
      index.push(a, d, b, b, d, e);
    }
    // skirts: each edge gets a row of vertices 3 m lower (both windings, so it shows from either side)
    let v = row * row;
    const edges = [[(t) => [t, 0]], [(t) => [seg, t]], [(t) => [t, seg]], [(t) => [0, t]]];
    for (const [rc] of edges) {
      const start = v;
      for (let t = 0; t <= seg; t++) { const [c, r] = rc(t); vert(v++, tx * TILE + c * step, tz * TILE + r * step, 3); }
      for (let t = 0; t < seg; t++) {
        const [c0, r0] = rc(t), [c1, r1] = rc(t + 1);
        const a = r0 * row + c0, b = r1 * row + c1, d = start + t, e = start + t + 1;
        index.push(a, d, b, b, d, e, a, b, d, b, e, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, v * 3), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm.subarray(0, v * 3), 3));
    geo.setAttribute('splat', new THREE.BufferAttribute(splat.subarray(0, v * 3), 3));
    geo.setIndex(index);
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, terrainMat);
    mesh.receiveShadow = true;
    mesh.name = 'terrain';
    return mesh;
  }
  for (let tz = 0; tz < TN; tz++) for (let tx = 0; tx < TN; tx++) {
    const near = tileMesh(tx, tz, low ? 3 : 2), far = tileMesh(tx, tz, 8);
    far.visible = false;
    group.add(near, far);
    terrainTiles.push({ near, far, t: tz * TN + tx });
  }
  const NEAR_TERRAIN = low ? 230 : 330;

  // ---------------------------------------------------------------- placement helpers
  const clear = (x, z, slopeMax = 0.35) => {
    const k = gridIndex(x, z);
    if (k < 0 || dirt[k] > 0.02 || L.isReserved(x, z)) return false;
    return slopeAt(Math.round(x + HALF), Math.round(z + HALF)) < slopeMax;
  };

  // per-tile instancing so far tiles can be hidden
  const tiled = [];          // { mesh, t, dist }
  function instanceByTile(geo, mat, list, place, { shadow = true, dist = Infinity, lod = null } = {}) {
    const byTile = new Map();
    for (const item of list) {
      const t = tileOf(item[0], item[1]);
      if (!byTile.has(t)) byTile.set(t, []);
      byTile.get(t).push(item);
    }
    const m = new THREE.Matrix4(), col = new THREE.Color();
    for (const [t, items] of byTile) {
      const im = new THREE.InstancedMesh(geo, mat, items.length);
      items.forEach((it, i) => { place(it, m, col); im.setMatrixAt(i, m); im.setColorAt(i, col); });
      im.castShadow = shadow; im.receiveShadow = true;
      im.computeBoundingSphere();
      group.add(im);
      if (!lod) { tiled.push({ mesh: im, t, min: 0, dist }); continue; }
      // simpler copy for far away, sharing the same placements
      const far = new THREE.InstancedMesh(lod.geo, mat, items.length);
      far.instanceMatrix = im.instanceMatrix; far.instanceColor = im.instanceColor;
      far.castShadow = false; far.receiveShadow = false;
      far.computeBoundingSphere();
      group.add(far);
      tiled.push({ mesh: im, t, min: 0, dist: lod.dist }, { mesh: far, t, min: lod.dist, dist });
    }
  }

  // ---------------------------------------------------------------- trees
  const trees = [];
  {
    const pine = makePine(), broad = makeBroadleaf();
    const pineFar = makePine(true), broadFar = makeBroadleaf(true);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 });
    const pines = [], broads = [];
    const add = (x, z, s, pineChance) => {
      (rng() < pineChance ? pines : broads).push([x, z, s]);
      trees.push({ x, z, r: (pineChance > 0.5 ? 0.45 : 0.5) * s });
    };
    // forest round the edge, thinning out up the mountains
    const want = low ? 1500 : 2800;
    for (let n = 0, tries = 0; n < want && tries < 60000; tries++) {
      const x = (rng() - 0.5) * SIZE * 0.99, z = (rng() - 0.5) * SIZE * 0.99;
      const rn = superR(x, z) + fbm(x * 0.006, z * 0.006, 2, 12) * 50;
      if (rn < 610 || !clear(x, z, 0.45)) continue;
      const dens = smoothstep(610, 650, rn) * (1 - smoothstep(740, 800, rn) * 0.7) * (0.45 + 0.55 * fbm(x * 0.02, z * 0.02, 2, 5) + 0.3);
      if (rng() > dens) continue;
      add(x, z, 0.8 + rng() * 0.75, 0.75);
      n++;
    }
    // groves out in the meadows
    for (let c = 0, tries = 0; c < (low ? 22 : 30) && tries < 500; tries++) {
      const cx = (rng() - 0.5) * 1100, cz = (rng() - 0.5) * 1100;
      if (superR(cx, cz) > 560 || !clear(cx, cz)) continue;
      const count = 4 + Math.floor(rng() * 9), pineChance = rng();
      for (let t = 0; t < count; t++) {
        const x = cx + (rng() - 0.5) * 34, z = cz + (rng() - 0.5) * 34;
        if (clear(x, z)) add(x, z, 0.75 + rng() * 0.6, pineChance);
      }
      c++;
    }
    // a few lone trees
    for (let n = 0, tries = 0; n < 50 && tries < 3000; tries++) {
      const x = (rng() - 0.5) * 1100, z = (rng() - 0.5) * 1100;
      if (superR(x, z) > 570 || !clear(x, z)) continue;
      add(x, z, 0.9 + rng() * 0.6, 0.3);
      n++;
    }
    const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), sc = new THREE.Vector3();
    const place = ([x, z, s], m, col) => {
      q.setFromAxisAngle(up, rng() * Math.PI * 2);
      m.compose(p.set(x, heightAt(x, z) - 0.2, z), q, sc.set(s, s * (0.9 + rng() * 0.25), s));
      col.setHSL(0, 0, 0.82 + rng() * 0.3);
    };
    const far = low ? 700 : 1000;
    const nearDist = low ? 160 : 240;
    instanceByTile(pine, mat, pines, place, { dist: far, lod: { geo: pineFar, dist: nearDist } });
    instanceByTile(broad, mat, broads, place, { dist: far, lod: { geo: broadFar, dist: nearDist } });
  }

  // ---------------------------------------------------------------- rocks
  const rocks = [];
  {
    const geo = makeRock();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 });
    const list = [];
    for (let tries = 0; list.length < (low ? 220 : 420) && tries < 20000; tries++) {
      const x = (rng() - 0.5) * SIZE * 0.97, z = (rng() - 0.5) * SIZE * 0.97;
      const rn = superR(x, z);
      if (!clear(x, z, 0.9)) continue;
      if (rn < 600 && rng() > 0.06) continue;           // mostly up in the hills, a few in the field
      list.push([x, z, rn < 600 ? 0.4 + rng() * 0.7 : 0.9 + rng() * 2.8]);
    }
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
    list.forEach(([x, z, s], idx) => {
      q.setFromEuler(e.set(rng() * 0.4, rng() * 6.3, rng() * 0.4));
      m.compose(new THREE.Vector3(x, heightAt(x, z) - s * 0.25, z), q, new THREE.Vector3(s * (1 + rng() * 0.6), s * (0.6 + rng() * 0.4), s));
      im.setMatrixAt(idx, m);
      if (s > 0.7) rocks.push({ x, y: heightAt(x, z), z, r: s * 0.8 });
      col.setHSL(0.08, 0.05, 0.5 + rng() * 0.25);
      im.setColorAt(idx, col);
    });
    im.castShadow = true; im.receiveShadow = true;
    group.add(im);
  }

  // ---------------------------------------------------------------- grass tufts (near tiles only)
  {
    const geo = makeTuftGeometry();
    const mat = new THREE.MeshStandardMaterial({ ...TX.tuftTextures(), alphaTest: 0.45, roughness: 1 });
    const perTile = low ? 1100 : 3000;
    const list = [];
    for (let t = 0; t < TN * TN; t++) {
      const [cx, cz] = tileCentre(t);
      for (let n = 0, tries = 0; n < perTile && tries < perTile * 3; tries++) {
        const x = cx + (rng() - 0.5) * TILE, z = cz + (rng() - 0.5) * TILE;
        if (superR(x, z) > 700) continue;
        const k = gridIndex(x, z);
        if (k < 0 || dirt[k] > 0.01 || slopeAt(Math.round(x + HALF), Math.round(z + HALF)) > 0.2) continue;
        if (rng() > smoothstep(-0.25, 0.35, fbm(x * 0.04, z * 0.04, 3, 99))) continue;
        list.push([x, z]);
        n++;
      }
    }
    const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), sc = new THREE.Vector3();
    instanceByTile(geo, mat, list, ([x, z], m, col) => {
      const s = 0.55 + rng() * 0.75;
      q.setFromAxisAngle(up, rng() * Math.PI * 2);
      m.compose(p.set(x, heightAt(x, z) - 0.05, z), q, sc.set(s, s * (0.7 + rng() * 0.6), s));
      const dry = smoothstep(-0.1, 0.45, fbm(x * 0.012, z * 0.012, 3, 81));
      col.setRGB(0.85 + dry * 0.35, 0.9 + dry * 0.1, 0.7 - dry * 0.15);
    }, { shadow: false, dist: low ? 150 : 240 });
  }

  // ---------------------------------------------------------------- hay bales
  const baleSpots = [];
  {
    // ring round the hub, with gaps where the paths leave
    const exits = L.paths.map((p) => Math.atan2(p.pts[12][1] - HUB.z, p.pts[12][0] - HUB.x));
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 18) {
      if (exits.some((e) => Math.abs(Math.atan2(Math.sin(a - e), Math.cos(a - e))) < 0.3)) continue;
      const r = HUB.r + 4;
      baleSpots.push([HUB.x + Math.cos(a) * r, HUB.z + Math.sin(a) * r, a + Math.PI / 2]);
    }
    // start gates on the mega ridge and the park lines
    const topX = L.RIDGE.x + L.RIDGE.up + L.RIDGE.top * 0.15;
    for (const lane of L.MEGA_LANES) for (const s of [-1, 1]) baleSpots.push([topX, lane.z + s * 12, 0], [topX + 2, lane.z + s * 13.6, 0]);
    for (const st of L.parkStarts) for (const s of [-1, 1]) baleSpots.push([st.x + s * 10, L.PARK_Z + 2, Math.PI / 2]);
  }
  const bales = [];
  let baleMesh;
  {
    const geo = new THREE.CylinderGeometry(0.7, 0.7, 1.3, 16);
    geo.rotateZ(Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ map: TX.strawTexture(), roughness: 1 });
    const im = new THREE.InstancedMesh(geo, mat, baleSpots.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion();
    baleSpots.forEach(([x, z, yaw], idx) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw + (rng() - 0.5) * 0.3);
      const y = heightAt(x, z) + 0.68;
      m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
      im.setMatrixAt(idx, m);
      bales.push({ x, y, z, q: [q.x, q.y, q.z, q.w] });
    });
    im.castShadow = true; im.receiveShadow = true;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false;
    baleMesh = im;
    group.add(im);
  }

  // ---------------------------------------------------------------- wooden kickers
  const ramps = [];
  {
    const wood = TX.woodTexture();
    wood.repeat.set(1 / 2.4, 1 / 2.4);
    const mat = new THREE.MeshStandardMaterial({ map: wood, roughness: 0.85 });
    for (const r of WOOD_RAMPS) {
      const shape = new THREE.Shape();
      shape.moveTo(0, 0);
      for (let t = 1; t <= 20; t++) { const u = (t / 20) * r.L; shape.lineTo(u, r.H * (u / r.L) ** 1.7); }
      shape.lineTo(r.L, 0);
      shape.lineTo(0, 0);
      const geo = new THREE.ExtrudeGeometry(shape, { depth: r.W, bevelEnabled: false });
      geo.translate(0, 0, -r.W / 2);
      const mesh = new THREE.Mesh(geo, mat);
      let y = Infinity;
      for (const [u, v] of [[0, -1], [0, 1], [1, -1], [1, 1], [0.5, 0]]) {
        const px = r.x + Math.cos(r.a) * u * r.L - Math.sin(r.a) * v * r.W / 2;
        const pz = r.z + Math.sin(r.a) * u * r.L + Math.cos(r.a) * v * r.W / 2;
        y = Math.min(y, heightAt(px, pz));
      }
      mesh.position.set(r.x, y - 0.05, r.z);
      mesh.rotation.y = -r.a;
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      ramps.push({ geometry: geo, position: mesh.position.clone(), rotationY: mesh.rotation.y });
    }
  }

  // ---------------------------------------------------------------- banners
  const postGeo = new THREE.CylinderGeometry(0.18, 0.22, 6, 10);
  const postMat = new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 0.6, metalness: 0.4 });
  function banner(x, z, yaw, text) {         // yaw = direction you drive through it
    const sx = Math.cos(yaw), sz = -Math.sin(yaw);   // sideways
    let gy = Infinity;
    for (const s of [-1, 1]) {
      const px = x + sx * 7.5 * s, pz = z + sz * 7.5 * s;
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(px, heightAt(px, pz) + 3, pz);
      post.castShadow = true;
      group.add(post);
      gy = Math.min(gy, heightAt(px, pz));
    }
    const mat = new THREE.MeshStandardMaterial({ map: TX.bannerTexture(text), roughness: 0.8 });
    for (const flip of [0, Math.PI]) {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(15, 1.9), mat);
      b.position.set(x, Math.max(gy, heightAt(x, z)) + 5.1, z);
      b.rotation.y = yaw + flip;
      b.castShadow = true;
      group.add(b);
    }
  }
  banner(HUB.x, HUB.z - HUB.r + 2, Math.PI, 'RALLY PARK');
  const gateX = L.RIDGE.x + L.RIDGE.up + L.RIDGE.top * 0.85;
  for (const lane of L.MEGA_LANES) banner(gateX, lane.z, Math.PI / 2, lane.name.toUpperCase());
  banner(-250, L.PARK_Z + 8, Math.PI, 'JUMP PARK');

  // ---------------------------------------------------------------- views
  const spawn = L.spawn;
  const viewpoints = [
    { pos: [-420, 200, 420], look: [0, 0, -60] },
    { pos: [L.ridgeEnd + 60, 30, -210], look: [L.ridgeEnd + 140, 4, -245] },
    { pos: [-200, 25, -20], look: [-260, 2, -150] },
    { pos: [BOWL.x - 90, 30, BOWL.z - 90], look: [BOWL.x, -6, BOWL.z] },
  ];

  // show near grass and trees only
  const _c = [];
  function update(cam) {
    for (const o of tiled) {
      if (!_c[o.t]) _c[o.t] = tileCentre(o.t);
      const [cx, cz] = _c[o.t];
      const dx = Math.max(Math.abs(cam.x - cx) - TILE / 2, 0), dz = Math.max(Math.abs(cam.z - cz) - TILE / 2, 0);
      const d2 = dx * dx + dz * dz;
      o.mesh.visible = d2 < o.dist * o.dist && d2 >= o.min * o.min;
    }
    for (const o of terrainTiles) {
      const [cx, cz] = _c[o.t] || (_c[o.t] = tileCentre(o.t));
      const dx = Math.max(Math.abs(cam.x - cx) - TILE / 2, 0), dz = Math.max(Math.abs(cam.z - cz) - TILE / 2, 0);
      const near = dx * dx + dz * dz < NEAR_TERRAIN * NEAR_TERRAIN;
      o.near.visible = near; o.far.visible = !near;
    }
  }

  return {
    name: 'Green Field', group, heightAt, heights, N, size: SIZE,
    spawn, viewpoints, ramps, trees, rocks, bales, baleMesh, lapLength: L.LAP, update,
    menuOrbit: { radius: 470, height: 150, target: [0, 0, -40] },
    thumbView: { pos: [-260, 140, 260], look: [-40, 0, -90] },
    starts: { hub: spawn, mega: L.megaStarts, park: L.parkStarts },
    dirtAt: (x, z) => { const k = gridIndex(x, z); return k < 0 ? 0 : dirt[k]; },
  };
}

// ---------------------------------------------------------------- materials & props
function makeTerrainMaterial() {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.97, metalness: 0 });
  const tGrass = TX.grassTexture(), tDirt = TX.dirtTexture(), tRock = TX.rockTexture();
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.tGrass = { value: tGrass };
    shader.uniforms.tDirt = { value: tDirt };
    shader.uniforms.tRock = { value: tRock };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 splat;\nvarying vec3 vSplat;\nvarying vec2 vXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = splat;\nvXZ = (modelMatrix * vec4(position, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D tGrass, tDirt, tRock;\nvarying vec3 vSplat;\nvarying vec2 vXZ;')
      .replace('#include <map_fragment>', `
        vec3 g1 = texture2D(tGrass, vXZ * 0.22).rgb;
        vec3 g2 = texture2D(tGrass, vXZ * 0.031 + 0.37).rgb;
        vec3 grass = mix(g1, g2, 0.4);
        grass *= mix(vec3(0.92, 1.0, 0.9), vec3(1.25, 1.08, 0.7), vSplat.z);
        vec3 d1 = texture2D(tDirt, vXZ * 0.2).rgb;
        vec3 d2 = texture2D(tDirt, vXZ * 0.043 + 0.5).rgb;
        vec3 dirtC = mix(d1, d2, 0.35);
        vec3 rockC = mix(texture2D(tRock, vXZ * 0.09).rgb, texture2D(tRock, vXZ * 0.021).rgb, 0.4);
        float wd = smoothstep(0.35, 0.65, vSplat.x + (d1.r - g1.g) * 0.8);
        vec3 col = mix(grass, dirtC, wd);
        col = mix(col, rockC, smoothstep(0.3, 0.7, vSplat.y));
        diffuseColor.rgb *= col;
      `);
  };
  return mat;
}

function colorGeo(geo, hex, rng, jitter = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const pos = g.attributes.position;
  if (jitter) {
    // jitter shared corners identically so faces stay connected
    const key = (i) => `${pos.getX(i).toFixed(2)},${pos.getY(i).toFixed(2)},${pos.getZ(i).toFixed(2)}`;
    const offs = new Map();
    for (let i = 0; i < pos.count; i++) {
      const k = key(i);
      if (!offs.has(k)) offs.set(k, [(rng() - 0.5) * jitter, (rng() - 0.5) * jitter, (rng() - 0.5) * jitter]);
    }
    const keys = Array.from({ length: pos.count }, (_, i) => key(i));
    for (let i = 0; i < pos.count; i++) {
      const o = offs.get(keys[i]);
      pos.setXYZ(i, pos.getX(i) + o[0], pos.getY(i) + o[1], pos.getZ(i) + o[2]);
    }
  }
  const c = new THREE.Color(hex);
  const cols = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const k = 0.9 + rng() * 0.2;
    cols[i * 3] = c.r * k; cols[i * 3 + 1] = c.g * k; cols[i * 3 + 2] = c.b * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
}

function makePine(far = false) {
  const rng = makeRng(41);
  const parts = [colorGeo(new THREE.CylinderGeometry(0.22, 0.34, 3.2, far ? 4 : 7).translate(0, 1.6, 0), 0x4a3423, rng)];
  const tiers = far ? [[2.8, 5.4, 5.0], [1.8, 5.2, 8.4]] : [[2.9, 4.2, 4.2], [2.3, 3.8, 6.6], [1.6, 3.4, 8.8], [0.9, 2.6, 10.6]];
  tiers.forEach(([r, h, y], i) => parts.push(colorGeo(new THREE.ConeGeometry(r, h, far ? 6 : 9, 1).translate(0, y, 0), i % 2 ? 0x2f5a2c : 0x29502a, rng, far ? 0 : 0.35)));
  return mergeGeometries(parts);
}

function makeBroadleaf(far = false) {
  const rng = makeRng(42);
  const parts = [colorGeo(new THREE.CylinderGeometry(0.25, 0.4, 4.4, far ? 4 : 7).translate(0, 2.2, 0), 0x51392a, rng)];
  const blobs = [[2.8, 0, 6.0, 0, 0x4f7a32], [2.1, 1.6, 5.2, 0.6, 0x5a8638], [2.0, -1.3, 5.4, -0.9, 0x46712d], [1.8, 0.2, 7.6, -0.4, 0x5d8a3a]];
  for (const [r, x, y, z, col] of far ? [[3.3, 0, 6.2, 0, 0x4f7a32]] : blobs)
    parts.push(colorGeo(new THREE.IcosahedronGeometry(r, far ? 0 : 1).translate(x, y, z), col, rng, far ? 0 : 0.5));
  return mergeGeometries(parts);
}

function makeRock() {
  const rng = makeRng(43);
  return colorGeo(new THREE.IcosahedronGeometry(1, 1), 0x8a857d, rng, 0.45);
}

function makeTuftGeometry() {
  // 3 crossed cards, each with a front and back face (so every side gets the "up" normal)
  const parts = [];
  for (let i = 0; i < 6; i++) {
    const p = new THREE.PlaneGeometry(1.1, 0.75).translate(0, 0.375, 0);
    p.rotateY((i * Math.PI) / 3);
    parts.push(p);
  }
  const g = mergeGeometries(parts);
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); // soft, even lighting on the blades
  return g;
}
