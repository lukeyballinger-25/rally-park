// 80s turbo rally monster — boxy wedge hatch with square box flares, a four-lamp light pod,
// louvred rear window, big wing, gold wheels and a two-tone retro livery. Built in code.
// Local axes: +z forward, +y up, +x left. Origin = physics body origin.
import * as THREE from 'three';
import { clamp01, sstep, lerp, loftGeometry, slicePositions, numberTexture, stripTexture, makeWheels, linkMesh, setLink, steeringWheel, cockpitSkin, eyeAt } from './parts.js';

const ZMIN = -1.95, ZMAX = 1.98;
const WS_BASE = 0.7, ROOF_F = 0.0, ROOF_B = -0.72, HATCH_BASE = -1.55;
const ROOF_Y = 0.78;
const WHEEL_Z = [1.25, -1.2], WHEEL_CY = -0.33, ARCH_R = 0.43;

function belt(z) {
  if (z > WS_BASE) return lerp(0.36, 0.23, (z - WS_BASE) / (ZMAX - WS_BASE));   // wedge bonnet
  if (z > -1.4) return lerp(0.42, 0.36, (z + 1.4) / (WS_BASE + 1.4));
  return 0.42;
}
function roofY(z) {
  if (z >= WS_BASE || z <= HATCH_BASE) return belt(z);
  if (z > ROOF_F) return lerp(belt(WS_BASE), ROOF_Y, (WS_BASE - z) / (WS_BASE - ROOF_F));  // flat 80s windscreen
  if (z > ROOF_B) return ROOF_Y;
  return lerp(ROOF_Y, belt(HATCH_BASE), (ROOF_B - z) / (ROOF_B - HATCH_BASE));             // straight fastback
}
function halfWidth(z) {
  let w = 0.82;
  for (const wz of WHEEL_Z) w += 0.1 * (1 - sstep(0.44, 0.62, Math.abs(z - wz)));       // square box flares
  if (z > ZMAX - 0.15) w -= 0.05 * ((z - (ZMAX - 0.15)) / 0.15);
  if (z < ZMIN + 0.1) w -= 0.03 * ((ZMIN + 0.1 - z) / 0.1);
  return w;
}
function floorY(z) { return -0.36 + 0.18 * sstep(1.6, ZMAX, z) + 0.16 * sstep(-1.6, ZMIN, z); }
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
  const wRoof = lerp(w - 0.07, 0.6, c ** 0.5);
  return [
    [0, fl], [0.48, fl], [0.48, arch], [w - 0.02, sill], [w, sill + 0.06],
    [w, b - 0.09], [w - 0.03, b],
    [wRoof, r - 0.025 * c + 0.006 * (1 - c)],
    [wRoof * 0.9 * c + (w - 0.2) * (1 - c), r + 0.008 + 0.006 * (1 - c)],
    [0, r + 0.012 + 0.008 * (1 - c)],
  ];
}

const M = { paint: 0, stripe: 1, accent: 2, glass: 3, trim: 4, under: 5 };
function classify(band, z) {
  const c = clamp01((roofY(z) - belt(z)) / 0.3);
  if (band <= 2) return M.under;
  if (band === 3) return M.trim;
  if (band === 4) return M.accent;                 // dark lower body
  if (band === 5) return M.stripe;                 // red shoulder stripe
  if (band === 6) {
    const glassZ = (z < WS_BASE - 0.12 && z > -0.36) || (z < -0.47 && z > HATCH_BASE + 0.18);
    return glassZ && c > 0.2 ? M.glass : M.paint;
  }
  if (band === 7) return M.paint;
  if (z < WS_BASE - 0.03 && z > ROOF_F + 0.03) return M.glass;              // windscreen
  if (z < ROOF_B - 0.05 && z > HATCH_BASE + 0.05) return M.glass;           // rear window (louvred)
  return M.paint;
}

export const RETRO_LIVERY = { paint: 0xf3eee0, stripe: 0xd62828, accent: 0x1d2f55, gold: 0xd6a63a, number: 7 };

export function buildRetroRally(spec, livery = RETRO_LIVERY, envMap = null) {
  const L = { ...RETRO_LIVERY, ...livery };
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const env = (m, k = 1) => { if (envMap) { m.envMap = envMap; m.envMapIntensity = k; } return m; };
  const paint = env(new THREE.MeshStandardMaterial({ color: L.paint, roughness: 0.34 }), 0.45);
  const stripe = env(new THREE.MeshStandardMaterial({ color: L.stripe, roughness: 0.32 }), 0.5);
  const accent = env(new THREE.MeshStandardMaterial({ color: L.accent, roughness: 0.32, metalness: 0.1 }), 0.6);
  const glass = env(new THREE.MeshStandardMaterial({ color: 0x0c131c, roughness: 0.04, metalness: 0.3, transparent: true, opacity: 0.62, depthWrite: false }), 1.6);
  const trim = env(new THREE.MeshStandardMaterial({ color: 0x161617, roughness: 0.6 }), 0.4);
  const under = new THREE.MeshStandardMaterial({ color: 0x0d0d0d, roughness: 0.9, side: THREE.DoubleSide });
  const lamp = env(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2cf, emissiveIntensity: 1.0, roughness: 0.1 }), 1.2);
  const yellowLamp = new THREE.MeshStandardMaterial({ color: 0xffe9a0, emissive: 0xffc84a, emissiveIntensity: 0.9, roughness: 0.1 });
  const tail = new THREE.MeshStandardMaterial({ color: 0x5a0000, emissive: 0xff1e12, emissiveIntensity: 0.55 });
  const chrome = env(new THREE.MeshStandardMaterial({ color: 0xcccccc, roughness: 0.2, metalness: 1 }), 1.2);

  const add = (geo, mat, x, y, z, parent = body) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const decal = (tex) => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 });

  // --- boxy shell with sharp creases
  const Z = slicePositions(ZMIN, ZMAX, 70, [WS_BASE, ROOF_F, ROOF_B, HATCH_BASE, WS_BASE - 0.12, WS_BASE - 0.03, ROOF_F + 0.03, -0.36, -0.47,
    HATCH_BASE + 0.18, HATCH_BASE + 0.05, ROOF_B - 0.05, ZMAX - 0.15, ZMIN + 0.1, -1.4], WHEEL_Z.map((wz) => [wz, ARCH_R + 0.2]));
  const shell = new THREE.Mesh(loftGeometry(Z, section, classify, 6, M.accent, M.accent, true), [paint, stripe, accent, glass, trim, under]);
  shell.castShadow = shell.receiveShadow = true;
  body.add(shell);
  cockpitSkin(shell);                                                 // the inside of the body, for first person

  // --- interior + roll cage
  const cabinMat = new THREE.MeshStandardMaterial({ color: 0x1c1c1f, roughness: 0.9 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x7a1b1b, roughness: 0.8 });
  const cageMat = env(new THREE.MeshStandardMaterial({ color: 0xd8d8d8, roughness: 0.4, metalness: 0.6 }), 0.6);
  add(box(1.4, 0.05, 1.8), cabinMat, 0, -0.05, -0.3);
  add(box(1.35, 0.18, 0.3), cabinMat, 0, 0.3, 0.52);
  for (const sx of [-0.32, 0.32]) {
    add(box(0.44, 0.12, 0.48), seatMat, sx, 0.05, -0.25);
    add(box(0.44, 0.55, 0.12), seatMat, sx, 0.33, -0.52).rotation.x = -0.18;
  }
  const steer = steeringWheel(body, 0.32, 0.37, 0.3, -0.4, cabinMat, 0.16);
  const eye = eyeAt(body, 0.32, 0.64, -0.3);
  const tube = (a, b, r = 0.022, mat = cageMat) => { const m = linkMesh(r, mat); setLink(m, new THREE.Vector3(...a), new THREE.Vector3(...b)); body.add(m); };
  for (const sx of [-1, 1]) {
    tube([sx * 0.56, -0.02, -0.72], [sx * 0.55, 0.7, -0.72]);
    tube([sx * 0.55, 0.7, -0.72], [sx * 0.55, 0.72, 0.0]);
    tube([sx * 0.55, 0.72, 0.0], [sx * 0.6, 0.3, 0.62]);
  }
  tube([-0.55, 0.7, -0.72], [0.55, 0.7, -0.72]);
  tube([-0.55, 0.7, -0.72], [0.56, -0.02, -0.72]);

  // --- front: square headlights, grille, bumper, four-lamp pod on the bonnet
  const noseY = (floorY(ZMAX) + belt(ZMAX)) / 2;
  for (const sx of [-1, 1]) add(box(0.3, 0.11, 0.04), lamp, sx * 0.52, noseY + 0.04, ZMAX + 0.005);
  add(box(0.6, 0.09, 0.04), trim, 0, noseY + 0.04, ZMAX + 0.004);
  add(box(1.7, 0.13, 0.16), trim, 0, floorY(ZMAX) + 0.04, ZMAX + 0.02);
  add(new THREE.TorusGeometry(0.045, 0.012, 6, 14), new THREE.MeshStandardMaterial({ color: 0xd8241a }), 0.4, floorY(ZMAX) - 0.02, ZMAX + 0.11).rotation.y = Math.PI / 2;
  const podZ = 1.72, podY = belt(podZ) + 0.12;
  add(box(1.3, 0.05, 0.08), trim, 0, podY - 0.1, podZ - 0.02);
  for (const sx of [-1, 1]) add(box(0.04, 0.12, 0.04), trim, sx * 0.62, podY - 0.06, podZ - 0.02);
  for (const x of [-0.48, -0.16, 0.16, 0.48]) {
    const can = add(new THREE.CylinderGeometry(0.1, 0.11, 0.1, 18).rotateX(Math.PI / 2), trim, x, podY, podZ);
    add(new THREE.CircleGeometry(0.088, 18), Math.abs(x) > 0.3 ? lamp : yellowLamp, 0, 0, 0.051, can);
  }

  // --- bonnet stripes (follow the wedge slope), roof number
  const hoodTilt = Math.atan2(belt(WS_BASE) - belt(ZMAX), ZMAX - WS_BASE);
  for (const [x, col] of [[0.12, L.stripe], [-0.12, L.stripe], [0, 0xf2c230]]) {
    const z0 = WS_BASE + 0.08, z1 = ZMAX - 0.12;
    const st = add(new THREE.PlaneGeometry(x === 0 ? 0.08 : 0.12, (z1 - z0) / Math.cos(hoodTilt)),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -2 }),
      x, belt((z0 + z1) / 2) + 0.024, (z0 + z1) / 2);
    st.rotation.x = -Math.PI / 2 + hoodTilt;
    st.castShadow = false;
  }
  const roofNum = add(new THREE.PlaneGeometry(0.42, 0.42), decal(numberTexture(L.number, '#d62828')), 0, ROOF_Y + 0.025, -0.36);
  roofNum.rotation.set(-Math.PI / 2, 0, Math.PI);   // reads the right way up from the front
  roofNum.castShadow = false;

  // --- doors: number roundels on the dark lower panel
  for (const sx of [-1, 1]) {
    const n = add(new THREE.PlaneGeometry(0.3, 0.3), decal(numberTexture(L.number, '#d62828')), sx * (halfWidth(0.05) + 0.004), 0.06, 0.05);
    n.rotation.y = sx * Math.PI / 2;
    n.castShadow = false;
    // side intakes ahead of the rear wheels
    add(box(0.04, 0.16, 0.32), trim, sx * (halfWidth(-0.72) + 0.005), 0.12, -0.72);
    // mirrors
    const mir = add(new THREE.BoxGeometry(0.1, 0.08, 0.13), accent, sx * (halfWidth(0.6) + 0.09), belt(0.6) + 0.1, 0.58);
    mir.rotation.y = sx * 0.15;
  }

  // --- rear: louvres over the back window, full-width tail lights, big wing, exhaust
  const nL = 7;
  for (let k = 0; k < nL; k++) {
    const t = (k + 0.5) / nL;
    const z = lerp(ROOF_B - 0.06, HATCH_BASE + 0.08, t);
    const lou = add(box(1.02, 0.015, 0.07), trim, 0, roofY(z) + 0.035, z);
    lou.rotation.x = -Math.atan2(ROOF_Y - belt(HATCH_BASE), ROOF_B - HATCH_BASE) * 0.4;
  }
  add(box(1.45, 0.11, 0.04), tail, 0, 0.3, ZMIN - 0.005);
  add(new THREE.PlaneGeometry(0.42, 0.1), new THREE.MeshStandardMaterial({ map: stripTexture('TURBO', '#1d2f55', '#f2c230'), roughness: 0.5 }), 0, 0.14, ZMIN - 0.025).rotation.y = Math.PI;
  add(box(1.75, 0.15, 0.14), trim, 0, floorY(ZMIN) + 0.06, ZMIN - 0.02);
  const wingY = belt(HATCH_BASE) + 0.3;
  const wing = add(box(1.62, 0.04, 0.42), stripe, 0, wingY, -1.72);
  wing.rotation.x = 0.1;
  for (const sx of [-1, 1]) {
    add(box(0.03, 0.22, 0.5), accent, sx * 0.82, wingY + 0.03, -1.72);
    const stalk = add(box(0.05, 0.3, 0.1), trim, sx * 0.46, wingY - 0.15, -1.66);
    stalk.rotation.x = -0.25;
  }
  add(new THREE.CylinderGeometry(0.06, 0.06, 0.18, 14).rotateX(Math.PI / 2), chrome, 0.48, floorY(ZMIN) + 0.02, ZMIN - 0.05);

  // roof scoop + mud flaps
  add(box(0.42, 0.08, 0.36), trim, 0, ROOF_Y + 0.05, -0.2);
  const flapMat = new THREE.MeshStandardMaterial({ color: L.stripe, roughness: 0.8, side: THREE.DoubleSide });
  for (const wz of WHEEL_Z) for (const sx of [-1, 1]) add(new THREE.PlaneGeometry(0.34, 0.3), flapMat, sx * 0.76, -0.47, wz - 0.46);

  // --- wheels: gold 8-spoke
  const wheels = makeWheels(root, { radius: spec.wheels.radius, width: 0.25, rimRadius: 0.23, spokes: 8, rimColor: L.gold, envMap });

  return { root, body, wheels, cockpit: { eye, wheel: steer, hide: [] } };
}
