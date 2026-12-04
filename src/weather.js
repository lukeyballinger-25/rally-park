// Weather + day/night. Everything runs off the real clock, so every player on a map sees the
// same time of day and the same weather without any network traffic.
//
//  - Day/night: a 24 minute cycle. Night keeps the world bright ("fullbright"): the moon light and
//    a strong blue sky fill keep everything easy to see; only the sky goes dark with stars and a moon.
//  - Weather changes every 5 minutes, picked per map: rain and thunderstorms on Green Field,
//    sandstorms in the canyon, snow and blizzards on the mountain. Fog distance never changes,
//    so you can always see as far as before.
//  - grip: snow and sandstorms make the ground slippier (multiplies tyre grip). Rain doesn't.
import * as THREE from 'three';

const DAY = 24 * 60;              // seconds per full day
const DAY_PART = 0.65;            // share of the cycle that is daytime
const PERIOD = 5 * 60;            // seconds per weather spell
const FADE = 25;                  // seconds to fade between spells

// kind: what falls. grip: tyre grip in full strength. dim: how much the sun is hidden. tint: fog/sky tint
const TYPES = {
  clear:     { label: 'Clear', icon: '☀', fall: null, grip: 1, dim: 0, wind: 0 },
  rain:      { label: 'Rain', icon: '🌧', fall: 'rain', count: 1, grip: 1, dim: 0.45, wind: 3, tint: 0x9aa6b2 },
  storm:     { label: 'Thunderstorm', icon: '⛈', fall: 'rain', count: 1.6, grip: 1, dim: 0.65, wind: 7, tint: 0x7f8a99, lightning: true },
  sandstorm: { label: 'Sandstorm', icon: '🌪', fall: 'sand', count: 1.8, grip: 0.88, dim: 0.5, wind: 22, tint: 0xd2a874 },
  snow:      { label: 'Snow', icon: '🌨', fall: 'snow', count: 1, grip: 0.86, dim: 0.35, wind: 2, tint: 0xd8e2ee },
  blizzard:  { label: 'Blizzard', icon: '❄', fall: 'snow', count: 1.8, grip: 0.76, dim: 0.6, wind: 16, tint: 0xc9d5e4 },
};
const MAP_WEATHER = {
  green:  [['clear', 5], ['rain', 3], ['storm', 2]],
  canyon: [['clear', 6], ['sandstorm', 3], ['storm', 1]],
  snow:   [['clear', 4], ['snow', 4], ['blizzard', 2]],
  freeway: [['clear', 6], ['rain', 3], ['storm', 1]],
};

const hash = (n) => { let x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class Weather {
  constructor({ scene, sky, sun, hemi, fog, env, mapId, quality, params }) {
    Object.assign(this, { scene, sky, sun, hemi, fog, env, mapId });
    this.base = {
      sunColor: sun.color.clone(), sunI: sun.intensity, hemiI: hemi.intensity,
      hemiSky: hemi.color.clone(), hemiGround: hemi.groundColor.clone(), fog: fog.color.clone(),
      turbidity: sky.material.uniforms.turbidity.value, rayleigh: sky.material.uniforms.rayleigh.value,
    };
    this.maxElev = THREE.MathUtils.degToRad(Math.max(40, env.sunElevation + 15));
    this.azimuth0 = THREE.MathUtils.degToRad(145);
    this.timeOffset = 0;            // dev: shift the clock
    this.forced = params?.get('weather') || null;
    if (params?.get('time')) this.timeOffset = (+params.get('time') * DAY) - (Date.now() / 1000) % DAY;
    this.flash = 0; this.nextFlash = 5; this.thunder = [];
    this.night = 0; this.kind = 'clear'; this.amount = 0;
    this.sunDir = new THREE.Vector3();
    this.buildSky();
    this.buildFall(quality === 'low' ? 0.5 : 1);
  }

  // ---------------------------------------------------------------- night sky: a dark dome, stars, a moon
  buildSky() {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1700, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, transparent: true, depthWrite: false, fog: false,
      uniforms: { a: { value: 0 }, top: { value: new THREE.Color(0x0b1430) }, horizon: { value: new THREE.Color(0x34476e) } },
      vertexShader: 'varying vec3 vP; void main() { vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float a; uniform vec3 top, horizon; varying vec3 vP; void main() { float h = clamp(vP.y * 2.2, 0.0, 1.0); gl_FragColor = vec4(mix(horizon, top, h), a); }',
    }));
    dome.renderOrder = -2;
    dome.frustumCulled = false;
    this.dome = dome;
    const n = 1400, pos = new Float32Array(n * 3), size = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const u = hash(i + 1) * 2 - 1, th = hash(i + 999) * Math.PI * 2, y = Math.abs(u) * 0.95 + 0.05, r = Math.sqrt(1 - y * y);
      pos.set([Math.cos(th) * r * 1600, y * 1600, Math.sin(th) * r * 1600], i * 3);
      size[i] = 1.2 + hash(i + 77) * 2.4;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    sg.setAttribute('size', new THREE.BufferAttribute(size, 1));
    this.stars = new THREE.Points(sg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, uniforms: { a: { value: 0 } },
      vertexShader: 'attribute float size; void main() { gl_PointSize = size; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float a; void main() { vec2 c = gl_PointCoord - 0.5; float d = 1.0 - smoothstep(0.2, 0.5, length(c)); gl_FragColor = vec4(vec3(1.0), d * a); }',
    }));
    this.stars.renderOrder = -1; this.stars.frustumCulled = false;
    const moonTex = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 20, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255,255,245,1)'); gr.addColorStop(0.42, 'rgba(240,244,255,1)'); gr.addColorStop(0.5, 'rgba(200,215,255,0.35)'); gr.addColorStop(1, 'rgba(160,180,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      return new THREE.CanvasTexture(c);
    })();
    this.moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTex, transparent: true, depthWrite: false, fog: false }));
    this.moon.scale.setScalar(150); this.moon.renderOrder = -1;
    this.skyGroup = new THREE.Group();
    this.skyGroup.add(dome, this.stars, this.moon);
    this.scene.add(this.skyGroup);
  }

  // ---------------------------------------------------------------- rain / snow / sand round the camera
  // Each drop has a fixed random spot in a box; the shader moves it with time and wraps it round the camera.
  buildFall(q) {
    const BOX = new THREE.Vector3(90, 50, 90);
    const make = (n, lines) => {
      const verts = lines ? 2 : 1, seed = new Float32Array(n * verts * 4);
      for (let i = 0; i < n; i++) for (let v = 0; v < verts; v++) seed.set([hash(i * 3 + 1), hash(i * 3 + 2), hash(i * 3 + 3), lines ? v : hash(i + 0.5)], (i * verts + v) * 4);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * verts * 3), 3));
      g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, fog: false,
        uniforms: { time: { value: 0 }, center: { value: new THREE.Vector3() }, box: { value: BOX }, vel: { value: new THREE.Vector3() },
          amount: { value: 0 }, color: { value: new THREE.Color() }, size: { value: 1 }, alpha: { value: 0.5 }, streak: { value: 0.05 }, shelter: { value: 0 } },
        vertexShader: `
          attribute vec4 seed; uniform float time, amount, size, streak, shelter; uniform vec3 center, box, vel; varying float vA;
          void main() {
            vec3 p = seed.xyz * box + vel * time * (0.85 + 0.3 * seed.y);
            p = mod(p - center + box * 0.5, box) - box * 0.5 + center;
            ${lines ? 'p -= vel * streak * seed.w; p.y += sin(time * 2.0 + seed.z * 30.0) * 0.4 * step(abs(vel.y), 5.0);' : 'p.x += sin(time * 1.3 + seed.x * 40.0) * 0.6; p.z += cos(time * 1.1 + seed.z * 40.0) * 0.6;'}
            vA = step(seed.${lines ? 'x' : 'w'}, amount) * (1.0 - smoothstep(0.3, 0.5, length((p - center) / box)));
            vA *= step(shelter, length(p - center));               // none inside the car you're sitting in
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = clamp(size * 300.0 / max(1.0, -mv.z), 1.0, 4.5);
          }`,
        fragmentShader: lines
          ? 'uniform vec3 color; uniform float alpha; varying float vA; void main() { if (vA < 0.01) discard; gl_FragColor = vec4(color, alpha * vA); }'
          : 'uniform vec3 color; uniform float alpha; varying float vA; void main() { if (vA < 0.01) discard; float d = 1.0 - smoothstep(0.15, 0.5, length(gl_PointCoord - 0.5)); gl_FragColor = vec4(color, alpha * vA * d); }',
      });
      const obj = lines ? new THREE.LineSegments(g, mat) : new THREE.Points(g, mat);
      obj.frustumCulled = false; obj.visible = false; obj.renderOrder = 5;
      this.scene.add(obj);
      return obj;
    };
    this.fall = {
      rain: make(Math.round(9000 * q), true),
      snow: make(Math.round(16000 * q), false),
      sand: make(Math.round(14000 * q), true),
    };
    this.fall.rain.material.uniforms.color.value.set(0xc4d2e4); this.fall.rain.material.uniforms.alpha.value = 0.42;
    this.fall.snow.material.uniforms.color.value.set(0xffffff); this.fall.snow.material.uniforms.alpha.value = 0.9; this.fall.snow.material.uniforms.size.value = 0.35;
    this.fall.sand.material.uniforms.color.value.set(0xd9b27c); this.fall.sand.material.uniforms.alpha.value = 0.38; this.fall.sand.material.uniforms.streak.value = 0.06;
  }

  // what the weather is at clock time t (seconds): { type, amount 0..1 }
  spell(t) {
    if (this.forced && TYPES[this.forced]) return { type: this.forced, amount: 1 };
    const list = MAP_WEATHER[this.mapId] || MAP_WEATHER.green;
    const pick = (n) => {
      const total = list.reduce((a, [, w]) => a + w, 0);
      let r = hash(n * 7.13 + this.mapId.length * 3.7) * total;
      for (const [k, w] of list) { r -= w; if (r <= 0) return k; }
      return list[0][0];
    };
    const n = Math.floor(t / PERIOD), into = t - n * PERIOD;
    const cur = pick(n), prev = pick(n - 1), next = pick(n + 1);
    // fade in at the start (unless it carries on from the last spell), fade out at the end
    let amount = 1;
    if (cur !== prev) amount = Math.min(amount, smooth(0, FADE, into));
    if (cur !== next) amount = Math.min(amount, smooth(PERIOD, PERIOD - FADE, into));
    return { type: cur, amount: cur === 'clear' ? 0 : amount };
  }

  get grip() { const T = TYPES[this.kind]; return 1 - (1 - T.grip) * this.amount; }
  get label() {
    const T = TYPES[this.kind];
    const night = this.night > 0.5;
    return { icon: this.kind === 'clear' ? (night ? '🌙' : '☀') : T.icon, text: this.kind === 'clear' ? (night ? 'Night' : 'Clear') : T.label, night };
  }

  update(dt, camPos, audio) {
    const t = Date.now() / 1000 + this.timeOffset;
    // ---- sun and moon
    const phase = (t % DAY) / DAY;
    const elev = phase < DAY_PART ? Math.sin(Math.PI * phase / DAY_PART) : -Math.sin(Math.PI * (phase - DAY_PART) / (1 - DAY_PART));
    const sunEl = Math.max(-0.2, elev) * this.maxElev;
    const az = this.azimuth0 + (phase - DAY_PART / 2) * Math.PI * 2;
    this.sunDir.setFromSphericalCoords(1, Math.PI / 2 - sunEl, az);
    const moonDir = new THREE.Vector3().setFromSphericalCoords(1, Math.PI / 2 - Math.max(0.05, -elev) * 0.9, az + Math.PI);
    this.night = smooth(0.06, -0.08, elev);
    const twilight = 1 - smooth(0, 0.28, Math.abs(elev));               // warm light near sunrise/sunset

    // ---- weather
    const sp = this.spell(t);
    this.kind = sp.type; this.amount += (sp.amount - this.amount) * Math.min(1, dt * 0.8);
    const T = TYPES[this.kind], A = this.amount, dim = T.dim * A;

    // ---- lights: night stays bright ("fullbright"), just bluer
    const N = this.night, B = this.base;
    const lightDir = N > 0.5 ? moonDir : this.sunDir;
    this.lightDir = lightDir;
    const sunCol = B.sunColor.clone().lerp(new THREE.Color(0xffb27a), twilight * (1 - N) * 0.8).lerp(new THREE.Color(0xbcd0ff), N);
    this.sun.color.copy(sunCol);
    this.sun.intensity = (B.sunI * (1 - N) + 1.7 * N) * (1 - dim) * (0.55 + 0.45 * (1 - twilight * (1 - N)));
    this.hemi.intensity = B.hemiI * (1 + 0.45 * N + 0.25 * dim) + this.flash * 3;
    this.hemi.color.copy(B.hemiSky).lerp(new THREE.Color(0x9fb6ff), N * 0.85);
    this.hemi.groundColor.copy(B.hemiGround).lerp(new THREE.Color(0x4a5878), N * 0.6);
    // fog colour only (never the distance): sky haze at night, weather tint
    const fogC = B.fog.clone().lerp(new THREE.Color(0x1f2a48), N * 0.9);
    if (T.tint) fogC.lerp(new THREE.Color(T.tint).lerp(new THREE.Color(0x2c3650), N * 0.7), A * 0.75);
    this.fog.color.copy(fogC);
    const su = this.sky.material.uniforms;
    su.sunPosition.value.copy(this.sunDir);
    su.turbidity.value = B.turbidity + dim * 12;
    su.rayleigh.value = B.rayleigh * (1 - dim * 0.6);

    // ---- night sky
    this.skyGroup.position.copy(camPos);
    // the dome is the night sky, and doubles as cloud cover in bad weather
    const cloud = T.tint ? dim * 0.8 : 0;
    this.dome.material.uniforms.a.value = Math.min(1, Math.max(N * 1.05, cloud));
    const hz = new THREE.Color(0x34476e), top = new THREE.Color(0x0b1430);
    if (T.tint) {
      const k = cloud / Math.max(0.001, Math.max(N, cloud)) * (1 - N * 0.5);
      hz.lerp(new THREE.Color(T.tint).multiplyScalar(1 - N * 0.6), k);
      top.lerp(new THREE.Color(T.tint).multiplyScalar(0.8 - N * 0.5), k);
    }
    this.dome.material.uniforms.horizon.value.copy(hz);
    this.stars.material.uniforms.a.value = N * (1 - A);
    this.moon.position.copy(moonDir).multiplyScalar(1450);
    this.moon.material.opacity = N * (1 - A * 0.85);
    this.dome.material.uniforms.top.value.copy(top).offsetHSL(0, 0, this.flash * 0.5);

    // ---- falling rain / snow / sand
    for (const [k, obj] of Object.entries(this.fall)) {
      const on = T.fall === k && A > 0.01;
      obj.visible = on;
      if (!on) continue;
      const u = obj.material.uniforms;
      u.time.value = t % 1000;
      u.center.value.copy(camPos);
      u.shelter.value = this.shelter || 0;
      u.amount.value = A * Math.min(1, (T.count ?? 1) / 1.8);
      const w = T.wind;
      if (k === 'rain') { u.vel.value.set(w * 0.7, -26, w * 0.3); u.streak.value = 0.045; }
      else if (k === 'snow') { u.vel.value.set(w, -3.2 - w * 0.12, w * 0.35); }
      else { u.vel.value.set(w, -0.8, w * 0.45); u.streak.value = 0.06; }
      if (k === 'snow') obj.material.uniforms.color.value.set(N > 0.5 ? 0xdfe8ff : 0xffffff);
    }

    // ---- lightning
    this.flash = Math.max(0, this.flash - dt * 6);
    if (T.lightning && A > 0.5) {
      this.nextFlash -= dt;
      if (this.nextFlash <= 0) {
        this.flash = 0.6 + Math.random() * 0.4;
        this.nextFlash = 5 + Math.random() * 11;
        this.thunder.push(0.6 + Math.random() * 2);
      }
    }
    this.thunder = this.thunder.map((d) => d - dt);
    if (this.thunder.some((d) => d <= 0)) audio?.thunder?.();
    this.thunder = this.thunder.filter((d) => d > 0);
    audio?.weather?.(T.fall === 'rain' ? A * (T.count ?? 1) : 0, (T.wind / 22) * A);
  }
}
