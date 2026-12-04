// Animated rider / driver in motocross gear.
//
// Each frame we place the pelvis, chest and head from a few pose values (lean, stand, tilt),
// then solve each arm and leg with two-bone IK so the hands land on the grips and the feet on
// the pegs/pedals with real limb lengths — elbows and knees bend the right way.
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);

// tapered limb: unit-height cylinder from y=-0.5 (radius r0) to y=+0.5 (radius r1), stretched between two points
function taper(r0, r1, mat, seg = 10) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, 1, seg, 1), mat);
  m.castShadow = true;
  return m;
}
const _d = new THREE.Vector3();
function place(m, a, b) {
  _d.subVectors(b, a);
  const len = _d.length() || 1e-3;
  m.position.copy(a).addScaledVector(_d, 0.5);
  m.quaternion.setFromUnitVectors(UP, _d.divideScalar(len));
  m.scale.set(1, len, 1);
}

// two-bone IK: joint position for a limb from `a` to target `t` with bone lengths l1, l2, bending toward `pole`
const _dir = new THREE.Vector3(), _p = new THREE.Vector3();
function solve(a, t, l1, l2, pole, out) {
  _dir.subVectors(t, a);
  let d = _dir.length();
  d = Math.min(Math.max(d, Math.abs(l1 - l2) + 1e-3), (l1 + l2) * 0.999);
  _dir.normalize();
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  _p.copy(pole).addScaledVector(_dir, -pole.dot(_dir)).normalize();
  return out.copy(a).addScaledVector(_dir, x).addScaledVector(_p, h);
}

function jerseyTexture(c) {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 256;
  const x = cv.getContext('2d');
  const hex = (n) => '#' + new THREE.Color(n).getHexString();
  x.fillStyle = hex(c.jersey); x.fillRect(0, 0, 512, 256);
  // side panels + shoulder band
  x.fillStyle = hex(c.jersey2);
  x.fillRect(110, 0, 36, 256); x.fillRect(366, 0, 36, 256);
  x.fillRect(0, 0, 512, 26);
  x.fillStyle = hex(c.accent);
  x.fillRect(0, 26, 512, 10);
  x.fillRect(0, 200, 512, 14);
  // number on the back (u = 0.5 is the back of the lathe)
  x.fillStyle = hex(c.jersey2);
  x.font = 'bold 120px system-ui, sans-serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(String(c.number), 256, 120);
  // chest stripe on the front (u = 0 / 1)
  x.fillStyle = hex(c.accent);
  x.fillRect(0, 70, 60, 22); x.fillRect(452, 70, 60, 22);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function helmetTexture(c) {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 256;
  const x = cv.getContext('2d');
  const hex = (n) => '#' + new THREE.Color(n).getHexString();
  x.fillStyle = hex(c.helmet); x.fillRect(0, 0, 512, 256);
  x.fillStyle = hex(c.helmetStripe);
  // stripes running front-to-back over the top, plus a band round the bottom
  for (const u of [128, 384]) { x.fillRect(u - 20, 0, 40, 256); }
  x.fillStyle = hex(c.accent);
  x.beginPath(); x.moveTo(0, 150); x.lineTo(512, 150); x.lineTo(512, 175); x.lineTo(0, 175); x.fill();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function makeRider(colors = {}) {
  const C = { jersey: 0x1f6fe0, jersey2: 0xffffff, accent: 0xffc21a, pants: 0x1d1f26, pants2: 0x1f6fe0, helmet: 0xffffff,
    helmetStripe: 0x1f6fe0, gloves: 0x1b1b1b, boots: 0xf2f2f2, number: 99, ...colors };
  const group = new THREE.Group();
  const mat = (c, r = 0.7, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
  const jersey = mat(C.jersey), jersey2 = mat(C.jersey2), pants = mat(C.pants, 0.8), pants2 = mat(C.pants2, 0.7);
  const gloves = mat(C.gloves, 0.6), boots = mat(C.boots, 0.45), black = mat(0x141414, 0.6), grey = mat(0x6b6f76, 0.5, 0.3);
  const add = (m) => { m.castShadow = true; group.add(m); return m; };
  const ball = (r, m, sx = 1, sy = 1, sz = 1) => { const s = add(new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), m)); s.scale.set(sx, sy, sz); return s; };

  // --- torso: lathe profile (narrow waist, broad chest), flattened front-to-back
  const prof = [[0.0, 0], [0.12, 0.0], [0.135, 0.12], [0.13, 0.3], [0.155, 0.6], [0.17, 0.82], [0.15, 0.95], [0.08, 1.0], [0.0, 1.0]]
    .map(([r, y]) => new THREE.Vector2(r, y - 0.5));
  const torsoGeo = new THREE.LatheGeometry(prof, 20);
  torsoGeo.scale(1.25, 1, 0.82);
  const torso = add(new THREE.Mesh(torsoGeo, new THREE.MeshStandardMaterial({ map: jerseyTexture(C), roughness: 0.75 })));
  const pelvis = ball(0.15, pants, 1.15, 0.75, 0.9);
  const belt = add(new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.02, 6, 20), black));
  const brace = add(new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.035, 8, 18), black));   // neck brace
  const neck = taper(0.045, 0.04, mat(0x2a2a2a)); add(neck);

  // --- helmet: shell, chin guard, peak, goggles + strap
  const head = new THREE.Group(); group.add(head);
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.152, 22, 16), new THREE.MeshStandardMaterial({ map: helmetTexture(C), roughness: 0.3 }));
  shell.scale.set(1, 1.04, 1.15); shell.rotation.y = Math.PI / 2; shell.castShadow = true; head.add(shell);
  const chin = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.07, 4, 10), mat(C.helmet, 0.3));
  chin.rotation.set(Math.PI / 2 + 0.75, 0, 0); chin.position.set(0, -0.1, 0.12); chin.scale.set(1.45, 1, 1); head.add(chin);
  const chinVent = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.02), black); chinVent.position.set(0, -0.12, 0.175); chinVent.rotation.x = -0.5; head.add(chinVent);
  const peak = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.014, 0.15), mat(C.helmetStripe, 0.35));
  peak.position.set(0, 0.1, 0.16); peak.rotation.x = -0.22; head.add(peak);
  const gogFrame = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.068, 0.04), mat(C.accent, 0.4));
  gogFrame.position.set(0, 0.012, 0.155); head.add(gogFrame);
  const lens = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.05, 0.01), new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.05, metalness: 0.8 }));
  lens.position.set(0, 0.012, 0.177); head.add(lens);
  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.157, 0.014, 6, 28), mat(C.accent, 0.6));
  strap.scale.set(1.0, 1, 1.12); strap.rotation.x = Math.PI / 2; strap.position.y = 0.012; head.add(strap);

  // --- arms and legs
  const L = { l1: 0.29, l2: 0.27 }, LEG = { l1: 0.42, l2: 0.42 };
  const limbSet = (sx) => ({
    sx,
    shoulder: ball(0.075, jersey2, 1, 0.9, 1),
    upper: add(taper(0.06, 0.052, jersey)), elbow: ball(0.052, black),
    fore: add(taper(0.05, 0.04, jersey2)), cuff: add(taper(0.045, 0.045, gloves)),
    hand: add(new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.09, 0.1), gloves)),
    hip: ball(0.085, pants),
    thigh: add(taper(0.088, 0.065, pants)), stripe: add(taper(0.09, 0.067, pants2)),
    knee: add(new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.08, 4, 8), black)),
    shin: add(taper(0.06, 0.075, boots)), buckle1: add(new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.01, 4, 14), grey)),
    buckle2: add(new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.01, 4, 14), grey)),
    boot: add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.09, 0.26), boots)),
    sole: add(new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.03, 0.27), black)),
  });
  const sides = [limbSet(1), limbSet(-1)];
  sides.forEach((s) => { s.stripe.scale.set(1, 1, 1); s.stripe.material = pants2; });

  const v = () => new THREE.Vector3();
  const P = v(), Ch = v(), Nk = v(), Hd = v(), tmp = v(), el = v(), kn = v(), q = new THREE.Quaternion();
  const rotZ = (p, pivot, a) => {
    const x = p.x - pivot.x, y = p.y - pivot.y;
    p.x = pivot.x + x * Math.cos(a) - y * Math.sin(a);
    p.y = pivot.y + x * Math.sin(a) + y * Math.cos(a);
    return p;
  };

  // pose: { seat, grips[2], pegs[2], lean, stand, tilt, seated? }
  function update(pose) {
    const { seat, grips, pegs, lean, stand, tilt } = pose;
    const seated = !!pose.seated;
    const pivot = v().set(0, pegs[0].y, seat.z);
    P.copy(seat).add(tmp.set(0, 0.26 * stand, 0.14 * stand));
    const a = tilt + 0.22 * stand;                               // forward lean of the back
    Ch.copy(P).add(tmp.set(0, Math.cos(a) * 0.5, Math.sin(a) * 0.5));
    Nk.copy(P).add(tmp.set(0, Math.cos(a) * 0.56, Math.sin(a) * 0.56));
    Hd.copy(Nk).add(tmp.set(0, 0.19, 0.04 + Math.max(0, a) * 0.05));
    rotZ(P, pivot, lean * 0.45); rotZ(Ch, pivot, lean); rotZ(Nk, pivot, lean); rotZ(Hd, pivot, lean * 1.05);

    place(torso, P, Ch.clone().addScaledVector(tmp.subVectors(Ch, P).normalize(), 0.04));
    pelvis.position.copy(P).add(tmp.set(0, -0.02, 0));
    pelvis.rotation.set(a * 0.5, 0, lean * 0.45);
    belt.position.copy(P).lerp(Ch, 0.12);
    belt.quaternion.setFromUnitVectors(UP, tmp.subVectors(Ch, P).normalize());
    belt.rotateX(Math.PI / 2);
    brace.position.copy(Nk).add(tmp.set(0, -0.01, 0));
    brace.quaternion.copy(belt.quaternion);
    place(neck, Nk, Hd);
    head.position.copy(Hd);
    head.rotation.set(seated ? 0.0 : 0.08, 0, lean * 0.5);           // eyes level / slightly down the track

    // chest frame (for shoulder placement)
    const up = tmp.subVectors(Ch, P).normalize().clone();
    const side = new THREE.Vector3(Math.cos(lean), Math.sin(lean), 0);

    for (const s of sides) {
      const i = s.sx > 0 ? 0 : 1;
      // --- arm
      const sh = Ch.clone().addScaledVector(side, s.sx * 0.2).addScaledVector(up, -0.06);
      const hand = grips[i];
      const elbowPole = tmp.set(s.sx * 1.0, -0.4, seated ? -0.2 : -0.6);
      solve(sh, hand, L.l1, L.l2, elbowPole, el);
      s.shoulder.position.copy(sh);
      place(s.upper, sh, el); s.elbow.position.copy(el);
      const wrist = hand.clone().addScaledVector(tmp.subVectors(hand, el).normalize(), -0.04);
      place(s.fore, el, wrist);
      place(s.cuff, wrist.clone().addScaledVector(tmp.subVectors(hand, el).normalize(), -0.03), wrist);
      s.hand.position.copy(hand);
      s.hand.quaternion.setFromUnitVectors(UP, tmp.subVectors(hand, el).normalize());

      // --- leg
      const hip = P.clone().addScaledVector(side, s.sx * 0.11).add(v().set(0, -0.04, 0));
      const ankle = pegs[i].clone().add(v().set(0, 0.07, -0.02));
      const kneePole = seated ? v().set(s.sx * 0.35, 1, 0.3) : v().set(s.sx * 0.5, 0.2, 1);
      solve(hip, ankle, LEG.l1, LEG.l2, kneePole, kn);
      s.hip.position.copy(hip);
      place(s.thigh, hip, kn);
      place(s.stripe, hip.clone().lerp(kn, 0.15), hip.clone().lerp(kn, 0.85));
      s.stripe.scale.x = s.stripe.scale.z = 0.35;
      s.stripe.position.addScaledVector(side, s.sx * 0.06);
      s.knee.position.copy(kn).addScaledVector(tmp.subVectors(kn, hip).normalize(), 0.01);
      s.knee.quaternion.setFromUnitVectors(UP, v().subVectors(ankle, kn).normalize());
      s.knee.position.add(v().set(0, 0, 0.04));
      place(s.shin, kn, ankle);
      s.buckle1.position.copy(kn).lerp(ankle, 0.55); s.buckle2.position.copy(kn).lerp(ankle, 0.8);
      q.setFromUnitVectors(UP, v().subVectors(ankle, kn).normalize());
      s.buckle1.quaternion.copy(q).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2));
      s.buckle2.quaternion.copy(s.buckle1.quaternion);
      s.boot.position.copy(pegs[i]).add(v().set(0, 0.035, 0.04));
      s.sole.position.copy(pegs[i]).add(v().set(0, -0.012, 0.04));
      if (seated) { s.boot.rotation.x = -0.9; s.sole.rotation.x = -0.9; }
    }
  }

  return { group, update, head, brace, torso, neck };
}
