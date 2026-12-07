// Petites particules cartoon (poussière, fumée, flammes du turbo, étoiles de choc, confettis).
// Un seul objet Points pour toute la scène = 1 appel de rendu.
import * as THREE from 'three';

export function createParticles(scene, max = 900) {
  const pos = new Float32Array(max * 3), col = new Float32Array(max * 3), size = new Float32Array(max), alpha = new Float32Array(max);
  const vel = new Float32Array(max * 3), life = new Float32Array(max), maxLife = new Float32Array(max), grav = new Float32Array(max), grow = new Float32Array(max);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('size', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { scale: { value: 400 } },
    vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vC; varying float vA; uniform float scale;
      void main(){ vC = color; vA = alpha; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vC; varying float vA; void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d); if (r > 0.5) discard;
      float edge = smoothstep(0.5, 0.42, r); vec3 c = mix(vC * 0.75, vC, smoothstep(0.5, 0.3, r)); gl_FragColor = vec4(c, vA * edge); }`,
  });
  const points = new THREE.Points(g, mat); points.frustumCulled = false; scene.add(points);
  let next = 0;
  const tmp = new THREE.Color();

  function emit(x, y, z, { vx = 0, vy = 0, vz = 0, spread = 0.5, color = '#ffffff', size: s = 0.6, life: l = 0.6, gravity = 0, growth = 1.5, count = 1 } = {}) {
    tmp.set(color);
    for (let n = 0; n < count; n++) {
      const i = next; next = (next + 1) % max;
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      vel[i * 3] = vx + (Math.random() - 0.5) * spread * 2; vel[i * 3 + 1] = vy + Math.random() * spread; vel[i * 3 + 2] = vz + (Math.random() - 0.5) * spread * 2;
      col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
      size[i] = s * (0.7 + Math.random() * 0.6); life[i] = maxLife[i] = l * (0.7 + Math.random() * 0.6); grav[i] = gravity; grow[i] = growth; alpha[i] = 1;
    }
  }
  function update(dt) {
    for (let i = 0; i < max; i++) {
      if (life[i] <= 0) { if (alpha[i] !== 0) { alpha[i] = 0; size[i] = 0; } continue; }
      life[i] -= dt;
      vel[i * 3 + 1] -= grav[i] * dt;
      pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      if (grav[i] > 0 && pos[i * 3 + 1] < 0.05) { pos[i * 3 + 1] = 0.05; vel[i * 3] *= 0.6; vel[i * 3 + 2] *= 0.6; vel[i * 3 + 1] = 0; }
      const t = life[i] / maxLife[i];
      alpha[i] = Math.min(1, t * 2.5);
      size[i] *= 1 + (grow[i] - 1) * dt;
    }
    for (const a of ['position', 'color', 'size', 'alpha']) g.attributes[a].needsUpdate = true;
  }
  function setScale(viewHeightPx) { mat.uniforms.scale.value = viewHeightPx * 0.6; }
  function clear() { life.fill(0); }
  return { emit, update, setScale, clear };
}

export const CONFETTI = ['#ff5d73', '#ffd23f', '#4cc9f0', '#7bd389', '#b388ff', '#ff9f43'];
