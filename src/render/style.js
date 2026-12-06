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
export const toon = (color, extra = {}) => new THREE.MeshToonMaterial({ color, gradientMap: gradient(), ...extra });
export const toonColors = () => new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradient() });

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
