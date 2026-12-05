// Map 2: Canyon Jump — desert plateau with a deep striped canyon down the middle.
// Shapes live in canyonLayout.js; this file builds the meshes, plants and props.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm, smoothstep, makeRng } from '../noise.js';
import * as TX from '../textures.js';
import { generate, SIZE, HALF, N, TILE, SCALE, WOOD_RAMPS, canyonX, halfWidth, depthAt } from './canyonLayout.js';
import { polePositions, lineInfo } from './lines.js';
import { createMapKit, colorGeo, makeRockGeo, bermFlags, makeTent, startPadSpots } from './common.js';

const superR = (x, z) => Math.cbrt(Math.abs(x) ** 3 + Math.abs(z) ** 3);

export const CANYON_ENV = {
  fog: 0xe6cfae, sky: { turbidity: 4.5, rayleigh: 1.3 }, hemiSky: 0xffeed6, hemiGround: 0x8a5a3a,
  ground: 0xc29a6c, dust: 0xc9a070, sunElevation: 48,
};

export function buildCanyon({ quality = 'high' } = {}) {
  const low = quality === 'low';
  const L = generate();
  const { heights, road, rockM, heightAt, gridIndex } = L;
  const rng = makeRng(77);
  const group = new THREE.Group();
  const kit = createMapKit({ group, heights, N, size: SIZE, low, tile: TILE });
  const { slopeXZ, instanceByTile } = kit;

  // ---------------------------------------------------------------- terrain
  kit.buildTerrain(makeDesertMaterial(), (x, z, k, slope, out) => {
    const cx = canyonX(z), w = halfWidth(z), d = Math.abs(x - cx);
    const f = Math.max(7, w * 0.3);
    const wall = depthAt(z) > 3 ? smoothstep(f, f + 5, d) * (1 - smoothstep(w - 1, w + 2, d)) : 0;
    const edge = smoothstep(660 * SCALE, 720 * SCALE, superR(x, z)) * smoothstep(0.08, 0.2, slope);
    out[0] = road[k] * (1 - wall);
    out[1] = Math.max(wall * 0.55, rockM[k] * 0.7, edge);
    out[2] = slope;                     // steepness: turned into rock per pixel in the shader (smoother edges)
  });

  const clear = (x, z, slopeMax = 0.25) => {
    const k = gridIndex(x, z);
    if (k < 0 || road[k] > 0.05 || L.isReserved(x, z) || L.inCanyon(x, z)) return false;
    return slopeXZ(x, z) < slopeMax;
  };

  // ---------------------------------------------------------------- cacti (solid)
  const trees = [];
  {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85 });
    const list = [];
    for (let n = 0, tries = 0; n < (low ? 430 : 700) && tries < 60000; tries++) {
      const x = (rng() - 0.5) * SIZE * 0.92, z = (rng() - 0.5) * SIZE * 0.92;
      if (superR(x, z) > 700 * SCALE || !clear(x, z)) continue;
      if (rng() > 0.35 + 0.65 * smoothstep(-0.1, 0.4, fbm(x * 0.006, z * 0.006, 2, 88))) continue;
      const s = 0.75 + rng() * 0.6;
      list.push([x, z, s, Math.floor(rng() * 3)]);
      trees.push({ x, z, r: 0.45 * s });
      n++;
    }
    const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), sc = new THREE.Vector3();
    for (let variant = 0; variant < 3; variant++) {
      instanceByTile(makeCactus(variant), mat, list.filter((c) => c[3] === variant), ([x, z, s], m, col) => {
        q.setFromAxisAngle(up, rng() * Math.PI * 2);
        m.compose(p.set(x, heightAt(x, z) - 0.15, z), q, sc.set(s, s * (0.85 + rng() * 0.3), s));
        col.setHSL(0, 0, 0.85 + rng() * 0.25);
      }, { dist: low ? 600 : 850, lod: { geo: makeCactus(variant, true), dist: low ? 140 : 220 } });
    }
  }

  // ---------------------------------------------------------------- desert scrub (no collision)
  {
    const geo = colorGeo(new THREE.IcosahedronGeometry(1, 0), 0x7d8358, makeRng(5), 0.35);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 });
    const list = [];
    const per = low ? 800 : 2000;
    for (let t = 0; t < kit.TN * kit.TN; t++) {
      const [cx, cz] = kit.tileCentre(t);
      for (let n = 0, tries = 0; n < per && tries < per * 3; tries++) {
        const x = cx + (rng() - 0.5) * kit.TILE, z = cz + (rng() - 0.5) * kit.TILE;
        if (superR(x, z) > 720 * SCALE) continue;
        const k = gridIndex(x, z);
        if (k < 0 || road[k] > 0.02 || slopeXZ(x, z) > 0.25) continue;
        if (rng() > smoothstep(-0.2, 0.4, fbm(x * 0.03, z * 0.03, 2, 99))) continue;
        list.push([x, z]);
        n++;
      }
    }
    const q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3();
    instanceByTile(geo, mat, list, ([x, z], m, col) => {
      const s = 0.3 + rng() * 0.45;
      q.setFromEuler(e.set(0, rng() * 6.3, 0));
      m.compose(p.set(x, heightAt(x, z) + s * 0.25, z), q, sc.set(s * (1 + rng() * 0.6), s * 0.65, s * (1 + rng() * 0.5)));
      const dry = rng();
      col.setRGB(0.9 + dry * 0.35, 0.9 + dry * 0.15, 0.8);
    }, { shadow: false, dist: low ? 170 : 280 });
  }

  // ---------------------------------------------------------------- red boulders
  const rocks = [];
  {
    const geo = makeRockGeo(0xa0603e, 44);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 });
    const list = [];
    for (let tries = 0; list.length < (low ? 430 : 760) && tries < 60000; tries++) {
      const x = (rng() - 0.5) * SIZE * 0.97, z = (rng() - 0.5) * SIZE * 0.97;
      const k = gridIndex(x, z);
      if (k < 0 || road[k] > 0.05 || L.isReserved(x, z) && !L.inCanyon(x, z)) continue;
      const rn = superR(x, z) / SCALE, floor = L.inCanyon(x, z) && slopeXZ(x, z) < 0.15;
      if (!floor && rn < 640 && rng() > 0.12) continue;
      if (slopeXZ(x, z) > 0.6) continue;
      list.push([x, z, rn > 640 ? 1 + rng() * 3 : floor ? 0.6 + rng() * 1.6 : 0.4 + rng() * 0.9]);
    }
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
    list.forEach(([x, z, s], idx) => {
      q.setFromEuler(e.set(rng() * 0.4, rng() * 6.3, rng() * 0.4));
      m.compose(new THREE.Vector3(x, heightAt(x, z) - s * 0.25, z), q, new THREE.Vector3(s * (1 + rng() * 0.6), s * (0.6 + rng() * 0.4), s));
      im.setMatrixAt(idx, m);
      if (s > 0.7) rocks.push({ x, y: heightAt(x, z), z, r: s * 0.8 });
      col.setHSL(0.05, 0.25, 0.55 + rng() * 0.2);
      im.setColorAt(idx, col);
    });
    im.castShadow = true; im.receiveShadow = true;
    group.add(im);
  }

  // ---------------------------------------------------------------- bridges
  const ramps = [];
  {
    const wood = TX.woodTexture();
    wood.repeat.set(0.4, 0.4);
    const deckMat = new THREE.MeshStandardMaterial({ map: wood, roughness: 0.85 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x8a3b26, roughness: 0.6, metalness: 0.5 });
    const W = 10;
    for (const b of L.bridges) {
      const len = b.x1 - b.x0, ang = Math.atan2(b.y1 - b.y0, len), span = Math.hypot(len, b.y1 - b.y0);
      const mid = new THREE.Vector3((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.z);
      const along = (geo, y, z) => geo.translate(0, y, z).rotateZ(ang).translate(mid.x, mid.y, mid.z);
      const deck = along(new THREE.BoxGeometry(span, 0.5, W), -0.25, 0);
      const rails = [-1, 1].map((s) => along(new THREE.BoxGeometry(span, 0.25, 0.25), 1.1, s * (W / 2 - 0.15)));
      const girders = [-1, 1].map((s) => along(new THREE.BoxGeometry(span, 1.4, 0.5), -1.2, s * (W / 2 - 0.3)));
      const posts = [];
      for (let t = -span / 2 + 1; t < span / 2; t += 3) for (const s of [-1, 1]) posts.push(along(new THREE.BoxGeometry(0.18, 1.1, 0.18).translate(t, 0, 0), 0.55, s * (W / 2 - 0.15)));
      // piers down to the canyon floor
      const floorY = heightAt(b.x, b.z) - 2;
      for (const px of [b.x - 11, b.x + 11]) {
        const topY = b.y0 + (b.y1 - b.y0) * ((px - b.x0) / len) - 1.8;
        const hgt = topY - floorY;
        posts.push(new THREE.BoxGeometry(2.2, hgt, 2.2).translate(px, floorY + hgt / 2, b.z - W / 2 + 1.2));
        posts.push(new THREE.BoxGeometry(2.2, hgt, 2.2).translate(px, floorY + hgt / 2, b.z + W / 2 - 1.2));
        posts.push(new THREE.BoxGeometry(1, 1, W - 2).translate(px, topY - 0.5, b.z));
      }
      const deckMesh = new THREE.Mesh(deck, deckMat);
      const steel = new THREE.Mesh(mergeGeometries([...rails, ...girders, ...posts]), steelMat);
      for (const m of [deckMesh, steel]) { m.castShadow = m.receiveShadow = true; group.add(m); }
      ramps.push({ geometry: mergeGeometries([deck, ...rails].map((g) => g.clone())), position: new THREE.Vector3(), rotationY: 0 });
    }
  }
  ramps.push(...kit.woodRamps(heightAt, WOOD_RAMPS));

  // ---------------------------------------------------------------- berm flags, tents (start pads and base camp)
  bermFlags(kit, heightAt, L.lines, low);
  const boxes = [], tent = makeTent(group, heightAt, boxes), pads = startPadSpots(L.lines, heightAt);
  for (const [x, z, yaw] of pads.tents) tent(x, z, yaw);
  for (let a = Math.PI / 4; a < Math.PI * 2; a += Math.PI / 2) tent(L.camp.x + Math.cos(a) * (L.camp.r + 12), L.camp.z + Math.sin(a) * (L.camp.r + 12), -a);

  // ---------------------------------------------------------------- bales, banners
  const baleSpots = [...pads.bales];
  for (let a = 0; a < Math.PI * 2; a += Math.PI / 14) {
    const x = L.camp.x + Math.cos(a) * (L.camp.r + 3), z = L.camp.z + Math.sin(a) * (L.camp.r + 3);
    if (Math.abs(Math.sin(a * 2)) < 0.3) continue;                  // four ways out of camp
    baleSpots.push([x, z, a + Math.PI / 2]);
  }
  baleSpots.push(...kit.lineGates(heightAt, L.lines, polePositions, (x, z) => !L.inCanyon(x, z) || L.lines.some((l) => l.floor && l.idx.near(x, z) && l.idx.hit.d < 9)));
  const { bales, baleMesh } = kit.hayBales(heightAt, baleSpots, rng);

  kit.banner(heightAt, L.camp.x, L.camp.z + L.camp.r - 2, 0, 'RALLY PARK');

  // ---------------------------------------------------------------- views + starts
  const spawn = L.spawn;
  const lines = L.lines.map((l) => lineInfo(l, heightAt));
  return {
    name: 'Canyon Jump', env: CANYON_ENV, group, heightAt, heights, N, size: SIZE,
    spawn, viewpoints: [], ramps, trees, rocks, bales, baleMesh, lines, boxes, update: kit.update,
    menuOrbit: { radius: 520, height: 170, target: [60, -30, 0] },
    thumbView: { pos: [-260, 120, -880], look: [40, -40, -380] },
    dirtAt: (x, z) => { const k = gridIndex(x, z); return k < 0 ? 0 : 0.6 + road[k] * 0.4; },
  };
}

// ---------------------------------------------------------------- materials & props
function makeDesertMaterial() {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.97, metalness: 0 });
  const tSand = TX.sandTexture(), tDirt = TX.dirtTexture(), tRock = TX.rockTexture();
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.tSand = { value: tSand };
    shader.uniforms.tDirt = { value: tDirt };
    shader.uniforms.tRock = { value: tRock };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 splat;\nvarying vec3 vSplat;\nvarying vec3 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = splat;\nvW = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D tSand, tDirt, tRock;\nvarying vec3 vSplat;\nvarying vec3 vW;')
      .replace('#include <map_fragment>', `
        vec2 xz = vW.xz;
        vec3 s1 = texture2D(tSand, xz * 0.18).rgb;
        vec3 s2 = texture2D(tSand, xz * 0.027 + 0.3).rgb;
        vec3 sand = mix(s1, s2, 0.45) * mix(vec3(1.0), vec3(1.08, 0.95, 0.86), smoothstep(0.35, 0.75, texture2D(tSand, xz * 0.003).g));
        vec3 d1 = texture2D(tDirt, xz * 0.2).rgb;
        vec3 dirtC = mix(d1, texture2D(tDirt, xz * 0.04 + 0.5).rgb, 0.35) * vec3(1.15, 0.92, 0.78);
        // rock: striped layers like canyon walls, wobbling a little so they don't look ruled
        float g = dot(mix(texture2D(tRock, xz * 0.08 + vW.y * 0.05).rgb, texture2D(tRock, vW.xy * 0.06 + vW.zy * 0.04).rgb, 0.5), vec3(0.333));
        float band = fract(vW.y * 0.085 + texture2D(tRock, xz * 0.004).r * 0.9);
        vec3 red = vec3(0.62, 0.30, 0.19), orange = vec3(0.80, 0.47, 0.27), cream = vec3(0.86, 0.72, 0.55), brown = vec3(0.48, 0.30, 0.22);
        vec3 strata = mix(red, orange, smoothstep(0.15, 0.25, band));
        strata = mix(strata, cream, smoothstep(0.45, 0.52, band));
        strata = mix(strata, brown, smoothstep(0.7, 0.76, band));
        strata = mix(strata, red, smoothstep(0.92, 1.0, band));
        vec3 rockC = strata * (0.55 + g * 0.75);
        float wd = smoothstep(0.35, 0.65, vSplat.x + (d1.r - s1.r) * 0.6);
        vec3 col = mix(sand, dirtC, wd);
        float steep = smoothstep(0.1, 0.26, vSplat.z + (g - 0.5) * 0.12);
        float rockAmt = max(steep, smoothstep(0.25, 0.75, vSplat.y + (g - 0.5) * 0.5 + (s1.g - 0.6) * 0.4));
        col = mix(col, rockC, rockAmt);
        diffuseColor.rgb *= col;
      `);
  };
  return mat;
}

// saguaro-style cactus. variant picks the arm layout; far = cheap version
function makeCactus(variant, far = false) {
  const rng = makeRng(60 + variant);
  const seg = far ? 5 : 8, green = 0x4f6b38;
  const parts = [colorGeo(new THREE.CylinderGeometry(0.34, 0.4, 5, seg).translate(0, 2.5, 0), green, rng)];
  if (!far) parts.push(colorGeo(new THREE.SphereGeometry(0.34, seg, 4, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 5, 0), green, rng));
  const arms = [[[1, 2.2, 1.4]], [[1, 2.6, 1.6], [-1, 1.9, 1.2]], [[-1, 2.4, 1.8], [1, 3.1, 1.0]]][variant];
  for (const [side, y, h] of arms) {
    parts.push(colorGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.9, seg).rotateZ(Math.PI / 2).translate(side * 0.6, y, 0), green, rng));
    parts.push(colorGeo(new THREE.CylinderGeometry(0.22, 0.24, h, seg).translate(side * 1.0, y + h / 2 - 0.1, 0), green, rng));
    if (!far) parts.push(colorGeo(new THREE.SphereGeometry(0.22, seg, 3, 0, Math.PI * 2, 0, Math.PI / 2).translate(side * 1.0, y + h - 0.1, 0), green, rng));
  }
  return mergeGeometries(parts);
}
