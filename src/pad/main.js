// Point d'entrée de la manette (téléphone).
import { CONFIG } from '../core/config.js';
import { MSG, PROTOCOL_VERSION } from '../net/protocol.js';
import { createPad } from '../net/transport.js';
import { keepLandscape } from './orientation.js';
import { enableTilt, calibrate, tiltSteer, setSensitivity, setInvert } from './tilt.js';

const $ = id => document.getElementById(id);
const store = {
  get: k => { try { return localStorage.getItem('kp.' + k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem('kp.' + k, v); } catch {} },
};
keepLandscape($('app'));

// ---------- Écran « Rejoindre » ----------
const params = new URLSearchParams(location.search);
$('room').value = (params.get('room') || store.get('room') || '').toUpperCase();
$('name').value = store.get('name') || '';
let color = store.get('color') || CONFIG.colors[0];
$('colors').innerHTML = CONFIG.colors.map(c => `<button data-c="${c}" style="background:${c}" aria-label="couleur"></button>`).join('');
const markColor = () => $('colors').querySelectorAll('button').forEach(b => b.classList.toggle('sel', b.dataset.c === color));
$('colors').addEventListener('click', e => { if (e.target.dataset.c) { color = e.target.dataset.c; markColor(); } });
markColor();
if (!$('name').value) setTimeout(() => $('name').focus(), 300);

let token = store.get('token') || '';
const canTilt = typeof DeviceMotionEvent !== 'undefined' && matchMedia('(pointer: coarse)').matches;
let control = store.get('control') || (canTilt ? 'tilt' : 'buttons');
let autoGas = store.get('autoGas') === '1';
let net = null, code = '', me = null, wakeLock = null;

$('go').addEventListener('click', async () => {
  code = $('room').value.trim().toUpperCase();
  const name = $('name').value.trim() || 'Joueur';
  if (code.length !== CONFIG.net.codeLength) { $('joinMsg').textContent = 'Le code a 4 lettres.'; return; }
  store.set('room', code); store.set('name', name); store.set('color', color);
  if (control === 'tilt' && !(await enableTilt())) { // permission iOS : demandée dans ce tap
    setControl('buttons');
    $('joinMsg').textContent = 'Inclinaison refusée : on passe aux boutons.';
  }
  document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.catch(() => {});
  keepAwake();
  $('joinMsg').textContent = 'Connexion…';
  connect(name);
});

function connect(name) {
  net?.destroy();
  net = createPad(code, {
    onOpen: () => net.send({ t: MSG.JOIN, v: PROTOCOL_VERSION, token, name, color }),
    onMessage: handle,
    onClose: () => { overlay('Reconnexion…'); scheduleReconnect(name); },
    onError: err => {
      if (err.type === 'peer-unavailable') {
        if (!me) { $('joinMsg').textContent = 'Salon introuvable. Vérifie le code sur l’écran.'; net.destroy(); return; }
        overlay('L’écran ne répond plus…');
      } else if (!me) $('joinMsg').textContent = 'Problème réseau, nouvel essai…';
      scheduleReconnect(name);
    },
  });
}
let reconnectTimer = 0;
function scheduleReconnect(name) {
  clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(() => { if (!net?.isOpen()) connect(name); }, CONFIG.net.reconnectDelayMs);
}

function handle(m) {
  switch (m.t) {
    case MSG.WELCOME:
      me = m; token = m.token; store.set('token', token);
      $('join').classList.add('hidden'); $('pad').classList.remove('hidden');
      $('me').textContent = m.name; $('me').style.background = m.color;
      overlay(null);
      break;
    case MSG.FULL: $('joinMsg').textContent = 'Le salon est plein.'; net.destroy(); break;
    case MSG.PONG: $('rtt').textContent = Math.round(performance.now() - m.ts) + ' ms'; net.send({ t: MSG.RTT, ms: performance.now() - m.ts }); break;
    case MSG.STATE: {
      const ord = n => (n === 1 ? '1er' : n + 'e');
      let t;
      if (m.phase === 'lobby') t = m.leader ? '👑 Appuie sur 🎁 pour lancer !' : `En attente du chef… (${m.players} joueur${m.players > 1 ? 's' : ''})`;
      else if (m.phase === 'countdown') t = 'Prêt… 🚦';
      else if (m.phase === 'race') t = m.finished ? `Arrivé ${ord(m.pos)} 🏁` : `${ord(m.pos)} / ${m.players} · Tour ${m.lap}/${m.laps}`;
      else t = m.leader ? '🏆 Appuie sur 🎁 pour rejouer' : '🏆 Résultats';
      $('info').textContent = t;
      break;
    }
    case MSG.RUMBLE: navigator.vibrate?.(m.ms); break;
  }
}

function overlay(text) { $('overlay').classList.toggle('hidden', !text); if (text) $('overlayMsg').textContent = text; }

// Après une mise en veille : on revient → reconnexion immédiate (même jeton = même place).
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && me) { keepAwake(); if (!net?.isOpen()) { overlay('Reconnexion…'); connect(store.get('name')); } }
});
async function keepAwake() { try { wakeLock = await navigator.wakeLock?.request('screen'); } catch {} }

// ---------- Boutons ----------
const held = { left: 0, right: 0, g: 0, b: 0, d: 0, i: 0 };
const touchMap = new Map(); // pointerId -> bouton
function press(btn, on) {
  const k = btn.dataset.k;
  held[k] = on ? 1 : 0;
  btn.classList.toggle('on', !!on);
  if (on) navigator.vibrate?.(12);
}
document.querySelectorAll('.pad-btn').forEach(btn => {
  btn.addEventListener('pointerdown', e => { e.preventDefault(); btn.setPointerCapture?.(e.pointerId); touchMap.set(e.pointerId, btn); press(btn, true); });
  const up = e => { if (touchMap.get(e.pointerId) === btn) { touchMap.delete(e.pointerId); press(btn, false); } };
  btn.addEventListener('pointerup', up); btn.addEventListener('pointercancel', up); btn.addEventListener('lostpointercapture', up);
});
addEventListener('contextmenu', e => e.preventDefault());

// ---------- Mode de commande (inclinaison / boutons) + réglages, mémorisés ----------
function setControl(c) { control = c; store.set('control', c); applyControl(); }
function applyControl() {
  const tilt = control === 'tilt';
  document.querySelectorAll('.opt').forEach(b => b.classList.toggle('sel', b.dataset.ctrl === control));
  document.querySelectorAll('.arrow').forEach(b => b.classList.toggle('hidden', tilt));
  $('wheel').classList.toggle('hidden', !tilt);
  $('tiltSettings').classList.toggle('hidden', !tilt);
}
document.querySelectorAll('.opt').forEach(b => b.addEventListener('click', async () => {
  const want = b.dataset.ctrl;
  // sur l'écran manette, l'autorisation iOS se demande ici (dans le tap)
  if (want === 'tilt' && me && !(await enableTilt())) { alert('Inclinaison refusée : autorise « Mouvement et orientation » pour ce site dans les réglages.'); return; }
  setControl(want);
}));
$('calib').addEventListener('click', () => { calibrate(); navigator.vibrate?.(30); });

// Sensibilité : 0 = doux (il faut beaucoup tourner) · 100 = vif
const P = CONFIG.pad;
const sensToDeg = v => P.tiltMaxDegLimit - (P.tiltMaxDegLimit - P.tiltMinDeg) * v / 100;
const degToSens = d => Math.round((P.tiltMaxDegLimit - d) / (P.tiltMaxDegLimit - P.tiltMinDeg) * 100);
const sens = Number(store.get('sens') ?? degToSens(P.tiltMaxDeg));
$('sens').value = sens; setSensitivity(sensToDeg(sens));
const sensLabel = v => (v < 34 ? 'douce' : v < 67 ? 'normale' : 'vive');
$('sensVal').textContent = sensLabel(sens);
$('sens').addEventListener('input', e => { const v = +e.target.value; setSensitivity(sensToDeg(v)); store.set('sens', v); $('sensVal').textContent = sensLabel(v); });
$('invert').checked = store.get('invert') === '1'; setInvert($('invert').checked);
$('invert').addEventListener('change', e => { setInvert(e.target.checked); store.set('invert', e.target.checked ? '1' : '0'); });
$('autoGas').checked = autoGas;
$('autoGas').addEventListener('change', e => { autoGas = e.target.checked; store.set('autoGas', autoGas ? '1' : '0'); });
$('settingsBtn').addEventListener('click', () => $('settings').classList.remove('hidden'));
$('settingsClose').addEventListener('click', () => $('settings').classList.add('hidden'));
applyControl();

// ---------- Envoi des commandes (60 Hz) ----------
let seq = 0;
setInterval(() => {
  if (!net?.isOpen() || !me) return;
  const s = control === 'tilt' ? tiltSteer() : held.right - held.left;
  if (control === 'tilt') $('wheelInner').style.transform = `rotate(${s * 90}deg)`;
  const g = held.g || (autoGas && !held.b) ? 1 : 0;
  net.send({ t: MSG.IN, s: Math.round(s * 100) / 100, g, b: held.b, d: held.d, i: held.i, seq: ++seq });
}, 1000 / CONFIG.net.inputHz);

setInterval(() => { if (net?.isOpen() && me) net.send({ t: MSG.PING, ts: performance.now() }); }, CONFIG.net.pingEveryMs);
