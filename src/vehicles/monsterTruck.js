// Monster truck — pickup body up on a tube chassis, giant tyres on solid axles with
// four-link bars and twin shocks per corner, supercharger blower through the bonnet,
// flame livery and a whip flag. Built in code.
// Local axes: +z forward, +y up, +x left. Origin = physics body origin.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clamp01, sstep, lerp, loftGeometry, slicePositions, stripTexture, makeWheels, linkMesh, setLink, steeringWheel, cockpitSkin, eyeAt } from './parts.js';

const ZMIN = -0.78, ZMAX = 2.15, BED_END = -2.1;
const WS_BASE = 0.55, ROOF_F = 0.02, ROOF_B = -0.62, HATCH_BASE = -0.72;
const FLOOR = 0.55, ROOF_Y = 1.9;
const FRONT_Z = 1.62, REAR_Z = -1.62;

function belt(z) {
  if (z > WS_BASE) return 1.18 - 0.16 * ((z - WS_BASE) / (ZMAX - WS_BASE)) ** 1.6;
  return 1.2;
}
function roofY(z) {
  if (z >= WS_BASE || z <= HATCH_BASE) return belt(z);
  if (z > ROOF_F) { const t = (WS_BASE - z) / (WS_BASE - ROOF_F); return lerp(belt(WS_BASE), ROOF_Y, Math.sin(t * Math.PI / 2) ** 0.9); }
  if (z > ROOF_B) return ROOF_Y;
  return lerp(ROOF_Y, belt(HATCH_BASE), ((ROOF_B - z) / (ROOF_B - HATCH_BASE)) ** 0.6);
}
function halfWidth(z) { return 0.98 - 0.12 * sstep(1.85, ZMAX, z); }
function floorY(z) { return FLOOR + 0.08 * sstep(1.9, ZMAX, z); }
function section(z) {
  const fl = floorY(z), b = belt(z), r = roofY(z);
  const c = clamp01((r - b) / 0.6);
  const w = halfWidth(z);
  const wRoof = lerp(w - 0.06, 0.82, c ** 0.5);
  return [
    [0, fl], [0.5, fl], [0.5, fl], [w - 0.03, fl + 0.02], [w + 0.012, lerp(fl, b, 0.4)],
    [w, b - 0.08], [w - 0.02, b],
    [wRoof, r - 0.05 * c + 0.01 * (1 - c)],
    [wRoof * 0.82 * c + w * 0.7 * (1 - c), r + 0.006 + 0.03 * (1 - c)],
    [0, r + 0.012 + 0.04 * (1 - c)],
  ];
}
const M = { paint: 0, stripe: 1, accent: 2, glass: 3, trim: 4, under: 5 };
function classify(band, z) {
  const c = clamp01((roofY(z) - belt(z)) / 0.6);
  if (band <= 2) return M.under;
  if (band === 3) return M.trim;
  if (band === 4) return M.paint;
  if (band === 5) return M.stripe;
  if (band === 6) return z < WS_BASE - 0.1 && z > ROOF_B + 0.05 && c > 0.15 ? M.glass : M.paint;
  if (band === 7) return M.paint;
  if (z < WS_BASE - 0.03 && z > ROOF_F + 0.03) return M.glass;
  return M.paint;
}

function flameTexture(mirror) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 256;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 1024, 0);
  g.addColorStop(0, '#fff06a'); g.addColorStop(0.35, '#ffb21a'); g.addColorStop(0.7, '#ff5a14'); g.addColorStop(1, '#d01c12');
  x.fillStyle = g; x.strokeStyle = '#7a0d08'; x.lineWidth = 6;
  x.beginPath();
  x.moveTo(0, 30);
  // flame tongues licking back along the body
  const tongues = [[230, 40], [420, 18], [600, 70], [820, 35], [980, 95], [760, 125], [930, 175], [640, 190], [440, 228], [250, 210]];
  let px = 0, py = 30;
  for (const [tx, ty] of tongues) {
    const mx = (px + tx) / 2, my = (py + ty) / 2 + (ty > py ? -40 : 40);
    x.quadraticCurveTo(mx + 80, my, tx, ty);
    x.quadraticCurveTo(tx - 120, (ty + 128) / 2, tx - 160 * (tx / 1024), ty + 30);
    px = tx - 160 * (tx / 1024); py = ty + 30;
  }
  x.lineTo(0, 236); x.closePath(); x.fill(); x.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (mirror) { t.wrapS = THREE.RepeatWrapping; t.repeat.x = -1; t.offset.x = 1; }
  return t;
}

export const MONSTER_LIVERY = { paint: 0x111114, stripe: 0xc9c9c9, rim: 0xdedede, shock: 0xd62020, frame: 0x2b2b2e, name: 'MONSTER' };

export function buildMonsterTruck(spec, livery = MONSTER_LIVERY, envMap = null) {
  const L = { ...MONSTER_LIVERY, ...livery };
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const env = (m, k = 1) => { if (envMap) { m.envMap = envMap; m.envMapIntensity = k; } return m; };
  const paint = env(new THREE.MeshStandardMaterial({ color: L.paint, roughness: 0.22, metalness: 0.2 }), 1.0);
  const stripe = env(new THREE.MeshStandardMaterial({ color: L.stripe, roughness: 0.2, metalness: 0.9 }), 1.0);
  const glass = env(new THREE.MeshStandardMaterial({ color: 0x0c131c, roughness: 0.04, metalness: 0.3, transparent: true, opacity: 0.7, depthWrite: false }), 1.6);
  const trim = env(new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.6 }), 0.4);
  const under = new THREE.MeshStandardMaterial({ color: 0x0d0d0d, roughness: 0.9, side: THREE.DoubleSide });
  const chrome = env(new THREE.MeshStandardMaterial({ color: 0xe0e0e0, roughness: 0.12, metalness: 1 }), 1.3);
  const frameMat = env(new THREE.MeshStandardMaterial({ color: L.frame, roughness: 0.4, metalness: 0.5 }), 0.5);
  const shockMat = new THREE.MeshStandardMaterial({ color: L.shock, roughness: 0.35, metalness: 0.4 });
  const lamp = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2cf, emissiveIntensity: 1.0 });
  const tail = new THREE.MeshStandardMaterial({ color: 0x5a0000, emissive: 0xff1e12, emissiveIntensity: 0.6 });

  const add = (geo, m, x, y, z, parent = body) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o; };
  const T = (a, b, r = 0.05, m = frameMat, parent = body) => { const o = linkMesh(r, m); setLink(o, new THREE.Vector3(...a), new THREE.Vector3(...b)); parent.add(o); return o; };
  const both = (fn) => { fn(1); fn(-1); };
  const decalMat = (tex) => new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.3, polygonOffset: true, polygonOffsetFactor: -2 });

  // --- cab + bonnet shell
  const Z = slicePositions(ZMIN, ZMAX, 60, [WS_BASE, ROOF_F, ROOF_B, HATCH_BASE, WS_BASE - 0.1, WS_BASE - 0.03, ROOF_F + 0.03, ROOF_B + 0.05, 1.85]);
  const shell = new THREE.Mesh(loftGeometry(Z, section, classify, 6, M.paint, M.paint), [paint, stripe, paint, glass, trim, under]);
  shell.castShadow = shell.receiveShadow = true;
  body.add(shell);
  cockpitSkin(shell);                                                 // the inside of the body, for first person
  add(new THREE.PlaneGeometry(1.4, 0.42), glass, 0, ROOF_Y - 0.36, ZMIN - 0.004).rotation.y = Math.PI;

  // --- cab interior: seats, dash, wheel (seen through the glass, and from the driver's seat)
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x1d1d20, roughness: 0.8 });
  add(new THREE.BoxGeometry(1.8, 0.04, 1.25), trim, 0, FLOOR + 0.05, -0.12);
  add(new THREE.BoxGeometry(1.8, 0.24, 0.3), trim, 0, 1.12, 0.42);
  add(new THREE.BoxGeometry(0.42, 0.04, 0.14), stripe, 0.42, 1.245, 0.36);              // gauge strip
  both((s) => {
    add(new THREE.BoxGeometry(0.5, 0.12, 0.5), seatMat, s * 0.42, 0.72, -0.3);
    add(new THREE.BoxGeometry(0.5, 0.64, 0.12), seatMat, s * 0.42, 1.04, -0.58).rotation.x = -0.15;
  });
  T([0.86, 0.6, -0.68], [0.86, 1.82, -0.68], 0.035); T([-0.86, 0.6, -0.68], [-0.86, 1.82, -0.68], 0.035); T([-0.86, 1.82, -0.68], [0.86, 1.82, -0.68], 0.035);
  const steer = steeringWheel(body, 0.42, 1.2, 0.2, -0.5, trim);
  const eye = eyeAt(body, 0.42, 1.55, -0.3);

  // --- open bed
  add(new THREE.BoxGeometry(1.9, 0.06, ZMIN - BED_END), trim, 0, FLOOR + 0.12, (ZMIN + BED_END) / 2);
  both((s) => {
    add(new RoundedBoxGeometry(0.06, belt(-1) - FLOOR + 0.02, ZMIN - BED_END, 2, 0.02), paint, s * 0.96, (belt(-1) + FLOOR) / 2, (ZMIN + BED_END) / 2);
    add(new THREE.BoxGeometry(0.075, 0.07, ZMIN - BED_END), stripe, s * 0.965, belt(-1) - 0.08, (ZMIN + BED_END) / 2);
    const txt = add(new THREE.PlaneGeometry(1.15, 0.24), decalMat(stripTexture(L.name, 'rgba(0,0,0,0)', '#ffffff')), s * 0.995, 0.86, (ZMIN + BED_END) / 2 - 0.05);
    txt.rotation.y = s * Math.PI / 2; txt.castShadow = false;
  });
  add(new RoundedBoxGeometry(1.98, belt(-1) - FLOOR, 0.06, 2, 0.02), paint, 0, (belt(-1) + FLOOR) / 2, BED_END);
  both((s) => add(new THREE.BoxGeometry(0.2, 0.12, 0.04), tail, s * 0.72, 1.02, BED_END - 0.03));
  // roll bar behind the cab + whip flag
  both((s) => T([s * 0.85, FLOOR + 0.12, ZMIN - 0.15], [s * 0.85, ROOF_Y + 0.05, ZMIN - 0.15], 0.04, chrome));
  T([-0.85, ROOF_Y + 0.05, ZMIN - 0.15], [0.85, ROOF_Y + 0.05, ZMIN - 0.15], 0.04, chrome);
  T([0.88, 1.15, BED_END + 0.08], [0.88, 3.2, BED_END + 0.08], 0.012, trim);
  const flag = add(new THREE.PlaneGeometry(0.45, 0.3), new THREE.MeshStandardMaterial({ color: 0xff7a14, side: THREE.DoubleSide }), 0.88, 3.02, BED_END - 0.15);
  flag.rotation.y = Math.PI / 2;

  // --- flames on the sides (mirrored on the right so they still lick backwards)
  both((s) => {
    const f = add(new THREE.PlaneGeometry(2.7, 0.5), decalMat(flameTexture(s < 0)), s * (halfWidth(0.6) + 0.016), 0.92, 0.65);
    f.rotation.y = s * Math.PI / 2; f.castShadow = false;
  });

  // --- front: chrome grille, headlights, tube bumper, supercharger blower through the bonnet
  add(new THREE.BoxGeometry(1.2, 0.3, 0.05), chrome, 0, 0.88, ZMAX + 0.01);
  for (let k = -5; k <= 5; k++) add(new THREE.BoxGeometry(0.025, 0.26, 0.03), trim, k * 0.1, 0.88, ZMAX + 0.04);
  both((s) => add(new THREE.BoxGeometry(0.24, 0.13, 0.04), lamp, s * 0.72, 0.88, ZMAX - 0.02));
  T([-0.95, 0.35, ZMAX + 0.25], [0.95, 0.35, ZMAX + 0.25], 0.07, chrome);
  both((s) => T([s * 0.95, 0.35, ZMAX + 0.25], [s * 0.55, 0.2, 1.7], 0.06, chrome));
  T([-0.95, 0.35, BED_END - 0.2], [0.95, 0.35, BED_END - 0.2], 0.07, chrome);
  const bz = 1.25, by = belt(bz) + 0.02;
  add(new RoundedBoxGeometry(0.52, 0.26, 0.66, 3, 0.05), chrome, 0, by + 0.12, bz);              // blower case
  for (let k = 0; k < 5; k++) add(new THREE.BoxGeometry(0.54, 0.02, 0.02), trim, 0, by + 0.04 + k * 0.05, bz + 0.33);
  add(new RoundedBoxGeometry(0.46, 0.24, 0.42, 2, 0.04), trim, 0, by + 0.37, bz + 0.05);         // bug-catcher scoop
  add(new THREE.BoxGeometry(0.38, 0.14, 0.02), chrome, 0, by + 0.38, bz + 0.265);
  both((s) => {                                                                                   // zoomie headers
    for (let k = 0; k < 4; k++) T([s * 0.5, belt(0.9) - 0.05, 0.75 + k * 0.13], [s * 0.92, belt(0.9) + 0.35, 0.65 + k * 0.13], 0.035, chrome);
  });
  // roof lights
  const bar = add(new THREE.BoxGeometry(1.3, 0.12, 0.14), trim, 0, ROOF_Y + 0.1, ROOF_F - 0.05);
  for (let k = -2; k <= 2; k++) add(new THREE.CircleGeometry(0.05, 14), lamp, k * 0.25, 0, 0.071, bar);

  // --- tube chassis under the body
  both((s) => {
    T([s * 0.55, 0.12, 2.25], [s * 0.55, 0.12, -2.25], 0.06);
    T([s * 0.55, 0.12, 1.0], [s * 0.85, FLOOR, 1.0], 0.045);
    T([s * 0.55, 0.12, -0.4], [s * 0.85, FLOOR, -0.4], 0.045);
    T([s * 0.55, 0.12, -1.6], [s * 0.85, FLOOR, -1.4], 0.045);
  });
  for (const z of [2.2, 1.0, 0, -1.0, -2.2]) T([-0.55, 0.12, z], [0.55, 0.12, z], 0.045);
  add(new RoundedBoxGeometry(0.6, 0.45, 0.9, 2, 0.05), new THREE.MeshStandardMaterial({ color: 0x3a3c40, roughness: 0.4, metalness: 0.6 }), 0, 0.35, 1.15); // engine block

  // --- wheels: giant tyres, chrome dish rims
  const wheels = makeWheels(root, { radius: spec.wheels.radius, width: 0.78, rimRadius: 0.45, spokes: 8, rimColor: L.rim, beadlock: true, knobs: 13, chunky: true, envMap });

  // --- solid axles, four-link bars, twin shocks per corner (follow the wheels)
  const axleF = linkMesh(0.09, frameMat), axleR = linkMesh(0.09, frameMat);
  const diffMat = env(new THREE.MeshStandardMaterial({ color: 0x9a9da3, roughness: 0.35, metalness: 0.8 }), 0.6);
  const diffF = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), diffMat), diffR = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), diffMat);
  root.add(axleF, axleR, diffF, diffR);
  const links = [0, 1, 2, 3].map(() => linkMesh(0.04, chrome));
  links.forEach((l) => root.add(l));
  const shocks = [];
  for (let i = 0; i < 4; i++) for (let k = 0; k < 2; k++) {
    const sh = { body: linkMesh(0.075, shockMat), shaft: linkMesh(0.03, chrome), i, k };
    root.add(sh.body, sh.shaft); shocks.push(sh);
  }
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const a = V(0, 0, 0), b = V(0, 0, 0), m = V(0, 0, 0);
  function update() {
    for (const [l, r, axle, diff, li] of [[0, 1, axleF, diffF, 0], [2, 3, axleR, diffR, 2]]) {
      const hl = wheels[l].steer.position, hr = wheels[r].steer.position;
      a.copy(hl); a.x -= 0.3; b.copy(hr); b.x += 0.3;
      setLink(axle, a, b);
      m.copy(a).add(b).multiplyScalar(0.5);
      diff.position.copy(m);
      const dir = Math.sign(hl.z);                                   // links run toward the middle of the truck
      setLink(links[li], V(0.35, 0.1, hl.z - dir * 1.1), m.clone().add(V(0.35, 0, 0)));
      setLink(links[li + 1], V(-0.35, 0.1, hl.z - dir * 1.1), m.clone().add(V(-0.35, 0, 0)));
    }
    for (const sh of shocks) {
      const w = wheels[sh.i], hub = w.steer.position, sx = w.side;
      const dz = sh.k ? 0.22 : -0.22;
      const top = V(sx * 0.82, FLOOR + 0.05, hub.z + dz * 1.4);
      const bot = V(hub.x - sx * 0.45, hub.y + 0.05, hub.z + dz * 0.6);
      const mid = top.clone().lerp(bot, 0.55);
      setLink(sh.body, top, mid);
      setLink(sh.shaft, mid, bot);
    }
  }
  update();
  return { root, body, wheels, update, cockpit: { eye, wheel: steer, hide: [] } };
}
