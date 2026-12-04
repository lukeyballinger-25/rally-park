// Dirt bike with an animated rider. Built in code.
// Local axes: +z forward, +y up, +x left. Origin = physics body origin.
//
// The physics rides on four wheels (two per axle, close together). Those four are invisible
// markers here (`wheels`, set every frame like any car's); the two real wheels sit between each
// pair. The whole bike leans into corners around where the tyres touch the ground.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { numberTexture, linkMesh, setLink } from './parts.js';
import { makeRider } from './rider.js';

export const BIKE_LIVERY = { plastic: 0xffcc14, plastic2: 0x151517, frame: 0x2a2d33, rim: 0x1b1b1d, number: 7,
  rider: { jersey: 0x151517, jersey2: 0xffcc14, accent: 0xffffff, pants: 0x151517, pants2: 0xffcc14, helmet: 0xffcc14, helmetStripe: 0x151517, number: 7 } };

const PIVOT = new THREE.Vector3(0, -0.13, -0.17);       // swingarm pivot
const HEAD_TOP = new THREE.Vector3(0, 0.29, 0.42), HEAD_BOT = new THREE.Vector3(0, 0.07, 0.52);

export function buildDirtBike(spec, livery = BIKE_LIVERY, envMap = null) {
  const L = { ...BIKE_LIVERY, ...livery, rider: { ...BIKE_LIVERY.rider, ...(livery.rider || {}) } };
  const R = spec.wheels.radius;
  const root = new THREE.Group();
  const lean = new THREE.Group(), inner = new THREE.Group(), body = new THREE.Group();
  root.add(lean); lean.add(inner); inner.add(body);
  const env = (m, k = 1) => { if (envMap) { m.envMap = envMap; m.envMapIntensity = k; } return m; };
  const plastic = env(new THREE.MeshStandardMaterial({ color: L.plastic, roughness: 0.32 }), 0.5);
  const plastic2 = env(new THREE.MeshStandardMaterial({ color: L.plastic2, roughness: 0.4 }), 0.4);
  const dark = new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.7 });
  const frameMat = env(new THREE.MeshStandardMaterial({ color: L.frame, roughness: 0.35, metalness: 0.6 }), 0.6);
  const silver = env(new THREE.MeshStandardMaterial({ color: 0xd2d4d8, roughness: 0.22, metalness: 0.9 }), 1.0);
  const gold = env(new THREE.MeshStandardMaterial({ color: 0xd6a030, roughness: 0.25, metalness: 0.85 }), 0.9);
  const engineMat = env(new THREE.MeshStandardMaterial({ color: 0x4a4d52, roughness: 0.45, metalness: 0.6 }), 0.6);

  const add = (geo, m, x, y, z, parent = body) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o; };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const tube = (pts, r = 0.018, m = frameMat, parent = body) => {
    for (let i = 0; i < pts.length - 1; i++) { const o = linkMesh(r, m); setLink(o, V(...pts[i]), V(...pts[i + 1])); parent.add(o); }
  };

  // --- frame: twin spars from the steering head to the swingarm pivot, cradle under the engine, subframe
  for (const sx of [-1, 1]) {
    tube([[sx * 0.04, 0.27, 0.41], [sx * 0.11, 0.17, 0.03], [sx * 0.1, -0.12, -0.15]], 0.02);
    tube([[0, 0.06, 0.5], [sx * 0.06, -0.24, 0.3], [sx * 0.07, -0.36, 0.0], [sx * 0.1, -0.14, -0.18]], 0.017);
    tube([[sx * 0.1, 0.16, -0.02], [sx * 0.08, 0.22, -0.68]], 0.014, silver);
    tube([[sx * 0.1, -0.05, -0.15], [sx * 0.08, 0.2, -0.56]], 0.012, silver);
  }
  tube([[HEAD_TOP.x, HEAD_TOP.y, HEAD_TOP.z], [HEAD_BOT.x, HEAD_BOT.y, HEAD_BOT.z]], 0.034);

  // --- engine: crankcase, cylinder tipped forward, side covers
  add(new RoundedBoxGeometry(0.24, 0.3, 0.36, 2, 0.05), engineMat, 0, -0.2, 0.08);
  add(new RoundedBoxGeometry(0.17, 0.24, 0.17, 2, 0.03), engineMat, 0, -0.01, 0.2).rotation.x = 0.35;
  for (let k = 0; k < 5; k++) add(new THREE.BoxGeometry(0.2, 0.012, 0.2), engineMat, 0, -0.06 + k * 0.035, 0.22).rotation.x = 0.35;   // cooling fins
  add(new THREE.CylinderGeometry(0.1, 0.1, 0.04, 20).rotateZ(Math.PI / 2), silver, -0.135, -0.2, 0.06);   // clutch cover (right)
  add(new THREE.CylinderGeometry(0.075, 0.075, 0.04, 18).rotateZ(Math.PI / 2), dark, 0.135, -0.18, 0.12);  // ignition cover (left)
  add(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 14).rotateZ(Math.PI / 2), gold, 0.13, -0.17, -0.1);    // front sprocket

  // --- plastics: tank, shrouds, seat, side panels, rear fender
  add(new RoundedBoxGeometry(0.3, 0.2, 0.42, 3, 0.07), plastic, 0, 0.21, 0.16);
  for (const sx of [-1, 1]) {
    const sh = add(new RoundedBoxGeometry(0.03, 0.27, 0.36, 2, 0.012), plastic, sx * 0.165, 0.13, 0.27);
    sh.rotation.set(0.15, sx * 0.28, 0);
    const vent = add(new THREE.BoxGeometry(0.01, 0.14, 0.18), plastic2, sx * 0.185, 0.12, 0.27);
    vent.rotation.set(0.15, sx * 0.28, 0);
  }
  add(new RoundedBoxGeometry(0.25, 0.09, 0.84, 3, 0.04), dark, 0, 0.245, -0.33).rotation.x = -0.04;
  for (const sx of [-1, 1]) {
    const sp = add(new RoundedBoxGeometry(0.02, 0.2, 0.36, 2, 0.008), plastic2, sx * 0.125, 0.13, -0.47);
    sp.rotation.x = -0.12;
    const plate = add(new THREE.PlaneGeometry(0.24, 0.17), new THREE.MeshStandardMaterial({ map: numberTexture(L.number, '#' + new THREE.Color(L.plastic).getHexString()), roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }), sx * 0.137, 0.13, -0.48);
    plate.rotation.set(0, sx * Math.PI / 2, 0); plate.rotateX(-0.12);
    plate.castShadow = false;
  }
  add(new THREE.BoxGeometry(0.2, 0.022, 0.56), plastic, 0, 0.255, -0.92).rotation.x = 0.17;          // rear fender
  add(new THREE.BoxGeometry(0.14, 0.012, 0.2), plastic2, 0, 0.215, -0.7).rotation.x = 0.17;
  add(new THREE.BoxGeometry(0.09, 0.04, 0.025), new THREE.MeshStandardMaterial({ color: 0x5a0000, emissive: 0xff1e12, emissiveIntensity: 0.5 }), 0, 0.29, -1.13);

  // --- exhaust: header round the front of the engine, along the right side to the silencer
  tube([[-0.02, 0.02, 0.32], [-0.12, -0.08, 0.38], [-0.16, -0.16, 0.22], [-0.15, -0.06, -0.1], [-0.13, 0.1, -0.34]], 0.026, silver);
  const can = add(new THREE.CylinderGeometry(0.058, 0.052, 0.44, 16).rotateX(Math.PI / 2), silver, -0.125, 0.17, -0.56);
  can.rotation.x = -0.24;
  add(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 10).rotateX(Math.PI / 2), dark, -0.12, 0.225, -0.78).rotation.x = -0.24;

  // --- footpegs
  for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.09, 0.025, 0.06), silver, sx * 0.17, -0.29, -0.09);

  // --- front end: everything that steers turns about the (raked) steering head
  const head = new THREE.Group();
  head.position.copy(HEAD_TOP);
  head.rotation.x = -Math.atan2(HEAD_BOT.z - HEAD_TOP.z, HEAD_TOP.y - HEAD_BOT.y);   // local -y runs down the steering head
  body.add(head);
  const steer = new THREE.Group();
  head.add(steer);
  body.updateMatrixWorld(true);
  // build in body space, then hang it on the steering
  const toSteer = (o, pos, rx = 0) => { if (pos) o.position.copy(pos); o.rotation.x += rx; body.add(o); body.updateMatrixWorld(true); steer.attach(o); return o; };
  // triple clamps
  toSteer(new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.04, 0.09, 2, 0.015), silver), V(0, 0.31, 0.43));
  toSteer(new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.05, 0.1, 2, 0.015), silver), V(0, 0.08, 0.53));
  // handlebar, pad, grips, levers
  const bars = new THREE.Group(); bars.position.set(0, 0.44, 0.37);
  const seg = (a, b, r) => { const o = linkMesh(r, silver); setLink(o, V(...a), V(...b)); bars.add(o); };
  seg([-0.41, 0.03, -0.05], [-0.18, 0.0, 0.0], 0.012); seg([0.41, 0.03, -0.05], [0.18, 0.0, 0.0], 0.012); seg([-0.18, 0, 0], [0.18, 0, 0], 0.014);
  seg([-0.06, 0, 0], [-0.05, -0.12, 0.05], 0.014); seg([0.06, 0, 0], [0.05, -0.12, 0.05], 0.014);
  const pad = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.05, 0.06, 2, 0.02), plastic2); pad.position.set(0, 0.025, 0); bars.add(pad);
  for (const sx of [-1, 1]) {
    const g = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.12, 10).rotateZ(Math.PI / 2), dark); g.position.set(sx * 0.37, 0.026, -0.04); bars.add(g);
    const lever = linkMesh(0.006, silver); setLink(lever, V(sx * 0.27, 0.035, -0.02), V(sx * 0.37, 0.02, 0.05)); bars.add(lever);
  }
  toSteer(bars);
  const gripL = new THREE.Object3D(), gripR = new THREE.Object3D();
  gripL.position.set(0.37, 0.026, -0.04); gripR.position.set(-0.37, 0.026, -0.04);
  bars.add(gripL, gripR);
  // number plate on the front, and the front fender (both fixed to the clamps, so they steer but don't bounce)
  toSteer(new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.22), new THREE.MeshStandardMaterial({ map: numberTexture(L.number, '#' + new THREE.Color(L.plastic).getHexString()), roughness: 0.5 })), V(0, 0.24, 0.535), -0.42);
  toSteer(new THREE.Mesh(new RoundedBoxGeometry(0.27, 0.25, 0.02, 2, 0.008), plastic), V(0, 0.24, 0.515), -0.42).castShadow = true;
  toSteer(new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.02, 0.62), plastic), V(0, 0.06, 0.82), -0.12).castShadow = true;
  // fork tubes: from the clamps (they steer) down to the front hub (it bounces); upper part chrome, lower leg dark
  const clampMarks = [-1, 1].map((sx) => toSteer(new THREE.Object3D(), V(sx * 0.095, 0.3, 0.43)));
  const forks = [-1, 1].map(() => ({ upper: linkMesh(0.026, silver), lower: linkMesh(0.036, dark), guard: linkMesh(0.03, plastic2) }));
  forks.forEach((f) => body.add(f.upper, f.lower, f.guard));

  // --- rear: swingarm, shock, chain
  const arms = [-1, 1].map(() => linkMesh(0.028, silver, true));
  arms.forEach((a) => body.add(a));
  const shock = linkMesh(0.022, silver), spring = linkMesh(0.04, plastic), chain = linkMesh(0.012, dark, true);
  body.add(shock, spring, chain);

  // --- the two real wheels (in the leaning group) and the four physics markers (not drawn)
  const front = bikeWheel(R, L, silver, dark, gold), rear = bikeWheel(R, L, silver, dark, gold, true);
  inner.add(front.steer, rear.steer);
  const wheels = [1, -1, 1, -1].map((side) => {
    const steerM = new THREE.Object3D(), spin = new THREE.Object3D();
    steerM.add(spin); root.add(steerM);
    return { steer: steerM, spin, side };
  });

  // --- rider
  const rider = makeRider(L.rider);
  body.add(rider.group);
  const pose = { seat: V(0, 0.39, -0.24), grips: [V(), V()], pegs: [V(0.19, -0.27, -0.09), V(-0.19, -0.27, -0.09)], lean: 0, stand: 0, tilt: 0.45 };
  const st = { lean: 0, riderLean: 0, stand: 0, tilt: 0.45, steer: 0 };

  const hubF = V(), hubR = V(), a = V(), b = V(), tmp = V();
  function update(s = {}) {
    const dt = Math.min(0.05, s.dt ?? 0.016);
    // the real wheels go between each pair of physics wheels
    hubF.copy(wheels[0].steer.position).add(wheels[1].steer.position).multiplyScalar(0.5); hubF.x = 0;
    hubR.copy(wheels[2].steer.position).add(wheels[3].steer.position).multiplyScalar(0.5); hubR.x = 0;
    front.steer.position.copy(hubF); rear.steer.position.copy(hubR);
    front.steer.rotation.y = wheels[0].steer.rotation.y;
    front.spin.rotation.x = wheels[0].spin.rotation.x;
    rear.spin.rotation.x = wheels[2].spin.rotation.x;

    // lean into corners about the tyre contact line: as far as a real bike would for this corner
    const gy = Math.min(hubF.y, hubR.y) - R;
    lean.position.y = gy; inner.position.y = -gy;
    let accL = s.accL ?? 0;
    if (!accL && s.speed) accL = s.speed * s.speed * Math.tan(s.steer ?? 0) / 1.44;   // other players: guess it from speed + steering
    const want = s.air ? 0 : Math.max(-0.7, Math.min(0.7, -Math.atan(accL / 9.81)));
    st.lean += (want - st.lean) * Math.min(1, dt * (s.air ? 3 : 7));
    lean.rotation.z = st.lean;
    body.rotation.z = 0;                        // the car-style body roll doesn't apply to a bike

    // steering: bars + forks turn with the front wheel
    st.steer += ((s.steer ?? 0) - st.steer) * Math.min(1, dt * 20);
    steer.rotation.y = st.steer * 0.9;
    body.updateMatrixWorld(true);
    pose.grips[0].copy(gripL.getWorldPosition(tmp)); body.worldToLocal(pose.grips[0]);
    pose.grips[1].copy(gripR.getWorldPosition(tmp)); body.worldToLocal(pose.grips[1]);
    // fork legs follow the front hub; swingarm, shock and chain follow the rear
    clampMarks.forEach((m, i) => {
      m.getWorldPosition(a); body.worldToLocal(a);
      b.copy(hubF); b.x = a.x * 0.85;
      const mid = tmp.copy(a).lerp(b, 0.5);
      setLink(forks[i].upper, a, mid);
      setLink(forks[i].lower, mid.clone().lerp(a, 0.12), b);
      setLink(forks[i].guard, mid.clone().lerp(b, 0.15), mid.clone().lerp(b, 0.7));
      forks[i].guard.position.z += 0.025;
    });
    for (const [i, sx] of [[0, 1], [1, -1]]) setLink(arms[i], V(sx * 0.1, PIVOT.y, PIVOT.z), V(sx * 0.075, hubR.y, hubR.z));
    const onArm = a.copy(PIVOT).lerp(hubR, 0.3);
    setLink(shock, V(0, 0.13, -0.12), onArm);
    setLink(spring, V(0, 0.13, -0.12).lerp(onArm, 0.05), V(0, 0.13, -0.12).lerp(onArm, 0.55));
    setLink(chain, V(0.115, -0.17, -0.1), V(0.115, hubR.y, hubR.z));

    // rider: stands up in the air, tucks on the gas, leans a bit further than the bike in corners
    const k = Math.min(1, dt * 6);
    st.riderLean += (st.lean * 0.35 - st.riderLean) * k;
    st.stand += ((s.air ? 1 : 0) - st.stand) * Math.min(1, dt * (s.air ? 3 : 8));
    st.tilt += (0.45 + 0.12 * (s.throttle ?? 0) - 0.12 * (s.brake ?? 0) - st.tilt) * k;
    pose.lean = st.riderLean; pose.stand = st.stand; pose.tilt = st.tilt;
    rider.update(pose);
  }
  // rest pose for anything that shows it before the physics runs
  wheels.forEach((w, i) => w.steer.position.set(w.side * spec.wheels.x, -0.32, i < 2 ? spec.wheels.zFront : spec.wheels.zRear));
  update();

  // first person: from the rider's eyes (the head is hidden so it doesn't block the view)
  const eye = new THREE.Object3D(); eye.position.set(0, 0.1, -0.08); rider.head.add(eye);
  return { root, body, wheels, update, liteWheels: false, cockpit: { eye, hide: [rider.head, rider.brace, rider.neck, rider.torso], pitch: -0.48, fov: 84 } };
}

// a spoked dirt wheel: knobbly tyre, rim, 28 spokes, hub, disc. { steer, spin } like the car wheels.
function bikeWheel(R, L, silver, dark, gold, rear = false) {
  const steer = new THREE.Group(), spin = new THREE.Group();
  steer.add(spin);
  const tyreW = rear ? 0.085 : 0.07;
  const tyre = [new THREE.TorusGeometry(R - tyreW, tyreW, 10, 44).rotateY(Math.PI / 2).scale(rear ? 1.25 : 1.15, 1, 1)];
  const n = 36;
  for (let k = 0; k < n; k++) {                         // knobs
    const ang = (k / n) * Math.PI * 2;
    for (const sx of k % 2 ? [-1, 1] : [0]) {
      const kb = new THREE.BoxGeometry(0.035, 0.03, 0.04).translate(sx * tyreW * 0.65, R - 0.008, 0);
      kb.rotateX(ang);
      tyre.push(kb);
    }
  }
  const tyreMesh = new THREE.Mesh(mergeGeometries(tyre.map((g) => g.toNonIndexed())), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.95 }));
  tyreMesh.castShadow = true;
  spin.add(tyreMesh);
  const rimR = R - tyreW * 1.75;
  const rimParts = [new THREE.TorusGeometry(rimR, 0.016, 6, 40).rotateY(Math.PI / 2).scale(2.2, 1, 1)];
  spin.add(new THREE.Mesh(mergeGeometries(rimParts.map((g) => g.toNonIndexed())), new THREE.MeshStandardMaterial({ color: L.rim, roughness: 0.3, metalness: 0.7 })));
  const spokes = [];
  for (let k = 0; k < 28; k++) {
    const ang = (k / 28) * Math.PI * 2, sx = k % 2 ? 0.045 : -0.045;
    const len = Math.hypot(rimR, sx);
    const sp = new THREE.CylinderGeometry(0.0035, 0.0035, len, 4).translate(0, len / 2, 0);
    sp.rotateZ(Math.atan2(sx, rimR)).rotateX(ang + (k % 2 ? 0.08 : -0.08));
    spokes.push(sp);
  }
  spokes.push(new THREE.CylinderGeometry(0.045, 0.045, 0.14, 14).rotateZ(Math.PI / 2));    // hub
  spin.add(new THREE.Mesh(mergeGeometries(spokes.map((g) => g.toNonIndexed())), silver));
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(rear ? 0.11 : 0.135, rear ? 0.11 : 0.135, 0.008, 24).rotateZ(Math.PI / 2), silver);
  disc.position.x = rear ? -0.07 : 0.07;
  spin.add(disc);
  if (rear) { const sprocket = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.01, 30).rotateZ(Math.PI / 2), gold); sprocket.position.x = 0.075; spin.add(sprocket); }
  const cal = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.08, 0.07), dark);         // caliper doesn't spin
  cal.position.set(rear ? -0.07 : 0.075, rear ? -0.08 : 0.08, rear ? -0.09 : -0.1);
  steer.add(cal);
  return { steer, spin };
}
