// GPU point-sprite particle pools (fire, sparks, smoke, splashes)
import * as THREE from 'three';

export class Particles {
  constructor(scene, max, additive) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.size = new Float32Array(max);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.grow = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.alpha0 = new Float32Array(max);
    this.cursor = 0;
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('pcolor', this.colAttr);
    geo.setAttribute('psize', this.sizeAttr);
    this.uniforms = { scale: { value: 500 } };
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `attribute float psize; attribute vec4 pcolor; varying vec4 vColor; uniform float scale;
        void main(){ vColor = pcolor; vec4 mv = modelViewMatrix * vec4(position,1.0);
          gl_PointSize = psize > 0.0 ? clamp(psize * scale / -mv.z, 1.0, 256.0) : 0.0; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec4 vColor; void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5) discard;
          float a = smoothstep(0.5, 0.05, d); gl_FragColor = vec4(vColor.rgb, vColor.a * a); }`,
    });
    this.points = new THREE.Points(geo, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
  }

  // o: {x,y,z, vx,vy,vz, r,g,b,a, size, life, grow, drag, grav}
  emit(x, y, z, vx, vy, vz, color, a, size, life, grow = 0, drag = 0, grav = 0) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    const i3 = i * 3, i4 = i * 4;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.col[i4] = color.r; this.col[i4 + 1] = color.g; this.col[i4 + 2] = color.b; this.col[i4 + 3] = a;
    this.alpha0[i] = a;
    this.size[i] = size;
    this.life[i] = life; this.maxLife[i] = life;
    this.grow[i] = grow; this.drag[i] = drag; this.grav[i] = grav;
  }

  burst(pos, n, color, speed, size, life, opts = {}) {
    for (let k = 0; k < n; k++) {
      let vx = Math.random() * 2 - 1, vy = Math.random() * 2 - 1, vz = Math.random() * 2 - 1;
      const l = Math.hypot(vx, vy, vz) || 1;
      const s = speed * (0.3 + Math.random() * 0.7) / l;
      this.emit(
        pos.x + (opts.spread ? (Math.random() - 0.5) * opts.spread : 0), pos.y + (opts.spread ? (Math.random() - 0.5) * opts.spread : 0), pos.z + (opts.spread ? (Math.random() - 0.5) * opts.spread : 0),
        vx * s, vy * s + (opts.up || 0), vz * s,
        color, opts.alpha ?? 1, size * (0.6 + Math.random() * 0.8), life * (0.6 + Math.random() * 0.6),
        opts.grow ?? 0, opts.drag ?? 1.5, opts.grav ?? 0,
      );
    }
  }

  update(dt) {
    const { pos, vel, col, size, life, maxLife, grow, drag, grav, alpha0 } = this;
    for (let i = 0; i < this.max; i++) {
      if (life[i] <= 0) { if (size[i] !== 0) size[i] = 0; continue; }
      life[i] -= dt;
      if (life[i] <= 0) { size[i] = 0; continue; }
      const i3 = i * 3;
      const d = Math.exp(-drag[i] * dt);
      vel[i3] *= d; vel[i3 + 1] = vel[i3 + 1] * d - grav[i] * dt; vel[i3 + 2] *= d;
      pos[i3] += vel[i3] * dt; pos[i3 + 1] += vel[i3 + 1] * dt; pos[i3 + 2] += vel[i3 + 2] * dt;
      size[i] += grow[i] * dt;
      const t = life[i] / maxLife[i];
      col[i * 4 + 3] = alpha0[i] * Math.min(1, t * 2.5);
    }
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
    this.sizeAttr.needsUpdate = true;
  }

  setViewport(height, fovDeg) {
    this.uniforms.scale.value = height / (2 * Math.tan((fovDeg * Math.PI) / 360));
  }
}

export const COLORS = {
  purple: new THREE.Color(0.65, 0.3, 1.0),
  white: new THREE.Color(1, 1, 1),
  fire: new THREE.Color(1.0, 0.55, 0.12),
  fireCore: new THREE.Color(1.0, 0.85, 0.4),
  red: new THREE.Color(1.0, 0.25, 0.08),
  acid: new THREE.Color(0.55, 1.0, 0.15),
  blue: new THREE.Color(0.55, 0.8, 1.0),
  ice: new THREE.Color(0.6, 0.95, 1.0),
  yellow: new THREE.Color(1.0, 0.95, 0.5),
  smoke: new THREE.Color(0.22, 0.2, 0.2),
  lightSmoke: new THREE.Color(0.6, 0.6, 0.6),
  steam: new THREE.Color(0.9, 0.93, 0.96),
  water: new THREE.Color(0.8, 0.9, 0.95),
  wood: new THREE.Color(0.35, 0.22, 0.1),
};
