// Sport quad bike with an animated rider. Built in code.
// Local axes: +z forward, +y up, +x left. Origin = physics body origin (axle height).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clamp01, sstep, lerp, loftGeometry, slicePositions, numberTexture, makeWheels, linkMesh, setLink } from './parts.js';
import { makeRider } from './rider.js';

const ZMIN = -0.92, ZMAX = 1.0;
const FRONT_Z = 0.62, REAR_Z = -0.58, WHEEL_CY = -0.27, ARCH_R = 0.34;

function belt(z) {                                   // top line of the plastics / tank
  const front = 0.2 + 0.05 * sstep(0.62, 0.3, z) - 0.2 * sstep(0.75, ZMAX, z);
  const tank = 0.36;
  const rear = 0.24 - 0.04 * sstep(-0.6, ZMIN, z);
  if (z > 0.3) return front;
  if (z > 0.1) return lerp(front, tank, sstep(0.3, 0.12, z));
  if (z > -0.3) return tank;
  return lerp(tank, rear, sstep(-0.3, -0.45, z));
}
function halfWidth(z) {
  const fender = 0.64;
  const mid = 0.27;
  if (z > 0.05) return lerp(mid, fender, sstep(0.05, 0.35, z)) - 0.22 * sstep(0.85, ZMAX, z);
  if (z < -0.25) return lerp(mid, fender, sstep(-0.25, -0.45, z)) - 0.06 * sstep(-0.8, ZMIN, z);
  return mid;
}
function floorY(z) { return -0.1 + 0.08 * sstep(0.7, ZMAX, z); }
function archY(z) {
  let y = -Infinity;
  for (const wz of [FRONT_Z, REAR_Z]) { const d = z - wz; if (Math.abs(d) < ARCH_R) y = Math.max(y, WHEEL_CY + Math.sqrt(ARCH_R * ARCH_R - d * d)); }
  return y;
}
function section(z) {
  const fl = floorY(z), b = belt(z), w = halfWidth(z);
  const arch = Math.max(fl, archY(z));
  const inner = Math.min(0.3, w - 0.04);
  const sill = Math.max(arch, fl + 0.05);
  return [
    [0, fl], [inner, fl], [inner, arch], [w - 0.03, sill], [w, sill + 0.03],
    [w, b - 0.05], [w - 0.03, b], [w * 0.7, b + 0.025], [w * 0.35, b + 0.035], [0, b + 0.038],
  ];
}
const M = { plastic: 0, dark: 1, under: 2 };
const classify = (band) => (band <= 2 ? M.under : band === 3 ? M.dark : M.plastic);

export const QUAD_LIVERY = { plastic: 0xe2231a, frame: 0x1c1c1e, rim: 0xc9c9c9, number: 99,
  rider: { jersey: 0x1f6fe0, jersey2: 0xffffff, helmetStripe: 0xe2231a } };

export function buildQuad(spec, livery = QUAD_LIVERY, envMap = null) {
  const L = { ...QUAD_LIVERY, ...livery };
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const env = (m, k = 1) => { if (envMap) { m.envMap = envMap; m.envMapIntensity = k; } return m; };
  const plastic = env(new THREE.MeshStandardMaterial({ color: L.plastic, roughness: 0.3 }), 0.5);
  const dark = new THREE.MeshStandardMaterial({ color: 0x151517, roughness: 0.6 });
  const under = new THREE.MeshStandardMaterial({ color: 0x0d0d0d, roughness: 0.9, side: THREE.DoubleSide });
  const frame = env(new THREE.MeshStandardMaterial({ color: L.frame, roughness: 0.4, metalness: 0.5 }), 0.5);
  const silver = env(new THREE.MeshStandardMaterial({ color: 0xcfcfcf, roughness: 0.25, metalness: 0.9 }), 1.0);
  const engineMat = new THREE.MeshStandardMaterial({ color: 0x55585c, roughness: 0.5, metalness: 0.6 });
  const lamp = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2cf, emissiveIntensity: 1.0 });
  const tail = new THREE.MeshStandardMaterial({ color: 0x5a0000, emissive: 0xff1e12, emissiveIntensity: 0.6 });

  const add = (geo, m, x, y, z, parent = body) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o; };
  const tube = (a, b, r = 0.022, m = frame, parent = body) => { const o = linkMesh(r, m); setLink(o, new THREE.Vector3(...a), new THREE.Vector3(...b)); parent.add(o); return o; };

  // --- plastics (front + rear fenders, tank) as one smooth shell
  const Z = slicePositions(ZMIN, ZMAX, 60, [0.05, 0.3, -0.25, -0.45], [[FRONT_Z, ARCH_R + 0.15], [REAR_Z, ARCH_R + 0.15]]);
  const shell = new THREE.Mesh(loftGeometry(Z, section, classify, 3, M.plastic, M.plastic), [plastic, dark, under]);
  shell.castShadow = shell.receiveShadow = true;
  body.add(shell);

  // --- seat, engine, footrests, nerf bars
  add(new RoundedBoxGeometry(0.4, 0.12, 0.72, 3, 0.05), dark, 0, belt(-0.2) + 0.06, -0.27);
  add(new RoundedBoxGeometry(0.42, 0.3, 0.42, 2, 0.05), engineMat, 0, 0.02, -0.08);
  add(new THREE.CylinderGeometry(0.11, 0.11, 0.46, 16).rotateZ(Math.PI / 2), engineMat, 0, 0.0, -0.08);
  for (const sx of [-1, 1]) {
    add(new THREE.BoxGeometry(0.2, 0.025, 0.42), dark, sx * 0.38, -0.08, -0.05);          // footwells
    tube([sx * 0.58, -0.12, 0.3], [sx * 0.6, -0.12, -0.32], 0.022);                         // nerf bars
    tube([sx * 0.58, -0.12, 0.3], [sx * 0.42, -0.08, 0.36], 0.02);
    tube([sx * 0.6, -0.12, -0.32], [sx * 0.42, -0.08, -0.36], 0.02);
  }
  // exhaust: header from the engine, along the right, to a silencer at the back
  tube([-0.12, 0.1, 0.05], [-0.26, 0.18, -0.35], 0.03, silver);
  add(new THREE.CylinderGeometry(0.065, 0.06, 0.38, 14).rotateX(Math.PI / 2), silver, -0.28, 0.2, -0.6);
  add(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 10).rotateX(Math.PI / 2), dark, -0.28, 0.2, -0.82);

  // --- racks / bumpers, lights, number plate
  tube([-0.34, 0.06, ZMAX + 0.04], [0.34, 0.06, ZMAX + 0.04], 0.028);
  for (const sx of [-1, 1]) tube([sx * 0.34, 0.06, ZMAX + 0.04], [sx * 0.28, -0.08, ZMAX - 0.15], 0.025);
  tube([-0.36, 0.3, ZMIN - 0.02], [0.36, 0.3, ZMIN - 0.02], 0.024);
  for (const sx of [-1, 1]) tube([sx * 0.36, 0.3, ZMIN - 0.02], [sx * 0.3, 0.26, ZMIN + 0.25], 0.022);
  for (const sx of [-1, 1]) {
    const hl = add(new THREE.SphereGeometry(1, 14, 10), lamp, sx * 0.18, belt(0.9) - 0.02, 0.9);
    hl.scale.set(0.08, 0.05, 0.05);
  }
  add(new THREE.BoxGeometry(0.22, 0.05, 0.03), tail, 0, 0.22, ZMIN - 0.005);
  const plate = add(new THREE.PlaneGeometry(0.3, 0.24), new THREE.MeshStandardMaterial({ map: numberTexture(L.number, '#111111'), roughness: 0.5 }), 0, belt(0.75) + 0.1, 0.75);
  plate.rotation.x = -0.5;
  plate.castShadow = false;
  // side number plates on the rear fenders
  for (const sx of [-1, 1]) {
    const sp = add(new THREE.PlaneGeometry(0.22, 0.2), new THREE.MeshStandardMaterial({ map: numberTexture(L.number, '#111111'), roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }), sx * (halfWidth(-0.72) + 0.004), 0.12, -0.72);
    sp.rotation.y = sx * Math.PI / 2;
    sp.castShadow = false;
  }

  // --- handlebars (turn with the steering)
  const STEER_PIVOT = new THREE.Vector3(0, 0.62, 0.3);
  tube([0, 0.3, 0.38], [STEER_PIVOT.x, STEER_PIVOT.y, STEER_PIVOT.z], 0.03, frame);
  const bars = new THREE.Group();
  bars.position.copy(STEER_PIVOT);
  body.add(bars);
  tube([-0.38, 0.06, -0.04], [0.38, 0.06, -0.04], 0.016, silver, bars);
  tube([-0.12, 0.0, 0.0], [-0.2, 0.06, -0.04], 0.016, silver, bars);
  tube([0.12, 0.0, 0.0], [0.2, 0.06, -0.04], 0.016, silver, bars);
  add(new RoundedBoxGeometry(0.22, 0.05, 0.06, 2, 0.02), dark, 0, 0.07, -0.04, bars);   // bar pad
  for (const sx of [-1, 1]) add(new THREE.CylinderGeometry(0.022, 0.022, 0.12, 10).rotateZ(Math.PI / 2), dark, sx * 0.36, 0.06, -0.04, bars);
  const gripL = new THREE.Object3D(), gripR = new THREE.Object3D();
  gripL.position.set(0.37, 0.06, -0.04); gripR.position.set(-0.37, 0.06, -0.04);
  bars.add(gripL, gripR);

  // --- wheels + suspension (A-arms at the front, swingarm + solid axle at the back)
  const wheels = makeWheels(root, { radius: spec.wheels.radius, width: 0.22, rimRadius: 0.16, spokes: 6, rimColor: L.rim, knobs: 18, chunky: true, envMap });
  const armMat = frame;
  const fr = [0, 1].map((i) => ({ lower: linkMesh(0.022, armMat, true), upper: linkMesh(0.018, armMat, true), shock: linkMesh(0.03, silver), spring: linkMesh(0.045, plastic) }));
  fr.forEach((p) => root.add(p.lower, p.upper, p.shock, p.spring));
  const swing = linkMesh(0.04, armMat, true), axle = linkMesh(0.03, armMat), rShock = linkMesh(0.035, silver), rSpring = linkMesh(0.055, plastic);
  root.add(swing, axle, rShock, rSpring);

  // --- rider
  const rider = makeRider(L.rider);
  body.add(rider.group);
  const pose = { seat: new THREE.Vector3(0, belt(-0.2) + 0.2, -0.32), grips: [new THREE.Vector3(), new THREE.Vector3()],
    pegs: [new THREE.Vector3(0.37, -0.04, -0.06), new THREE.Vector3(-0.37, -0.04, -0.06)], lean: 0, stand: 0, tilt: 0.3 };
  const st = { lean: 0, stand: 0, tilt: 0.3, steer: 0 };

  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const a = V(0, 0, 0), b = V(0, 0, 0);
  function update(s = {}) {
    const dt = Math.min(0.05, s.dt ?? 0.016);
    // handlebars follow the front wheels
    st.steer += ((s.steer ?? 0) - st.steer) * Math.min(1, dt * 20);
    bars.rotation.set(-0.35, 0, 0);
    bars.rotateY(st.steer * 0.9);
    bars.updateMatrix();
    pose.grips[0].copy(gripL.position).applyMatrix4(bars.matrix);   // grips in body space
    pose.grips[1].copy(gripR.position).applyMatrix4(bars.matrix);
    // rider pose: lean into corners, stand up in the air, tuck on the throttle
    const k = Math.min(1, dt * 6);
    st.lean += (Math.max(-0.42, Math.min(0.42, -(s.accL ?? 0) * 0.035)) - st.lean) * k;
    st.stand += ((s.air ? 1 : 0) - st.stand) * Math.min(1, dt * (s.air ? 3 : 8));
    st.tilt += (0.3 + 0.12 * (s.throttle ?? 0) - 0.1 * (s.brake ?? 0) - st.tilt) * k;
    pose.lean = st.lean; pose.stand = st.stand; pose.tilt = st.tilt;
    rider.update(pose);

    // suspension follows the wheels
    for (let i = 0; i < 2; i++) {
      const w = wheels[i], sx = w.side, p = fr[i], hub = w.steer.position;
      setLink(p.lower, V(sx * 0.14, -0.16, FRONT_Z), a.copy(hub).add(V(-sx * 0.1, -0.06, 0)));
      setLink(p.upper, V(sx * 0.14, 0.0, FRONT_Z), b.copy(hub).add(V(-sx * 0.1, 0.08, 0)));
      const top = V(sx * 0.2, 0.2, FRONT_Z - 0.06), bot = V(sx * 0.14, -0.16, FRONT_Z).lerp(a, 0.7);
      setLink(p.shock, top, bot);
      setLink(p.spring, top.clone().lerp(bot, 0.05), top.clone().lerp(bot, 0.6));
    }
    const hl = wheels[2].steer.position, hr = wheels[3].steer.position;
    const mid = a.copy(hl).add(hr).multiplyScalar(0.5);
    setLink(axle, V(hl.x - 0.08, hl.y, hl.z), V(hr.x + 0.08, hr.y, hr.z));
    setLink(swing, V(0, -0.1, -0.05), mid);
    const sTop = V(0, 0.25, -0.3), sBot = V(0, -0.1, -0.05).lerp(mid, 0.6);
    setLink(rShock, sTop, sBot);
    setLink(rSpring, sTop.clone().lerp(sBot, 0.05), sTop.clone().lerp(sBot, 0.6));
  }
  update();

  // first person: from the rider's eyes (the head is hidden so it doesn't block the view)
  const eye = new THREE.Object3D(); eye.position.set(0, 0.1, -0.08); rider.head.add(eye);
  return { root, body, wheels, update, cockpit: { eye, hide: [rider.head, rider.brace, rider.neck, rider.torso], pitch: -0.42, fov: 84 } };
}
