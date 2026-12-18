// v3.0 — Ciel « atmosphère » : dégradé zénith → horizon brumeux, halo et disque du soleil en HDR (le bloom les fait briller),
// nuages volumineux calculés dans le shader (bruit fbm projeté sur un plafond, éclairés par le soleil) qui dérivent avec le vent.
// Un seul dôme, 1 appel de rendu, aucune géométrie de nuage.
import * as THREE from 'three';
import { SUN_DIR } from './quality.js';

const FRAG = `
uniform vec3 top; uniform vec3 horizon; uniform vec3 ground; uniform vec3 sun; uniform vec3 sunColor; uniform float time; uniform float cover;
varying vec3 vP;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), u.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), u.x), u.y); }
float fbm(vec2 p){ float a = 0.5, s = 0.0; mat2 m = mat2(1.6, 1.2, -1.2, 1.6); for (int i = 0; i < 5; i++) { s += a * noise(p); p = m * p; a *= 0.5; } return s; }
void main(){
  vec3 d = normalize(vP); float h = d.y, mu = max(dot(d, sun), 0.0);
  // diffusion : bleu profond en haut, horizon laiteux, léger rosé côté soleil
  float t = 1.0 - exp(-max(h, 0.0) * 6.0);
  vec3 c = mix(horizon, top, t);
  c += sunColor * (pow(mu, 8.0) * 0.25 + pow(mu, 64.0) * 0.6) * (1.0 - t * 0.5);
  if (h < 0.0) c = mix(horizon, ground, clamp(-h * 6.0, 0.0, 1.0));
  // nuages : plafond à altitude fixe, épaisseur par fbm, ombrés selon le soleil, fondus vers l'horizon
  if (h > 0.0) {
    vec2 uv = d.xz / (h + 0.12) * 1.6 + vec2(time * 0.012, time * 0.004);
    float n = fbm(uv), dens = smoothstep(cover, cover + 0.28, n);
    float lit = clamp(0.55 + (fbm(uv + sun.xz * 0.06) - n) * -4.0, 0.25, 1.0);   // côté soleil plus clair
    vec3 cc = mix(horizon * 0.85, vec3(1.0, 0.98, 0.95) * 1.25, lit) + sunColor * pow(mu, 12.0) * 0.6 * dens;
    c = mix(c, cc, dens * smoothstep(0.0, 0.18, h) * 0.92);
  }
  // disque du soleil (HDR → halo par le bloom)
  c += sunColor * smoothstep(0.99955, 0.99975, mu) * 30.0;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createSky(scene) {
  const uniforms = {
    top: { value: new THREE.Color('#2f6fd0') }, horizon: { value: new THREE.Color('#c9dcef') }, ground: { value: new THREE.Color('#8a9aa8') },
    sun: { value: SUN_DIR.clone() }, sunColor: { value: new THREE.Color(1.0, 0.92, 0.78) }, time: { value: 0 }, cover: { value: 0.52 },
  };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1000, 48, 24), new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: FRAG,
  }));
  dome.renderOrder = -1; dome.frustumCulled = false;
  scene.add(dome);

  return {
    uniforms,
    // Le thème donne une couleur de ciel : on en tire zénith, horizon (= couleur du brouillard) et sol lointain.
    setColors(sky) {
      const base = new THREE.Color(sky), hsl = {}; base.getHSL(hsl);
      uniforms.top.value.copy(base).offsetHSL(0.015, 0.2, -0.22);
      uniforms.horizon.value.copy(base).lerp(new THREE.Color('#e8eef4'), 0.45);
      uniforms.ground.value.copy(uniforms.horizon.value).multiplyScalar(0.7);
      uniforms.cover.value = hsl.s < 0.35 ? 0.42 : 0.52; // ciel gris (volcan, neige) = plus couvert
    },
    get horizon() { return uniforms.horizon.value; },
    follow(camera) { dome.position.copy(camera.position); },
    update(dt) { uniforms.time.value += dt; },
  };
}
