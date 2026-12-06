// Point d'entrée de l'écran hôte : salon + QR, puis course.
import qrcode from '../../vendor/qrcode.mjs';
import { CONFIG } from '../core/config.js';
import { MSG, PROTOCOL_VERSION } from '../net/protocol.js';
import { createHost } from '../net/transport.js';
import { Room, makeRoomCode } from '../net/room.js';
import { createGame } from '../core/game.js';
import { fmtTime, ordinal } from '../ui/format.js';

const $ = id => document.getElementById(id);
const room = new Room();
let host = null, code = null;
$('version').textContent = 'v' + CONFIG.version;

// ---------- Salon / réseau ----------
function padUrl(c) { const u = new URL('pad.html', location.href); u.search = '?room=' + c; u.hash = ''; return u.toString(); }
function showCode(c) {
  $('code').textContent = c;
  const url = padUrl(c);
  $('url').textContent = url.replace(/^https?:\/\//, '');
  const qr = qrcode(0, 'M'); qr.addData(url); qr.make();
  $('qr').innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
}
function setStatus(text, cls = '') { const s = $('status'); s.textContent = text; s.className = 'status ' + cls; }

function startNetwork(tries = 0) {
  code = makeRoomCode();
  showCode(code);
  setStatus('Connexion au réseau…');
  host = createHost(code, {
    onReady: () => setStatus('Prêt ! Les téléphones peuvent rejoindre.', 'ok'),
    onMessage: handle,
    onClose: connId => { if (room.disconnect(connId)) playersChanged(); },
    onError: err => {
      if (err.type === 'unavailable-id' && tries < 5) { host.destroy(); return startNetwork(tries + 1); }
      if (['network', 'server-error', 'socket-error'].includes(err.type)) setStatus('Réseau indisponible, nouvel essai…', 'err');
      console.warn('[host]', err.type, err);
    },
  });
}

const prevItem = new Map(); // détection d'appui sur 🎁 (front montant)
function handle(connId, m) {
  if (m.t === MSG.JOIN) {
    const res = room.join(connId, m);
    if (!res) { host.send(connId, { t: MSG.FULL }); return; }
    const p = res.player;
    host.send(connId, { t: MSG.WELCOME, v: PROTOCOL_VERSION, playerId: p.id, token: p.token, slot: p.slot, color: p.color, name: p.name, reconnected: res.reconnected });
    playersChanged();
    return;
  }
  const p = room.get(connId);
  if (!p) return;
  p.lastSeen = performance.now();
  switch (m.t) {
    case MSG.IN: {
      if (m.seq >= p.input.seq || m.seq < p.input.seq - 1000) p.input = m;
      const was = prevItem.get(p.id) || 0;
      if (m.i && !was && p === room.leader) leaderAction();
      prevItem.set(p.id, m.i);
      break;
    }
    case MSG.PING: host.send(connId, { t: MSG.PONG, ts: m.ts }); break;
    case MSG.RTT: p.rtt = Math.round(m.ms); break;
  }
}

function renderPlayers() {
  const leader = room.leader;
  $('players').innerHTML = room.players.map(p => `
    <li class="${p.connected ? '' : 'off'}">
      <span class="dot" style="background:${p.color}"></span>
      <span class="name">${esc(p.name)} ${p === leader ? '<span class="crown" title="Chef de salon">👑</span>' : ''}</span>
      <span class="meta" data-rtt="${p.id}">${p.connected ? (p.rtt != null ? p.rtt + ' ms' : '…') : 'déconnecté'}</span>
    </li>`).join('') || '<li class="off"><span class="name">En attente de joueurs…</span></li>';
}
const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- Joueur clavier (test sans téléphone) ----------
const keys = new Set();
const kb = { id: 'keyboard', slot: 7, name: 'Clavier', color: '#ffffff', connected: true, input: { s: 0, g: 0, b: 0, d: 0, i: 0 } };
let kbUsed = false;
addEventListener('keydown', e => {
  keys.add(e.key);
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) { e.preventDefault(); if (!kbUsed) { kbUsed = true; playersChanged(); } }
  if (e.key === 'Enter' && !(document.activeElement instanceof HTMLButtonElement)) leaderAction();
});
addEventListener('keyup', e => keys.delete(e.key));
function keyboardInput() {
  kb.input = { s: (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0), g: keys.has('ArrowUp') ? 1 : 0, b: keys.has('ArrowDown') ? 1 : 0, d: keys.has(' ') ? 1 : 0, i: 0 };
}
function allPlayers() { return kbUsed ? [...room.players, kb] : [...room.players]; }

// ---------- Jeu ----------
const game = await createGame($('scene'), { onPhase, onEvent });
function playersChanged() {
  renderPlayers();
  $('startBtn').disabled = allPlayers().length === 0;
  game.syncPlayers(allPlayers());
  // une vue par joueur humain connecté (max 4), dans l'ordre des places
  const humans = room.players.filter(p => p.connected);
  if (kbUsed) humans.push(kb);
  game.setViews(humans.map(p => p.id));
  buildViews();
}

// Calques HUD : un par vue, posés exactement sur la zone de l'écran partagé.
function buildViews() {
  const views = game.views;
  const n = views.length;
  $('views').className = 'n' + n; $('hud').className = ($('hud').classList.contains('hidden') ? 'hidden ' : '') + 'n' + n;
  $('views').innerHTML = views.map(({ racer, rect }) => `
    <div class="view" data-id="${racer.player.id}" style="left:${rect.x * 100}%;top:${rect.y * 100}%;width:${rect.w * 100}%;height:${rect.h * 100}%">
      <span class="who" style="background:${racer.player.color}">${esc(racer.player.name)}</span>
      <span class="vlap">Tour <b class="l">1</b>/${CONFIG.race.laps}</span>
      <span class="vpos"><b class="p">1</b><small class="of">/1</small></span>
      <span class="vboost"></span>
      <div class="vbanner hidden"></div>
    </div>`).join('');
}
const viewEl = id => document.querySelector(`.view[data-id="${CSS.escape(id)}"]`);

$('startBtn').addEventListener('click', () => leaderAction());
$('againBtn').addEventListener('click', () => leaderAction());
function leaderAction() {
  if (game.phase === 'lobby') { if (game.racers.size) game.start(); }
  else if (game.phase === 'results') game.backToLobby();
}

function onPhase(phase) {
  $('lobby').classList.toggle('hidden', phase !== 'lobby');
  $('hud').classList.toggle('hidden', phase === 'lobby' || phase === 'results');
  $('views').classList.toggle('lobby', phase === 'lobby');
  $('results').classList.toggle('hidden', phase !== 'results');
  $('count').classList.toggle('hidden', phase !== 'countdown');
  if (phase === 'race') for (const { racer } of game.views) viewBanner(racer, 'Partez ! 🏁', 900);
  if (phase === 'results') showResults();
}

function onEvent(ev, r) {
  const p = r.player;
  if (ev === 'wall') rumble(p, 60);
  if (ev === 'bump') rumble(p, 80);
  if (ev === 'lap') { rumble(p, 120); viewBanner(r, r.lap.lap === CONFIG.race.laps ? 'Dernier tour !' : `Tour ${r.lap.lap}`, 1200); }
  if (ev === 'finish') { rumble(p, 300); viewBanner(r, `${ordinal(r.position)} ! 🎉`, 3000); }
}
const lastRumble = new Map();
function rumble(p, ms) {
  if (!p.connId) return;
  const now = performance.now();
  if (now - (lastRumble.get(p.id) || 0) < 250) return;
  lastRumble.set(p.id, now);
  host.send(p.connId, { t: MSG.RUMBLE, ms });
}

const bannerTimers = new Map();
function viewBanner(r, text, ms) {
  const b = viewEl(r.player.id)?.querySelector('.vbanner'); if (!b) return;
  b.textContent = text; b.classList.remove('hidden');
  clearTimeout(bannerTimers.get(r.player.id));
  bannerTimers.set(r.player.id, setTimeout(() => b.classList.add('hidden'), ms));
}

function showResults() {
  const list = [...game.racers.values()].sort((a, b) => a.position - b.position);
  $('resList').innerHTML = list.map(r => `<li><b>${ordinal(r.position)}</b><span class="dot" style="background:${r.player.color}"></span>${esc(r.player.name)}
    <span class="t">${r.lap.finished ? fmtTime(r.lap.finishTime) : 'abandon'}</span></li>`).join('');
}

function updateHud() {
  const ph = game.phase;
  if (ph === 'countdown') { const n = Math.ceil(CONFIG.race.countdown - game.phaseTime); $('count').textContent = n > 0 ? n : 'GO'; }
  if (ph !== 'race' && ph !== 'countdown') return;
  const all = [...game.racers.values()].sort((a, b) => a.position - b.position);
  $('hTime').textContent = fmtTime(game.raceTime);
  for (const { racer: r } of game.views) {
    const el = viewEl(r.player.id); if (!el) continue;
    el.querySelector('.p').textContent = r.position;
    el.querySelector('.of').textContent = '/' + all.length;
    el.querySelector('.l').textContent = Math.max(1, r.lap.lap);
    el.querySelector('.vboost').textContent = r.kart.boost > 0 ? '🔥' : r.kart.drift ? '💨' : '';
  }
  $('hRank').innerHTML = all.map(x => `<li><span class="dot" style="background:${x.player.color}"></span>${x.position}. ${esc(x.player.name)}${x.lap.finished ? ' 🏁' : ''}</li>`).join('');
}

// ---------- Boucles ----------
setInterval(() => {
  const now = performance.now();
  for (const p of room.players) {
    if (p.connected && now - p.lastSeen > CONFIG.net.padTimeoutMs) { host.kick(p.connId); room.disconnect(p.connId); playersChanged(); }
    if (!p.connected) continue;
    const r = game.racers.get(p.id);
    host.send(p.connId, {
      t: MSG.STATE, phase: game.phase, leader: room.leader === p, players: game.racers.size,
      pos: r?.position || 0, lap: Math.max(1, r?.lap?.lap || 1), laps: CONFIG.race.laps, finished: !!r?.lap?.finished,
    });
    const el = document.querySelector(`[data-rtt="${p.id}"]`);
    if (el && p.rtt != null) el.textContent = p.rtt + ' ms';
  }
}, 1000 / CONFIG.net.stateHz);

let last = performance.now();
function frame(t) {
  const dt = Math.min(0.1, (t - last) / 1000); last = t;
  keyboardInput();
  game.frame(dt);
  updateHud();
  requestAnimationFrame(frame);
}

// Garder l'écran allumé (hôte sur téléphone ou tablette).
async function keepAwake() { try { await navigator.wakeLock?.request('screen'); } catch {} }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') keepAwake(); });
addEventListener('pointerdown', keepAwake, { once: true });
keepAwake();

playersChanged();
onPhase('lobby');
startNetwork();
requestAnimationFrame(frame);
window.__kp = { room, game, kb, playersChanged, get code() { return code; } }; // debug + tests
