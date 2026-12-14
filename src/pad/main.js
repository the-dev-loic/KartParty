// Point d'entrée de la manette (téléphone).
import { CONFIG } from '../core/config.js';
import { MSG, PROTOCOL_VERSION } from '../net/protocol.js';
import { createPad } from '../net/transport.js';
import { keepLandscape } from './orientation.js';
import { enableTilt, tiltEnabled, calibrate, tiltSteer, setSensitivity, setInvert } from './tilt.js';
import { lookPicker, DEFAULT_LOOK } from '../ui/look.js';
import { initPwa, install, canPromptInstall, onInstallChange, isStandalone, share, reloadKeepingSeat, takeReloadFlag } from '../app/pwa.js';

const $ = id => document.getElementById(id);
const store = {
  get: k => { try { return localStorage.getItem('kp.' + k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem('kp.' + k, v); } catch {} },
};
keepLandscape($('app'));
initPwa();
$('padVersion').textContent = 'Manette v' + CONFIG.version;

let toastTimer = 0;
function toast(text, ms = 2200) { const t = $('toast'); t.textContent = text; t.classList.remove('hidden'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), ms); }
const vibrate = ms => { if (store.get('vibrate') !== '0') navigator.vibrate?.(ms); };

// ---------- Écran « Rejoindre » ----------
const params = new URLSearchParams(location.search);
$('room').value = (params.get('room') || store.get('room') || '').toUpperCase();
$('name').value = store.get('name') || '';
let color = store.get('color') || CONFIG.colors[0];
let character = store.get('character') || 'lapin';
// Mon kart (style, roues, photo) : gardé sur le téléphone, envoyé à l'écran (qui peut l'interdire)
let look = (() => { try { return { ...DEFAULT_LOOK, ...JSON.parse(store.get('look') || '{}') }; } catch { return { ...DEFAULT_LOOK }; } })();
const onLook = l => { look = l; try { store.set('look', JSON.stringify(l)); } catch { store.set('look', JSON.stringify({ ...l, photo: null })); } for (const pk of pickers) pk.set(l); if (me && net?.isOpen()) net.send({ t: MSG.LOOK, look }); };
const pickers = ['lookJoin', 'lookLobby'].map(id => lookPicker($(id), look, onLook));
$('colors').innerHTML = CONFIG.colors.map(c => `<button data-c="${c}" style="background:${c}" aria-label="couleur"></button>`).join('');
const markColor = () => $('colors').querySelectorAll('button').forEach(b => b.classList.toggle('sel', b.dataset.c === color));
$('colors').addEventListener('click', e => { if (e.target.dataset.c) { color = e.target.dataset.c; store.set('color', color); markColor(); } });
markColor();

// Personnages (même fichier que l'hôte)
let characters = [];
fetch('data/characters.json').then(r => r.json()).then(list => { characters = list; renderChars(); }).catch(() => {});
function renderChars() {
  const html = characters.map(c => `<button data-ch="${c.id}" aria-label="${c.name}"><span>${c.emoji}</span><small>${c.name}</small></button>`).join('');
  for (const id of ['charsJoin', 'charsLobby']) $(id).innerHTML = html;
  markChar();
}
function markChar() { document.querySelectorAll('[data-ch]').forEach(b => b.classList.toggle('sel', b.dataset.ch === character)); }
function pickCharacter(id) {
  character = id; store.set('character', id); markChar(); vibrate(15);
  if (me) net?.send({ t: MSG.PICK, character: id });
}
for (const id of ['charsJoin', 'charsLobby']) $(id).addEventListener('click', e => { const b = e.target.closest('[data-ch]'); if (b) pickCharacter(b.dataset.ch); });

let token = store.get('token') || '';
const canTilt = typeof DeviceMotionEvent !== 'undefined' && matchMedia('(pointer: coarse)').matches;
let control = store.get('control') || (canTilt ? 'tilt' : 'buttons');
let autoGas = store.get('autoGas') === '1';
let hadItem = false;
let net = null, code = '', me = null, phase = 'lobby', leader = false, tryDriving = false;

async function join(auto = false) {
  code = $('room').value.trim().toUpperCase();
  const name = $('name').value.trim() || 'Joueur';
  if (code.length !== CONFIG.net.codeLength) { $('joinMsg').textContent = 'Le code a 4 lettres (il est affiché sur l’écran).'; return; }
  store.set('room', code); store.set('name', name); store.set('color', color);
  if (!auto && control === 'tilt' && !tiltEnabled() && !(await enableTilt())) { // permission iOS : demandée dans ce tap
    setControl('buttons');
    toast('Inclinaison refusée : on passe aux boutons.');
  }
  if (!isStandalone()) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.catch(() => {});
  keepAwake();
  $('joinMsg').textContent = 'Connexion…';
  connect(name);
}
$('go').addEventListener('click', () => join());

function connect(name) {
  net?.destroy();
  net = createPad(code, {
    onOpen: () => net.send({ t: MSG.JOIN, v: PROTOCOL_VERSION, token, name, color, character, look }),
    onMessage: handle,
    onClose: () => { if (!me) return; overlay('Reconnexion…'); scheduleReconnect(name); },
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
  reconnectTimer = setTimeout(() => { if (!net?.isOpen() && code) connect(name); }, CONFIG.net.reconnectDelayMs);
}

function leave() {
  me = null; code = ''; clearTimeout(reconnectTimer); net?.destroy(); net = null;
  $('pad').classList.add('hidden'); $('join').classList.remove('hidden');
  $('joinMsg').textContent = ''; $('leaveBtn').classList.add('hidden'); overlay(null);
}

let lastHostMsg = 0;
function handle(m) {
  lastHostMsg = performance.now();
  switch (m.t) {
    case MSG.WELCOME:
      me = m; token = m.token; store.set('token', token);
      $('join').classList.add('hidden'); $('pad').classList.remove('hidden');
      $('me').textContent = m.name; $('me').style.background = m.color;
      $('leaveBtn').classList.remove('hidden');
      if (m.character && m.character !== character) net.send({ t: MSG.PICK, character }); // le téléphone a le dernier mot
      overlay(null);
      break;
    case MSG.FULL: $('joinMsg').textContent = 'Le salon est plein.'; net.destroy(); break;
    case MSG.PONG: $('rtt').textContent = Math.round(performance.now() - m.ts) + ' ms'; net.send({ t: MSG.RTT, ms: performance.now() - m.ts }); break;
    case MSG.STATE: onState(m); break;
    case MSG.RUMBLE: vibrate(m.ms); break;
  }
}

function onState(m) {
  if (m.custom) for (const pk of pickers) pk.setCustom(m.custom);
  const changed = m.phase !== phase;
  phase = m.phase; leader = !!m.leader;
  const ord = n => (n === 1 ? '1er' : n + 'e');
  let t;
  if (phase === 'lobby') t = `En attente du départ… (${m.players} pilote${m.players > 1 ? 's' : ''})`;
  else if (phase === 'countdown') t = 'Prêt… 🚦';
  else if (phase === 'race') t = (m.finished ? `Arrivé ${ord(m.pos)} 🏁` : `${ord(m.pos)} / ${m.players} · ${m.lap === m.laps && m.laps > 1 ? 'Dernier tour 🔥' : `Tour ${m.lap}/${m.laps}`}`) + (m.endsIn != null && !m.finished ? ` · ⏱ ${m.endsIn} s` : '');
  else t = `🏆 ${ord(m.pos)} / ${m.players}`;
  $('info').textContent = t;
  $('info').classList.toggle('hurry', m.endsIn != null && m.endsIn <= 10);
  // 🎁 affiche l'objet tenu
  const ITEMS = { turbo: '🍄', banane: '🍌', verte: '🟢', rouge: '🔴', eclair: '⚡', etoile: '⭐', bouclier: '🛡️', pieces: '🪙' };
  const btn = document.querySelector('.pad-btn.item');
  const icon = m.rolling ? '🎲' : (m.item ? ITEMS[m.item] : '🎁');
  if (btn.firstChild.textContent !== icon) btn.firstChild.textContent = icon;
  btn.classList.toggle('has', !!m.item);
  btn.querySelector('small').textContent = m.item ? 'Lancer !' : m.rolling ? '…' : 'Objet';
  if (m.item && !hadItem) vibrate(40);
  hadItem = !!m.item;
  $('coins').textContent = m.coins ? `🪙 ${m.coins}` : '';
  if (changed && phase !== 'lobby') tryDriving = false;
  const inLobby = phase === 'lobby';
  $('lobbyPanel').classList.toggle('hidden', !inLobby || tryDriving);
  $('backToLobby').classList.toggle('hidden', !inLobby || !tryDriving);
  $('lobbyMsg').textContent = 'La course se lance depuis l’écran 🖥️';
  $('resultsPanel').classList.toggle('hidden', phase !== 'results');
  $('resTitle').textContent = `🏆 Tu es ${ord(m.pos)} !`;
  // v2.7 : niveau, XP gagnée, trophées
  const lvlHtml = extra => m.lvl ? `<span>Niv. ${m.lvl} · ${m.title}</span><span class="bar"><i style="width:${Math.round((m.xpFrac || 0) * 100)}%"></i></span>${extra}` : '';
  $('lvlLobby').classList.toggle('hidden', !m.lvl); $('lvlLobby').innerHTML = lvlHtml('');
  const res = m.res;
  $('lvlRes').classList.toggle('hidden', !m.lvl || !res);
  const resKey = res ? res.gain + ':' + m.lvl : '';
  if (res && $('lvlRes').dataset.k !== resKey) {
    $('lvlRes').dataset.k = resKey;
    $('lvlRes').innerHTML = lvlHtml(`<span class="gain">+${res.gain} XP</span>${res.levelUp ? '<span class="up">Niveau ⬆️</span>' : ''}`);
    if (res.levelUp) vibrate(200);
  }
  $('myAwards').innerHTML = (res?.awards || []).map(a => `<li>${a.replace(/[&<>]/g, '')}</li>`).join('');
  $('resMsg').textContent = 'L’écran relance une course 🖥️';
  if (changed && phase === 'countdown' && control === 'tilt') toast('Tiens ton volant droit… 🛞');
}
$('tryBtn').addEventListener('click', () => { tryDriving = true; $('lobbyPanel').classList.add('hidden'); $('backToLobby').classList.remove('hidden'); });
$('backToLobby').addEventListener('click', () => { tryDriving = false; $('lobbyPanel').classList.remove('hidden'); $('backToLobby').classList.add('hidden'); });

function overlay(text) { $('overlay').classList.toggle('hidden', !text); if (text) $('overlayMsg').textContent = text; }

// Retour de veille → reconnexion immédiate (même jeton = même place).
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && me) { keepAwake(); if (!net?.isOpen()) { overlay('Reconnexion…'); connect(store.get('name')); } }
});
async function keepAwake() { try { await navigator.wakeLock?.request('screen'); } catch {} }

// ---------- Barre d'outils : partager, recharger, réglages ----------
$('shareBtn').addEventListener('click', async () => {
  const room = code || $('room').value.trim().toUpperCase();
  const u = new URL('pad.html', location.href); u.search = room ? '?room=' + room : ''; u.hash = '';
  const msg = await share({ title: 'Kart Party', text: room ? `Viens faire la course ! Code ${room} 🏁` : 'Viens faire la course ! 🏁', url: u.toString() });
  if (msg) toast(msg);
});
$('reloadBtn').addEventListener('click', () => reloadKeepingSeat(me ? 'kp.rejoin' : 'kp.reloadOnly'));
$('settingsBtn').addEventListener('click', () => { $('settings').classList.remove('hidden'); updateInstall(); });
$('settingsClose').addEventListener('click', () => $('settings').classList.add('hidden'));
$('leaveBtn').addEventListener('click', () => { $('settings').classList.add('hidden'); leave(); });
function updateInstall() { $('installBtn').classList.toggle('hidden', isStandalone()); }
onInstallChange(updateInstall);
$('installBtn').addEventListener('click', async () => { const tip = await install(); $('installTip').textContent = tip || ''; });

// ---------- Boutons de conduite ----------
const held = { left: 0, right: 0, g: 0, b: 0, d: 0, i: 0 };
const touchMap = new Map();
function press(btn, on) { held[btn.dataset.k] = on ? 1 : 0; btn.classList.toggle('on', !!on); if (on) vibrate(12); }
document.querySelectorAll('.pad-btn').forEach(btn => {
  btn.addEventListener('pointerdown', e => { e.preventDefault(); btn.setPointerCapture?.(e.pointerId); touchMap.set(e.pointerId, btn); press(btn, true); });
  const up = e => { if (touchMap.get(e.pointerId) === btn) { touchMap.delete(e.pointerId); press(btn, false); } };
  btn.addEventListener('pointerup', up); btn.addEventListener('pointercancel', up); btn.addEventListener('lostpointercapture', up);
});
addEventListener('contextmenu', e => e.preventDefault());

// ---------- Commandes (inclinaison / boutons) + réglages, mémorisés ----------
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
  if (want === 'tilt' && !tiltEnabled() && !(await enableTilt())) {
    if (canTilt) toast('Inclinaison refusée : autorise « Mouvement et orientation » pour ce site.', 3500);
    else { toast('Pas de capteur d’inclinaison sur cet appareil.'); return; }
  }
  setControl(want);
}));
// Après un rechargement, iOS redemande l'autorisation : au premier toucher n'importe où.
addEventListener('pointerdown', () => { if (control === 'tilt' && !tiltEnabled()) enableTilt(); }, { capture: true });
const recenter = () => { calibrate(); vibrate(30); toast('Volant recentré 🎯', 1200); };
$('calib').addEventListener('click', recenter);
$('calib2').addEventListener('click', recenter);

const P = CONFIG.pad;
const sensToDeg = v => P.tiltMaxDegLimit - (P.tiltMaxDegLimit - P.tiltMinDeg) * v / 100;
const degToSens = d => Math.round((P.tiltMaxDegLimit - d) / (P.tiltMaxDegLimit - P.tiltMinDeg) * 100);
const sens = Number(store.get('sens') ?? degToSens(P.tiltMaxDeg));
const sensLabel = v => (v < 34 ? 'douce' : v < 67 ? 'normale' : 'vive');
$('sens').value = sens; setSensitivity(sensToDeg(sens)); $('sensVal').textContent = sensLabel(sens);
$('sens').addEventListener('input', e => { const v = +e.target.value; setSensitivity(sensToDeg(v)); store.set('sens', v); $('sensVal').textContent = sensLabel(v); });
$('invert').checked = store.get('invert') === '1'; setInvert($('invert').checked);
$('invert').addEventListener('change', e => { setInvert(e.target.checked); store.set('invert', e.target.checked ? '1' : '0'); });
$('autoGas').checked = autoGas;
$('autoGas').addEventListener('change', e => { autoGas = e.target.checked; store.set('autoGas', autoGas ? '1' : '0'); });
$('assist').checked = store.get('assist') === '1';
$('assist').addEventListener('change', e => store.set('assist', e.target.checked ? '1' : '0'));
$('vibrate').checked = store.get('vibrate') !== '0';
$('vibrate').addEventListener('change', e => store.set('vibrate', e.target.checked ? '1' : '0'));
applyControl();

// ---------- Boucle : volant affiché + envoi des commandes (60 Hz) ----------
let seq = 0;
setInterval(() => {
  const s = control === 'tilt' ? tiltSteer() : held.right - held.left;
  if (control === 'tilt') {
    $('wheelInner').style.transform = `rotate(${s * 90}deg)`;
    if (!$('settings').classList.contains('hidden')) $('testWheel').style.transform = `rotate(${s * 90}deg)`;
  }
  if (!net?.isOpen() || !me) return;
  const blocked = phase === 'lobby' && !tryDriving; // dans le menu, on ne roule pas
  const g = !blocked && (held.g || (autoGas && !held.b && phase === 'race')) ? 1 : 0;
  net.send({ t: MSG.IN, s: blocked ? 0 : Math.round(s * 100) / 100, g, b: blocked ? 0 : held.b, d: blocked ? 0 : held.d, i: held.i, a: $('assist').checked ? 1 : 0, seq: ++seq });
}, 1000 / CONFIG.net.inputHz);

setInterval(() => { if (net?.isOpen() && me) net.send({ t: MSG.PING, ts: performance.now() }); }, CONFIG.net.pingEveryMs);
// L'écran envoie son état 10 fois par seconde : s'il se tait (rechargé, fermé, réseau coupé), on se reconnecte.
setInterval(() => {
  if (!me || !code || document.visibilityState !== 'visible') return;
  if (performance.now() - lastHostMsg > CONFIG.net.hostSilenceMs) { lastHostMsg = performance.now(); overlay('Reconnexion à l\u2019écran…'); connect(store.get('name')); }
}, 500);

// Rechargé avec 🔄 pendant une partie → on rejoint tout seul (même place).
if (takeReloadFlag('kp.rejoin') && $('room').value && store.get('name')) { join(true); if (control === 'tilt') toast('Touche l\u2019écran pour réactiver l\u2019inclinaison 🛞', 3500); }
else if (!$('name').value) setTimeout(() => $('name').focus(), 300);
