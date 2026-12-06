// Point d'entrée de l'écran hôte (v0.1 : salon + QR + cubes de test).
import qrcode from '../../vendor/qrcode.mjs';
import { CONFIG } from '../core/config.js';
import { MSG, PROTOCOL_VERSION } from '../net/protocol.js';
import { createHost } from '../net/transport.js';
import { Room, makeRoomCode } from '../net/room.js';
import { createScene } from './scene.js';

const $ = id => document.getElementById(id);
const room = new Room();
const scene = createScene($('scene'));
let host = null, code = null;
$('version').textContent = 'v' + CONFIG.version;

function padUrl(c) {
  const u = new URL('pad.html', location.href);
  u.search = '?room=' + c;
  u.hash = '';
  return u.toString();
}

function showCode(c) {
  $('code').textContent = c;
  const url = padUrl(c);
  $('url').textContent = url.replace(/^https?:\/\//, '');
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  $('qr').innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
}

function setStatus(text, cls = '') { const s = $('status'); s.textContent = text; s.className = 'status ' + cls; }

function start(tries = 0) {
  code = makeRoomCode();
  showCode(code);
  setStatus('Connexion au réseau…');
  host = createHost(code, {
    onReady: () => setStatus('Prêt ! Les téléphones peuvent rejoindre.', 'ok'),
    onOpen: () => {},
    onMessage: handle,
    onClose: connId => { const p = room.disconnect(connId); if (p) renderPlayers(); },
    onError: err => {
      if (err.type === 'unavailable-id' && tries < 5) { host.destroy(); return start(tries + 1); } // code déjà pris
      if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error')
        setStatus('Réseau indisponible, nouvel essai…', 'err');
      console.warn('[host]', err.type, err);
    },
  });
}

function handle(connId, m) {
  if (m.t === MSG.JOIN) {
    const res = room.join(connId, m);
    if (!res) { host.send(connId, { t: MSG.FULL }); return; }
    const p = res.player;
    host.send(connId, { t: MSG.WELCOME, v: PROTOCOL_VERSION, playerId: p.id, token: p.token, slot: p.slot, color: p.color, name: p.name, reconnected: res.reconnected });
    renderPlayers();
    return;
  }
  const p = room.get(connId);
  if (!p) return;
  p.lastSeen = performance.now();
  switch (m.t) {
    case MSG.IN: if (m.seq >= p.input.seq || m.seq < p.input.seq - 1000) p.input = m; break;
    case MSG.PING: host.send(connId, { t: MSG.PONG, ts: m.ts }); break;
    case MSG.RTT: p.rtt = Math.round(m.ms); break;
  }
}

function renderPlayers() {
  const leader = room.leader;
  $('players').innerHTML = room.players.map(p => `
    <li class="${p.connected ? '' : 'off'}">
      <span class="dot" style="background:${p.color}"></span>
      <span class="name">${escapeHtml(p.name)} ${p === leader ? '<span class="crown" title="Chef de salon">👑</span>' : ''}</span>
      <span class="meta" data-rtt="${p.id}">${p.connected ? (p.rtt != null ? p.rtt + ' ms' : '…') : 'déconnecté'}</span>
    </li>`).join('') || '<li class="off"><span class="name">En attente de joueurs…</span></li>';
}
const escapeHtml = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Joueur clavier pour tester sans téléphone.
const keys = new Set();
addEventListener('keydown', e => keys.add(e.key));
addEventListener('keyup', e => keys.delete(e.key));
const kb = { id: 'keyboard', slot: 7, name: 'Clavier', color: '#ffffff', connected: true, input: { s: 0, g: 0, b: 0 } };
let kbUsed = false;

// Retour d'état vers les manettes (~10 Hz) + latences affichées.
setInterval(() => {
  const now = performance.now();
  for (const p of room.players) {
    if (p.connected && now - p.lastSeen > CONFIG.net.padTimeoutMs) { host.kick(p.connId); room.disconnect(p.connId); renderPlayers(); }
    if (p.connected) host.send(p.connId, { t: MSG.STATE, phase: 'lobby', leader: room.leader === p, players: room.players.length });
    const el = document.querySelector(`[data-rtt="${p.id}"]`);
    if (el && p.connected && p.rtt != null) el.textContent = p.rtt + ' ms';
  }
}, 1000 / CONFIG.net.stateHz);

let last = performance.now();
function frame(t) {
  const dt = Math.min(0.05, (t - last) / 1000); last = t;
  const list = [...room.players];
  const ks = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
  if (ks || keys.has('ArrowUp') || keys.has('ArrowDown')) kbUsed = true;
  if (kbUsed) { kb.input = { s: ks, g: keys.has('ArrowUp') ? 1 : 0, b: keys.has('ArrowDown') ? 1 : 0 }; list.push(kb); }
  scene.update(list, dt);
  scene.render();
  requestAnimationFrame(frame);
}

// Garder l'écran allumé (indispensable si l'hôte est un téléphone ou une tablette).
let wakeLock = null;
async function keepAwake() { try { wakeLock = await navigator.wakeLock?.request('screen'); } catch {} }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') keepAwake(); });
addEventListener('pointerdown', keepAwake, { once: true });
keepAwake();

renderPlayers();
start();
requestAnimationFrame(frame);
window.__kp = { room, scene, get code() { return code; } }; // debug + tests
