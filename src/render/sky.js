// Ciel en dégradé (dôme) + gros nuages cartoon qui dérivent doucement.
import * as THREE from 'three';
import { mergeColored } from './style.js';
import { SUN_DIR } from './quality.js';

export function createSky(scene) {
  const uniforms = { top: { value: new THREE.Color('#5fb8ff') }, horizon: { value: new THREE.Color('#d8f3ff') }, bottom: { value: new THREE.Color('#ffffff') }, sun: { value: SUN_DIR.clone() } };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16), new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; uniform vec3 sun; varying vec3 vP; void main(){ float h = vP.y; vec3 c = h > 0.0 ? mix(horizon, top, pow(min(1.0, h * 1.6), 0.7)) : mix(horizon, bottom, min(1.0, -h * 4.0)); float d = max(dot(vP, sun), 0.0); c += vec3(1.0, 0.95, 0.85) * (smoothstep(0.9985, 0.9993, d) * 1.6 + pow(d, 60.0) * 0.35 + pow(d, 6.0) * 0.12); gl_FragColor = vec4(c, 1.0); }', // soleil + halo
  }));
  dome.renderOrder = -1; dome.frustumCulled = false;
  scene.add(dome);

  // Nuages : boules blanches fusionnées (1 seul appel de rendu pour tous)
  const clouds = new THREE.Group(); scene.add(clouds);
  let seed = 3; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  const parts = [];
  for (let c = 0; c < 22; c++) {
    const a = rnd() * Math.PI * 2, r = 450 + rnd() * 300, y = 170 + rnd() * 90, s = 18 + rnd() * 22;
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
    for (let k = 0; k < 5; k++) {
      const g = new THREE.IcosahedronGeometry(s * (0.7 + rnd() * 0.6), 1);
      g.scale(1.6, 0.45, 1); g.translate(cx + (k - 2) * s * 0.9, y + rnd() * s * 0.4, cz + (rnd() - 0.5) * s);
      parts.push({ geometry: g, color: k % 2 ? '#ffffff' : '#f3f8ff' });
    }
  }
  const cloudMesh = new THREE.Mesh(mergeColored(parts), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, transparent: true, opacity: 0.8 }));
  clouds.add(cloudMesh);

  return {
    setColors(sky) { // le thème donne une couleur de ciel : on en tire un dégradé
      const base = new THREE.Color(sky);
      uniforms.horizon.value.copy(base).lerp(new THREE.Color('#ffffff'), 0.5);
      uniforms.top.value.copy(base).offsetHSL(0.01, 0.1, -0.2);
      uniforms.bottom.value.copy(uniforms.horizon.value);
    },
    follow(camera) { dome.position.copy(camera.position); clouds.position.set(camera.position.x * 0.9, 0, camera.position.z * 0.9); },
    update(dt) { clouds.rotation.y += dt * 0.004; },
  };
}
