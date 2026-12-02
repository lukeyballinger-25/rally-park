// Rally hatchback built in code (placeholder until we import a real 3D model).
// Local axes match the physics: +z forward, +y up, +x left. Origin = physics body origin.
import * as THREE from 'three';

export function buildRallyCar(spec, { color = 0xf4f4f2, stripe = 0x1d5fd6, accent = 0xf06a1d } = {}) {
  const root = new THREE.Group();
  const body = new THREE.Group();          // chassis parts (moves with the physics body)
  root.add(body);

  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.1 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: stripe, roughness: 0.4 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.4 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x141a22, roughness: 0.1, metalness: 0.6 });
  const black = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.8 });
  const W = 1.74; // body width

  // lower body: side profile (z, y) extruded across the full width
  const lower = extrudeProfile([
    [-2.0, -0.1], [1.92, -0.1], [2.05, 0.12], [2.0, 0.38], [0.8, 0.52], [-1.75, 0.57], [-2.03, 0.32],
  ], W - 0.12, 0.06);
  addMesh(body, lower, paint);
  // cabin: narrower than the body so the sides lean in
  const CW = W - 0.3;
  addMesh(body, extrudeProfile([[0.84, 0.5], [0.06, 0.93], [-1.12, 0.93], [-1.8, 0.5]], CW - 0.08, 0.04), paint);
  // glass: side windows poke out of the cabin sides, plus windscreen and rear screen panels
  addMesh(body, extrudeProfile([[0.62, 0.56], [0.1, 0.875], [-1.06, 0.875], [-1.58, 0.56]], CW + 0.02, 0), glass);
  addQuad(body, glass, [0.8, 0.54], [0.12, 0.92], CW - 0.12, 0.045);
  addQuad(body, glass, [-1.16, 0.91], [-1.76, 0.53], CW - 0.14, 0.045);

  // livery stripes along both sides + bonnet/roof stripe
  for (const sx of [-1, 1]) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.14, 3.6), stripeMat);
    s.position.set(sx * (W / 2 + 0.005), 0.3, 0);
    body.add(s);
    const a = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.05, 3.6), accentMat);
    a.position.set(sx * (W / 2 + 0.006), 0.2, 0);
    body.add(a);
  }
  const roofStripe = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.02, 1.1), stripeMat);
  roofStripe.position.set(0, 0.985, -0.5);
  body.add(roofStripe);

  // bumpers, skirts, spoiler, roof vent, mud flaps
  addBox(body, black, [W + 0.04, 0.2, 0.25], [0, 0.0, 1.98]);
  addBox(body, black, [W + 0.04, 0.2, 0.22], [0, 0.0, -1.98]);
  addBox(body, black, [0.06, 0.12, 2.2], [W / 2 + 0.02, -0.06, -0.05]);
  addBox(body, black, [0.06, 0.12, 2.2], [-W / 2 - 0.02, -0.06, -0.05]);
  addBox(body, accentMat, [W - 0.2, 0.05, 0.36], [0, 1.03, -1.3]);             // spoiler wing
  addBox(body, black, [0.06, 0.14, 0.06], [0.5, 0.95, -1.27]);
  addBox(body, black, [0.06, 0.14, 0.06], [-0.5, 0.95, -1.27]);
  addBox(body, black, [0.34, 0.07, 0.3], [0, 0.97, 0.0]);                        // roof vent
  for (const sx of [-1, 1]) for (const z of [0.85, -1.62]) addBox(body, black, [0.22, 0.3, 0.03], [sx * 0.72, -0.12, z]);
  for (const sx of [-1, 1]) addBox(body, paint, [0.14, 0.08, 0.1], [sx * (CW / 2 + 0.08), 0.6, 0.7]); // mirrors

  // lights
  const head = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4d0, emissiveIntensity: 0.6 });
  const tail = new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff1a1a, emissiveIntensity: 0.4 });
  for (const sx of [-1, 1]) {
    addBox(body, head, [0.34, 0.12, 0.04], [sx * 0.58, 0.3, 2.02]);
    addBox(body, tail, [0.3, 0.12, 0.04], [sx * 0.6, 0.42, -2.03]);
    // rally spot lights on the bumper
    const spot = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 14).rotateX(Math.PI / 2), head);
    spot.position.set(sx * 0.3, 0.06, 2.12);
    body.add(spot);
  }
  addBox(body, black, [0.52, 0.13, 0.02], [0, 0.08, 2.115]); // plate

  // wheels (positioned every frame from the suspension)
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x202020, roughness: 0.95 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xd8d8d8, roughness: 0.3, metalness: 0.8 });
  const r = spec.wheels.radius;
  const tyreGeo = new THREE.CylinderGeometry(r, r, 0.27, 22).rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(r * 0.62, r * 0.62, 0.28, 16).rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.29, r * 1.15, 0.06);
  const wheels = [];
  for (let i = 0; i < 4; i++) {
    const steer = new THREE.Group();   // rotates for steering
    const spin = new THREE.Group();    // rotates as it rolls
    steer.add(spin);
    spin.add(withShadow(new THREE.Mesh(tyreGeo, tyreMat)));
    spin.add(new THREE.Mesh(rimGeo, rimMat));
    for (let k = 0; k < 3; k++) {
      const sp = new THREE.Mesh(spokeGeo, accentMat);
      sp.rotation.x = (k * Math.PI) / 3;
      spin.add(sp);
    }
    root.add(steer);                   // wheels stay put while the body leans
    wheels.push({ steer, spin });
  }

  return { root, body, wheels };
}

function extrudeProfile(points, width, bevel) {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3 });
  g.translate(0, 0, -width / 2);
  g.rotateY(-Math.PI / 2);
  return g;
}
function withShadow(m) { m.castShadow = true; m.receiveShadow = true; return m; }
function addMesh(parent, geo, mat) { const m = withShadow(new THREE.Mesh(geo, mat)); parent.add(m); return m; }
function addBox(parent, mat, size, pos) {
  const m = withShadow(new THREE.Mesh(new THREE.BoxGeometry(...size), mat));
  m.position.set(...pos);
  parent.add(m);
  return m;
}
// a flat panel from point a to point b (in z,y) across the width, nudged outward by `out`
function addQuad(parent, mat, a, b, width, out) {
  const dz = b[0] - a[0], dy = b[1] - a[1];
  const len = Math.hypot(dz, dy);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(width, len), mat);
  const nz = dy / len, ny = -dz / len;                // outward normal (pointing away from the car)
  m.position.set(0, (a[1] + b[1]) / 2 + ny * out, (a[0] + b[0]) / 2 + nz * out);
  m.lookAt(m.position.x, m.position.y + ny, m.position.z + nz);
  mat.side = THREE.DoubleSide;
  parent.add(m);
  return m;
}
