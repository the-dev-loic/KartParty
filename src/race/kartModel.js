// Modèle 3D d'un kart + pilote animal (style dessin animé).
// Les pièces fixes sont fusionnées (1 appel de rendu pour la carrosserie, 1 pour le pilote,
// 1 par roue) pour rester fluide avec 8 karts × 4 vues.
import * as THREE from 'three';
import { toonColors, paint, mergeColored, withOutline, blobShadow } from '../render/style.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const shade = (hex, l) => '#' + new THREE.Color(hex).offsetHSL(0, 0, l).getHexString();

// Place une géométrie : échelle, rotation (Euler), position.
function put(g, { s = [1, 1, 1], r = [0, 0, 0], p = [0, 0, 0] } = {}) {
  g.scale(...s); g.rotateX(r[0]); g.rotateY(r[1]); g.rotateZ(r[2]); g.translate(...p);
  return g;
}
// Capsule tendue entre deux points (bras, tubes).
function tube(a, b, radius, seg = 6) {
  const d = new THREE.Vector3().subVectors(b, a), len = d.length();
  const g = new THREE.CapsuleGeometry(radius, Math.max(0.01, len - radius * 2), 3, seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()));
  const m = a.clone().add(b).multiplyScalar(0.5); g.translate(m.x, m.y, m.z);
  return g;
}

// ---------- Carrosserie (4 styles, v2.6) ----------
const LAYOUT = { // position des roues (x, z) et hauteur de caisse selon le style
  classique: { x: 1.05, zf: -1.05, zr: 1.05, lift: 0 },
  formule: { x: 1.22, zf: -1.45, zr: 1.2, lift: -0.08 },
  buggy: { x: 1.12, zf: -1.1, zr: 1.1, lift: 0.22 },
  bolide: { x: 1.02, zf: -1.15, zr: 1.1, lift: -0.04 },
};
function bodyParts(color, style = 'classique') {
  if (style === 'formule') return formuleParts(color);
  if (style === 'buggy') return buggyParts(color);
  if (style === 'bolide') return bolideParts(color);
  return classiqueParts(color);
}
function cockpit(P, add, dark) { // siège, volant (communs)
  add(put(new THREE.SphereGeometry(1, 12, 8), { s: [0.55, 0.45, 0.35], p: [0, 1.0, 0.85] }), dark);
  add(put(new THREE.CylinderGeometry(0.05, 0.05, 0.7, 6), { r: [-0.9, 0, 0], p: [0, 1.0, -0.38] }), dark);
  add(put(new THREE.TorusGeometry(0.24, 0.05, 6, 16), { r: [-0.65, 0, 0], p: [0, 1.25, -0.6] }), dark);
}
function formuleParts(color) { // monoplace : long nez pointu, ailerons avant et arrière
  const dark = '#22242e', light = shade(color, 0.12), P = [], add = (g, c) => P.push({ geometry: g, color: c });
  add(put(new THREE.CapsuleGeometry(0.42, 2.4, 6, 12), { r: [Math.PI / 2, 0, 0], s: [1.15, 0.75, 1], p: [0, 0.6, 0.1] }), color);
  add(put(new THREE.ConeGeometry(0.34, 1.3, 12), { r: [-Math.PI / 2, 0, 0], s: [1.1, 0.6, 1], p: [0, 0.55, -1.95] }), light);
  add(put(new THREE.BoxGeometry(2.4, 0.07, 0.45), { p: [0, 0.3, -2.35] }), color);                       // aileron avant
  for (const s of [-1, 1]) add(put(new THREE.BoxGeometry(0.06, 0.28, 0.5), { p: [s * 1.2, 0.38, -2.35] }), dark);
  add(put(new THREE.BoxGeometry(2.0, 0.1, 0.6), { r: [-0.18, 0, 0], p: [0, 1.65, 1.55] }), color);       // grand aileron arrière
  for (const s of [-1, 1]) add(put(new THREE.BoxGeometry(0.07, 0.6, 0.7), { p: [s * 1.0, 1.45, 1.55] }), dark);
  add(put(new THREE.CylinderGeometry(0.06, 0.06, 0.9, 6), { p: [0, 1.15, 1.4] }), dark);
  add(put(new THREE.SphereGeometry(1, 12, 8), { s: [0.4, 0.5, 0.7], p: [0, 1.0, 0.85] }), color);       // capot moteur
  cockpit(P, add, dark);
  return P;
}
function buggyParts(color) { // buggy : caisse haute + arceau en tubes
  const dark = '#2b2d42', steel = '#9aa0a8', P = [], add = (g, c) => P.push({ geometry: g, color: c });
  add(put(new THREE.BoxGeometry(1.7, 0.45, 2.7), { p: [0, 0.75, 0.05] }), color);
  add(put(new THREE.BoxGeometry(1.5, 0.3, 0.8), { r: [0.35, 0, 0], p: [0, 0.85, -1.35] }), shade(color, 0.1));
  add(put(new THREE.BoxGeometry(1.9, 0.18, 0.3), { p: [0, 0.6, -1.7] }), dark);                          // pare-buffle
  const bar = (a, b) => add(tube(V(...a), V(...b), 0.06), steel);
  for (const s of [-1, 1]) { bar([s * 0.75, 0.95, 1.1], [s * 0.6, 2.35, 0.75]); bar([s * 0.75, 0.95, -0.5], [s * 0.6, 2.35, -0.05]); bar([s * 0.6, 2.35, -0.05], [s * 0.6, 2.35, 0.75]); }
  bar([-0.6, 2.35, 0.75], [0.6, 2.35, 0.75]); bar([-0.6, 2.35, -0.05], [0.6, 2.35, -0.05]);
  for (const s of [-1, 1]) add(put(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 10), { r: [Math.PI / 2, 0, 0], p: [s * 0.45, 2.38, -0.1] }), '#ffe08a'); // phares sur l'arceau
  cockpit(P, add, dark);
  return P;
}
function bolideParts(color) { // bolide : carrosserie en coin, bulle de cockpit, phares
  const dark = '#1f2128', P = [], add = (g, c) => P.push({ geometry: g, color: c });
  const wedge = new THREE.BoxGeometry(1.9, 0.5, 3.4, 1, 1, 1); const pos = wedge.attributes.position;
  for (let i = 0; i < pos.count; i++) if (pos.getZ(i) < 0 && pos.getY(i) > 0) pos.setY(i, pos.getY(i) - 0.32); // nez plongeant
  wedge.computeVertexNormals(); add(put(wedge, { p: [0, 0.62, 0] }), color);
  add(put(new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), { s: [0.62, 0.45, 0.95], p: [0, 0.85, 0.15] }), '#2a3440'); // bulle
  for (const s of [-1, 1]) { add(put(new THREE.BoxGeometry(0.4, 0.1, 0.05), { p: [s * 0.6, 0.55, -1.72] }), '#fff3c4'); add(put(new THREE.BoxGeometry(0.45, 0.1, 0.05), { p: [s * 0.6, 0.75, 1.71] }), '#ff3b3b'); }
  add(put(new THREE.BoxGeometry(1.8, 0.08, 0.35), { r: [-0.1, 0, 0], p: [0, 1.05, 1.55] }), dark);        // petit becquet
  add(put(new THREE.SphereGeometry(1, 12, 8), { s: [0.55, 0.45, 0.35], p: [0, 1.0, 0.85] }), dark);
  add(put(new THREE.TorusGeometry(0.24, 0.05, 6, 16), { r: [-0.65, 0, 0], p: [0, 1.25, -0.6] }), dark);
  return P;
}
function classiqueParts(color) {
  const dark = '#2b2d42', light = shade(color, 0.12), deep = shade(color, -0.12), P = [];
  const add = (geometry, c) => P.push({ geometry, color: c });
  add(put(new THREE.SphereGeometry(1, 18, 12), { s: [0.95, 0.42, 1.55], p: [0, 0.62, 0.05] }), color);          // coque arrondie
  add(put(new THREE.SphereGeometry(1, 14, 10), { s: [0.62, 0.3, 0.75], p: [0, 0.7, -1.05] }), light);           // nez
  add(put(new THREE.CapsuleGeometry(0.16, 1.5, 4, 8), { r: [0, 0, Math.PI / 2], p: [0, 0.42, -1.62] }), dark);  // pare-chocs avant
  add(put(new THREE.CapsuleGeometry(0.16, 1.5, 4, 8), { r: [0, 0, Math.PI / 2], p: [0, 0.46, 1.58] }), dark);   // pare-chocs arrière
  for (const s of [-1, 1]) {
    add(put(new THREE.CapsuleGeometry(0.2, 1.2, 4, 8), { r: [Math.PI / 2, 0, 0], p: [s * 0.9, 0.5, 0.05] }), deep); // pontons latéraux
    add(put(new THREE.CylinderGeometry(0.07, 0.07, 0.55, 6), { p: [s * 0.45, 1.25, 1.35] }), dark);              // supports d'aileron
    add(put(new THREE.CylinderGeometry(0.11, 0.13, 0.42, 8), { r: [Math.PI / 2, 0, 0], p: [s * 0.32, 0.62, 1.72] }), '#9a8c98'); // pots d'échappement
  }
  add(put(new THREE.BoxGeometry(1.7, 0.1, 0.5), { r: [-0.12, 0, 0], p: [0, 1.55, 1.4] }), color);               // aileron
  add(put(new THREE.BoxGeometry(0.08, 0.35, 0.55), { p: [-0.85, 1.48, 1.4] }), dark);
  add(put(new THREE.BoxGeometry(0.08, 0.35, 0.55), { p: [0.85, 1.48, 1.4] }), dark);
  add(put(new THREE.SphereGeometry(1, 12, 8), { s: [0.55, 0.45, 0.35], p: [0, 1.0, 0.85] }), dark);             // dossier du siège
  add(put(new THREE.CylinderGeometry(0.05, 0.05, 0.7, 6), { r: [-0.9, 0, 0], p: [0, 1.0, -0.38] }), dark);      // colonne de direction
  add(put(new THREE.TorusGeometry(0.24, 0.05, 6, 16), { r: [-0.65, 0, 0], p: [0, 1.25, -0.6] }), dark);         // volant
  add(put(new THREE.CircleGeometry(0.22, 12), { r: [-0.65 + Math.PI, 0, 0], p: [0, 0.98, -1.6] }), '#ffffff');   // pastille de numéro
  return P;
}

// ---------- Pilote : corps, bras, tête d'animal, grands yeux ----------
function headParts(ch) {
  return helmetParts(ch);
}
// Casque intégral réaliste : coque à la couleur du personnage, bande blanche, visière fumée.
function helmetParts(ch) {
  const c = ch?.color || '#c0392b', P = [];
  P.push({ geometry: put(new THREE.SphereGeometry(0.5, 20, 14), { s: [1, 1.05, 1.12] }), color: c });
  P.push({ geometry: put(new THREE.TorusGeometry(0.5, 0.05, 6, 24), { r: [0, Math.PI / 2, 0], s: [1, 1.05, 1.12] }), color: '#f2f2f2' });
  P.push({ geometry: put(new THREE.SphereGeometry(0.47, 16, 8, -Math.PI * 0.32, Math.PI * 0.64, Math.PI * 0.36, Math.PI * 0.26), { r: [0, Math.PI, 0], s: [1.04, 1.05, 1.15] }), color: '#15181c' });
  P.push({ geometry: put(new THREE.CylinderGeometry(0.34, 0.4, 0.22, 16), { p: [0, -0.5, 0.02] }), color: '#1d1f22' }); // col
  return P;
}
function animalHeadParts(ch) {
  const skin = ch?.skin || '#ffe0bd', ear = ch?.earColor || skin, P = [];
  const add = (geometry, c) => P.push({ geometry, color: c });
  add(new THREE.SphereGeometry(0.62, 16, 12), skin);
  add(put(new THREE.SphereGeometry(0.3, 10, 8), { s: [1.2, 0.8, 0.7], p: [0, -0.18, -0.45] }), shade(skin, 0.06)); // museau
  add(put(new THREE.SphereGeometry(0.09, 8, 6), { p: [0, -0.08, -0.68] }), '#2b2d42');                              // truffe
  for (const s of [-1, 1]) {
    add(put(new THREE.SphereGeometry(0.17, 10, 8), { s: [1, 1.15, 0.6], p: [s * 0.22, 0.14, -0.5] }), '#ffffff');     // blanc des yeux
    add(put(new THREE.SphereGeometry(0.09, 8, 6), { p: [s * 0.2, 0.12, -0.6] }), '#2b2d42');                         // pupille
    add(put(new THREE.SphereGeometry(0.035, 6, 4), { p: [s * 0.17, 0.17, -0.67] }), '#ffffff');                       // reflet
    add(put(new THREE.SphereGeometry(0.1, 8, 6), { s: [1, 0.6, 0.4], p: [s * 0.38, -0.12, -0.45] }), '#ff8fab');      // joues
  }
  add(put(new THREE.TorusGeometry(0.11, 0.025, 4, 10, Math.PI), { r: [0, 0, Math.PI], p: [0, -0.28, -0.6] }), '#2b2d42'); // sourire
  switch (ch?.ears) {
    case 'long': for (const s of [-1, 1]) { add(put(new THREE.CapsuleGeometry(0.15, 0.75, 4, 8), { r: [0, 0, -s * 0.15], p: [s * 0.25, 0.9, 0.05] }), skin); add(put(new THREE.CapsuleGeometry(0.08, 0.55, 4, 6), { r: [0, 0, -s * 0.15], p: [s * 0.25, 0.9, -0.06] }), ear); } break;
    case 'pointy': for (const s of [-1, 1]) add(put(new THREE.ConeGeometry(0.22, 0.45, 4), { r: [0, 0, -s * 0.35], p: [s * 0.36, 0.62, 0] }), ear); break;
    case 'round': for (const s of [-1, 1]) add(put(new THREE.SphereGeometry(0.22, 8, 6), { p: [s * 0.45, 0.5, 0] }), ear); break;
    case 'big': for (const s of [-1, 1]) add(put(new THREE.CylinderGeometry(0.36, 0.36, 0.08, 14), { r: [Math.PI / 2, 0, 0], p: [s * 0.52, 0.5, 0.05] }), ear); break;
    case 'eyes': for (const s of [-1, 1]) add(put(new THREE.SphereGeometry(0.2, 8, 6), { p: [s * 0.28, 0.5, -0.15] }), skin); break;
    case 'none': add(put(new THREE.ConeGeometry(0.15, 0.4, 8), { r: [-Math.PI / 2, 0, 0], p: [0, -0.15, -0.75] }), ear); break; // bec
  }
  return P;
}
function driverParts(color) {
  const shirt = shade(color, 0.18), P = [];
  P.push({ geometry: put(new THREE.CapsuleGeometry(0.36, 0.45, 4, 10), { p: [0, 1.32, 0.35] }), color: shirt }); // corps
  P.push({ geometry: put(new THREE.TorusGeometry(0.3, 0.07, 6, 12), { r: [Math.PI / 2, 0, 0], p: [0, 1.62, 0.35] }), color: '#ffffff' }); // col
  for (const s of [-1, 1]) {
    P.push({ geometry: tube(V(s * 0.36, 1.5, 0.3), V(s * 0.22, 1.27, -0.55), 0.1), color: shirt });               // bras jusqu'au volant
    P.push({ geometry: put(new THREE.SphereGeometry(0.12, 8, 6), { p: [s * 0.22, 1.27, -0.58] }), color: '#ffffff' }); // gants
  }
  return P;
}

// ---------- Roues ----------
const WHEEL = { standard: { r: 0.44, w: 0.4 }, larges: { r: 0.52, w: 0.62 }, neon: { r: 0.44, w: 0.42 }, retro: { r: 0.46, w: 0.36 } };
function wheelGeometry(type = 'standard', hub = '#ffd23f') {
  const W = WHEEL[type] || WHEEL.standard, P = [];
  P.push({ geometry: put(new THREE.CylinderGeometry(W.r, W.r, W.w, 16), { r: [0, 0, Math.PI / 2] }), color: '#24262e' });
  if (type === 'larges') for (let k = 0; k < 10; k++) P.push({ geometry: put(new THREE.BoxGeometry(W.w + 0.04, 0.12, 0.1), { p: [0, W.r - 0.02, 0] }).rotateX(k / 10 * Math.PI * 2), color: '#3a3d48' }); // crampons
  else P.push({ geometry: put(new THREE.TorusGeometry(W.r - 0.04, 0.06, 4, 16), { r: [0, Math.PI / 2, 0] }), color: '#3d405b' });
  if (type === 'retro') for (const s of [-1, 1]) P.push({ geometry: put(new THREE.TorusGeometry(W.r * 0.68, 0.07, 6, 18), { r: [0, Math.PI / 2, 0], p: [s * (W.w / 2 + 0.01), 0, 0] }), color: '#f4f4f4' }); // flancs blancs
  const hubC = type === 'neon' ? '#38f2ff' : type === 'retro' ? '#d9dde2' : type === 'larges' ? '#e45b2b' : hub;
  P.push({ geometry: put(new THREE.CylinderGeometry(W.r * 0.45, W.r * 0.45, W.w + 0.02, 12), { r: [0, 0, Math.PI / 2] }), color: hubC });
  if (type === 'neon') for (const s of [-1, 1]) P.push({ geometry: put(new THREE.TorusGeometry(W.r * 0.78, 0.035, 6, 20), { r: [0, Math.PI / 2, 0], p: [s * (W.w / 2 + 0.01), 0, 0] }), color: '#38f2ff' });
  return mergeColored(P);
}

// Visage : la photo du joueur, sinon l'emoji de son personnage (texture ronde), mis en cache.
const faceCache = new Map();
function faceTexture(photo, emoji) {
  const key = photo ? photo.slice(-64) + photo.length : 'e' + emoji;
  if (faceCache.has(key)) return faceCache.get(key);
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S; const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); ctx.fill();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  if (photo) { const img = new Image(); img.onload = () => { ctx.save(); ctx.beginPath(); ctx.arc(S / 2, S / 2, S / 2 - 3, 0, Math.PI * 2); ctx.clip(); ctx.drawImage(img, 0, 0, S, S); ctx.restore(); tex.needsUpdate = true; }; img.src = photo; }
  else { ctx.font = '84px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(emoji || '🙂', S / 2, S / 2 + 6); }
  faceCache.set(key, tex);
  return tex;
}

export function makeKartModel(color, character, look = {}) {
  const root = new THREE.Group();
  const style = LAYOUT[look.kart] ? look.kart : 'classique', L = LAYOUT[style];
  const bodyMat = paint(), driverMat = toonColors(), headMat = paint(), wheelMat = toonColors();
  if (look.wheels === 'neon') { wheelMat.emissive = new THREE.Color('#0b6f80'); wheelMat.emissiveIntensity = 0.6; }
  const chassis = new THREE.Group(); chassis.position.y = L.lift; root.add(chassis);   // se penche/rebondit
  root.add(blobShadow(1.7));
  const body = withOutline(new THREE.Mesh(mergeColored(bodyParts(color, style)), bodyMat)); chassis.add(body);
  // visage (photo ou emoji du perso) : sur le casque (vu de face, au podium) et au dos du siège (vu par ceux qui suivent)
  const faceMat = new THREE.MeshStandardMaterial({ map: faceTexture(look.photo, character?.emoji), roughness: 0.55 });
  const back = new THREE.Mesh(new THREE.CircleGeometry(0.4, 24), faceMat);
  if (style === 'formule') back.position.set(0, 1.45, 1.87); else if (style === 'buggy') back.position.set(0, 1.3, 1.45); else back.position.set(0, 1.05, 1.21);
  chassis.add(back);
  const driver = new THREE.Group(); chassis.add(driver);             // saute de joie à l'arrivée
  driver.add(withOutline(new THREE.Mesh(mergeColored(driverParts(color)), driverMat)));
  const head = new THREE.Group(); head.position.set(0, 2.0, 0.3); driver.add(head);
  head.add(withOutline(new THREE.Mesh(mergeColored(headParts(character)), headMat)));
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.3, 24), faceMat); face.position.set(0, 0.02, -0.57); face.rotation.y = Math.PI; head.add(face);
  const wheels = [], steer = [];
  const wg = wheelGeometry(look.wheels), wr = (WHEEL[look.wheels] || WHEEL.standard).r;
  for (const [x, z, front] of [[-L.x, L.zf, 1], [L.x, L.zf, 1], [-L.x, L.zr, 0], [L.x, L.zr, 0]]) {
    const pivot = new THREE.Group(); pivot.position.set(x, wr, z); root.add(pivot);
    const w = new THREE.Mesh(wg, wheelMat); pivot.add(w); wheels.push(w);
    if (front) steer.push(pivot);
  }
  // étincelles de dérapage (2, une par roue arrière) + bulle de bouclier
  const sparkMat = new THREE.MeshBasicMaterial({ color: '#4cc9f0' });
  const sparks = [-1, 1].map(s => { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 0), sparkMat); m.position.set(s * 1.05, 0.15, 1.45); m.visible = false; root.add(m); return m; });
  const bubble = new THREE.Mesh(new THREE.SphereGeometry(2.4, 18, 12), new THREE.MeshBasicMaterial({ color: '#4cc9f0', transparent: true, opacity: 0.25, depthWrite: false }));
  bubble.position.y = 1.1; bubble.visible = false; root.add(bubble);
  const outlines = []; root.traverse(o => { if (o.material?.side === THREE.BackSide && o.material.type === 'MeshBasicMaterial' && o !== bubble) outlines.push(o); });
  Object.assign(root.userData, { outlines, chassis, body, driver, head, wheels, steer, sparks, sparkMat, bubble, tintMats: [bodyMat, driverMat], color, t: Math.random() * 10, steerS: 0, celebrate: 0 });
  return root;
}

// Animations (appelé à chaque image) : direction, penchés, roues, rebond, joie, étoile.
export function animateKartModel(m, k, dt, speedFrac) {
  const u = m.userData;
  u.t += dt;
  u.steerS += ((k.steerIn || 0) - u.steerS) * Math.min(1, dt * 10);
  const s = u.steerS;
  for (const p of u.steer) p.rotation.y = -s * 0.45;
  for (const w of u.wheels) w.rotation.x -= (k.speed || 0) * dt / 0.46;
  u.chassis.rotation.z = s * 0.06 * speedFrac + (k.drift ? k.drift * 0.08 : 0);       // roulis dans les virages
  u.chassis.position.y = Math.sin(u.t * 28) * 0.025 * speedFrac;                       // vibration du moteur
  u.head.rotation.z = -s * 0.3; u.head.rotation.y = -s * 0.35;                          // la tête suit le virage
  u.head.rotation.x = (k.boost > 0 ? -0.25 : 0) + Math.sin(u.t * 2) * 0.03;
  // joie à l'arrivée : petits sauts
  if (k.celebrate > 0) { k.celebrate -= dt; u.driver.position.y = Math.abs(Math.sin(u.t * 9)) * 0.45; u.head.rotation.z = Math.sin(u.t * 9) * 0.3; }
  else u.driver.position.y *= 0.8;
  // étoile : arc-en-ciel
  if (k.star > 0) { const c = new THREE.Color().setHSL((u.t * 2) % 1, 0.85, 0.65); for (const mt of u.tintMats) mt.color.copy(c); u.starOn = true; }
  else if (u.starOn) { for (const mt of u.tintMats) mt.color.set('#ffffff'); u.starOn = false; }
}

// Niveau de détail selon la distance à la caméra de la vue en cours : moins d'appels de rendu à 4 joueurs.
export function setKartDetail(m, dist2) {
  const u = m.userData, far = dist2 > 35 * 35, veryFar = dist2 > 80 * 80;
  if (u.lod === (veryFar ? 2 : far ? 1 : 0)) return;
  u.lod = veryFar ? 2 : far ? 1 : 0;
  for (const o of u.outlines) o.visible = !far;
  for (const w of u.wheels) w.visible = !veryFar;
}
