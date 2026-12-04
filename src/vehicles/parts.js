// Shared building blocks for vehicle models: lofted body shells, wheels, decal textures, linkages.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const clamp01 = (x) => Math.min(1, Math.max(0, x));
export const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;

// Loft a body shell. `section(z)` returns 10 half-section points [x, y] from the bottom centre
// round to the top centre. `classify(band, z)` picks a material slot for each strip.
export function loftGeometry(Z, section, classify, slots, capBack, capFront, hard = false) {
  if (hard) return loftHard(Z, section, classify, slots, capBack, capFront);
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
  const groups = Array.from({ length: slots }, () => []);
  for (let i = 0; i < Z.length - 1; i++) {
    const zm = (Z[i] + Z[i + 1]) / 2;
    for (let k = 0; k < RING; k++) {
      const k2 = (k + 1) % RING;
      const band = k <= 8 ? k : k === 17 ? 0 : 17 - k;
      const a = i * RING + k, b = i * RING + k2, c = (i + 1) * RING + k, d = (i + 1) * RING + k2;
      groups[classify(band, zm)].push(a, b, c, b, d, c);
    }
  }
  const cap = (si, flip, slot) => {
    const s = section(Z[si]);
    const ci = pos.length / 3;
    pos.push(0, (s[0][1] + s[9][1]) / 2, Z[si]);
    for (let k = 0; k < RING; k++) {
      const a = si * RING + k, b = si * RING + ((k + 1) % RING);
      if (flip) groups[slot].push(ci, b, a); else groups[slot].push(ci, a, b);
    }
  };
  cap(0, true, capBack);
  cap(Z.length - 1, false, capFront);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const index = [];
  groups.forEach((list, slot) => { g.addGroup(index.length, list.length, slot); index.push(...list); });
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// Same as loftGeometry, but every strip gets its own vertices, so the edges between strips
// stay sharp — good for boxy 80s shapes with crisp creases.
function loftHard(Z, section, classify, slots, capBack, capFront) {
  const RING = 18;
  const ring = Z.map((z) => {
    const s = section(z);
    return Array.from({ length: RING }, (_, k) => { const row = k <= 9 ? k : 18 - k; const [x, y] = s[row]; return [k <= 9 ? x : -x, y, z]; });
  });
  const pos = [];
  const groups = Array.from({ length: slots }, () => []);
  for (let k = 0; k < RING; k++) {
    const k2 = (k + 1) % RING;
    const band = k <= 8 ? k : k === 17 ? 0 : 17 - k;
    const base = pos.length / 3;
    for (let i = 0; i < Z.length; i++) pos.push(...ring[i][k], ...ring[i][k2]);
    for (let i = 0; i < Z.length - 1; i++) {
      const a = base + i * 2, b = a + 1, c = a + 2, d = a + 3;
      groups[classify(band, (Z[i] + Z[i + 1]) / 2)].push(a, b, c, b, d, c);
    }
  }
  const cap = (i, flip, slot) => {
    const base = pos.length / 3;
    for (const p of ring[i]) pos.push(...p);
    const s = section(Z[i]);
    const ci = pos.length / 3;
    pos.push(0, (s[0][1] + s[9][1]) / 2, Z[i]);
    for (let k = 0; k < RING; k++) {
      const a = base + k, b = base + ((k + 1) % RING);
      if (flip) groups[slot].push(ci, b, a); else groups[slot].push(ci, a, b);
    }
  };
  cap(0, true, capBack);
  cap(Z.length - 1, false, capFront);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const index = [];
  groups.forEach((list, slot) => { g.addGroup(index.length, list.length, slot); index.push(...list); });
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// sorted unique slice positions: even spacing + extra exact positions + dense around wheel arches
export function slicePositions(zmin, zmax, count, extra = [], arches = []) {
  const zs = new Set();
  for (let i = 0; i <= count; i++) zs.add(+(zmin + (zmax - zmin) * (i / count)).toFixed(4));
  for (const z of extra) zs.add(+z.toFixed(4));
  for (const [wz, r] of arches) for (let k = -12; k <= 12; k++) zs.add(+(wz + (r * k) / 12.2).toFixed(4));
  return [...zs].filter((z) => z >= zmin && z <= zmax).sort((a, b) => a - b);
}

// ---------------------------------------------------------------- textures
export function tyreTexture(knobs = 28, chunky = false) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#1b1b1b'; x.fillRect(0, 0, 512, 128);
  const w = 512 / knobs;
  for (let i = 0; i < knobs; i++) {
    const u = i * w;
    x.fillStyle = '#2e2e2e';
    if (chunky) {
      x.fillRect(u + 2, 22, w * 0.55, 34); x.fillRect(u + w * 0.35, 70, w * 0.55, 34);
      x.fillRect(u + w * 0.1, 8, w * 0.35, 12); x.fillRect(u + w * 0.5, 108, w * 0.35, 12);
    } else {
      x.fillRect(u + 2, 40, w * 0.65, 20); x.fillRect(u + w * 0.5, 66, w * 0.65, 20);
      x.fillStyle = '#333';
      x.fillRect(u + 4, 30, w * 0.33, 8); x.fillRect(u + w * 0.6, 90, w * 0.33, 8);
    }
  }
  x.fillStyle = '#444';
  for (let i = 0; i < 4; i++) { x.fillRect(i * 128 + 20, 2, 70, 4); x.fillRect(i * 128 + 20, 122, 70, 4); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

export function numberTexture(num, ring, text = '#111', bg = '#ffffff') {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = bg;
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

export function stripTexture(label, bg = '#121212', fg = '#ffffff') {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 96;
  const x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, 1024, 96);
  x.fillStyle = fg;
  x.font = 'bold 64px system-ui, sans-serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(label, 512, 52);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------------------------------------------------------- wheels
// A wheel "kit": shared geometry/materials, and build(side) makes one tyre+rim group.
export function makeWheelKit(o) {
  const R = o.radius, W = o.width ?? 0.27, rimR = o.rimRadius ?? R * 0.65;
  const h = W / 2;
  const prof = [[rimR + 0.01, -h * 0.85], [rimR + 0.05, -h], [R - 0.025, -h * 0.97], [R - 0.005, -h * 0.8], [R, -h * 0.45],
    [R + 0.003, 0], [R, h * 0.45], [R - 0.005, h * 0.8], [R - 0.025, h * 0.97], [rimR + 0.05, h], [rimR + 0.01, h * 0.85]];
  const tyreGeo = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 44).rotateZ(Math.PI / 2);
  const tex = tyreTexture(o.knobs ?? 28, o.chunky);
  const tyreMat = new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 3, roughness: 0.95 });
  const rimMat = new THREE.MeshStandardMaterial({ color: o.rimColor ?? 0xf2f2f2, roughness: 0.3, metalness: 0.5 });
  if (o.envMap) { rimMat.envMap = o.envMap; rimMat.envMapIntensity = 0.8; }
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x3a3a3a, roughness: 0.5, metalness: 0.6 });
  const discMat = new THREE.MeshStandardMaterial({ color: 0x8c8c8c, roughness: 0.35, metalness: 0.9 });
  const caliperMat = new THREE.MeshStandardMaterial({ color: o.caliper ?? 0xd8261a, roughness: 0.45 });
  const boltMat = new THREE.MeshStandardMaterial({ color: 0xbfbfbf, roughness: 0.3, metalness: 0.9 });

  const face = h * 0.55;                                      // how far out the spokes sit
  const barrelGeo = new THREE.CylinderGeometry(rimR, rimR, W * 0.82, 26, 1, true).rotateZ(Math.PI / 2);
  const parts = [];
  const n = o.spokes ?? 6;
  for (let k = 0; k < n; k++) {
    const s = new THREE.BoxGeometry(0.03, rimR * 0.85, rimR * 0.24).translate(face, rimR * 0.5, 0);
    s.rotateX((k / n) * Math.PI * 2);
    parts.push(s);
  }
  parts.push(new THREE.CylinderGeometry(rimR * 0.24, rimR * 0.26, 0.05, 14).rotateZ(Math.PI / 2).translate(face, 0, 0));
  parts.push(new THREE.TorusGeometry(rimR * 0.97, 0.014, 6, 30).rotateY(Math.PI / 2).translate(h * 0.75, 0, 0));
  const rimGeo = mergeGeometries(parts.map((g) => g.toNonIndexed()));
  let boltGeo = null;
  if (o.beadlock) {                                           // ring of bolts around a beadlock ring
    const bolts = [new THREE.TorusGeometry(rimR * 1.02, 0.03, 6, 34).rotateY(Math.PI / 2).translate(h * 0.82, 0, 0)];
    for (let k = 0; k < 20; k++) {
      const a = (k / 20) * Math.PI * 2;
      bolts.push(new THREE.CylinderGeometry(0.012, 0.012, 0.03, 6).rotateZ(Math.PI / 2).translate(h * 0.86, Math.cos(a) * rimR * 1.02, Math.sin(a) * rimR * 1.02));
    }
    boltGeo = mergeGeometries(bolts.map((g) => g.toNonIndexed()));
  }
  const discGeo = new THREE.CylinderGeometry(rimR * 0.74, rimR * 0.74, 0.025, 24).rotateZ(Math.PI / 2).translate(-0.03, 0, 0);
  const caliperGeo = new THREE.BoxGeometry(0.06, rimR * 0.5, 0.07);

  const build = (side) => {
    const flip = new THREE.Group();
    if (side < 0) flip.rotation.y = Math.PI;                  // rim faces outward on both sides
    const t = new THREE.Mesh(tyreGeo, tyreMat); t.castShadow = true; flip.add(t);
    flip.add(new THREE.Mesh(barrelGeo, barrelMat));
    flip.add(new THREE.Mesh(rimGeo, rimMat));
    if (boltGeo) flip.add(new THREE.Mesh(boltGeo, boltMat));
    return flip;
  };
  return { build, discGeo, discMat, caliperGeo, caliperMat, rimR };
}

// Builds 4 wheels (FL, FR, RL, RR) on `root`. Each is { steer, spin }:
// steer turns for steering, spin rolls; positions are set every frame from the physics.
export function makeWheels(root, o) {
  const frontKit = makeWheelKit(o);
  const rearKit = o.rear ? makeWheelKit({ ...o, ...o.rear }) : frontKit;   // optional different rear tyres
  const wheels = [];
  for (const [n, side] of [1, -1, 1, -1].entries()) {
    const kit = n >= 2 ? rearKit : frontKit;
    const steer = new THREE.Group(), spin = new THREE.Group();
    steer.add(spin);
    const flip = kit.build(side);
    flip.add(new THREE.Mesh(kit.discGeo, kit.discMat));
    spin.add(flip);
    const cal = new THREE.Mesh(kit.caliperGeo, kit.caliperMat);   // caliper doesn't spin
    cal.position.set(side * -0.02, kit.rimR * 0.45, -kit.rimR * 0.45);
    steer.add(cal);
    root.add(steer);
    wheels.push({ steer, spin, side });
  }
  wheels.kit = frontKit;
  return wheels;
}

// ---------------------------------------------------------------- linkages (suspension arms, cage tubes)
const UP = new THREE.Vector3(0, 1, 0), tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
// a unit-height cylinder/box stretched between two points every frame
export function linkMesh(radius, mat, box = false) {
  const g = box ? new THREE.BoxGeometry(radius * 2, 1, radius * 2) : new THREE.CylinderGeometry(radius, radius, 1, 8);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  return m;
}
export function setLink(m, a, b) {
  tmpA.copy(a); tmpB.copy(b);
  const len = tmpA.distanceTo(tmpB) || 1e-3;
  m.position.copy(tmpA).add(tmpB).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, tmpB.sub(tmpA).divideScalar(len));
  m.scale.set(1, len, 1);
}

// ---------------------------------------------------------------- first-person cockpit bits
// A steering wheel on a tilted column. Returns the part that turns: set its rotation.z to steer.
export function steeringWheel(parent, x, y, z, tilt, mat, r = 0.17) {
  const column = new THREE.Group();
  column.position.set(x, y, z); column.rotation.x = tilt;
  parent.add(column);
  const spin = new THREE.Group();
  column.add(spin);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.022, 8, 28), mat);
  rim.castShadow = true;
  spin.add(rim);
  for (const a of [Math.PI / 2, Math.PI / 2 + 2.1, Math.PI / 2 - 2.1]) {
    const sp = new THREE.Mesh(new THREE.BoxGeometry(0.03, r * 0.9, 0.016), mat);
    sp.position.set(Math.cos(a) * r * 0.45, -Math.sin(a) * r * 0.45, 0); sp.rotation.z = Math.PI / 2 - a;
    spin.add(sp);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.05, 14).rotateX(Math.PI / 2), mat);
  spin.add(hub);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.3, 8).rotateX(Math.PI / 2).translate(0, 0, 0.17), mat);
  column.add(shaft);
  return spin;
}

// The inside of a car body. Bodies are only drawn from outside, so from the driver's seat the roof
// and pillars would vanish; this draws the same shape from inside in dark trim (windows left clear).
export function cockpitSkin(shell, glassIndex = 3, color = 0x4a4a50) {
  const trim = new THREE.MeshStandardMaterial({ color, roughness: 0.92, side: THREE.BackSide });
  const none = new THREE.MeshBasicMaterial({ visible: false });
  const mats = Array.isArray(shell.material) ? shell.material.map((_, i) => (i === glassIndex ? none : trim)) : trim;
  const skin = new THREE.Mesh(shell.geometry, mats);
  skin.position.copy(shell.position); skin.rotation.copy(shell.rotation); skin.scale.copy(shell.scale);
  skin.receiveShadow = true;
  skin.userData.cockpitSkin = true;
  shell.parent.add(skin);
  return skin;
}

// where the driver's eyes are
export function eyeAt(parent, x, y, z) {
  const eye = new THREE.Object3D();
  eye.position.set(x, y, z);
  parent.add(eye);
  return eye;
}
