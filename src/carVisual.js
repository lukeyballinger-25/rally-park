// Rally hatchback, modelled entirely in code.
//
// The body is "lofted": we describe a cross-section of the car at any point along its length
// (floor, wheel arches, door bulge, shoulder line, windows, roof), then stitch ~90 of those
// sections together into one smooth shell. Each strip of the shell is tagged as paint, stripe,
// glass, trim etc., so windows and livery have crisp edges.
//
// Local axes match the physics: +z forward, +y up, +x left. Origin = physics body origin.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------------------------------------------------------------- body shape
const ZMIN = -2.06, ZMAX = 2.1;
const WS_BASE = 0.86, ROOF_F = 0.04, ROOF_B = -1.16, HATCH_BASE = -1.86;   // windscreen / roof / hatch
const ROOF_Y = 0.8;
const WHEEL_Z = [1.28, -1.22], WHEEL_CY = -0.39, ARCH_R = 0.45;

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

function belt(z) {                         // shoulder / bonnet / boot line
  if (z > WS_BASE) { const t = (z - WS_BASE) / (ZMAX - WS_BASE); return 0.36 - 0.13 * t ** 1.7; }
  if (z > -1.6) return lerp(0.45, 0.36, (z + 1.6) / (WS_BASE + 1.6));
  const t = (-1.6 - z) / (-1.6 - ZMIN);
  return 0.45 - 0.1 * t * t;
}
function roofY(z) {
  if (z >= WS_BASE || z <= HATCH_BASE) return belt(z);
  if (z > ROOF_F) {                         // windscreen: slightly curved slope
    const t = (WS_BASE - z) / (WS_BASE - ROOF_F);
    return lerp(belt(WS_BASE), ROOF_Y, Math.sin(t * Math.PI / 2) ** 0.85);
  }
  if (z > ROOF_B) return ROOF_Y - 0.035 * ((ROOF_F - z) / (ROOF_F - ROOF_B)) ** 2;
  const t = (ROOF_B - z) / (ROOF_B - HATCH_BASE);   // rear hatch rolls over then drops
  return lerp(ROOF_Y - 0.035, belt(HATCH_BASE), t ** 1.6);
}
function halfWidth(z) {
  let w = 0.865;
  if (z > 1.45) w -= 0.3 * ((z - 1.45) / (ZMAX - 1.45)) ** 2.2;          // rounded nose
  if (z < -1.7) w -= 0.13 * ((-1.7 - z) / (-1.7 - ZMIN)) ** 2;           // rounded tail
  for (const [wz, amt] of [[WHEEL_Z[0], 0.05], [WHEEL_Z[1], 0.06]]) {     // flared arches
    const d = Math.abs(z - wz);
    if (d < 0.68) w += amt * Math.cos((d / 0.68) * Math.PI / 2) ** 2;
  }
  return w;
}
function floorY(z) { return -0.42 + 0.27 * sstep(1.55, ZMAX, z) + 0.26 * sstep(-1.6, ZMIN, z); }
function archY(z) {
  let y = -Infinity;
  for (const wz of WHEEL_Z) {
    const d = z - wz;
    if (Math.abs(d) < ARCH_R) y = Math.max(y, WHEEL_CY + Math.sqrt(ARCH_R * ARCH_R - d * d));
  }
  return y;
}

// half cross-section at z: 10 points from the bottom centre round to the roof centre (x >= 0)
function section(z) {
  const fl = floorY(z), b = belt(z), r = roofY(z);
  const c = clamp01((r - b) / 0.4);                        // 0 = bonnet/boot, 1 = full cabin
  const w = halfWidth(z);
  const arch = Math.max(fl, archY(z));
  const sill = Math.max(arch, fl + 0.09);
  const wRoof = lerp(w - 0.07, 0.64 - 0.05 * sstep(-0.6, -1.8, z), c ** 0.55);
  return [
    [0, fl],
    [0.5, fl],
    [0.5, arch],
    [w - 0.035, sill],
    [w + 0.012, lerp(sill, b, 0.45)],
    [w, b - 0.075],
    [w - 0.018, b],
    [wRoof, r - 0.05 * c + 0.012 * (1 - c)],
    [wRoof * 0.8 * c + (w * 0.72) * (1 - c), r + 0.008 + 0.028 * (1 - c)],
    [0, r + 0.016 + 0.042 * (1 - c)],
  ];
}

// strip (band = row k..k+1) at length z → material slot
const M = { paint: 0, stripe: 1, accent: 2, glass: 3, trim: 4, under: 5 };
function classify(band, z) {
  const c = clamp01((roofY(z) - belt(z)) / 0.4);
  if (band <= 2) return M.under;
  if (band === 3) return z > 1.85 || z < -1.9 ? M.trim : M.paint;
  if (band === 5) return M.stripe;
  if (band === 6) {
    const sideGlass = (z < 0.74 && z > -0.4) || (z < -0.52 && z > -1.52);
    return sideGlass && c > 0.12 ? M.glass : M.paint;
  }
  if (band === 7) return M.paint;
  // band 8: the top surface
  if (z < WS_BASE - 0.035 && z > ROOF_F + 0.03) return M.glass;           // windscreen
  if (z < ROOF_B - 0.07 && z > HATCH_BASE + 0.05) return M.glass;         // rear screen
  if (z <= ROOF_F && z >= ROOF_B - 0.07) return M.stripe;                 // coloured roof
  return M.paint;
}

function buildShell() {
  // slice positions: even spacing plus exact window/pillar edges for crisp lines
  const zs = new Set();
  for (let i = 0; i <= 84; i++) zs.add(+(ZMIN + (ZMAX - ZMIN) * (i / 84)).toFixed(4));
  for (const z of [WS_BASE, ROOF_F, ROOF_B, HATCH_BASE, 0.74, -0.4, -0.52, -1.52, WS_BASE - 0.035, ROOF_F + 0.03,
    ROOF_B - 0.07, HATCH_BASE + 0.05, 1.9, -1.95, ZMIN + 0.02, ZMIN + 0.05, ZMAX - 0.02, ZMAX - 0.05]) zs.add(z);
  for (const wz of WHEEL_Z) for (let k = -12; k <= 12; k++) zs.add(+(wz + (ARCH_R * k) / 12.2).toFixed(4));
  const Z = [...zs].sort((a, b) => a - b);

  const RING = 18;                       // 10 left points + 8 mirrored right points
  const pos = [];
  for (const z of Z) {
    const s = section(z);
    for (let k = 0; k < RING; k++) {
      const row = k <= 9 ? k : 18 - k;
      const [x, y] = s[row];
      pos.push(k <= 9 ? x : -x, y, z);
    }
  }
  const groups = [[], [], [], [], [], []];
  for (let i = 0; i < Z.length - 1; i++) {
    const zm = (Z[i] + Z[i + 1]) / 2;
    for (let k = 0; k < RING; k++) {
      const k2 = (k + 1) % RING;
      const band = k <= 8 ? k : k === 17 ? 0 : 17 - k;
      const a = i * RING + k, b = i * RING + k2, c = (i + 1) * RING + k, d = (i + 1) * RING + k2;
      groups[classify(band, zm)].push(a, b, c, b, d, c);
    }
  }
  // end caps (fan from the centre of the end section)
  const capIndex = (si, flip, slot) => {
    const s = section(Z[si]);
    const cy = (s[0][1] + s[9][1]) / 2;
    const ci = pos.length / 3;
    pos.push(0, cy, Z[si]);
    for (let k = 0; k < RING; k++) {
      const a = si * RING + k, b = si * RING + ((k + 1) % RING);
      if (flip) groups[slot].push(ci, b, a); else groups[slot].push(ci, a, b);
    }
  };
  capIndex(0, true, M.paint);
  capIndex(Z.length - 1, false, M.paint);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const index = [];
  groups.forEach((list, slot) => { g.addGroup(index.length, list.length, slot); index.push(...list); });
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------- textures
function tyreTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#1b1b1b'; x.fillRect(0, 0, 512, 128);
  // knobbly gravel tread across the middle of the profile (v ≈ 0.3–0.7)
  for (let i = 0; i < 28; i++) {
    const u = (i / 28) * 512;
    x.fillStyle = '#2c2c2c';
    x.fillRect(u + 2, 40, 12, 20);
    x.fillRect(u + 9, 66, 12, 20);
    x.fillStyle = '#333';
    x.fillRect(u + 4, 30, 6, 8); x.fillRect(u + 12, 90, 6, 8);
  }
  // sidewall lettering-ish marks
  x.fillStyle = '#444';
  for (let i = 0; i < 4; i++) { x.fillRect(i * 128 + 20, 6, 70, 5); x.fillRect(i * 128 + 20, 117, 70, 5); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

function numberTexture(num, ring, text) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#ffffff';
  x.beginPath(); x.roundRect(8, 8, 240, 240, 40); x.fill();
  x.lineWidth = 14; x.strokeStyle = ring; x.stroke();
  x.fillStyle = text;
  x.font = 'bold 150px system-ui, sans-serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(String(num), 128, 140);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function stripTexture(label) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 96;
  const x = c.getContext('2d');
  x.fillStyle = '#121212'; x.fillRect(0, 0, 1024, 96);
  x.fillStyle = '#ffffff';
  x.font = 'bold 64px system-ui, sans-serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(label, 512, 52);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------------------------------------------------------- build
export const RALLY_LIVERY = { paint: 0xf4f4f0, stripe: 0x1d5fd6, accent: 0xff7a1a, rim: 0xf2f2f2, number: 27 };

export function buildRallyCar(spec, livery = RALLY_LIVERY, envMap = null) {
  const L = { ...RALLY_LIVERY, ...livery };
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const env = (m, k = 1) => { if (envMap) { m.envMap = envMap; m.envMapIntensity = k; } return m; };
  const paint = env(new THREE.MeshStandardMaterial({ color: L.paint, roughness: 0.38, metalness: 0.0 }), 0.4);
  const stripe = env(new THREE.MeshStandardMaterial({ color: L.stripe, roughness: 0.3, metalness: 0.1 }), 0.7);
  const accent = env(new THREE.MeshStandardMaterial({ color: L.accent, roughness: 0.35, metalness: 0.1 }), 0.8);
  const glass = env(new THREE.MeshStandardMaterial({ color: 0x0c131c, roughness: 0.04, metalness: 0.3, transparent: true, opacity: 0.62, depthWrite: false }), 1.6);
  const trim = env(new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.65 }), 0.4);
  const under = new THREE.MeshStandardMaterial({ color: 0x0d0d0d, roughness: 0.9, side: THREE.DoubleSide });
  const chrome = env(new THREE.MeshStandardMaterial({ color: 0xcccccc, roughness: 0.2, metalness: 1 }), 1.2);

  // --- shell
  const shell = new THREE.Mesh(buildShell(), [paint, stripe, accent, glass, trim, under]);
  shell.castShadow = shell.receiveShadow = true;
  body.add(shell);

  const add = (geo, mat, x, y, z, parent = body) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

  // --- interior (seen through the glass): seats, dash, steering wheel, roll cage
  const cabinMat = new THREE.MeshStandardMaterial({ color: 0x1c1c1f, roughness: 0.9 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x2d3a8c, roughness: 0.8 });
  const cageMat = env(new THREE.MeshStandardMaterial({ color: 0xd8d8d8, roughness: 0.4, metalness: 0.6 }), 0.6);
  add(box(1.45, 0.05, 2.0), cabinMat, 0, -0.02, -0.35);                          // floor
  add(box(1.4, 0.2, 0.35), cabinMat, 0, 0.3, 0.62);                            // dash
  for (const sx of [-0.33, 0.33]) {
    add(box(0.45, 0.12, 0.5), seatMat, sx, 0.08, -0.25);                        // seat base
    const back = add(box(0.45, 0.58, 0.12), seatMat, sx, 0.38, -0.55);
    back.rotation.x = -0.18;
  }
  const wheelRing = add(new THREE.TorusGeometry(0.17, 0.022, 8, 20), cabinMat, 0.33, 0.43, 0.32);
  wheelRing.rotation.x = -0.35;
  const tube = (a, b) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const len = A.distanceTo(B);
    const m = add(new THREE.CylinderGeometry(0.022, 0.022, len, 6), cageMat, 0, 0, 0);
    m.position.copy(A).add(B).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  };
  for (const sx of [-1, 1]) {
    tube([sx * 0.58, 0.02, -0.75], [sx * 0.56, 0.72, -0.75]);                   // main hoop sides
    tube([sx * 0.56, 0.72, -0.75], [sx * 0.55, 0.74, 0.05]);                   // roof rails
    tube([sx * 0.55, 0.74, 0.05], [sx * 0.62, 0.3, 0.78]);                     // A-pillar bars
  }
  tube([-0.56, 0.72, -0.75], [0.56, 0.72, -0.75]);
  tube([-0.56, 0.72, -0.75], [0.58, 0.02, -0.75]);                              // diagonal

  // --- lights
  const lampGlass = env(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6dc, emissiveIntensity: 0.9, roughness: 0.1 }), 1.2);
  const tail = new THREE.MeshStandardMaterial({ color: 0x5a0000, emissive: 0xff1e12, emissiveIntensity: 0.55, roughness: 0.2 });
  for (const sx of [-1, 1]) {
    const hl = add(new THREE.SphereGeometry(1, 20, 12), lampGlass, sx * 0.53, 0.14, ZMAX - 0.12);
    hl.scale.set(0.2, 0.075, 0.12);
    hl.rotation.y = sx * 0.35;
    const tl = add(box(0.36, 0.12, 0.06), tail, sx * 0.56, 0.29, ZMIN + 0.01);
    tl.rotation.y = sx * -0.12;
    // rally spot lamps on the bumper
    const spot = add(new THREE.CylinderGeometry(0.1, 0.11, 0.07, 18).rotateX(Math.PI / 2), trim, sx * 0.27, -0.06, ZMAX + 0.01);
    add(new THREE.CircleGeometry(0.085, 18), lampGlass, 0, 0, 0.036, spot);
  }
  add(box(0.74, 0.12, 0.05), trim, 0, 0.04, ZMAX - 0.03);                       // grille
  const plate = add(new THREE.PlaneGeometry(0.42, 0.1), new THREE.MeshStandardMaterial({ map: stripTexture('RALLY'), roughness: 0.6 }), 0, -0.15, ZMAX + 0.021);
  plate.castShadow = false;

  // --- aero: rear wing, splitter, roof scoop, skirts' end, mud flaps
  const wingY = roofY(-1.42) + 0.17;
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0); wingShape.quadraticCurveTo(0.12, 0.07, 0.42, 0.03); wingShape.lineTo(0.42, 0.0); wingShape.quadraticCurveTo(0.15, 0.015, 0, 0);
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 1.5, bevelEnabled: false });
  wingGeo.translate(0, 0, -0.75); wingGeo.rotateY(Math.PI / 2);                // chord runs front→back
  const wing = add(wingGeo, accent, 0, wingY, -1.5);
  wing.rotation.x = 0.06;
  for (const sx of [-1, 1]) {
    add(box(0.02, 0.2, 0.52), stripe, sx * 0.76, wingY + 0.02, -1.66);         // end plates
    const strut = add(box(0.03, 0.22, 0.12), trim, sx * 0.42, wingY - 0.1, -1.58);
    strut.rotation.x = 0.35;
  }
  add(box(1.55, 0.025, 0.25), trim, 0, floorY(2.0) - 0.01, 1.98);              // front splitter
  const scoop = add(box(0.36, 0.07, 0.34), trim, 0, ROOF_Y + 0.045, -0.15);
  scoop.rotation.x = -0.08;

  const flapMat = new THREE.MeshStandardMaterial({ color: L.stripe, roughness: 0.8, side: THREE.DoubleSide });
  for (const wz of WHEEL_Z) for (const sx of [-1, 1]) {
    add(new THREE.PlaneGeometry(0.36, 0.34), flapMat, sx * 0.74, -0.5, wz - 0.48);
  }

  // side skirts (accent colour) between the arches, and a rear bumper / diffuser
  for (const sx of [-1, 1]) {
    const zA = WHEEL_Z[0] - ARCH_R - 0.02, zB = WHEEL_Z[1] + ARCH_R + 0.02;
    const zm = (zA + zB) / 2;
    const sk = add(box(0.07, 0.09, zA - zB), accent, sx * (halfWidth(zm) - 0.02), floorY(zm) + 0.08, zm);
    sk.receiveShadow = true;
  }
  add(box(1.5, 0.16, 0.14), trim, 0, floorY(ZMIN + 0.1) + 0.1, ZMIN + 0.04);
  for (let k = -2; k <= 2; k++) add(box(0.02, 0.1, 0.22), trim, k * 0.16, floorY(ZMIN + 0.1) + 0.01, ZMIN + 0.15);
  add(new THREE.PlaneGeometry(0.42, 0.1), new THREE.MeshStandardMaterial({ map: stripTexture('RALLY'), roughness: 0.6 }), 0, 0.14, ZMIN - 0.005).rotation.y = Math.PI;

  // mirrors
  for (const sx of [-1, 1]) {
    const m = add(new THREE.SphereGeometry(1, 12, 8), stripe, sx * (halfWidth(0.68) + 0.1), belt(0.68) + 0.13, 0.66);
    m.scale.set(0.09, 0.06, 0.11);
    add(box(0.12, 0.025, 0.04), trim, sx * (halfWidth(0.68) + 0.03), belt(0.68) + 0.09, 0.68);
  }

  // exhaust, tow hooks
  add(new THREE.CylinderGeometry(0.05, 0.05, 0.16, 14).rotateX(Math.PI / 2), chrome, -0.45, -0.24, ZMIN - 0.02);
  const hookMat = new THREE.MeshStandardMaterial({ color: 0xd8241a, roughness: 0.5 });
  add(new THREE.TorusGeometry(0.05, 0.012, 6, 14), hookMat, 0.45, -0.2, ZMAX + 0.03).rotation.y = Math.PI / 2;
  add(new THREE.TorusGeometry(0.05, 0.012, 6, 14), hookMat, 0.45, -0.1, ZMIN - 0.03).rotation.y = Math.PI / 2;

  // --- decals: door numbers + windscreen banner
  const numMat = new THREE.MeshStandardMaterial({ map: numberTexture(L.number, '#' + new THREE.Color(L.stripe).getHexString(), '#111'), roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const sx of [-1, 1]) {
    const zD = 0.02, yD = 0.03;
    const xs = section(zD)[4][0] + 0.004;
    const n = add(new THREE.PlaneGeometry(0.34, 0.34), numMat, sx * xs, yD, zD);
    n.rotation.y = sx * Math.PI / 2;
    n.castShadow = false;
  }
  {
    const z0 = WS_BASE - 0.05, z1 = ROOF_F + 0.18;                             // banner across top of windscreen
    const zA = ROOF_F + 0.05, zB = ROOF_F + 0.2;
    const yA = section(zA)[9][1] + 0.004, yB = section(zB)[9][1] + 0.004;
    const len = Math.hypot(zB - zA, yB - yA);
    const ban = add(new THREE.PlaneGeometry(1.1, len), new THREE.MeshStandardMaterial({ map: stripTexture('RALLY PARK'), roughness: 0.3, polygonOffset: true, polygonOffsetFactor: -2 }), 0, (yA + yB) / 2, (zA + zB) / 2);
    ban.rotation.x = -Math.PI / 2 + Math.atan2(yA - yB, zB - zA);
    ban.castShadow = false;
    void z0; void z1;
  }

  // --- wheels: knobbly gravel tyres, 6-spoke rims, discs + calipers
  const R = spec.wheels.radius;
  const tyreProfile = [[0.25, -0.115], [0.29, -0.132], [0.335, -0.128], [0.355, -0.108], [R, -0.06], [R + 0.003, 0], [R, 0.06], [0.355, 0.108], [0.335, 0.128], [0.29, 0.132], [0.25, 0.115]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  const tyreGeo = new THREE.LatheGeometry(tyreProfile, 40).rotateZ(Math.PI / 2);
  const tyreTex = tyreTexture();
  tyreTex.repeat.set(1, 1);
  const tyreMat = new THREE.MeshStandardMaterial({ map: tyreTex, bumpMap: tyreTex, bumpScale: 2.5, roughness: 0.95 });
  const rimMat = env(new THREE.MeshStandardMaterial({ color: L.rim, roughness: 0.3, metalness: 0.5 }), 0.8);
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x3a3a3a, roughness: 0.5, metalness: 0.6 });
  const discMat = env(new THREE.MeshStandardMaterial({ color: 0x8c8c8c, roughness: 0.35, metalness: 0.9 }), 0.6);
  const caliperMat = new THREE.MeshStandardMaterial({ color: 0xd8261a, roughness: 0.45 });
  const rimParts = [];
  rimParts.push(new THREE.CylinderGeometry(0.235, 0.235, 0.22, 24, 1, true).rotateZ(Math.PI / 2));
  const spokes = [];
  for (let k = 0; k < 6; k++) {
    const s = new THREE.BoxGeometry(0.03, 0.2, 0.055).translate(0.075, 0.115, 0);
    s.rotateX((k / 6) * Math.PI * 2);
    spokes.push(s);
  }
  spokes.push(new THREE.CylinderGeometry(0.055, 0.06, 0.05, 14).rotateZ(Math.PI / 2).translate(0.075, 0, 0));
  spokes.push(new THREE.TorusGeometry(0.228, 0.014, 6, 28).rotateY(Math.PI / 2).translate(0.1, 0, 0));
  const spokeGeo = mergeGeometries(spokes.map((g) => g.toNonIndexed()));
  const barrelGeo = rimParts[0];
  const discGeo = new THREE.CylinderGeometry(0.175, 0.175, 0.025, 24).rotateZ(Math.PI / 2).translate(-0.03, 0, 0);
  const caliperGeo = new THREE.BoxGeometry(0.06, 0.12, 0.07);

  const wheels = [];
  const wheelPos = [[1, 0], [-1, 0], [1, 1], [-1, 1]];   // [side, axle]: FL, FR, RL, RR
  for (const [side] of wheelPos) {
    const steer = new THREE.Group();
    const spin = new THREE.Group();
    const flip = new THREE.Group();
    if (side < 0) flip.rotation.y = Math.PI;              // rim faces outward on both sides
    steer.add(spin); spin.add(flip);
    const t = new THREE.Mesh(tyreGeo, tyreMat); t.castShadow = true; flip.add(t);
    flip.add(new THREE.Mesh(barrelGeo, barrelMat));
    flip.add(new THREE.Mesh(spokeGeo, rimMat));
    flip.add(new THREE.Mesh(discGeo, discMat));
    const cal = new THREE.Mesh(caliperGeo, caliperMat);   // caliper doesn't spin
    cal.position.set(side * -0.02, 0.1, -0.1);
    steer.add(cal);
    root.add(steer);
    wheels.push({ steer, spin });
  }

  return { root, body, wheels };
}
