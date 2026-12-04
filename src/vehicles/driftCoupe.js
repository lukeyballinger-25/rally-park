// Drift coupe — low 90s-style rear-drive coupe with riveted over-fenders, a big GT wing,
// front lip, side skirts, round tail lights, cambered rear wheels on bronze deep-dish rims.
// Local axes: +z forward, +y up, +x left. Origin = physics body origin.
import * as THREE from 'three';
import { clamp01, sstep, lerp, loftGeometry, slicePositions, numberTexture, stripTexture, makeWheels, linkMesh, setLink, steeringWheel, cockpitSkin, eyeAt } from './parts.js';

const ZMIN = -2.2, ZMAX = 2.24;
const WS_BASE = 0.72, ROOF_F = 0.0, ROOF_B = -0.92, HATCH_BASE = -1.5;
const ROOF_Y = 0.66;
const WHEEL_Z = [1.35, -1.25], WHEEL_CY = -0.27, ARCH_R = 0.39;

function belt(z) {
  if (z > WS_BASE) { const t = (z - WS_BASE) / (ZMAX - WS_BASE); return 0.31 - 0.13 * t ** 1.8; }
  if (z > HATCH_BASE) return lerp(0.4, 0.31, (z - HATCH_BASE) / (WS_BASE - HATCH_BASE));
  return 0.4 + 0.02 * sstep(HATCH_BASE, ZMIN + 0.1, z);                    // boot lid kicks up into a ducktail
}
function roofY(z) {
  if (z >= WS_BASE || z <= HATCH_BASE) return belt(z);
  if (z > ROOF_F) { const t = (WS_BASE - z) / (WS_BASE - ROOF_F); return lerp(belt(WS_BASE), ROOF_Y, Math.sin(t * Math.PI / 2) ** 0.8); }
  if (z > ROOF_B) return ROOF_Y - 0.02 * ((ROOF_F - z) / (ROOF_F - ROOF_B)) ** 2;
  const t = (ROOF_B - z) / (ROOF_B - HATCH_BASE);
  return lerp(ROOF_Y - 0.02, belt(HATCH_BASE), Math.sin(t * Math.PI / 2) ** 1.3);          // long sloping rear screen
}
function halfWidth(z) {
  let w = 0.84;
  if (z > 1.7) w -= 0.2 * ((z - 1.7) / (ZMAX - 1.7)) ** 2.2;
  if (z < -1.85) w -= 0.08 * ((-1.85 - z) / (-1.85 - ZMIN)) ** 2;
  for (const [wz, amt] of [[WHEEL_Z[0], 0.07], [WHEEL_Z[1], 0.1]]) {              // bolt-on over-fenders
    w += amt * (1 - sstep(0.4, 0.6, Math.abs(z - wz)));
  }
  return w;
}
function floorY(z) { return -0.3 + 0.12 * sstep(1.85, ZMAX, z) + 0.12 * sstep(-1.85, ZMIN, z); }
function archY(z) {
  let y = -Infinity;
  for (const wz of WHEEL_Z) { const d = z - wz; if (Math.abs(d) < ARCH_R) y = Math.max(y, WHEEL_CY + Math.sqrt(ARCH_R * ARCH_R - d * d)); }
  return y;
}
function section(z) {
  const fl = floorY(z), b = belt(z), r = roofY(z);
  const c = clamp01((r - b) / 0.3);
  const w = halfWidth(z);
  const arch = Math.max(fl, archY(z));
  const sill = Math.max(arch, fl + 0.07);
  const wRoof = lerp(w - 0.06, 0.6, c ** 0.5);
  return [
    [0, fl], [0.5, fl], [0.5, arch], [w - 0.03, sill], [w + 0.01, lerp(sill, b, 0.42)],
    [w, b - 0.06], [w - 0.025, b],
    [wRoof, r - 0.035 * c + 0.008 * (1 - c)],
    [wRoof * 0.82 * c + w * 0.7 * (1 - c), r + 0.006 + 0.018 * (1 - c)],
    [0, r + 0.012 + 0.024 * (1 - c)],
  ];
}
const M = { paint: 0, stripe: 1, accent: 2, glass: 3, trim: 4, under: 5 };
function classify(band, z) {
  const c = clamp01((roofY(z) - belt(z)) / 0.3);
  if (band <= 2) return M.under;
  if (band === 3) return M.paint;
  if (band === 4) return M.paint;
  if (band === 5) return M.stripe;
  if (band === 6) return z < WS_BASE - 0.12 && z > HATCH_BASE + 0.25 && (z > -0.62 || z < -0.7) && c > 0.2 ? M.glass : M.paint;
  if (band === 7) return M.paint;
  if (z < WS_BASE - 0.03 && z > ROOF_F + 0.03) return M.glass;
  if (z < ROOF_B - 0.04 && z > HATCH_BASE + 0.05) return M.glass;
  return M.paint;
}

export const DRIFT_LIVERY = { paint: 0x6a32e8, stripe: 0x1fd3c4, accent: 0xffffff, rim: 0xc18a3a, number: 86 };

export function buildDriftCoupe(spec, livery = DRIFT_LIVERY, envMap = null) {
  const L = { ...DRIFT_LIVERY, ...livery };
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const env = (m, k = 1) => { if (envMap) { m.envMap = envMap; m.envMapIntensity = k; } return m; };
  const paint = env(new THREE.MeshStandardMaterial({ color: L.paint, roughness: 0.22, metalness: 0.45 }), 1.0);   // metallic flake
  const stripe = env(new THREE.MeshStandardMaterial({ color: L.stripe, roughness: 0.3, metalness: 0.2 }), 0.7);
  const glass = env(new THREE.MeshStandardMaterial({ color: 0x0c131c, roughness: 0.04, metalness: 0.3, transparent: true, opacity: 0.66, depthWrite: false }), 1.6);
  const trim = env(new THREE.MeshStandardMaterial({ color: 0x151517, roughness: 0.55 }), 0.4);
  const carbon = env(new THREE.MeshStandardMaterial({ color: 0x222226, roughness: 0.3, metalness: 0.3 }), 0.7);
  const under = new THREE.MeshStandardMaterial({ color: 0x0d0d0d, roughness: 0.9, side: THREE.DoubleSide });
  const chrome = env(new THREE.MeshStandardMaterial({ color: 0xd0d0d0, roughness: 0.15, metalness: 1 }), 1.2);
  const lamp = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf0f4ff, emissiveIntensity: 1.0, roughness: 0.1 });
  const tail = new THREE.MeshStandardMaterial({ color: 0x5a0000, emissive: 0xff1e12, emissiveIntensity: 0.6, roughness: 0.2 });
  const add = (geo, m, x, y, z, parent = body) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o; };
  const both = (fn) => { fn(1); fn(-1); };
  const decal = (tex) => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 });

  // --- shell
  const Z = slicePositions(ZMIN, ZMAX, 86, [WS_BASE, ROOF_F, ROOF_B, HATCH_BASE, WS_BASE - 0.12, WS_BASE - 0.03, ROOF_F + 0.03, ROOF_B - 0.04,
    HATCH_BASE + 0.05, HATCH_BASE + 0.25, -0.62, -0.7, 1.7, -1.85], WHEEL_Z.map((wz) => [wz, 0.62]));
  const shell = new THREE.Mesh(loftGeometry(Z, section, classify, 6, M.paint, M.paint), [paint, stripe, paint, glass, trim, under]);
  shell.castShadow = shell.receiveShadow = true;
  body.add(shell);
  cockpitSkin(shell);                                                 // the inside of the body, for first person

  // --- interior: bucket seats, cage, wheel
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x1b1b1e, roughness: 0.8 });
  add(new THREE.BoxGeometry(1.4, 0.04, 1.8), seatMat, 0, -0.12, -0.3);
  add(new THREE.BoxGeometry(1.35, 0.16, 0.3), seatMat, 0, 0.2, 0.5);
  both((s) => {
    add(new THREE.BoxGeometry(0.42, 0.1, 0.46), seatMat, s * 0.32, -0.04, -0.28);
    add(new THREE.BoxGeometry(0.42, 0.52, 0.1), new THREE.MeshStandardMaterial({ color: L.stripe, roughness: 0.7 }), s * 0.32, 0.2, -0.53).rotation.x = -0.25;
  });
  const steer = steeringWheel(body, 0.32, 0.3, 0.3, -0.4, seatMat, 0.16);
  const eye = eyeAt(body, 0.32, 0.47, -0.3);
  const cage = env(new THREE.MeshStandardMaterial({ color: 0x2a2a2d, roughness: 0.4, metalness: 0.5 }), 0.5);
  const T = (a, b, r = 0.02) => { const o = linkMesh(r, cage); setLink(o, new THREE.Vector3(...a), new THREE.Vector3(...b)); body.add(o); };
  both((s) => { T([s * 0.56, -0.1, -0.75], [s * 0.54, 0.6, -0.75]); T([s * 0.54, 0.6, -0.75], [s * 0.54, 0.62, 0.0]); });
  T([-0.54, 0.6, -0.75], [0.54, 0.6, -0.75]);

  // --- aero: front lip + canards, side skirts, GT wing, diffuser
  add(new THREE.BoxGeometry(1.7, 0.03, 0.22), carbon, 0, floorY(ZMAX) - 0.02, ZMAX - 0.04);
  both((s) => {
    const cn = add(new THREE.BoxGeometry(0.16, 0.015, 0.12), carbon, s * 0.72, 0.02, ZMAX - 0.2); cn.rotation.z = s * 0.25;
    const zA = WHEEL_Z[0] - 0.42, zB = WHEEL_Z[1] + 0.42, zm = (zA + zB) / 2;
    add(new THREE.BoxGeometry(0.07, 0.08, zA - zB), carbon, s * (halfWidth(zm) + 0.005), floorY(zm) + 0.04, zm);
  });
  const wingY = belt(-1.95) + 0.36;
  const wing = add(new THREE.BoxGeometry(1.75, 0.035, 0.34), carbon, 0, wingY, -1.98); wing.rotation.x = 0.12;
  add(new THREE.BoxGeometry(1.78, 0.04, 0.05), stripe, 0, wingY + 0.035, -2.14);
  both((s) => {
    add(new THREE.BoxGeometry(0.02, 0.2, 0.42), stripe, s * 0.88, wingY + 0.02, -1.98);
    add(new THREE.BoxGeometry(0.04, 0.36, 0.1), carbon, s * 0.5, wingY - 0.18, -1.95);
  });
  for (let k = -2; k <= 2; k++) add(new THREE.BoxGeometry(0.02, 0.09, 0.3), carbon, k * 0.18, floorY(ZMIN) + 0.0, ZMIN + 0.15);

  // --- over-fender rivets
  const rivetGeo = new THREE.SphereGeometry(0.014, 6, 4);
  for (const wz of WHEEL_Z) {
    for (let k = 0; k <= 9; k++) {
      const a = Math.PI * (0.08 + 0.84 * (k / 9));
      const z = wz + Math.cos(a) * (ARCH_R + 0.07), y = WHEEL_CY + Math.sin(a) * (ARCH_R + 0.07);
      both((s) => add(rivetGeo, chrome, s * (halfWidth(z) + 0.005), y, z));
    }
  }

  // --- lights: slim headlights, round quad tail lights; exhaust; mirrors
  both((s) => {
    const hl = add(new THREE.BoxGeometry(0.34, 0.06, 0.05), lamp, s * 0.52, belt(ZMAX - 0.12) - 0.04, ZMAX - 0.1); hl.rotation.y = s * 0.28;
    add(new THREE.BoxGeometry(0.4, 0.1, 0.06), trim, s * 0.5, belt(ZMAX - 0.12) - 0.04, ZMAX - 0.12).rotation.y = s * 0.28;
    for (const x of [0.48, 0.68]) {
      const tl = add(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 18).rotateX(Math.PI / 2), tail, s * x, 0.24, ZMIN - 0.0);
      add(new THREE.TorusGeometry(0.072, 0.01, 6, 18), chrome, 0, 0, 0, tl).rotation.x = Math.PI / 2;
    }
    const mir = add(new THREE.SphereGeometry(1, 12, 8), paint, s * (halfWidth(0.55) + 0.08), belt(0.55) + 0.1, 0.55); mir.scale.set(0.08, 0.05, 0.1);
  });
  add(new THREE.BoxGeometry(0.72, 0.15, 0.05), trim, 0, floorY(ZMAX) + 0.1, ZMAX - 0.01);                   // grille
  add(new THREE.CylinderGeometry(0.075, 0.075, 0.22, 16).rotateX(Math.PI / 2), chrome, -0.5, floorY(ZMIN) + 0.05, ZMIN - 0.05);
  add(new THREE.PlaneGeometry(0.42, 0.1), new THREE.MeshStandardMaterial({ map: stripTexture('DRIFT'), roughness: 0.5 }), 0, 0.12, ZMIN - 0.012).rotation.y = Math.PI;

  // --- livery: door numbers, windscreen banner, bonnet vent
  both((s) => {
    const n = add(new THREE.PlaneGeometry(0.32, 0.32), decal(numberTexture(L.number, '#1fd3c4')), s * (section(-0.1)[4][0] + 0.005), section(-0.1)[4][1], -0.1);
    n.rotation.y = s * Math.PI / 2; n.castShadow = false;
  });
  {
    const zA = ROOF_F + 0.05, zB = ROOF_F + 0.2;
    const yA = section(zA)[9][1] + 0.004, yB = section(zB)[9][1] + 0.004;
    const ban = add(new THREE.PlaneGeometry(1.1, Math.hypot(zB - zA, yB - yA)), decal(stripTexture('DRIFT KING', '#1fd3c4', '#111111')), 0, (yA + yB) / 2, (zA + zB) / 2);
    ban.rotation.x = -Math.PI / 2 + Math.atan2(yA - yB, zB - zA); ban.castShadow = false;
  }
  const vent = add(new THREE.BoxGeometry(0.5, 0.02, 0.3), carbon, 0, belt(1.35) + 0.02, 1.35);
  vent.rotation.x = Math.atan2(belt(1.2) - belt(1.5), 0.3);

  // --- wheels: bronze deep-dish, wider at the back, cambered rears
  const wheels = makeWheels(root, { radius: spec.wheels.radius, width: 0.25, rimRadius: 0.245, spokes: 10, rimColor: L.rim, envMap, knobs: 60,
    rear: { width: 0.29 } });
  function update() {
    wheels[2].steer.rotation.z = 0.07;      // negative camber: tops lean in
    wheels[3].steer.rotation.z = -0.07;
    wheels[0].steer.rotation.z = 0.03;
    wheels[1].steer.rotation.z = -0.03;
  }
  update();
  return { root, body, wheels, update, cockpit: { eye, wheel: steer, hide: [] } };
}
