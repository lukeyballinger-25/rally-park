// Lightweight dust/dirt spray: one draw call, fixed pool of soft round particles.
import * as THREE from 'three';

export class Dust {
  constructor(scene, max = 400, o = {}) {
    this.o = { color: 0xa88563, grow: 2.2, rise: 0.25, drag: 2.2, alpha: 0.55, ...o };
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);     // remaining seconds
    this.total = new Float32Array(max);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.next = 0;

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;

    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: true,
      uniforms: { color: { value: new THREE.Color(this.o.color) }, scale: { value: innerHeight / 2 }, ...THREE.UniformsLib.fog },
      vertexShader: `
        attribute float size; attribute float alpha; varying float vA; uniform float scale;
        #include <fog_pars_vertex>
        void main() {
          vA = alpha;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * scale / -mvPosition.z;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        uniform vec3 color; varying float vA;
        #include <fog_pars_fragment>
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.1, d) * vA;
          if (a < 0.01) discard;
          gl_FragColor = vec4(color, a);
          #include <fog_fragment>
        }`,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    this.mat = mat;
    scene.add(this.points);
  }

  emit(x, y, z, vx, vy, vz, size = 1.2, life = 1.4) {
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = this.total[i] = life * (0.7 + Math.random() * 0.6);
    this.size[i] = size * (0.7 + Math.random() * 0.6);
  }

  update(dt, viewHeight) {
    this.mat.uniforms.scale.value = viewHeight / 2;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      const t = 1 - this.life[i] / this.total[i];             // 0 → 1 over its life
      const drag = Math.exp(-dt * this.o.drag);
      this.vel[i * 3] *= drag; this.vel[i * 3 + 2] *= drag;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * drag + this.o.rise * dt;   // slowly rises
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.size[i] += dt * this.o.grow;                       // puffs grow
      this.alpha[i] = Math.sin(Math.min(1, t * 4) * Math.PI / 2) * (1 - t) * this.o.alpha;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.size.needsUpdate = true;
    this.geo.attributes.alpha.needsUpdate = true;
  }
}
