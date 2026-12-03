// Map 4: Skate Park — free drive, no lines. The shapes live in parkLayout.js; this file turns
// them into meshes, trees, grass and props, and lists the hiding spots for the daily letters.

import * as THREE from 'three';
import { fbm, smoothstep, makeRng } from '../noise.js';
import * as TX from '../textures.js';
import { generate, SIZE, HALF, N, TILE, WOOD_RAMPS, PLAZA, BOWL, POOL, HALFPIPE, SPINE, FUNBOXES, CRATER, WALLS, BANKS, MEGA_QP } from './parkLayout.js';
import { createMapKit, makeRockGeo, makeTuftGeometry } from './common.js';
import { makePine, makeBroadleaf } from './greenField.js';

const superR = (x, z) => Math.cbrt(Math.abs(x) ** 3 + Math.abs(z) ** 3);

export const PARK_ENV = {
  fog: 0xc2d3e3, sky: { turbidity: 2.4, rayleigh: 2.0 }, hemiSky: 0xd3e5ff, hemiGround: 0x5e5a48,
  ground: 0x55603c, dust: 0xa88563, sunElevation: 42,
};

export function buildPark({ quality = 'high' } = {}) {
  const low = quality === 'low';
  const L = generate();
  const { heights, dirt, conc, heightAt, gridIndex } = L;
  const rng = makeRng(77);
  const group = new THREE.Group();
  const kit = createMapKit({ group, heights, N, size: SIZE, low, tile: TILE });
  const { slopeAt, instanceByTile } = kit;

  // ---------------------------------------------------------------- terrain
  kit.buildTerrain(makeParkMaterial(), (x, z, k, slope, out) => {
    out[0] = dirt[k];
    out[1] = conc[k] + (conc[k] > 0 ? 0 : smoothstep(0.24, 0.42, slope) * smoothstep(380, 430, superR(x, z)) * 0.5 * -1);
    out[2] = smoothstep(-0.1, 0.45, fbm(x * 0.012, z * 0.012, 3, 81));
  });

  const clear = (x, z, slopeMax = 0.35) => {
    const k = gridIndex(x, z);
    if (k < 0 || dirt[k] > 0.02 || conc[k] > 0 || L.busy(x, z)) return false;
    return slopeAt(Math.round(x + HALF), Math.round(z + HALF)) < slopeMax;
  };

  // ---------------------------------------------------------------- trees: forest on the hills, a few groves on the flat
  const trees = [];
  {
    const pine = makePine(), broad = makeBroadleaf(), pineFar = makePine(true), broadFar = makeBroadleaf(true);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 });
    const pines = [], broads = [];
    const add = (x, z, s, pineChance) => {
      (rng() < pineChance ? pines : broads).push([x, z, s]);
      trees.push({ x, z, r: (pineChance > 0.5 ? 0.45 : 0.5) * s });
    };
    for (let n = 0, tries = 0; n < (low ? 900 : 1700) && tries < 60000; tries++) {
      const x = (rng() - 0.5) * SIZE * 0.98, z = (rng() - 0.5) * SIZE * 0.98;
      const r = superR(x, z) + fbm(x * 0.008, z * 0.008, 2, 12) * 40;
      if (r < 385 || !clear(x, z, 0.5)) continue;
      if (rng() > smoothstep(385, 430, r) * (0.55 + 0.45 * fbm(x * 0.02, z * 0.02, 2, 5) + 0.3)) continue;
      add(x, z, 0.8 + rng() * 0.7, 0.7);
      n++;
    }
    for (let c = 0, tries = 0; c < 16 && tries < 600; tries++) {
      const cx = (rng() - 0.5) * 700, cz = (rng() - 0.5) * 700;
      if (superR(cx, cz) > 360 || !clear(cx, cz)) continue;
      const count = 3 + Math.floor(rng() * 6), pineChance = rng();
      for (let t = 0; t < count; t++) { const x = cx + (rng() - 0.5) * 26, z = cz + (rng() - 0.5) * 26; if (clear(x, z)) add(x, z, 0.75 + rng() * 0.55, pineChance); }
      c++;
    }
    const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), sc = new THREE.Vector3();
    const place = ([x, z, s], m, col) => {
      q.setFromAxisAngle(up, rng() * Math.PI * 2);
      m.compose(p.set(x, heightAt(x, z) - 0.2, z), q, sc.set(s, s * (0.9 + rng() * 0.25), s));
      col.setHSL(0, 0, 0.82 + rng() * 0.3);
    };
    instanceByTile(pine, mat, pines, place, { dist: low ? 600 : 900, lod: { geo: pineFar, dist: low ? 160 : 240 } });
    instanceByTile(broad, mat, broads, place, { dist: low ? 600 : 900, lod: { geo: broadFar, dist: low ? 160 : 240 } });
  }

  // ---------------------------------------------------------------- rocks up in the hills
  const rocks = [];
  {
    const geo = makeRockGeo();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 });
    const list = [];
    for (let tries = 0; list.length < (low ? 140 : 260) && tries < 20000; tries++) {
      const x = (rng() - 0.5) * SIZE * 0.97, z = (rng() - 0.5) * SIZE * 0.97;
      if (superR(x, z) < 400 || !clear(x, z, 0.9)) continue;
      list.push([x, z, 0.9 + rng() * 2.4]);
    }
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
    list.forEach(([x, z, s], i) => {
      q.setFromEuler(e.set(rng() * 0.4, rng() * 6.3, rng() * 0.4));
      m.compose(new THREE.Vector3(x, heightAt(x, z) - s * 0.25, z), q, new THREE.Vector3(s * (1 + rng() * 0.6), s * (0.6 + rng() * 0.4), s));
      im.setMatrixAt(i, m);
      rocks.push({ x, y: heightAt(x, z), z, r: s * 0.8 });
      col.setHSL(0.08, 0.05, 0.5 + rng() * 0.25);
      im.setColorAt(i, col);
    });
    im.castShadow = true; im.receiveShadow = true;
    group.add(im);
  }

  // ---------------------------------------------------------------- grass tufts (near tiles only)
  {
    const geo = makeTuftGeometry();
    const mat = new THREE.MeshStandardMaterial({ ...TX.tuftTextures(), alphaTest: 0.45, roughness: 1 });
    const perTile = low ? 900 : 2200, list = [];
    for (let t = 0; t < kit.TN * kit.TN; t++) {
      const [cx, cz] = kit.tileCentre(t);
      for (let n = 0, tries = 0; n < perTile && tries < perTile * 3; tries++) {
        const x = cx + (rng() - 0.5) * kit.TILE, z = cz + (rng() - 0.5) * kit.TILE;
        const k = gridIndex(x, z);
        if (k < 0 || dirt[k] > 0.01 || conc[k] > 0 || slopeAt(Math.round(x + HALF), Math.round(z + HALF)) > 0.25) continue;
        if (rng() > smoothstep(-0.25, 0.35, fbm(x * 0.04, z * 0.04, 3, 99))) continue;
        list.push([x, z]); n++;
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

  // ---------------------------------------------------------------- props
  const ramps = kit.woodRamps(heightAt, WOOD_RAMPS);
  const { bales, baleMesh } = kit.hayBales(heightAt, [], rng);
  kit.banner(heightAt, 0, PLAZA.half + 2, Math.PI, 'SKATE PARK', 13);
  kit.banner(heightAt, 0, -PLAZA.half - 2, 0, 'SKATE PARK', 13);
  for (const M of L.mega) kit.banner(heightAt, M.lip.x - Math.sign(M.qp.x - M.top.x) * 30, M.lip.z, M.heading, 'MEGA RAMP', 9.5);

  // ---------------------------------------------------------------- hiding spots for the daily letters
  // tier: easy = just drive there, medium = ride something to reach it, hard = big air
  const g = (x, z, up) => ({ x, z, y: heightAt(x, z) + up });
  const spot = (tier, where, p) => ({ tier, where, ...p });
  const [N1, S1] = L.mega;
  const md = (M) => Math.sign(M.qp.x - M.top.x);
  const letterSpots = [
    spot('easy', 'bottom of the kidney bowl', g(BOWL.c1[0], BOWL.c1[1], 1.6)),
    spot('easy', 'bottom of the deep pool', g(POOL.x, POOL.z, 1.6)),
    spot('easy', 'in the half-pipe', g((HALFPIPE.x0 + HALFPIPE.x1) / 2, HALFPIPE.z, 1.6)),
    spot('easy', 'on the big funbox', g(FUNBOXES[0].x, FUNBOXES[0].z, 1.6)),
    spot('easy', 'bottom of the crater', g(CRATER.x, CRATER.z, 1.6)),
    spot('easy', 'inside the wallride walls', g(WALLS[0].x - 20, WALLS[0].z + 8, 1.6)),
    spot('easy', 'in the north mega ramp pit', g(N1.lip.x + md(N1) * 14, N1.lip.z, 1.4)),
    spot('easy', 'behind the trees', g(-190, 300, 1.6)),
    spot('medium', 'on top of the north mega hill', g(N1.top.x, N1.top.z, 1.6)),
    spot('medium', 'on top of the south mega hill', g(S1.top.x, S1.top.z, 1.6)),
    spot('medium', 'over the spine', g(SPINE.x, (SPINE.z0 + SPINE.z1) / 2, SPINE.H + 3.5)),
    spot('medium', 'up the half-pipe wall', g(-40, HALFPIPE.z - HALFPIPE.flat - HALFPIPE.w + 0.2, 3.5)),
    spot('medium', 'on the plaza wall', g(PLAZA.half + 2, -82, 1.6)),
    spot('medium', 'high on the wallride wall', g(WALLS[0].x - WALLS[0].r + 1.4, WALLS[0].z, 1.6)),
    spot('medium', 'on the south landing deck', g(S1.land.x + md(S1) * 2, S1.land.z, 1.6)),
    spot('medium', 'up the banked turn', g(BANKS[0].x + Math.cos(0.25 * Math.PI) * (BANKS[0].r + 0.5), BANKS[0].z + Math.sin(0.25 * Math.PI) * (BANKS[0].r + 0.5), 1.6)),
    spot('hard', 'over the north mega gap', { x: (N1.lip.x + N1.land.x) / 2, z: N1.lip.z, y: N1.land.y + 1 }),
    spot('hard', 'over the south mega gap', { x: (S1.lip.x + S1.land.x) / 2, z: S1.lip.z, y: S1.land.y + 0.5 }),
    spot('hard', 'above the north quarter pipe', g(N1.qp.x - md(N1) * 2.5, N1.qp.z, MEGA_QP.H - 1 + 6)),
    spot('hard', 'above the deep pool', { x: POOL.x + 6, z: POOL.z + 10, y: 3.2 }),
    spot('hard', 'above the crater lip', g(CRATER.x - CRATER.r, CRATER.z, 6)),
  ];

  const spawn = L.spawn;
  return {
    name: 'Skate Park', freeride: true, group, heightAt, heights, N, size: SIZE,
    spawn, viewpoints: [], ramps, trees, rocks, bales, baleMesh, lines: [], update: kit.update, letterSpots,
    menuOrbit: { radius: 330, height: 120, target: [0, 0, 0] },
    thumbView: { pos: [-150, 90, 230], look: [0, -4, 0] },
    dirtAt: (x, z) => { const k = gridIndex(x, z); return k < 0 ? 0 : dirt[k]; },
    cleanAt: (x, z) => { const k = gridIndex(x, z); return k >= 0 && conc[k] > 0; },
    gripAt: (x, z) => { const k = gridIndex(x, z); return k >= 0 && conc[k] > 0 ? 1.08 : 1; },
  };
}

// ---------------------------------------------------------------- terrain material
// splat: x = dirt, y = concrete (2 = metal coping; below 0 = rock on the steep hills), z = dry grass
function makeParkMaterial() {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
  const tGrass = TX.grassTexture(), tDirt = TX.dirtTexture(), tRock = TX.rockTexture(), tConc = TX.concreteTexture();
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { tGrass: { value: tGrass }, tDirt: { value: tDirt }, tRock: { value: tRock }, tConc: { value: tConc } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 splat;\nvarying vec3 vSplat;\nvarying vec2 vXZ;\nvarying vec3 vWN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = splat;\nvXZ = (modelMatrix * vec4(position, 1.0)).xz;\nvWN = normalize(mat3(modelMatrix) * normal);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D tGrass, tDirt, tRock, tConc;\nvarying vec3 vSplat;\nvarying vec2 vXZ;\nvarying vec3 vWN;')
      .replace('#include <map_fragment>', `
        vec3 g1 = texture2D(tGrass, vXZ * 0.22).rgb;
        vec3 grass = mix(g1, texture2D(tGrass, vXZ * 0.031 + 0.37).rgb, 0.4);
        grass *= mix(vec3(0.92, 1.0, 0.9), vec3(1.25, 1.08, 0.7), vSplat.z);
        vec3 d1 = texture2D(tDirt, vXZ * 0.2).rgb;
        vec3 dirtC = mix(d1, texture2D(tDirt, vXZ * 0.043 + 0.5).rgb, 0.35);
        vec3 rockC = mix(texture2D(tRock, vXZ * 0.09).rgb, texture2D(tRock, vXZ * 0.021).rgb, 0.4);
        float wd = smoothstep(0.35, 0.65, vSplat.x + (d1.r - g1.g) * 0.8);
        vec3 col = mix(grass, dirtC, wd);
        col = mix(col, rockC, smoothstep(0.1, 0.4, -vSplat.y));
        // concrete: big slabs with saw-cut joints on the flat, plain on the walls
        float flatK = smoothstep(0.85, 0.97, vWN.y);
        vec2 jg = abs(fract(vXZ / 4.0) - 0.5) * 4.0;
        float joint = smoothstep(1.94, 1.985, max(jg.x, jg.y)) * flatK;
        vec3 concC = mix(texture2D(tConc, vXZ * 0.125).rgb, texture2D(tConc, vXZ * 0.023 + 0.3).rgb, 0.3) * (1.0 - joint * 0.35) * 0.8;
        col = mix(col, concC, smoothstep(0.5, 0.9, vSplat.y));
        col = mix(col, vec3(0.42, 0.47, 0.55), smoothstep(1.4, 1.8, vSplat.y));   // metal coping
        diffuseColor.rgb *= col;
      `);
  };
  return mat;
}
