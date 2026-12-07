// Matériaux cartoon partagés (MeshToonMaterial 3 tons) + fusion de géométries colorées.
import * as THREE from 'three';

let grad = null;
function gradient() {
  if (grad) return grad;
  grad = new THREE.DataTexture(new Uint8Array([90, 180, 255]), 3, 1, THREE.RedFormat);
  grad.minFilter = grad.magFilter = THREE.NearestFilter;
  grad.needsUpdate = true;
  return grad;
}
// v2 : style réaliste — matériaux physiques (les noms restent pour ne rien casser ailleurs).
export const toon = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1, ...extra });
export const toonColors = (extra = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, ...extra });
export const paint = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.35 });

// Fusionne des pièces { geometry, color } en une seule géométrie à couleurs par sommet (1 appel de rendu).
export function mergeColored(parts) {
  let count = 0;
  const geos = parts.map(p => { const g = p.geometry.index ? p.geometry.toNonIndexed() : p.geometry; count += g.attributes.position.count; return [g, new THREE.Color(p.color)]; });
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = new Float32Array(count * 3);
  let o = 0;
  for (const [g, c] of geos) {
    const P = g.attributes.position.array, Nn = g.attributes.normal.array;
    pos.set(P, o * 3); nor.set(Nn, o * 3);
    for (let i = 0; i < g.attributes.position.count; i++) { col[(o + i) * 3] = c.r; col[(o + i) * 3 + 1] = c.g; col[(o + i) * 3 + 2] = c.b; }
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}

// Contour noir façon BD : on redessine la forme un peu gonflée, faces arrière seulement.
let outlineMat = null;
export function outlineMaterial(thickness = 0.045) {
  if (outlineMat) return outlineMat;
  outlineMat = new THREE.MeshBasicMaterial({ color: '#2b2d42', side: THREE.BackSide });
  outlineMat.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normal * ${thickness.toFixed(3)};`); };
  return outlineMat;
}
export function withOutline(mesh) {
  return mesh; // plus de contour BD
  const o = new THREE.Mesh(mesh.geometry, outlineMaterial());
  o.raycast = () => {}; mesh.add(o); return mesh;
}
// Ombre ronde douce (disque dégradé) à poser sous un objet.
let shadowTex = null;
export function blobShadow(radius = 1.6) {
  if (!shadowTex) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 4, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,0.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); shadowTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2.6), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.06; m.renderOrder = 1; m.userData.blob = true; // cachée quand les vraies ombres sont actives
  return m;
}
