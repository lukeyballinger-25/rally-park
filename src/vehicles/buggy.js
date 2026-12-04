// Dune buggy — open tube-frame sand car with a rear flat-four, big rear paddles... well, knobblies,
// long-travel suspension and a seated driver whose hands follow the steering wheel. Built in code.
// Local axes: +z forward, +y up, +x left. Origin = physics body origin.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { numberTexture, stripTexture, makeWheels, linkMesh, setLink } from './parts.js';
import { makeRider } from './rider.js';

const FRONT_Z = 1.28, REAR_Z = -1.08;
const FLOOR = -0.18, TOP = 1.0;

export const BUGGY_LIVERY = { frame: 0x8bd12e, panel: 0x151517, accent: 0xffffff, rim: 0x1c1c1c, number: 23,
  driver: { jersey: 0x151517, jersey2: 0x8bd12e, accent: 0xffffff, pants: 0x151517, pants2: 0x8bd12e, helmet: 0x151517, helmetStripe: 0x8bd12e, boots: 0x151517, number: 23 } };

export function buildBuggy(spec, livery = BUGGY_LIVERY, envMap = null) {
  const L = { ...BUGGY_LIVERY, ...livery };
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const env = (m, k = 1) => { if (envMap) { m.envMap = envMap; m.envMapIntensity = k; } return m; };
  const frame = env(new THREE.MeshStandardMaterial({ color: L.frame, roughness: 0.35, metalness: 0.3 }), 0.6);
  const panel = env(new THREE.MeshStandardMaterial({ color: L.panel, roughness: 0.4 }), 0.5);
  const dark = new THREE.MeshStandardMaterial({ color: 0x111112, roughness: 0.7 });
  const silver = env(new THREE.MeshStandardMaterial({ color: 0xd0d0d0, roughness: 0.25, metalness: 0.9 }), 1.0);
  const alloy = env(new THREE.MeshStandardMaterial({ color: 0x8e9196, roughness: 0.45, metalness: 0.7 }), 0.6);
  const lamp = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2cf, emissiveIntensity: 1.0 });
  const tail = new THREE.MeshStandardMaterial({ color: 0x5a0000, emissive: 0xff1e12, emissiveIntensity: 0.6 });

  const add = (geo, m, x, y, z, parent = body) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o; };
  const T = (a, b, r = 0.032, m = frame, parent = body) => { const o = linkMesh(r, m); setLink(o, new THREE.Vector3(...a), new THREE.Vector3(...b)); parent.add(o); return o; };
  const both = (fn) => { fn(1); fn(-1); };

  // --- tube frame / roll cage
  both((s) => {
    T([s * 0.56, FLOOR, -0.95], [s * 0.56, FLOOR, 0.95]);                         // floor rails
    T([s * 0.56, FLOOR, 0.95], [s * 0.3, -0.06, 1.95]);                             // nose rails
    T([s * 0.6, FLOOR, -0.75], [s * 0.58, TOP, -0.7]);                              // main hoop legs
    T([s * 0.58, TOP, -0.7], [s * 0.56, TOP, 0.2]);                                 // roof rails
    T([s * 0.56, TOP, 0.2], [s * 0.55, 0.32, 0.92]);                                // A-pillars
    T([s * 0.55, 0.32, 0.92], [s * 0.56, FLOOR, 0.95]);
    T([s * 0.55, 0.32, 0.92], [s * 0.3, 0.2, 1.75]);                                // upper nose rails
    T([s * 0.3, 0.2, 1.75], [s * 0.3, -0.06, 1.95]);
    T([s * 0.65, 0.22, -0.72], [s * 0.65, 0.22, 0.75]);                             // side bars
    T([s * 0.65, 0.22, 0.75], [s * 0.55, 0.32, 0.92]);
    T([s * 0.65, 0.22, -0.72], [s * 0.6, FLOOR, -0.75], 0.028);
    T([s * 0.58, TOP, -0.7], [s * 0.5, 0.42, -1.9]);                                // engine cage
    T([s * 0.6, FLOOR, -0.75], [s * 0.52, -0.02, -1.9]);
    T([s * 0.5, 0.42, -1.9], [s * 0.52, -0.02, -1.9]);
    T([s * 0.58, TOP - 0.02, -0.7], [s * 0.62, 0.62, -1.05], 0.03);                // rear shock towers
    T([s * 0.62, 0.62, -1.05], [s * 0.6, FLOOR, -0.75], 0.028);
  });
  T([-0.58, TOP, -0.7], [0.58, TOP, -0.7]);
  T([-0.56, TOP, 0.2], [0.56, TOP, 0.2]);
  T([-0.58, TOP, -0.7], [0.6, FLOOR, -0.75], 0.028);                                // hoop diagonal
  T([-0.56, TOP, 0.2], [0.58, TOP, -0.7], 0.026);                                   // roof X
  T([0.56, TOP, 0.2], [-0.58, TOP, -0.7], 0.026);
  T([-0.55, 0.32, 0.92], [0.55, 0.32, 0.92]);                                       // cowl bar
  T([-0.5, 0.42, -1.9], [0.5, 0.42, -1.9]);
  T([-0.52, -0.02, -1.9], [0.52, -0.02, -1.9], 0.04);                               // rear bumper
  T([-0.3, -0.06, 1.95], [0.3, -0.06, 1.95], 0.04);                                 // front bumper
  T([-0.3, 0.2, 1.75], [0.3, 0.2, 1.75]);
  T([-0.62, 0.62, -1.05], [0.62, 0.62, -1.05], 0.03);

  // --- panels: nose, floor, sides, roof
  const noseShape = new THREE.Shape();
  noseShape.moveTo(0.95, -0.14); noseShape.lineTo(1.9, -0.06); noseShape.quadraticCurveTo(1.96, 0.02, 1.88, 0.08);
  noseShape.quadraticCurveTo(1.4, 0.24, 0.95, 0.31); noseShape.lineTo(0.95, -0.14);
  const noseGeo = new THREE.ExtrudeGeometry(noseShape, { depth: 0.84, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 4 });
  noseGeo.translate(0, 0, -0.42); noseGeo.rotateY(-Math.PI / 2);
  const nose = add(noseGeo, panel, 0, 0, 0); nose.receiveShadow = true;
  add(new THREE.BoxGeometry(1.1, 0.03, 1.7), dark, 0, FLOOR - 0.02, 0.1);
  add(new THREE.BoxGeometry(1.2, 0.025, 0.95), panel, 0, TOP + 0.04, -0.25);       // roof panel
  both((s) => {
    const sp = add(new RoundedBoxGeometry(0.03, 0.36, 1.45, 2, 0.012), panel, s * 0.63, 0.02, 0.0);
    sp.receiveShadow = true;
    const num = add(new THREE.PlaneGeometry(0.3, 0.3), new THREE.MeshStandardMaterial({ map: numberTexture(L.number, '#8bd12e'), roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }), s * 0.647, 0.03, -0.1);
    num.rotation.y = s * Math.PI / 2; num.castShadow = false;
    const st = add(new THREE.PlaneGeometry(1.35, 0.05), new THREE.MeshStandardMaterial({ color: L.frame, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 }), s * 0.647, 0.17, 0.0);
    st.rotation.y = s * Math.PI / 2; st.castShadow = false;
  });
  // headlights on the nose, roof light bar, tail lights, nose number
  both((s) => {
    const hl = add(new THREE.CylinderGeometry(0.075, 0.08, 0.06, 16).rotateX(Math.PI / 2), dark, s * 0.24, 0.16, 1.62);
    add(new THREE.CircleGeometry(0.065, 16), lamp, 0, 0, 0.031, hl);
    add(new THREE.BoxGeometry(0.12, 0.08, 0.04), tail, s * 0.42, 0.3, -1.92);
  });
  const bar = add(new THREE.BoxGeometry(0.95, 0.1, 0.1), dark, 0, TOP + 0.12, 0.18);
  for (const x of [-0.33, -0.11, 0.11, 0.33]) add(new THREE.CircleGeometry(0.042, 14), lamp, x, 0, 0.051, bar);
  const nn = add(new THREE.PlaneGeometry(0.32, 0.32), new THREE.MeshStandardMaterial({ map: numberTexture(L.number, '#151517'), roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }), 0, 0.23, 1.38);
  nn.rotation.x = -Math.PI / 2 + 0.16; nn.castShadow = false;

  // --- rear flat-four engine: crankcase, finned cylinder heads, fan shroud, air filter, stinger exhaust
  add(new RoundedBoxGeometry(0.46, 0.3, 0.5, 2, 0.04), alloy, 0, 0.02, -1.35);
  both((s) => {
    for (let k = 0; k < 6; k++) add(new THREE.BoxGeometry(0.035, 0.24, 0.42), alloy, s * (0.26 + k * 0.035), 0.04, -1.35);
    add(new THREE.BoxGeometry(0.06, 0.2, 0.4), dark, s * 0.48, 0.04, -1.35);
    T([s * 0.46, -0.02, -1.25], [s * 0.2, -0.1, -1.72], 0.026, silver);           // headers
  });
  add(new THREE.CylinderGeometry(0.17, 0.17, 0.24, 20), dark, 0, 0.32, -1.32);
  add(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 18), silver, 0, 0.47, -1.32);
  add(new THREE.CylinderGeometry(0.09, 0.07, 0.2, 14).rotateZ(Math.PI / 2), silver, 0.0, 0.3, -1.1);
  T([0.2, -0.1, -1.72], [-0.2, -0.1, -1.72], 0.03, silver);
  T([0, -0.1, -1.72], [0, 0.5, -2.05], 0.045, silver);                                // stinger
  add(new THREE.CylinderGeometry(0.06, 0.05, 0.06, 14), dark, 0, 0.53, -2.08).rotation.x = 0.46;

  // --- cockpit: bucket seat, dash, steering wheel, pedals
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x1b1b1e, roughness: 0.8 });
  add(new RoundedBoxGeometry(0.5, 0.1, 0.5, 2, 0.04), seatMat, 0, -0.11, -0.3);
  const back = add(new RoundedBoxGeometry(0.5, 0.68, 0.1, 2, 0.04), seatMat, 0, 0.22, -0.62); back.rotation.x = -0.32;
  both((s) => { const b = add(new RoundedBoxGeometry(0.08, 0.5, 0.3, 2, 0.03), seatMat, s * 0.25, 0.18, -0.5); b.rotation.x = -0.32; });
  const harnessMat = new THREE.MeshStandardMaterial({ color: L.frame, roughness: 0.7 });
  T([-0.55, 0.42, 0.42], [0.55, 0.42, 0.42], 0.03, frame);                          // dash bar
  add(new THREE.BoxGeometry(0.5, 0.12, 0.06), dark, 0, 0.42, 0.44);
  const WHEEL_C = new THREE.Vector3(0, 0.44, 0.06);
  T([0, 0.4, 0.42], [WHEEL_C.x, WHEEL_C.y, WHEEL_C.z], 0.022, dark);
  const swheel = new THREE.Group();
  swheel.position.copy(WHEEL_C);
  swheel.lookAt(0, 0.16, -0.62);                                                   // face the driver
  body.add(swheel);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.022, 8, 28), dark); rim.castShadow = true; swheel.add(rim);
  for (const a of [0, 2.1, -2.1]) {
    const sp = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.15, 0.015), harnessMat);
    sp.position.set(Math.sin(a) * 0.08, Math.cos(a) * 0.08, 0); sp.rotation.z = -a; swheel.add(sp);
  }
  const gripL = new THREE.Object3D(), gripR = new THREE.Object3D();
  gripL.position.set(-0.15, 0.08, 0); gripR.position.set(0.15, 0.08, 0);   // wheel's local x points to the car's right
  swheel.add(gripL, gripR);
  both((s) => add(new THREE.BoxGeometry(0.08, 0.14, 0.03), alloy, s * 0.12, -0.08, 0.62).rotation.x = -0.6);

  // --- wheels: ribbed fronts, big knobbly rears
  const wheels = makeWheels(root, { radius: spec.wheels.radius, width: 0.22, rimRadius: 0.2, spokes: 5, rimColor: L.rim, beadlock: true, knobs: 40, envMap,
    rear: { radius: spec.wheels.radiusRear, width: 0.36, rimRadius: 0.23, knobs: 20, chunky: true } });

  // --- long-travel suspension
  const armMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2c, roughness: 0.45, metalness: 0.5 });
  const springMat = new THREE.MeshStandardMaterial({ color: L.frame, roughness: 0.4 });
  const susp = wheels.map((w, i) => {
    const p = { upper: linkMesh(0.022, armMat, true), lower: linkMesh(0.026, armMat, true), shock: linkMesh(0.03, silver), spring: linkMesh(0.048, springMat) };
    root.add(p.upper, p.lower, p.shock, p.spring);
    return p;
  });
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const a = V(0, 0, 0), b = V(0, 0, 0);

  // --- driver
  const driver = makeRider(L.driver);
  body.add(driver.group);
  const pose = { seated: true, seat: V(0, 0.04, -0.3), grips: [V(0, 0, 0), V(0, 0, 0)],
    pegs: [V(0.12, -0.08, 0.5), V(-0.12, -0.08, 0.5)], lean: 0, stand: 0, tilt: -0.3 };
  const st = { steer: 0, lean: 0, tilt: -0.3 };

  function update(s = {}) {
    const dt = Math.min(0.05, s.dt ?? 0.016);
    st.steer += ((s.steer ?? 0) - st.steer) * Math.min(1, dt * 20);
    swheel.rotation.z = 0;
    swheel.lookAt(0, 0.16, -0.62);
    swheel.rotateZ(st.steer * 2.6);                                               // steering ratio
    swheel.updateMatrix();
    pose.grips[0].copy(gripL.position).applyMatrix4(swheel.matrix);
    pose.grips[1].copy(gripR.position).applyMatrix4(swheel.matrix);
    const k = Math.min(1, dt * 6);
    st.lean += (Math.max(-0.22, Math.min(0.22, -(s.accL ?? 0) * 0.02)) - st.lean) * k;
    st.tilt += (-0.3 + 0.08 * (s.brake ?? 0) - 0.06 * (s.throttle ?? 0) - st.tilt) * k;
    pose.lean = st.lean; pose.tilt = st.tilt;
    driver.update(pose);

    wheels.forEach((w, i) => {
      const sx = w.side, p = susp[i], hub = w.steer.position;
      const inner = a.copy(hub); inner.x -= sx * 0.14;
      if (i < 2) {
        setLink(p.upper, V(sx * 0.3, 0.02, FRONT_Z), b.copy(inner).add(V(0, 0.1, 0)));
        const lo = V(sx * 0.3, FLOOR, FRONT_Z);
        const loEnd = inner.clone().add(V(0, -0.08, 0));
        setLink(p.lower, lo, loEnd);
        const top = V(sx * 0.45, 0.4, FRONT_Z - 0.12), bot = lo.lerp(loEnd, 0.72);
        setLink(p.shock, top, bot); setLink(p.spring, top.clone().lerp(bot, 0.05), top.clone().lerp(bot, 0.55));
      } else {
        const pivot = V(sx * 0.55, FLOOR + 0.05, -0.45);
        setLink(p.lower, pivot, inner.clone().add(V(0, -0.05, 0.06)));
        setLink(p.upper, V(sx * 0.58, 0.1, -0.6), inner.clone().add(V(0, 0.1, 0.06)));
        const top = V(sx * 0.62, 0.62, -1.05), bot = pivot.clone().lerp(inner, 0.85);
        setLink(p.shock, top, bot); setLink(p.spring, top.clone().lerp(bot, 0.05), top.clone().lerp(bot, 0.55));
      }
    });
  }
  update();
  // first person: from the driver's eyes (the head is hidden so it doesn't block the view)
  const eye = new THREE.Object3D(); eye.position.set(0, 0.06, -0.08); driver.head.add(eye);
  return { root, body, wheels, update, cockpit: { eye, hide: [driver.head, driver.brace, driver.neck], pitch: -0.12 } };
}
