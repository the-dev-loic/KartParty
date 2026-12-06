// Point d'entrée de la manette (téléphone).
import { CONFIG } from '../core/config.js';
import { MSG, PROTOCOL_VERSION } from '../net/protocol.js';
import { createPad } from '../net/transport.js';
import { keepLandscape } from './orientation.js';
import { enableTilt, calibrate, tiltSteer } from './tilt.js';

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
let control = store.get('control') || 'buttons';
let net = null, code = '', me = null, wakeLock = null;

$('go').addEventListener('click', async () => {
  code = $('room').value.trim().toUpperCase();
  const name = $('name').value.trim() || 'Joueur';
  if (code.length !== CONFIG.net.codeLength) { $('joinMsg').textContent = 'Le code a 4 lettres.'; return; }
  store.set('room', code); store.set('name', name); store.set('color', color);
  if (control === 'tilt') await enableTilt(); // permission iOS : dans le tap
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

// Mode de commande : boutons ← → ou inclinaison (mémorisé).
function applyControl() {
  const tilt = control === 'tilt';
  $('ctrl').textContent = tilt ? '🛞 Inclinaison' : '🎮 Boutons';
  document.querySelectorAll('.arrow').forEach(b => b.classList.toggle('hidden', tilt));
  $('wheel').classList.toggle('hidden', !tilt);
}
$('ctrl').addEventListener('click', async () => {
  if (control === 'buttons') { if (await enableTilt()) control = 'tilt'; else alert('Inclinaison refusée : autorise les mouvements dans les réglages.'); }
  else control = 'buttons';
  store.set('control', control); applyControl();
});
$('calib').addEventListener('click', calibrate);
applyControl();

// ---------- Envoi des commandes (60 Hz) ----------
let seq = 0;
setInterval(() => {
  if (!net?.isOpen() || !me) return;
  const s = control === 'tilt' ? tiltSteer() : held.right - held.left;
  if (control === 'tilt') $('wheelInner').style.transform = `rotate(${s * 90}deg)`;
  net.send({ t: MSG.IN, s: Math.round(s * 100) / 100, g: held.g, b: held.b, d: held.d, i: held.i, seq: ++seq });
}, 1000 / CONFIG.net.inputHz);

setInterval(() => { if (net?.isOpen() && me) net.send({ t: MSG.PING, ts: performance.now() }); }, CONFIG.net.pingEveryMs);

// Lien direct depuis le QR code avec un prénom déjà connu → on rejoint tout de suite.
if (params.get('room') && store.get('name') && control === 'buttons') $('go').click();
