// Rapier physics world built from the map data.
import RAPIER from '@dimforge/rapier3d-compat';

export async function createPhysics(map) {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 60;

  // terrain heightfield (Rapier wants the grid column-major, so transpose ours)
  const N = map.N;
  const hf = new Float32Array(N * N);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) hf[j * N + i] = map.heights[i * N + j];
  world.createCollider(
    RAPIER.ColliderDesc.heightfield(N - 1, N - 1, hf, { x: map.size, y: 1, z: map.size }).setFriction(0.9),
  );

  // wooden ramps (triangle meshes)
  for (const r of map.ramps) {
    const pos = r.geometry.attributes.position.array;
    const verts = new Float32Array(pos);
    const idx = r.geometry.index
      ? new Uint32Array(r.geometry.index.array)
      : Uint32Array.from({ length: pos.length / 3 }, (_, i) => i);
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed()
      .setTranslation(r.position.x, r.position.y, r.position.z)
      .setRotation({ w: Math.cos(r.rotationY / 2), x: 0, y: Math.sin(r.rotationY / 2), z: 0 }));
    world.createCollider(RAPIER.ColliderDesc.trimesh(verts, idx).setFriction(0.9), body);
  }

  // solid boxes (freeway barriers, pillars, buildings): turned by yaw, then tilted by pitch
  for (const b of map.boxes || []) {
    const cy = Math.cos(b.yaw / 2), sy = Math.sin(b.yaw / 2), cp = Math.cos(-b.pitch / 2), sp = Math.sin(-b.pitch / 2);
    world.createCollider(RAPIER.ColliderDesc.cuboid(b.hx, b.hy, b.hz).setTranslation(b.x, b.y, b.z)
      .setRotation({ w: cy * cp, x: cy * sp, y: sy * cp, z: -sy * sp }).setFriction(0.5));
  }

  // trees and big rocks are solid
  for (const t of map.trees) {
    world.createCollider(RAPIER.ColliderDesc.cylinder(3, t.r)
      .setTranslation(t.x, map.heightAt(t.x, t.z) + 2.8, t.z).setFriction(0.5));
  }
  for (const r of map.rocks) {
    world.createCollider(RAPIER.ColliderDesc.ball(r.r).setTranslation(r.x, r.y, r.z).setFriction(0.6));
  }

  // hay bales can be knocked around
  const rotZ = { w: Math.SQRT1_2, x: 0, y: 0, z: Math.SQRT1_2 }; // bale lies on its side
  const bales = map.bales.map((b) => {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(b.x, b.y, b.z)
      .setRotation({ x: b.q[0], y: b.q[1], z: b.q[2], w: b.q[3] })
      .setLinearDamping(0.3).setAngularDamping(0.5));
    world.createCollider(RAPIER.ColliderDesc.cylinder(0.65, 0.7).setRotation(rotZ)
      .setDensity(70).setFriction(0.8).setRestitution(0.1), body);
    body.sleep();
    return body;
  });

  return { RAPIER, world, bales };
}
