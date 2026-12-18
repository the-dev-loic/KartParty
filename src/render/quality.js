// v2.4 — Qualité graphique : textures générées par le code (asphalte, sol, eau), carte d'environnement (reflets),
// touffes d'herbe instanciées, niveaux de qualité. Aucun fichier image à télécharger.
import * as THREE from 'three';

export const SUN_DIR = new THREE.Vector3(60, 80, -40).normalize();

// ---------- Bruit tuilable (se répète sans couture) ----------
function tileNoise(size, cells, seed) {
  const g = new Float32Array(cells * cells); let s = seed;
  for (let i = 0; i < g.length; i++) { s = (s * 16807) % 2147483647; g[i] = s / 2147483647; }
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const fx = x / size * cells, fy = y / size * cells, ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, v = fy - iy;
    const a = g[(iy % cells) * cells + ix % cells], b = g[(iy % cells) * cells + (ix + 1) % cells], c = g[((iy + 1) % cells) * cells + ix % cells], d = g[((iy + 1) % cells) * cells + (ix + 1) % cells];
    const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
    out[y * size + x] = (a + (b - a) * su) * (1 - sv) + (c + (d - c) * su) * sv;
  }
  return out;
}
function fbm(size, octaves, seed) {
  const out = new Float32Array(size * size); let amp = 0.5, tot = 0;
  for (let o = 0; o < octaves; o++) { const n = tileNoise(size, 4 << o, seed + o * 101); for (let i = 0; i < out.length; i++) out[i] += n[i] * amp; tot += amp; amp *= 0.5; }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}
// Hauteur → texture couleur (gris qui multiplie la couleur des sommets) + carte de normales (relief fin)
function toTextures(h, size, shade, strength) {
  const c = document.createElement('canvas'); c.width = c.height = size; const ctx = c.getContext('2d'), img = ctx.createImageData(size, size);
  const n = document.createElement('canvas'); n.width = n.height = size; const nctx = n.getContext('2d'), nimg = nctx.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, v = Math.round(255 * shade(h[i], x, y)) ;
    img.data.set([v, v, v, 255], i * 4);
    const dx = (h[y * size + (x + 1) % size] - h[y * size + (x - 1 + size) % size]) * strength, dy = (h[((y + 1) % size) * size + x] - h[((y - 1 + size) % size) * size + x]) * strength;
    const l = Math.hypot(dx, dy, 1);
    nimg.data.set([Math.round((-dx / l * 0.5 + 0.5) * 255), Math.round((-dy / l * 0.5 + 0.5) * 255), Math.round((1 / l * 0.5 + 0.5) * 255), 255], i * 4);
  }
  ctx.putImageData(img, 0, 0); nctx.putImageData(nimg, 0, 0);
  const map = new THREE.CanvasTexture(c), normal = new THREE.CanvasTexture(n);
  map.colorSpace = THREE.SRGBColorSpace;
  for (const t of [map, normal]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
  return { map, normal };
}
let cache = null;
export function textures() {
  if (cache) return cache;
  const S = 512;
  // asphalte : grain fin + taches + gravillons clairs
  const a1 = fbm(S, 6, 11), grain = tileNoise(S, 256, 7);
  const asphalt = toTextures(a1.map((v, i) => v * 0.4 + grain[i] * 0.6), S, (v, x, y) => {
    const g = grain[y * S + x]; return Math.min(1, 0.78 + (v - 0.5) * 0.35 + (g > 0.93 ? 0.25 : 0));
  }, 6);
  // sol : marbrures douces (herbe, terre, roche, neige : la couleur vient des sommets)
  const g1 = fbm(S, 6, 23), g2 = tileNoise(S, 128, 31);
  const ground = toTextures(g1.map((v, i) => v * 0.7 + g2[i] * 0.3), S, (v, x, y) => 0.72 + v * 0.38 + (g2[y * S + x] - 0.5) * 0.12, 5);
  // eau : vaguelettes (seulement la carte de normales sert)
  const w1 = fbm(256, 4, 41);
  const water = toTextures(w1, 256, () => 1, 10);
  return (cache = { asphalt, ground, water });
}

// UV « monde » (projection du dessus) : la texture garde la même taille partout, sans étirement.
export function worldUV(geometry, scale) {
  const P = geometry.attributes.position, uv = new Float32Array(P.count * 2);
  for (let i = 0; i < P.count; i++) { uv[i * 2] = P.getX(i) / scale; uv[i * 2 + 1] = P.getZ(i) / scale; }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geometry;
}

// Carte d'environnement : le ciel (dégradé + soleil) vu en boule → reflets sur la carrosserie, l'eau, les casques.
export function makeEnvironment(renderer, top, horizon) {
  const scene = new THREE.Scene();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { top: { value: top.clone() }, horizon: { value: horizon.clone() }, sun: { value: SUN_DIR.clone() } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 horizon; uniform vec3 sun; varying vec3 vP; void main(){ float h = vP.y; vec3 c = h > 0.0 ? mix(horizon, top, pow(min(1.0, h * 1.6), 0.7)) : horizon * mix(0.55, 0.3, min(1.0, -h * 3.0)); c += vec3(1.0, 0.92, 0.8) * (pow(max(dot(vP, sun), 0.0), 400.0) * 12.0 + pow(max(dot(vP, sun), 0.0), 6.0) * 0.35); gl_FragColor = vec4(c, 1.0); }',
  }));
  scene.add(sky);
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(scene, 0.02);
  pm.dispose(); sky.geometry.dispose(); sky.material.dispose();
  return rt.texture;
}

// Touffes d'herbe : un petit bouquet de brins (3 triangles), instancié des milliers de fois → 1 appel de rendu.
export function buildGrass(sp, def, count) {
  const T = def.theme;
  if (!sp.terrain || !count || T.tufts === false) return null;
  const blades = [];
  const shade = []; // v3.0 : pied sombre (ombre entre les brins), pointe claire et un peu jaunie
  for (let b = 0; b < 8; b++) {
    const a = b / 8 * Math.PI * 2 + (b % 2) * 0.4, r = 0.08 + (b % 3) * 0.06, h = 0.35 + ((b * 7) % 5) * 0.08, lean = 0.12 + (b % 3) * 0.08, w = 0.035;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    blades.push(x - w * Math.sin(a), 0, z + w * Math.cos(a), x + w * Math.sin(a), 0, z - w * Math.cos(a), x + Math.cos(a) * lean * 2, h, z + Math.sin(a) * lean * 2);
    shade.push(0.35, 0.38, 0.32, 0.35, 0.38, 0.32, 1.15, 1.12, 0.92);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(blades, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
  const nrm = []; for (let i = 0; i < blades.length / 3; i++) nrm.push(0, 1, 0); // éclairées comme le sol (pas de faces noires)
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9, vertexColors: true });
  const mesh = new THREE.InstancedMesh(g, mat, count);
  const base = new THREE.Color(T.tuft || T.grass), c = new THREE.Color(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  let s = (def.seed || 1) * 4099 + 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const W = sp.width / 2, snow = sp.terrain.snow ?? 55;
  let n = 0;
  for (let tries = 0; n < count && tries < count * 4; tries++) {
    const i = Math.floor(rnd() * sp.N), p = sp.pts[i], t = sp.tan[i], side = rnd() < 0.5 ? -1 : 1;
    const off = side * (W + 4 + Math.pow(rnd(), 1.6) * 38) + (rnd() - 0.5) * 3, along = (rnd() - 0.5) * 2;
    const x = p[0] - t[1] * off + t[0] * along, z = p[1] + t[0] * off + t[1] * along;
    if (sp.lakeAt(x, z)) continue;
    const y = sp.heightAt(x, z, i); if (y > snow - 8) continue;
    const sc = 0.9 + rnd() * 1.2;
    q.setFromAxisAngle(up, rnd() * Math.PI * 2);
    m.compose(new THREE.Vector3(x, y - 0.3, z), q, new THREE.Vector3(sc, sc * (0.8 + rnd() * 0.6), sc));
    mesh.setMatrixAt(n, m);
    mesh.setColorAt(n, c.copy(base).offsetHSL((rnd() - 0.5) * 0.04, (rnd() - 0.5) * 0.1, 0.05 + (rnd() - 0.4) * 0.1));
    n++;
  }
  mesh.count = n; mesh.userData.max = n;
  mesh.frustumCulled = false; // réparties autour de toute la piste
  return mesh;
}

// Niveaux de qualité. « auto » = haute avec 1-2 vues, moyenne au-delà (écran partagé à 3-4).
export const QUALITY = {
  // post = rendu HDR + étalonnage (v3.0), bloom = halo lumineux, msaa = anticrénelage de la texture HDR
  basse:   { shadows: false, grass: 0,   textures: true,  pixelRatio: 1,    shadowSize: 0,    post: false, bloom: false, msaa: 0 },
  moyenne: { shadows: false, grass: 0.5, textures: true,  pixelRatio: 1.25, shadowSize: 0,    post: true,  bloom: true,  msaa: 2 },
  haute:   { shadows: true,  grass: 1,   textures: true,  pixelRatio: 2,    shadowSize: 2048, post: true,  bloom: true,  msaa: 4 },
};
export function resolveQuality(level, views) {
  if (level === 'auto') return views <= 2 ? { ...QUALITY.haute, name: 'haute' } : { ...QUALITY.moyenne, name: 'moyenne' };
  return { ...(QUALITY[level] || QUALITY.haute), name: level };
}
