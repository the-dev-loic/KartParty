// PC en ligne : on rejoint le salon de l'écran hôte, on conduit au clavier, et on voit la course
// depuis SON kart. Toute la simulation reste sur l'hôte ; ici on affiche ses instantanés (game.setRemote).
import { CONFIG } from '../core/config.js';
import { MSG, PROTOCOL_VERSION } from '../net/protocol.js';
import { createPad } from '../net/transport.js';
import { createGame } from '../core/game.js';
import { fmtTime, ordinal } from '../ui/format.js';
import { createMinimap } from '../ui/minimap.js';
import { lookPicker, DEFAULT_LOOK } from '../ui/look.js';
import { unlock, sfx, setEngine, playMusic, stopMusic } from '../audio/sfx.js';

const $ = id => document.getElementById(id);
const store = {
  get: (k, d = null) => { try { return localStorage.getItem('kp.pc.' + k) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem('kp.pc.' + k, v); } catch {} },
};
let toastTimer = 0;
function toast(t, ms = 2500) { const e = $('toast'); e.textContent = t; e.classList.remove('hidden'); clearTimeout(toastTimer); toastTimer = setTimeout(() => e.classList.add('hidden'), ms); }

// ---------- Moteur en mode affichage ----------
const game = await createGame($('scene'));
game.setRemote(true);
const characters = game.characters;
const itemEmoji = id => (id && game.items?.data?.items?.[id]?.emoji) || '';

// ---------- Écran Rejoindre ----------
const params = new URLSearchParams(location.search);
$('room').value = (params.get('room') || store.get('room', '')).toUpperCase();
$('name').value = store.get('name', '');
let color = store.get('color', CONFIG.colors[Math.floor(Math.random() * CONFIG.colors.length)]);
let character = store.get('character', characters[0].id);
let token = store.get('token', '');
let look = (() => { try { return { ...DEFAULT_LOOK, ...JSON.parse(store.get('look', '{}')) }; } catch { return { ...DEFAULT_LOOK }; } })();
const picker = lookPicker($('look'), look, l => { look = l; try { store.set('look', JSON.stringify(l)); } catch {} if (me && net?.isOpen()) net.send({ t: MSG.LOOK, look }); });
$('colors').innerHTML = CONFIG.colors.map(c => `<button data-c="${c}" style="background:${c}" aria-label="couleur"></button>`).join('');
$('chars').innerHTML = characters.map(c => `<button data-id="${c.id}"><span>${c.emoji}</span><small>${c.name}</small></button>`).join('');
const paintChoice = () => {
  for (const b of $('colors').children) b.classList.toggle('on', b.dataset.c === color);
  for (const b of $('chars').children) b.classList.toggle('on', b.dataset.id === character);
};
$('colors').onclick = e => { const b = e.target.closest('button'); if (b) { color = b.dataset.c; store.set('color', color); paintChoice(); } };
$('chars').onclick = e => { const b = e.target.closest('button'); if (b) { character = b.dataset.id; store.set('character', character); paintChoice(); if (me) net.send({ t: MSG.PICK, character }); } };
paintChoice();

let net = null, me = null, code = '', joining = false;
function join() {
  code = $('room').value.trim().toUpperCase();
  const name = $('name').value.trim() || 'Joueur';
  if (code.length !== CONFIG.net.codeLength) { $('msg').textContent = 'Le code a 4 lettres (affiché sur l’écran hôte).'; return; }
  store.set('room', code); store.set('name', name);
  unlock(); joining = true;
  $('msg').textContent = 'Connexion…';
  connect(name);
}
$('go').onclick = join;
for (const id of ['room', 'name']) $(id).addEventListener('keydown', e => { if (e.key === 'Enter') join(); });

function connect(name) {
  net?.destroy();
  net = createPad(code, {
    onOpen: () => net.send({ t: MSG.JOIN, v: PROTOCOL_VERSION, token, name, color, character, kind: 'pc', look }),
    onMessage: handle,
    onClose: () => { if (me) { toast('Connexion perdue, reconnexion…'); retry(name); } },
    onError: err => {
      if (err.type === 'peer-unavailable' && !me) { $('msg').textContent = 'Salon introuvable. Vérifie le code sur l’écran hôte.'; net.destroy(); joining = false; return; }
      if (!me) $('msg').textContent = 'Problème réseau, nouvel essai…';
      retry(name);
    },
  });
}
let retryTimer = 0;
function retry(name) { clearTimeout(retryTimer); retryTimer = setTimeout(() => { if (!net?.isOpen()) connect(name); }, CONFIG.net.reconnectDelayMs); }

// ---------- Messages de l'hôte ----------
let lastHost = 0, st = null, roster = [], loadingTrack = null;
async function handle(m) {
  lastHost = performance.now();
  switch (m.t) {
    case MSG.WELCOME:
      me = m; token = m.token; store.set('token', token);
      $('join').classList.add('hidden'); $('hud').classList.remove('hidden');
      if (m.character && m.character !== character) net.send({ t: MSG.PICK, character });
      game.setViews([me.playerId]);
      break;
    case MSG.FULL: $('msg').textContent = 'Le salon est plein.'; net.destroy(); break;
    case MSG.PONG: $('rtt').textContent = Math.round(performance.now() - m.ts) + ' ms'; net.send({ t: MSG.RTT, ms: performance.now() - m.ts }); break;
    case MSG.ROSTER: {
      roster = m.players;
      if (m.track !== game.def?.id && loadingTrack !== m.track) { loadingTrack = m.track; await game.loadTrack(m.track); loadingTrack = null; }
      game.syncPlayers(roster);
      if (me) game.setViews([me.playerId]);
      break;
    }
    case MSG.SNAP: if (!loadingTrack) game.applySnapshot(m); break;
    case MSG.STATE: st = m; if (m.custom) picker.setCustom(m.custom); break;
  }
}

// ---------- Clavier : flèches OU WASD (touches physiques), un seul joueur ----------
const keys = new Set();
const K = { left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'], drift: ['Space', 'ShiftLeft', 'ShiftRight'], item: ['KeyE', 'ControlLeft', 'ControlRight', 'KeyQ'] };
const ALL = new Set(Object.values(K).flat());
addEventListener('keydown', e => { if (e.target instanceof HTMLInputElement) return; if (ALL.has(e.code)) e.preventDefault(); keys.add(e.code); });
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
const on = l => l.some(c => keys.has(c));
let seq = 0;
setInterval(() => {
  if (!me || !net?.isOpen()) return;
  net.send({ t: MSG.IN, s: (on(K.right) ? 1 : 0) - (on(K.left) ? 1 : 0), g: on(K.up) ? 1 : 0, b: on(K.down) ? 1 : 0, d: on(K.drift) ? 1 : 0, i: on(K.item) ? 1 : 0, a: 0, seq: ++seq });
}, 1000 / CONFIG.net.inputHz);
setInterval(() => { if (net?.isOpen() && me) net.send({ t: MSG.PING, ts: performance.now() }); }, CONFIG.net.pingEveryMs);
setInterval(() => { if (me && performance.now() - lastHost > 3000 && net) { toast('L’écran ne répond plus, reconnexion…'); connect($('name').value.trim() || 'Joueur'); lastHost = performance.now(); } }, 1000);

// ---------- HUD + sons ----------
const ROLL = ['🍄', '🍌', '🟢', '🔴', '⚡', '⭐', '🛡️', '🪙'];
let lastPhase = '', lastCount = -1, lastLap = 1, musicTheme = null;
const minimap = createMinimap($('minimap'));
let minimapFor = null;
function hud() {
  const r = me && game.racers.get(me.playerId);
  const phase = game.phase;
  const showMap = !!r && (phase === 'race' || phase === 'countdown');
  $('minimap').classList.toggle('hidden', !showMap);
  if (showMap) {
    const key = game.def.id + ':' + $('minimap').clientWidth;
    if (minimapFor !== key) { minimap.layout(game.track, game.def); minimapFor = key; }
    minimap.draw(game.racers, [me.playerId]);
  }
  if (phase !== lastPhase) {
    if (phase === 'race') sfx.go?.();
    if (phase === 'results' && r?.lap.finished) sfx.finish?.();
    lastPhase = phase; lastLap = 1;
  }
  const theme = game.def?.id;
  if (me && theme !== musicTheme) { musicTheme = theme; playMusic(theme); }
  if (!r) { $('center').textContent = me ? 'Chargement…' : ''; return; }
  const n = game.racers.size;
  $('pos').innerHTML = `<b>${ordinal(r.position)}</b> / ${n}`;
  $('lap').textContent = `Tour ${Math.min(game.laps, Math.max(1, r.lap.lap))} / ${game.laps}`;
  const k = r.kart;
  $('item').classList.toggle('hidden', phase === 'lobby' || phase === 'results');
  $('itemIc').textContent = st?.rolling ? ROLL[Math.floor(performance.now() / 90) % ROLL.length] : itemEmoji(st?.item || k.item);
  $('coins').textContent = st?.coins ? '🪙' + st.coins : '';
  if (r.lap.lap > lastLap && phase === 'race') { lastLap = r.lap.lap; sfx.lap?.(); }
  setEngine(Math.max(0, k.speed) / CONFIG.kart.maxSpeed, phase === 'race' || phase === 'countdown');
  thrill(r, phase);

  let center = '';
  if (phase === 'lobby') center = 'En attente du départ… (c’est l’écran hôte qui lance)';
  else if (phase === 'countdown') { const c = Math.max(1, CONFIG.race.countdown - Math.floor(game.phaseTime)); center = `<span class="big">${c}</span><br><small>🚀 Accélère juste avant le départ</small>`; if (c !== lastCount) { lastCount = c; sfx.count?.(); } }
  else if (phase === 'race' && game.phaseTime < 1.2) { center = '<span class="big go">GO !</span>'; lastCount = -1; }
  else if (phase === 'race' && r.lap.finished) center = `🏁 ${ordinal(r.position)} — ${fmtTime(r.lap.finishTime)}`;
  else if (phase === 'race' && game.endsIn != null) center = `<span class="big">⏱ ${Math.ceil(game.endsIn)}</span><br><small>Fin de la course</small>`;
  $('center').innerHTML = center;

  const show = phase === 'results' || phase === 'lobby';
  $('ranking').classList.toggle('hidden', !show);
  if (show) {
    const list = [...game.racers.values()].sort((a, b) => a.position - b.position);
    $('ranking').innerHTML = (phase === 'results' ? `<li class="t">🏆 Résultats${st?.res ? `<br><span class="aw">+${st.res.gain} XP${st.res.levelUp ? ' · Niveau ⬆️' : ''}${st.lvl ? ` · Niv. ${st.lvl}` : ''}</span>` + st.res.awards.map(a => `<br><span class="aw">${esc(a)}</span>`).join('') : ''}</li>` : '<li class="t">👥 Joueurs</li>') + list.map(x => `<li${x === r ? ' class="me"' : ''}><span class="dot" style="background:${x.player.color}"></span>${phase === 'results' ? x.position + '. ' : ''}${esc(x.player.name)}${phase === 'results' && x.lap.finished ? ' · ' + fmtTime(x.lap.finishTime) : ''}</li>`).join('');
  }
}
// v2.7 : annonces locales (déduites des instantanés) — dépassements, dernier tour, mini-turbo, pièces
let bannerT = 0, shownPos = 0, posCand = 0, posSince = 0, lastCoins = 0, lastDrift = 0, finalMusic = false;
function banner(text, cls = '', ms = 900) { const b = $('banner'); b.textContent = text; b.className = 'banner ' + cls; clearTimeout(bannerT); bannerT = setTimeout(() => b.classList.add('hidden'), ms); }
function thrill(r, phase) {
  if (phase !== 'race') { shownPos = 0; finalMusic = false; lastCoins = 0; return; }
  const k = r.kart, now = performance.now();
  if (!shownPos) shownPos = r.position;
  if (r.position !== posCand) { posCand = r.position; posSince = now; }
  if (posCand !== shownPos && now - posSince > CONFIG.thrill.posHold * 1000 && !r.lap.finished) {
    const up = posCand < shownPos; shownPos = posCand;
    banner(up ? `▲ ${ordinal(shownPos)} !` : `▼ ${ordinal(shownPos)}`, up ? 'good' : 'bad', up ? 900 : 700); (up ? sfx.up : sfx.down)?.();
  }
  const c = st?.coins ?? k.coins ?? 0; if (c > lastCoins) sfx.pickup?.(); lastCoins = c;
  const D = CONFIG.kart.drift, lvl = D.levels.filter(l => lastDrift >= l).length;
  if (lastDrift && !k.drift && k.boost > 0 && lvl) { sfx.turbo?.(lvl); if (lvl === 3) banner('ULTRA turbo ! 💜', 'ultra', 800); }
  lastDrift = k.drift ? k.driftCharge : 0;
  if (!finalMusic && game.laps > 1 && r.lap.lap === game.laps && !r.lap.finished) { finalMusic = true; banner('Dernier tour ! 🔥', 'ultra', 1800); sfx.finalLap?.(); playMusic(game.def.id, { fast: true }); }
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let last = performance.now();
function frame(t) {
  const dt = Math.min(0.1, (t - last) / 1000); last = t;
  game.frame(dt); hud();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
if (params.get('room') && $('name').value && token) join(); // rechargement : on reprend sa place
window.__kpPlay = { game, get me() { return me; }, keys, join };
