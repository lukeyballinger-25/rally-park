// Trophy truck — long-travel desert race truck, modelled in code.
// Front half (bonnet + cab) is a lofted shell; the open bed, cage, spare tyres and the visible
// long-travel suspension (A-arms, trailing arms, coilovers) are built from parts and the
// suspension pieces follow the wheels every frame.
// Local axes: +z forward, +y up, +x left. Origin = physics body origin.
import * as THREE from 'three';
import { clamp01, sstep, lerp, loftGeometry, slicePositions, numberTexture, stripTexture, makeWheels, linkMesh, setLink, steeringWheel, cockpitSkin, eyeAt } from './parts.js';

const ZMIN = -0.95, ZMAX = 2.78, BED_END = -2.86;
const WS_BASE = 0.58, ROOF_F = -0.06, ROOF_B = -0.84, HATCH_BASE = -0.93;
const ROOF_Y = 1.36, WHEEL_CY = -0.6;
const FRONT_Z = 1.72, REAR_Z = -1.62, ARCH_R = 0.72;

function belt(z) {
  if (z > 2.25) return 0.62 - 0.3 * ((z - 2.25) / (ZMAX - 2.25)) ** 1.5;   // nose drops to the bumper
  if (z > WS_BASE) return 0.62;
  return 0.62 + 0.02 * (WS_BASE - z);
}
function roofY(z) {
  if (z >= WS_BASE || z <= HATCH_BASE) return belt(z);
  if (z > ROOF_F) { const t = (WS_BASE - z) / (WS_BASE - ROOF_F); return lerp(belt(WS_BASE), ROOF_Y, Math.sin(t * Math.PI / 2) ** 0.9); }
  if (z > ROOF_B) return ROOF_Y;
  const t = (ROOF_B - z) / (ROOF_B - HATCH_BASE);
  return lerp(ROOF_Y, belt(HATCH_BASE), t ** 0.6);
}
function halfWidth(z) {
  let w = 0.86;
  const d = Math.abs(z - FRONT_Z);
  if (d < 1.0) w += 0.27 * Math.cos(Math.min(1, d / 1.0) * Math.PI / 2) ** 1.4;   // big fibreglass front fenders
  if (z > 2.4) w -= 0.25 * ((z - 2.4) / (ZMAX - 2.4)) ** 2;
  return w;
}
function floorY(z) { return -0.2 + 0.28 * sstep(2.2, ZMAX, z); }
function archY(z) { const d = z - FRONT_Z; return Math.abs(d) < ARCH_R ? WHEEL_CY + Math.sqrt(ARCH_R * ARCH_R - d * d) : -Infinity; }

function section(z) {
  const fl = floorY(z), b = belt(z), r = roofY(z);
  const c = clamp01((r - b) / 0.6);
  const w = halfWidth(z);
  const arch = Math.max(fl, archY(z));
  const sill = Math.max(arch, fl + 0.08);
  const wRoof = lerp(w - 0.06, 0.74, c ** 0.5);
  return [
    [0, fl], [0.55, fl], [0.55, arch], [w - 0.03, sill],
    [w + 0.01, lerp(sill, b, 0.2)], [w, b - 0.09], [w - 0.02, b],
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
  if (band === 6) return z < WS_BASE - 0.1 && z > ROOF_B + 0.04 && c > 0.15 ? M.glass : M.paint;
  if (band === 7) return M.paint;
  if (z < WS_BASE - 0.03 && z > ROOF_F + 0.03) return M.glass;            // windscreen
  if (z <= ROOF_F && z >= ROOF_B) return M.stripe;                       // roof
  if (z > 1.0 && z < 2.2) return M.stripe;                               // bonnet stripe area
  return M.paint;
}

export const TRUCK_LIVERY = { paint: 0xff6a14, stripe: 0x18181a, accent: 0xf4f4f0, rim: 0x1c1c1c, number: 1 };

export function buildTrophyTruck(spec, livery = TRUCK_LIVERY, envMap = null) {
  const L = { ...TRUCK_LIVERY, ...livery };
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const env = (m, k = 1) => { if (envMap) { m.envMap = envMap; m.envMapIntensity = k; } return m; };
  const paint = env(new THREE.MeshStandardMaterial({ color: L.paint, roughness: 0.36, metalness: 0.0 }), 0.45);
  const stripe = env(new THREE.MeshStandardMaterial({ color: L.stripe, roughness: 0.35, metalness: 0.1 }), 0.6);
  const accent = env(new THREE.MeshStandardMaterial({ color: L.accent, roughness: 0.4 }), 0.5);
  const glass = env(new THREE.MeshStandardMaterial({ color: 0x0c131c, roughness: 0.04, metalness: 0.3, transparent: true, opacity: 0.6, depthWrite: false }), 1.6);
  const trim = env(new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.6 }), 0.4);
  const under = new THREE.MeshStandardMaterial({ color: 0x0d0d0d, roughness: 0.9, side: THREE.DoubleSide });
  const tubeMat = env(new THREE.MeshStandardMaterial({ color: 0x2a2a2c, roughness: 0.4, metalness: 0.6 }), 0.6);
  const silver = env(new THREE.MeshStandardMaterial({ color: 0xc8c8c8, roughness: 0.25, metalness: 0.9 }), 1.0);
  const springMat = new THREE.MeshStandardMaterial({ color: L.paint, roughness: 0.4, metalness: 0.3 });
  const lamp = env(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4d8, emissiveIntensity: 1.0, roughness: 0.1 }), 1.2);
  const tail = new THREE.MeshStandardMaterial({ color: 0x5a0000, emissive: 0xff2010, emissiveIntensity: 0.6 });

  const add = (geo, mat, x, y, z, parent = body) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const tube = (a, b, r = 0.028, mat = tubeMat, parent = body) => {
    const m = linkMesh(r, mat);
    setLink(m, new THREE.Vector3(...a), new THREE.Vector3(...b));
    parent.add(m);
    return m;
  };

  // --- bonnet + cab shell
  const Z = slicePositions(ZMIN, ZMAX, 80, [WS_BASE, ROOF_F, ROOF_B, HATCH_BASE, WS_BASE - 0.1, WS_BASE - 0.03, ROOF_F + 0.03, ROOF_B + 0.04, 1.0, 2.2, 2.25],
    [[FRONT_Z, ARCH_R]]);
  const shell = new THREE.Mesh(loftGeometry(Z, section, classify, 6, M.paint, M.paint), [paint, stripe, accent, glass, trim, under]);
  shell.castShadow = shell.receiveShadow = true;
  body.add(shell);
  cockpitSkin(shell);                                                 // the inside of the body, for first person
  add(new THREE.PlaneGeometry(1.25, 0.34), glass, 0, roofY(-0.7) - 0.3, ZMIN - 0.004).rotation.y = Math.PI; // rear cab window

  // --- open bed: floor, sides with big rear wheel openings, low tailgate
  add(box(1.9, 0.06, ZMIN - BED_END), trim, 0, 0.18, (ZMIN + BED_END) / 2);
  const bedShape = new THREE.Shape();
  const bottomY = -0.12, topY = 0.66;
  bedShape.moveTo(ZMIN + 0.02, bottomY);
  const dz0 = Math.sqrt(ARCH_R * ARCH_R - (bottomY - WHEEL_CY) ** 2);
  bedShape.lineTo(REAR_Z + dz0, bottomY);
  for (let k = 0; k <= 24; k++) {                          // arch over the rear wheel
    const a0 = Math.atan2(bottomY - WHEEL_CY, dz0), a1 = Math.PI - a0;
    const a = a0 + (a1 - a0) * (k / 24);
    bedShape.lineTo(REAR_Z + Math.cos(a) * ARCH_R, WHEEL_CY + Math.sin(a) * ARCH_R);
  }
  bedShape.lineTo(BED_END, 0.0);
  bedShape.lineTo(BED_END, topY - 0.08);
  bedShape.lineTo(BED_END + 0.12, topY);
  bedShape.lineTo(ZMIN + 0.02, topY);
  const bedGeo = new THREE.ExtrudeGeometry(bedShape, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2 });
  bedGeo.translate(0, 0, -0.03); bedGeo.rotateY(-Math.PI / 2);
  for (const sx of [-1, 1]) {
    const side = add(bedGeo, paint, sx * 1.04, 0, 0);
    side.receiveShadow = true;
    add(box(0.035, 0.09, (ZMIN - BED_END) - 0.15), L.stripe ? stripe : trim, sx * 1.075, topY - 0.11, (ZMIN + BED_END) / 2 - 0.05); // stripe along bed
  }
  add(box(2.1, 0.32, 0.06), trim, 0, 0.16, BED_END + 0.02);   // low tailgate

  // fender flares (black arcs) over all four wheels
  const flareGeo = new THREE.TorusGeometry(ARCH_R + 0.02, 0.045, 6, 26, Math.PI).rotateY(Math.PI / 2);
  for (const sx of [-1, 1]) {
    const f1 = add(flareGeo, trim, sx * (halfWidth(FRONT_Z) - 0.03), WHEEL_CY, FRONT_Z); f1.scale.set(1, 1, 1);
    add(flareGeo, trim, sx * 1.07, WHEEL_CY, REAR_Z);
  }

  // --- spare tyres standing in the bed, fuel cell
  const wheelOpts = { radius: spec.wheels.radius, width: 0.36, rimRadius: 0.27, spokes: 8, rimColor: L.rim, beadlock: true, knobs: 22, chunky: true, envMap };
  const wheels = makeWheels(root, wheelOpts);
  for (const sx of [-0.42, 0.42]) {                         // two spares standing side by side
    const spare = wheels.kit.build(sx > 0 ? 1 : -1);
    spare.position.set(sx, 0.21 + spec.wheels.radius, -1.3);
    spare.traverse((m) => { m.castShadow = true; });
    body.add(spare);
  }
  add(box(1.1, 0.4, 0.55), new THREE.MeshStandardMaterial({ color: 0xd9d9d9, roughness: 0.35, metalness: 0.7 }), 0, 0.41, -2.3);   // fuel cell

  // --- bed cage + rear shock towers
  for (const sx of [-1, 1]) {
    tube([sx * 0.72, ROOF_Y - 0.02, ROOF_B + 0.05], [sx * 0.86, 0.66, BED_END + 0.1], 0.03);      // roof → rear corners
    tube([sx * 0.72, ROOF_Y - 0.02, ROOF_B + 0.05], [sx * 0.8, 1.05, REAR_Z], 0.03);              // roof → shock tower
    tube([sx * 0.8, 1.05, REAR_Z], [sx * 0.95, 0.66, REAR_Z - 0.05], 0.03);                        // tower leg
    tube([sx * 0.8, 1.05, REAR_Z], [sx * 0.86, 0.66, BED_END + 0.1], 0.03);
  }
  tube([-0.8, 1.05, REAR_Z], [0.8, 1.05, REAR_Z], 0.03);
  tube([-0.86, 0.66, BED_END + 0.1], [0.86, 0.66, BED_END + 0.1], 0.03);
  // tail lights on the rear cage bar
  for (const sx of [-1, 1]) add(box(0.22, 0.08, 0.05), tail, sx * 0.55, 0.72, BED_END + 0.06);
  add(new THREE.PlaneGeometry(0.5, 0.11), new THREE.MeshStandardMaterial({ map: stripTexture('TROPHY'), roughness: 0.6 }), 0, 0.16, BED_END - 0.015).rotation.y = Math.PI;

  // --- front: tube bumper, skid plate, lights, grille, bonnet vents
  const fz = ZMAX + 0.06;
  tube([-0.75, 0.06, fz], [0.75, 0.06, fz], 0.04);
  tube([-0.75, 0.06, fz], [-0.5, -0.16, fz - 0.25], 0.035);
  tube([0.75, 0.06, fz], [0.5, -0.16, fz - 0.25], 0.035);
  tube([-0.45, 0.06, fz], [-0.4, 0.32, fz - 0.12], 0.03);
  tube([0.45, 0.06, fz], [0.4, 0.32, fz - 0.12], 0.03);
  const skid = add(box(1.1, 0.03, 0.7), silver, 0, -0.17, ZMAX - 0.25);
  skid.rotation.x = -0.35;
  add(box(0.9, 0.16, 0.05), trim, 0, 0.3, ZMAX - 0.02);
  for (const sx of [-1, 1]) {
    const pod = add(new THREE.CylinderGeometry(0.12, 0.13, 0.12, 18).rotateX(Math.PI / 2), trim, sx * 0.24, 0.2, fz + 0.02);
    add(new THREE.CircleGeometry(0.105, 18), lamp, 0, 0, 0.062, pod);
  }
  for (const sx of [-1, 1]) add(box(0.22, 0.03, 0.4), trim, sx * 0.4, belt(1.9) + 0.02, 1.9);    // bonnet vents
  // roof light bar
  const bar = add(box(1.45, 0.12, 0.14), trim, 0, ROOF_Y + 0.12, ROOF_F + 0.02);
  for (let k = -3; k <= 3; k++) add(new THREE.PlaneGeometry(0.17, 0.08), lamp, k * 0.2, 0, 0.071, bar);
  for (const sx of [-1, 1]) tube([sx * 0.6, ROOF_Y + 0.02, ROOF_F - 0.02], [sx * 0.6, ROOF_Y + 0.1, ROOF_F + 0.02], 0.02, trim);

  // side exhaust dumps behind the cab, mirrors, door numbers
  for (const sx of [-1, 1]) {
    const ex = add(new THREE.CylinderGeometry(0.065, 0.065, 0.32, 14), silver, sx * 0.95, -0.12, ZMIN - 0.08);
    ex.rotation.z = sx * 1.2;
    const mir = add(new THREE.SphereGeometry(1, 12, 8), stripe, sx * (halfWidth(0.45) + 0.12), belt(0.45) + 0.14, 0.45);
    mir.scale.set(0.1, 0.07, 0.12);
    add(box(0.14, 0.025, 0.04), trim, sx * (halfWidth(0.45) + 0.04), belt(0.45) + 0.1, 0.47);
    const num = add(new THREE.PlaneGeometry(0.46, 0.46), new THREE.MeshStandardMaterial({
      map: numberTexture(L.number, '#111111', '#111111'), roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 }),
      sx * (section(-0.35)[5][0] + 0.012), 0.3, -0.35);
    num.rotation.y = sx * Math.PI / 2;
    num.castShadow = false;
  }
  {   // windscreen banner
    const zA = ROOF_F + 0.05, zB = ROOF_F + 0.22;
    const yA = section(zA)[9][1] + 0.004, yB = section(zB)[9][1] + 0.004;
    const ban = add(new THREE.PlaneGeometry(1.3, Math.hypot(zB - zA, yB - yA)), new THREE.MeshStandardMaterial({ map: stripTexture('RALLY PARK'), roughness: 0.3, polygonOffset: true, polygonOffsetFactor: -2 }), 0, (yA + yB) / 2, (zA + zB) / 2);
    ban.rotation.x = -Math.PI / 2 + Math.atan2(yA - yB, zB - zA);
    ban.castShadow = false;
  }

  // --- interior: seats + cage
  const cabinMat = new THREE.MeshStandardMaterial({ color: 0x1c1c1f, roughness: 0.9 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.8 });
  add(box(1.5, 0.05, 1.4), cabinMat, 0, 0.12, -0.25);
  add(box(1.5, 0.22, 0.35), cabinMat, 0, 0.62, 0.38);
  for (const sx of [-0.36, 0.36]) {
    add(box(0.48, 0.12, 0.5), seatMat, sx, 0.24, -0.35);
    add(box(0.48, 0.65, 0.12), seatMat, sx, 0.58, -0.63).rotation.x = -0.15;
  }
  const steer = steeringWheel(body, 0.36, 0.84, 0.16, -0.5, cabinMat);
  const eye = eyeAt(body, 0.36, 1.1, -0.4);
  for (const sx of [-1, 1]) {
    tube([sx * 0.66, 0.15, -0.8], [sx * 0.66, ROOF_Y - 0.06, -0.8]);
    tube([sx * 0.66, ROOF_Y - 0.06, -0.8], [sx * 0.66, ROOF_Y - 0.06, -0.05]);
    tube([sx * 0.66, ROOF_Y - 0.06, -0.05], [sx * 0.75, 0.64, WS_BASE - 0.02]);
  }
  tube([-0.66, ROOF_Y - 0.06, -0.8], [0.66, ROOF_Y - 0.06, -0.8]);

  // --- long-travel suspension (in root so it stays with the wheels, not the leaning body)
  const armMat = new THREE.MeshStandardMaterial({ color: 0x2b2b2e, roughness: 0.45, metalness: 0.5 });
  const shockBody = env(new THREE.MeshStandardMaterial({ color: 0xd4d4d4, roughness: 0.25, metalness: 0.9 }), 0.8);
  const susp = [];
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  wheels.forEach((w, i) => {
    const sx = w.side, front = i < 2;
    const parts = {};
    if (front) {
      parts.upper = linkMesh(0.03, armMat, true); parts.lower = linkMesh(0.035, armMat, true);
      parts.upperB = linkMesh(0.025, armMat, true); parts.lowerB = linkMesh(0.03, armMat, true);
      parts.mounts = { up: V(sx * 0.34, 0.02, FRONT_Z + 0.12), upB: V(sx * 0.34, 0.02, FRONT_Z - 0.18), lo: V(sx * 0.3, -0.3, FRONT_Z + 0.15), loB: V(sx * 0.3, -0.3, FRONT_Z - 0.2) };
      parts.shocks = [{ top: V(sx * 0.62, 0.5, FRONT_Z - 0.05) }, { top: V(sx * 0.62, 0.5, FRONT_Z + 0.12) }];
    } else {
      parts.trail = linkMesh(0.045, armMat, true); parts.trail2 = linkMesh(0.035, armMat, true);
      parts.mounts = { tr: V(sx * 0.5, -0.12, -0.35), tr2: V(sx * 0.62, -0.05, -0.6) };
      parts.shocks = [{ top: V(sx * 0.82, 1.02, REAR_Z + 0.12) }, { top: V(sx * 0.82, 1.02, REAR_Z - 0.12) }, { top: V(sx * 0.78, 0.95, REAR_Z) }];
    }
    for (const sh of parts.shocks) {
      sh.body = linkMesh(0.045, shockBody); sh.shaft = linkMesh(0.018, silver); sh.spring = linkMesh(0.06, springMat);
      root.add(sh.body, sh.shaft, sh.spring);
    }
    for (const k of ['upper', 'lower', 'upperB', 'lowerB', 'trail', 'trail2']) if (parts[k]) root.add(parts[k]);
    susp.push(parts);
  });

  const hub = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), mid = new THREE.Vector3();
  function update() {
    wheels.forEach((w, i) => {
      const p = susp[i], sx = w.side;
      hub.copy(w.steer.position);
      const inner = hub.clone(); inner.x -= sx * 0.22;            // knuckle on the inside of the wheel
      if (i < 2) {
        setLink(p.upper, p.mounts.up, a.copy(inner).add(V(0, 0.16, 0)));
        setLink(p.upperB, p.mounts.upB, a);
        setLink(p.lower, p.mounts.lo, b.copy(inner).add(V(0, -0.14, 0)));
        setLink(p.lowerB, p.mounts.loB, b);
        p.shocks.forEach((sh, k) => {
          mid.copy(p.mounts.lo).lerp(b, 0.72); mid.z += k ? 0.1 : -0.06;
          updateShock(sh, sh.top, mid);
        });
      } else {
        setLink(p.trail, p.mounts.tr, a.copy(inner).add(V(0, -0.06, 0.05)));
        setLink(p.trail2, p.mounts.tr2, a.copy(inner).add(V(0, 0.1, 0.05)));
        p.shocks.forEach((sh, k) => {
          mid.copy(p.mounts.tr).lerp(inner, 0.82 + k * 0.06); mid.z += (k - 1) * 0.12;
          updateShock(sh, sh.top, mid);
        });
      }
    });
  }
  const s1 = new THREE.Vector3();
  function updateShock(sh, top, bottom) {
    s1.copy(top).lerp(bottom, 0.55);
    setLink(sh.body, top, s1);
    setLink(sh.shaft, s1, bottom);
    setLink(sh.spring, top.clone().lerp(bottom, 0.08), top.clone().lerp(bottom, 0.5));
  }

  return { root, body, wheels, update, cockpit: { eye, wheel: steer, hide: [] } };
}
