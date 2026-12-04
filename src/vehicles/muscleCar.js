// Muscle car — late-60s style fastback: long bonnet with a scoop, short deck, "coke bottle" rear
// haunches, chrome bumpers, quad headlights, twin racing stripes and chrome 5-spoke wheels.
// Local axes: +z forward, +y up, +x left. Origin = physics body origin.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clamp01, sstep, lerp, loftGeometry, slicePositions, numberTexture, stripTexture, makeWheels, linkMesh, setLink, steeringWheel, cockpitSkin, eyeAt } from './parts.js';

const ZMIN = -2.3, ZMAX = 2.36;
const WS_BASE = 0.52, ROOF_F = -0.18, ROOF_B = -0.95, HATCH_BASE = -1.82;
const ROOF_Y = 0.76;
const WHEEL_Z = [1.45, -1.35], WHEEL_CY = -0.31, ARCH_R = 0.41;

function belt(z) {
  if (z > WS_BASE) return 0.41 - 0.05 * sstep(2.0, ZMAX, z);                     // long flat bonnet
  if (z > HATCH_BASE) return lerp(0.47, 0.42, (z - HATCH_BASE) / (WS_BASE - HATCH_BASE));
  return 0.47 + 0.03 * sstep(HATCH_BASE, ZMIN + 0.1, z);                         // ducktail
}
function roofY(z) {
  if (z >= WS_BASE || z <= HATCH_BASE) return belt(z);
  if (z > ROOF_F) { const t = (WS_BASE - z) / (WS_BASE - ROOF_F); return lerp(belt(WS_BASE), ROOF_Y, Math.sin(t * Math.PI / 2) ** 0.85); }
  if (z > ROOF_B) return ROOF_Y;
  const t = (ROOF_B - z) / (ROOF_B - HATCH_BASE);
  return lerp(ROOF_Y, belt(HATCH_BASE), t ** 1.15);                                // straight fastback
}
function halfWidth(z) {
  let w = 0.88;
  w += 0.05 * (1 - sstep(0.3, 0.85, Math.abs(z - WHEEL_Z[1])));                  // coke-bottle rear haunches
  w += 0.02 * (1 - sstep(0.3, 0.7, Math.abs(z - WHEEL_Z[0])));
  if (z > 2.15) w -= 0.07 * ((z - 2.15) / (ZMAX - 2.15)) ** 2;                   // blunt nose
  if (z < -2.1) w -= 0.04 * ((-2.1 - z) / (-2.1 - ZMIN)) ** 2;
  return w;
}
function floorY(z) { return -0.29 + 0.1 * sstep(2.05, ZMAX, z) + 0.1 * sstep(-2.0, ZMIN, z); }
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
  const wRoof = lerp(w - 0.05, 0.62, c ** 0.5);
  return [
    [0, fl], [0.5, fl], [0.5, arch], [w - 0.03, sill], [w + 0.012, lerp(sill, b, 0.45)],
    [w, b - 0.07], [w - 0.02, b],
    [wRoof, r - 0.035 * c + 0.006 * (1 - c)],
    [wRoof * 0.82 * c + w * 0.72 * (1 - c), r + 0.006 + 0.012 * (1 - c)],
    [0, r + 0.01 + 0.018 * (1 - c)],
  ];
}
const M = { paint: 0, stripe: 1, accent: 2, glass: 3, trim: 4, under: 5 };
function classify(band, z) {
  const c = clamp01((roofY(z) - belt(z)) / 0.3);
  if (band <= 2) return M.under;
  if (band <= 4) return M.paint;
  if (band === 5) return M.paint;
  if (band === 6) return z < WS_BASE - 0.12 && z > -1.25 && c > 0.25 ? M.glass : M.paint;
  if (band === 7) return M.paint;
  if (z < WS_BASE - 0.03 && z > ROOF_F + 0.03) return M.glass;
  if (z < ROOF_B - 0.05 && z > HATCH_BASE + 0.12) return M.glass;
  return M.paint;
}

export const MUSCLE_LIVERY = { paint: 0x1d3fa3, stripe: 0xf4f4f0, rim: 0xe4e4e4, number: 42 };

export function buildMuscleCar(spec, livery = MUSCLE_LIVERY, envMap = null) {
  const L = { ...MUSCLE_LIVERY, ...livery };
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const env = (m, k = 1) => { if (envMap) { m.envMap = envMap; m.envMapIntensity = k; } return m; };
  const paint = env(new THREE.MeshStandardMaterial({ color: L.paint, roughness: 0.18, metalness: 0.35 }), 1.0);
  const stripeMat = env(new THREE.MeshStandardMaterial({ color: L.stripe, roughness: 0.25, polygonOffset: true, polygonOffsetFactor: -2 }), 0.6);
  const glass = env(new THREE.MeshStandardMaterial({ color: 0x0c131c, roughness: 0.04, metalness: 0.3, transparent: true, opacity: 0.6, depthWrite: false }), 1.6);
  const trim = env(new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.5 }), 0.4);
  const under = new THREE.MeshStandardMaterial({ color: 0x0d0d0d, roughness: 0.9, side: THREE.DoubleSide });
  const chrome = env(new THREE.MeshStandardMaterial({ color: 0xe6e6e6, roughness: 0.1, metalness: 1 }), 1.4);
  const lamp = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff1cf, emissiveIntensity: 0.9, roughness: 0.1 });
  const tail = new THREE.MeshStandardMaterial({ color: 0x5a0000, emissive: 0xff1e12, emissiveIntensity: 0.6, roughness: 0.2 });
  const add = (geo, m, x, y, z, parent = body) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o; };
  const both = (fn) => { fn(1); fn(-1); };

  // --- shell
  const Z = slicePositions(ZMIN, ZMAX, 90, [WS_BASE, ROOF_F, ROOF_B, HATCH_BASE, WS_BASE - 0.12, WS_BASE - 0.03, ROOF_F + 0.03, ROOF_B - 0.05,
    HATCH_BASE + 0.12, -1.25, 2.0, 2.15, -2.0, -2.1], WHEEL_Z.map((wz) => [wz, ARCH_R + 0.2]));
  const shell = new THREE.Mesh(loftGeometry(Z, section, classify, 6, M.paint, M.paint), [paint, stripeMat, paint, glass, trim, under]);
  shell.castShadow = shell.receiveShadow = true;
  body.add(shell);
  cockpitSkin(shell);                                                 // the inside of the body, for first person

  // --- twin racing stripes (follow the top line)
  const ribbon = (x, z0, z1) => {
    const pts = [], n = Math.max(2, Math.round((z1 - z0) / 0.05));
    for (let i = 0; i <= n; i++) { const z = z1 - (z1 - z0) * (i / n); pts.push([z, section(z)[9][1] + 0.003]); }
    const pos = [], idx = [];
    pts.forEach(([z, y], i) => { pos.push(x - 0.09, y, z, x + 0.09, y, z); if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i); });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    const st = new THREE.Mesh(g, stripeMat);
    st.receiveShadow = true;
    body.add(st);
  };
  for (const x of [0.15, -0.15]) {                                   // bonnet, roof and boot — not over the glass
    ribbon(x, WS_BASE + 0.02, ZMAX - 0.04);
    ribbon(x, ROOF_B - 0.02, ROOF_F + 0.01);
    ribbon(x, ZMIN + 0.05, HATCH_BASE + 0.1);
  }

  // --- front: chrome bumper, black grille with quad headlights, hood scoop
  add(new RoundedBoxGeometry(1.86, 0.1, 0.12, 2, 0.04), chrome, 0, floorY(ZMAX) + 0.08, ZMAX + 0.02);
  add(new THREE.BoxGeometry(1.5, 0.2, 0.05), trim, 0, 0.21, ZMAX - 0.03);
  add(new THREE.BoxGeometry(1.54, 0.025, 0.06), chrome, 0, 0.32, ZMAX - 0.03);
  add(new THREE.BoxGeometry(1.54, 0.025, 0.06), chrome, 0, 0.1, ZMAX - 0.03);
  both((s) => {
    for (const x of [0.5, 0.66]) {
      const h = add(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 18).rotateX(Math.PI / 2), lamp, s * x, 0.21, ZMAX - 0.0);
      add(new THREE.TorusGeometry(0.072, 0.012, 6, 18), chrome, 0, 0, 0.0, h).rotation.x = Math.PI / 2;
    }
  });
  const sc = add(new RoundedBoxGeometry(0.62, 0.12, 0.8, 2, 0.04), paint, 0, belt(1.3) + 0.06, 1.3);
  add(new THREE.BoxGeometry(0.46, 0.07, 0.03), trim, 0, belt(1.3) + 0.07, 1.71);
  sc.castShadow = true;

  // --- rear: chrome bumper, full-width tail panel, ducktail lip, dual exhausts
  add(new RoundedBoxGeometry(1.86, 0.1, 0.12, 2, 0.04), chrome, 0, floorY(ZMIN) + 0.08, ZMIN - 0.02);
  add(new THREE.BoxGeometry(1.5, 0.15, 0.04), trim, 0, 0.3, ZMIN + 0.0);
  both((s) => add(new THREE.BoxGeometry(0.55, 0.1, 0.03), tail, s * 0.42, 0.3, ZMIN - 0.015));
  add(new THREE.BoxGeometry(1.5, 0.03, 0.12), paint, 0, belt(ZMIN + 0.05) + 0.025, ZMIN + 0.05).rotation.x = -0.25;
  both((s) => add(new THREE.CylinderGeometry(0.05, 0.05, 0.18, 14).rotateX(Math.PI / 2), chrome, s * 0.4, floorY(ZMIN) - 0.02, ZMIN - 0.06));
  add(new THREE.PlaneGeometry(0.4, 0.1), new THREE.MeshStandardMaterial({ map: stripTexture('V8'), roughness: 0.5 }), 0, 0.12, ZMIN - 0.004).rotation.y = Math.PI;

  // --- chrome trim, mirrors, door numbers
  both((s) => {
    const zA = WHEEL_Z[0] - 0.45, zB = WHEEL_Z[1] + 0.45, zm = (zA + zB) / 2;
    add(new THREE.BoxGeometry(0.02, 0.025, zA - zB), chrome, s * (halfWidth(zm) - 0.005), floorY(zm) + 0.09, zm);
    const mir = add(new THREE.SphereGeometry(1, 12, 8), chrome, s * (halfWidth(0.4) + 0.06), belt(0.4) + 0.08, 0.4); mir.scale.set(0.06, 0.045, 0.08);
    const n = add(new THREE.PlaneGeometry(0.34, 0.34), new THREE.MeshStandardMaterial({ map: numberTexture(L.number, '#1d3fa3'), roughness: 0.4, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 }),
      s * (section(-0.25)[4][0] + 0.004), section(-0.25)[4][1], -0.25);
    n.rotation.y = s * Math.PI / 2; n.castShadow = false;
  });

  // --- interior
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1c, roughness: 0.7 });
  add(new THREE.BoxGeometry(1.45, 0.04, 1.8), seatMat, 0, -0.12, -0.45);
  add(new THREE.BoxGeometry(1.4, 0.16, 0.3), seatMat, 0, 0.28, 0.32);
  both((s) => { add(new THREE.BoxGeometry(0.5, 0.1, 0.5), seatMat, s * 0.33, -0.04, -0.4); add(new THREE.BoxGeometry(0.5, 0.5, 0.1), seatMat, s * 0.33, 0.2, -0.68).rotation.x = -0.25; });
  const steer = steeringWheel(body, 0.33, 0.31, 0.12, -0.45, chrome, 0.16);
  const eye = eyeAt(body, 0.33, 0.58, -0.44);

  // --- wheels: chrome 5-spoke, chunky rears
  const wheels = makeWheels(root, { radius: spec.wheels.radius, width: 0.25, rimRadius: 0.23, spokes: 5, rimColor: L.rim, envMap, knobs: 50, rear: { width: 0.31 } });
  return { root, body, wheels, cockpit: { eye, wheel: steer, hide: [] } };
}
