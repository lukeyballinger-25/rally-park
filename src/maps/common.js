// Shared building blocks for maps: tiled terrain with distance detail, per-tile instancing
// (so far grass/trees can be skipped), banners, wooden kickers, hay bales and prop helpers.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRng, smoothstep } from '../noise.js';
import * as TX from '../textures.js';
import { finishAt, START_PAD } from './lines.js';

export const TILE = 192;

export function createMapKit({ group, heights, N, size, low, tile = TILE }) {
  const HALF = size / 2, TN = size / tile;
  const TILE = tile;            // terrain tile size (must divide the map size)
  const Hg = (j, i) => heights[Math.min(N - 1, Math.max(0, i)) * N + Math.min(N - 1, Math.max(0, j))];
  const slopeAt = (j, i) => {
    const nx = -(Hg(j + 1, i) - Hg(j - 1, i)) / 2, nz = -(Hg(j, i + 1) - Hg(j, i - 1)) / 2;
    return 1 - 1 / Math.hypot(nx, 1, nz);
  };
  const slopeXZ = (x, z) => slopeAt(Math.round(x + HALF), Math.round(z + HALF));
  const tileOf = (x, z) => {
    const tx = Math.min(TN - 1, Math.max(0, Math.floor((x + HALF) / TILE)));
    const tz = Math.min(TN - 1, Math.max(0, Math.floor((z + HALF) / TILE)));
    return tz * TN + tx;
  };
  const centres = [];
  const tileCentre = (t) => centres[t] || (centres[t] = [-HALF + (t % TN + 0.5) * TILE, -HALF + (Math.floor(t / TN) + 0.5) * TILE]);
  const tileDist2 = (t, cam) => {
    const [cx, cz] = tileCentre(t);
    const dx = Math.max(Math.abs(cam.x - cx) - TILE / 2, 0), dz = Math.max(Math.abs(cam.z - cz) - TILE / 2, 0);
    return dx * dx + dz * dz;
  };

  // ---------------------------------------------------------------- terrain
  // Each tile has a detailed mesh for close up and a coarse one for far away. A short skirt
  // hangs off every tile edge so you never see gaps where a detailed tile meets a coarse one.
  // splat(x, z, k, slope, out) fills out[0..2] for the terrain shader.
  const terrainTiles = [];
  let nearTerrain = 300;
  function buildTerrain(material, splat, { nearStep = low && TILE % 3 === 0 ? 3 : 2, farStep = 8, near = low ? 230 : 330 } = {}) {
    nearTerrain = near;
    const sp = [0, 0, 0];
    const tileMesh = (tx, tz, step) => {
      const seg = TILE / step, row = seg + 1, count = row * row + row * 4;
      const pos = new Float32Array(count * 3), nrm = new Float32Array(count * 3), spl = new Float32Array(count * 3);
      const index = [];
      const vert = (v, j, i, drop = 0) => {
        const x = -HALF + j, z = -HALF + i, k = i * N + j;
        pos[v * 3] = x; pos[v * 3 + 1] = heights[k] - drop; pos[v * 3 + 2] = z;
        // normals measured over the mesh spacing, so steep edges don't shimmer into a saw-tooth
        const nx = -(Hg(j + step, i) - Hg(j - step, i)) / (2 * step), nz = -(Hg(j, i + step) - Hg(j, i - step)) / (2 * step);
        const l = Math.hypot(nx, 1, nz);
        nrm[v * 3] = nx / l; nrm[v * 3 + 1] = 1 / l; nrm[v * 3 + 2] = nz / l;
        splat(x, z, k, 1 - 1 / l, sp);
        spl[v * 3] = sp[0]; spl[v * 3 + 1] = sp[1]; spl[v * 3 + 2] = sp[2];
      };
      for (let r = 0; r <= seg; r++) for (let c = 0; c <= seg; c++) vert(r * row + c, tx * TILE + c * step, tz * TILE + r * step);
      for (let r = 0; r < seg; r++) for (let c = 0; c < seg; c++) {
        const a = r * row + c, b = a + 1, d = a + row, e = d + 1;
        index.push(a, d, b, b, d, e);
      }
      // skirts: each edge gets a row of vertices 3 m lower (both windings, so it shows from either side)
      let v = row * row;
      for (const rc of [(t) => [t, 0], (t) => [seg, t], (t) => [t, seg], (t) => [0, t]]) {
        const start = v;
        for (let t = 0; t <= seg; t++) { const [c, r] = rc(t); vert(v++, tx * TILE + c * step, tz * TILE + r * step, 3); }
        for (let t = 0; t < seg; t++) {
          const [c0, r0] = rc(t), [c1, r1] = rc(t + 1);
          const a = r0 * row + c0, b = r1 * row + c1, d = start + t, e = start + t + 1;
          index.push(a, d, b, b, d, e, a, b, d, b, e, d);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
      geo.setAttribute('splat', new THREE.BufferAttribute(spl, 3));
      geo.setIndex(index);
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, material);
      mesh.receiveShadow = true;
      mesh.name = 'terrain';
      return mesh;
    };
    for (let tz = 0; tz < TN; tz++) for (let tx = 0; tx < TN; tx++) {
      const nearM = tileMesh(tx, tz, nearStep), farM = tileMesh(tx, tz, farStep);
      farM.visible = false;
      group.add(nearM, farM);
      terrainTiles.push({ near: nearM, far: farM, t: tz * TN + tx });
    }
  }

  // ---------------------------------------------------------------- per-tile instancing
  const tiled = [];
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
      items.forEach((it, i) => { col.setRGB(1, 1, 1); place(it, m, col); im.setMatrixAt(i, m); im.setColorAt(i, col); });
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

  function update(cam) {
    for (const o of tiled) {
      const d2 = tileDist2(o.t, cam);
      o.mesh.visible = d2 < o.dist * o.dist && d2 >= o.min * o.min;
    }
    for (const o of terrainTiles) {
      const near = tileDist2(o.t, cam) < nearTerrain * nearTerrain;
      o.near.visible = near; o.far.visible = !near;
    }
  }

  // ---------------------------------------------------------------- props
  const postGeo = new THREE.CylinderGeometry(0.18, 0.22, 6, 10);
  const postMat = new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 0.6, metalness: 0.4 });
  function banner(heightAt, x, z, yaw, text, half = 7.5) {         // yaw = direction you drive through it
    const sx = Math.cos(yaw), sz = -Math.sin(yaw);   // sideways
    let gy = Infinity;
    for (const s of [-1, 1]) {
      const px = x + sx * half * s, pz = z + sz * half * s;
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(px, heightAt(px, pz) + 3, pz);
      post.castShadow = true;
      group.add(post);
      gy = Math.min(gy, heightAt(px, pz));
    }
    const mat = new THREE.MeshStandardMaterial({ map: TX.bannerTexture(text), roughness: 0.8 });
    for (const flip of [0, Math.PI]) {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, 1.9 * Math.min(1.3, half / 7.5)), mat);
      b.position.set(x, Math.max(gy, heightAt(x, z)) + 5.1, z);
      b.rotation.y = yaw + flip;
      b.castShadow = true;
      group.add(b);
    }
  }

  // wooden kickers: { x, z, a (heading), L, W, H }
  function woodRamps(heightAt, list) {
    const ramps = [];
    const wood = TX.woodTexture();
    wood.repeat.set(1 / 2.4, 1 / 2.4);
    const mat = new THREE.MeshStandardMaterial({ map: wood, roughness: 0.85 });
    for (const r of list) {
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
    return ramps;
  }

  // knock-about hay bales: spots = [x, z, yaw]
  function hayBales(heightAt, spots, rng) {
    const geo = new THREE.CylinderGeometry(0.7, 0.7, 1.3, 16);
    geo.rotateZ(Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ map: TX.strawTexture(), roughness: 1 });
    const im = new THREE.InstancedMesh(geo, mat, Math.max(1, spots.length));
    im.count = spots.length;
    const bales = [];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion();
    spots.forEach(([x, z, yaw], idx) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw + (rng() - 0.5) * 0.3);
      const y = heightAt(x, z) + 0.68;
      m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
      im.setMatrixAt(idx, m);
      bales.push({ x, y, z, q: [q.x, q.y, q.z, q.w] });
    });
    im.castShadow = true; im.receiveShadow = true;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false;
    group.add(im);
    return { bales, baleMesh: im };
  }

  // start gates and marker poles for lines. Returns hay bale spots for the gate sides.
  const poleGeo = (() => {
    const post = new THREE.CylinderGeometry(0.1, 0.12, 1.8, 6).translate(0, 0.9, 0);
    const tip = new THREE.CylinderGeometry(0.14, 0.14, 0.5, 6).translate(0, 1.8, 0);
    const c = (g, hex) => { const col = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
    return mergeGeometries([c(post, 0xeeeeee), c(tip, 0xff6a2b)]);
  })();
  function lineGates(heightAt, lines, polesAt, keep = () => true) {
    const bales = [];
    for (const L of lines) {
      const p = L.pointAt((L.startAt ?? 4) + 6), half = L.W + 2;
      banner(heightAt, p.x, p.z, p.heading, L.name.toUpperCase(), half);
      const sx = Math.cos(p.heading), sz = -Math.sin(p.heading);
      for (const s of [-1, 1]) bales.push([p.x + sx * (half + 2) * s, p.z + sz * (half + 2) * s, p.heading]);
      if (!L.closed) { const f = L.pointAt(finishAt(L)); banner(heightAt, f.x, f.z, f.heading, 'FINISH', half); }
    }
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
    const list = lines.flatMap((L) => polesAt(L, keep));
    const p3 = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1);
    instanceByTile(poleGeo, mat, list, ([x, z], m) => m.compose(p3.set(x, heightAt(x, z) - 0.05, z), q, sc), { shadow: false, dist: low ? 200 : 320 });
    return bales;
  }

  return { HALF, TN, TILE, Hg, lineGates, slopeAt, slopeXZ, tileOf, tileCentre, buildTerrain, instanceByTile, update, banner, woodRamps, hayBales };
}

// ---------------------------------------------------------------- geometry helpers
export function colorGeo(geo, hex, rng, jitter = 0) {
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

export function makeRockGeo(hex = 0x8a857d, seed = 43, jitter = 0.45) {
  return colorGeo(new THREE.IcosahedronGeometry(1, 1), hex, makeRng(seed), jitter);
}

export function makeTuftGeometry() {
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

// ---------------------------------------------------------------- shared line props
// Flags along the top of every big berm (lines with bermH), in the line's colour
// (green easy, blue medium, red hard, black pro). No colliders: they sit on the crest.
export const LEVEL_COLOURS = { easy: 0x3fb950, medium: 0x2f81f7, hard: 0xe5534b, pro: 0x1d1f24 };
export function bermFlags(kit, heightAt, lines, low) {
  const pole = colorGeo(new THREE.CylinderGeometry(0.05, 0.06, 3.2, 5).translate(0, 1.6, 0), 0xf2f2f2, makeRng(5));
  const flag = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 3.15, 0, 0, 2.35, 0, 1.25, 2.75, 0], 3));
  flag.computeVertexNormals();
  const poleMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  const flagMat = new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide });
  const list = [];
  for (const l of lines) {
    if (!l.bermHs) continue;
    const n = l.pts.length, ds = l.L / (n - 1);
    for (let sAt = 20; sAt < l.L - 20; sAt += 13) {
      const i = Math.min(n - 1, Math.round(sAt / ds)), Hb = l.bermHs[i];
      if (Hb < l.bermH * 0.6) continue;
      const pt = l.pointAt(sAt), off = l.W + Hb * 0.8 + 1.2, lx = Math.cos(pt.heading), lz = -Math.sin(pt.heading);
      // the outside of the bend is whichever side is higher
      const a = [pt.x + lx * off, pt.z + lz * off], b = [pt.x - lx * off, pt.z - lz * off];
      const [x, z] = heightAt(a[0], a[1]) > heightAt(b[0], b[1]) ? a : b;
      list.push([x, z, pt.heading + Math.PI / 2, LEVEL_COLOURS[l.level] ?? 0xff6a2b]);
    }
  }
  const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1);
  const place = ([x, z, yaw, colr], m, col) => { q.setFromAxisAngle(up, yaw); m.compose(p.set(x, heightAt(x, z) - 0.1, z), q, sc); col.setHex(colr); };
  kit.instanceByTile(pole, poleMat, list, ([x, z, yaw], m, col) => { place([x, z, yaw, 0xffffff], m, col); }, { shadow: false, dist: low ? 300 : 450 });
  kit.instanceByTile(flag, flagMat, list, place, { shadow: false, dist: low ? 300 : 450 });
}

// Pop-up tents (4 legs with colliders, a coloured roof). Returns tent(x, z, yaw); leg boxes go in `boxes`.
export function makeTent(group, heightAt, boxes) {
  const COLS = [0xff6a2b, 0x2f81f7, 0xe5534b, 0x3fb950, 0xffd23b, 0x9b5de5];
  const legGeo = new THREE.CylinderGeometry(0.06, 0.06, 2.6, 5).translate(0, 1.3, 0);
  const legMat = new THREE.MeshStandardMaterial({ color: 0xd9d9d9, roughness: 0.5, metalness: 0.3 });
  const roofMats = COLS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75, flatShading: true }));
  const half = 2.3, roofGeo = new THREE.ConeGeometry(half * Math.SQRT2, 1.1, 4, 1).rotateY(Math.PI / 4), valGeo = new THREE.BoxGeometry(half * 2, 0.3, half * 2);
  let ci = 0;
  return (x, z, yaw) => {
    const y = heightAt(x, z), mat = roofMats[ci++ % roofMats.length];
    const roof = new THREE.Mesh(roofGeo, mat), valance = new THREE.Mesh(valGeo, mat);
    roof.position.set(x, y + 3.15, z); valance.position.set(x, y + 2.5, z);
    roof.rotation.y = valance.rotation.y = yaw; roof.castShadow = true;
    group.add(roof, valance);
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const lx = x + (dx * Math.cos(yaw) + dz * Math.sin(yaw)) * half, lz = z + (-dx * Math.sin(yaw) + dz * Math.cos(yaw)) * half;
      const leg = new THREE.Mesh(legGeo, legMat); leg.position.set(lx, heightAt(lx, lz), lz); group.add(leg);
      boxes.push({ x: lx, y: heightAt(lx, lz) + 1.3, z: lz, hx: 0.12, hy: 1.3, hz: 0.12, yaw: 0, pitch: 0 });
    }
  };
}

// Where the props go round every line's start pad: a row of bales down each side, and a tent
// beside each back corner (only where the ground is level with the pad).
export function startPadSpots(lines, heightAt) {
  const bales = [], tents = [];
  for (const l of lines) {
    const p = l.pointAt(0), back = l.padBack ?? START_PAD.back, fx = Math.sin(p.heading), fz = Math.cos(p.heading), sx = Math.cos(p.heading), sz = -Math.sin(p.heading);
    for (let u = -back + 4; u <= START_PAD.front - 4; u += 6)
      for (const k of [-1, 1]) bales.push([p.x + fx * u + sx * (START_PAD.half + 1) * k, p.z + fz * u + sz * (START_PAD.half + 1) * k, p.heading]);
    for (const k of [-1, 1]) {
      const u = -back + 8, v = (START_PAD.half + 7) * k, x = p.x + fx * u + sx * v, z = p.z + fz * u + sz * v;
      if (Math.abs(heightAt(x, z) - heightAt(p.x, p.z)) < 1.5) tents.push([x, z, p.heading]);
    }
  }
  return { bales, tents };
}
