import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { buildGreenField } from './maps/greenField.js';
import { FlyCamera } from './flyCam.js';

// ---------------------------------------------------------------- quality
const params = new URLSearchParams(location.search);
const quality = params.get('q') || localStorage.getItem('rp-quality') || 'high';
const Q = quality === 'low'
  ? { pixelRatio: 1, shadowMap: 1024, shadowRange: 60, antialias: false }
  : { pixelRatio: Math.min(devicePixelRatio, 1.5), shadowMap: 2048, shadowRange: 90, antialias: true };

const qBtn = document.getElementById('quality');
qBtn.textContent = `Quality: ${quality === 'low' ? 'Low' : 'High'}`;
qBtn.onclick = () => {
  localStorage.setItem('rp-quality', quality === 'low' ? 'high' : 'low');
  if (params.has('q')) location.search = ''; else location.reload();
};

// ---------------------------------------------------------------- renderer
const renderer = new THREE.WebGLRenderer({ antialias: Q.antialias, powerPreference: 'high-performance' });
renderer.setPixelRatio(Q.pixelRatio);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.1, 2000);

// ---------------------------------------------------------------- sky + light
const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 38), THREE.MathUtils.degToRad(145));

const sky = new Sky();
sky.scale.setScalar(1800);
const su = sky.material.uniforms;
su.turbidity.value = 2.2;
su.rayleigh.value = 2.2;
su.mieCoefficient.value = 0.004;
su.mieDirectionalG.value = 0.8;
su.sunPosition.value.copy(sunDir);
scene.add(sky);

const FOG = new THREE.Color(0xaec6df);
scene.fog = new THREE.Fog(FOG, 140, 620);

const hemi = new THREE.HemisphereLight(0xcfe3ff, 0x5b5236, 1.1);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff0d8, 3.2);
sun.castShadow = true;
sun.shadow.mapSize.set(Q.shadowMap, Q.shadowMap);
const sc = sun.shadow.camera;
sc.left = sc.bottom = -Q.shadowRange; sc.right = sc.top = Q.shadowRange;
sc.near = 1; sc.far = 600;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.6;
scene.add(sun, sun.target);

// ---------------------------------------------------------------- map
const t0 = performance.now();
const map = buildGreenField({ quality });
scene.add(map.group);
console.log(`map built in ${(performance.now() - t0).toFixed(0)} ms`);

// ---------------------------------------------------------------- camera
const fly = new FlyCamera(camera, renderer.domElement, map.heightAt);
const goView = (i) => {
  const v = map.viewpoints[i];
  fly.setView(new THREE.Vector3(...v.pos), new THREE.Vector3(...v.look));
};
goView(0);
addEventListener('keydown', (e) => {
  const n = parseInt(e.key, 10);
  if (n >= 1 && n <= map.viewpoints.length) goView(n - 1);
});

// keep the shadow box centred where the camera is looking, snapped to texels to stop shimmering
const focus = new THREE.Vector3(), fwd = new THREE.Vector3();
function updateSun() {
  camera.getWorldDirection(fwd);
  fwd.y = 0; fwd.normalize();
  focus.copy(camera.position).addScaledVector(fwd, Q.shadowRange * 0.6);
  const texel = (Q.shadowRange * 2) / Q.shadowMap;
  focus.x = Math.round(focus.x / texel) * texel;
  focus.z = Math.round(focus.z / texel) * texel;
  focus.y = map.heightAt(focus.x, focus.z);
  sun.target.position.copy(focus);
  sun.position.copy(focus).addScaledVector(sunDir, 300);
}

// ---------------------------------------------------------------- loop
const fpsEl = document.getElementById('fps');
let frames = 0, fpsT = 0, last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  fly.update(dt);
  updateSun();
  renderer.render(scene, camera);

  frames++; fpsT += dt;
  if (fpsT >= 0.5) { fpsEl.textContent = `${Math.round(frames / fpsT)} fps`; frames = 0; fpsT = 0; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

document.getElementById('loading').classList.add('hide');
window.__rp = { map, camera, renderer, goView }; // handy for debugging in the console
