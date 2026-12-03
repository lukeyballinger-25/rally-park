// Garage preview: a separate little 3D scene with the selected vehicle slowly turning on a platform.
import * as THREE from 'three';

// put a model's wheels where they sit when parked (no physics). Returns the suspension sag.
export function restWheels(vis, sp) {
  const w = sp.wheels;
  const sag = Math.min(w.rest * 0.6, 9.81 / (4 * sp.suspension.stiffness));
  const place = (k, x, z, rest) => vis.wheels[k].steer.position.set(x, -(rest - sag), z);
  const restR = w.radiusRear ? w.rest - (w.radiusRear - w.radius) : w.rest, xr = w.xRear ?? w.x;
  place(0, w.x, w.zFront, w.rest); place(1, -w.x, w.zFront, w.rest);
  place(2, xr, w.zRear, restR); place(3, -xr, w.zRear, restR);
  vis.update?.({ dt: 0.016, steer: 0, accL: 0, air: false, throttle: 0, brake: 0 });
  return sag;
}

export function createGarage(renderer, envMap, vehicles) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x16181d);
  scene.fog = new THREE.Fog(0x16181d, 14, 30);
  const camera = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 0.1, 100);

  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x2a2622, 1.3));
  const key = new THREE.DirectionalLight(0xffffff, 2.6);
  key.position.set(5, 8, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 30 });
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fc4ff, 1.2);
  rim.position.set(-6, 3, -5);
  scene.add(rim);

  // turntable floor with a soft spotlight-style gradient
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(128, 128, 10, 128, 128, 128);
  grad.addColorStop(0, '#3a3e47'); grad.addColorStop(0.6, '#22252c'); grad.addColorStop(1, '#16181d');
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
  const floorTex = new THREE.CanvasTexture(c); floorTex.colorSpace = THREE.SRGBColorSpace;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(12, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.9 }));
  floor.receiveShadow = true;
  scene.add(floor);
  const ring = new THREE.Mesh(new THREE.RingGeometry(3.6, 3.66, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x4a4f59 }));
  ring.position.y = 0.005;
  scene.add(ring);

  const turntable = new THREE.Group();
  scene.add(turntable);
  const cache = new Map();
  let current = null, size = 1;

  // build a vehicle model resting on its wheels (no physics) and centred on the turntable
  function model(i) {
    if (cache.has(i)) return cache.get(i);
    const def = vehicles[i], sp = def.spec, w = sp.wheels;
    const vis = def.build(sp, undefined, envMap);
    const sag = restWheels(vis, sp);
    const groundY = -(w.rest - sag) - w.radius;
    const holder = new THREE.Group();
    vis.root.position.set(0, -groundY, -(w.zFront + w.zRear) / 2);
    holder.add(vis.root);
    holder.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    const entry = { holder, size: sp.camera.dist / 7.2 };
    cache.set(i, entry);
    return entry;
  }

  return {
    show(i) {
      if (current) turntable.remove(current.holder);
      current = model(i);
      turntable.add(current.holder);
      size = current.size;
    },
    render(dt) {
      turntable.rotation.y += dt * 0.35;
      const d = 10 * size;
      camera.aspect = innerWidth / innerHeight;
      camera.position.set(d * 0.72, 1.7 * size + 0.5, d * 0.72);
      // shift the view so the car sits right of centre (info panel is on the left)
      camera.lookAt(-1.25 * size, 0.35 * size, 1.25 * size);
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    },
  };
}
