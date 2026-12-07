// Personnalisation (v2.6) : style de kart, roues, photo. Partagé manette (pad.html) et PC en ligne (play.html).
// L'hôte peut couper les photos et/ou la personnalisation des karts (custom = { photos, karts }).
export const KARTS = [
  { id: 'classique', name: 'Classique', emoji: '🏎️' },
  { id: 'formule', name: 'Formule', emoji: '🏁' },
  { id: 'buggy', name: 'Buggy', emoji: '🚙' },
  { id: 'bolide', name: 'Bolide', emoji: '🚀' },
];
export const WHEELS = [
  { id: 'standard', name: 'Standard', emoji: '⚫' },
  { id: 'larges', name: 'Larges', emoji: '🛞' },
  { id: 'neon', name: 'Néon', emoji: '💠' },
  { id: 'retro', name: 'Rétro', emoji: '⚪' },
];
export const DEFAULT_LOOK = { kart: 'classique', wheels: 'standard', photo: null };
export const PHOTO_RE = /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/;
export const PHOTO_MAX = 60000;

// Image choisie → carré 128×128 recadré au centre → JPEG léger (~5-10 Ko), envoyable sur le réseau.
export function photoFromFile(file) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type)) return reject(new Error('pas une image'));
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
      const side = Math.min(img.width, img.height), ctx = c.getContext('2d');
      ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, S, S);
      URL.revokeObjectURL(url);
      let q = 0.8, out = c.toDataURL('image/jpeg', q);
      while (out.length > PHOTO_MAX && q > 0.3) { q -= 0.15; out = c.toDataURL('image/jpeg', q); }
      resolve(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image illisible')); };
    img.src = url;
  });
}

// Sélecteur dans `el` : rangées Kart / Roues / Photo. onChange(look) à chaque modification.
export function lookPicker(el, look, onChange, custom = { photos: true, karts: true }) {
  let cur = { ...DEFAULT_LOOK, ...look };
  const fileId = el.id + 'File';
  function render() {
    const row = (title, list, key) => `<div class="lrow"><span class="lt">${title}</span>${list.map(o => `<button type="button" data-${key}="${o.id}" class="${cur[key] === o.id ? 'on' : ''}">${o.emoji}<small>${o.name}</small></button>`).join('')}</div>`;
    el.innerHTML = (custom.karts ? row('Kart', KARTS, 'kart') + row('Roues', WHEELS, 'wheels') : '')
      + (custom.photos ? `<div class="lrow"><span class="lt">Photo</span>${cur.photo ? `<img class="lphoto" src="${cur.photo}" alt="ma photo">` : ''}<label class="lbtn">📷 ${cur.photo ? 'Changer' : 'Ma photo'}<input id="${fileId}" type="file" accept="image/*" hidden></label>${cur.photo ? '<button type="button" data-nophoto="1">🗑️</button>' : ''}</div>` : '')
      + (!custom.karts && !custom.photos ? '<p class="lt">Personnalisation désactivée par l’écran.</p>' : '');
    el.querySelector('input[type=file]')?.addEventListener('change', async e => {
      try { cur = { ...cur, photo: await photoFromFile(e.target.files[0]) }; render(); onChange(cur); } catch { /* image refusée */ }
    });
  }
  el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.kart) cur = { ...cur, kart: b.dataset.kart };
    else if (b.dataset.wheels) cur = { ...cur, wheels: b.dataset.wheels };
    else if (b.dataset.nophoto) cur = { ...cur, photo: null };
    else return;
    render(); onChange(cur);
  });
  render();
  return { set(l) { cur = { ...DEFAULT_LOOK, ...l }; render(); }, setCustom(c) { if (c.photos !== custom.photos || c.karts !== custom.karts) { custom = c; render(); } }, get look() { return cur; } };
}

// Nettoie un look reçu (côté hôte) : valeurs connues seulement, photo validée et coupée si l'hôte l'interdit.
export function cleanLook(l, custom = { photos: true, karts: true }) {
  const kart = custom.karts && KARTS.some(k => k.id === l?.kart) ? l.kart : 'classique';
  const wheels = custom.karts && WHEELS.some(w => w.id === l?.wheels) ? l.wheels : 'standard';
  const photo = custom.photos && typeof l?.photo === 'string' && l.photo.length <= PHOTO_MAX && PHOTO_RE.test(l.photo) ? l.photo : null;
  return { kart, wheels, photo };
}
