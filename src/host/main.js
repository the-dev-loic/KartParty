// Point d'entrée de l'écran hôte : salon + QR, puis course.
import qrcode from '../../vendor/qrcode.mjs';
import { CONFIG } from '../core/config.js';
import { MSG, PROTOCOL_VERSION } from '../net/protocol.js';
import { createHost, usesServer } from '../net/transport.js';
import { Room, makeRoomCode } from '../net/room.js';
import { createGame } from '../core/game.js';
import { fmtTime, ordinal } from '../ui/format.js';
import { createMinimap } from '../ui/minimap.js';
import { cleanLook, KARTS, WHEELS } from '../ui/look.js';
import { BOT_NAMES } from '../race/bots.js';
import { unlock, sfx, setEngine, playMusic, stopMusic, setVolumes } from '../audio/sfx.js';
import { initPwa, install, share, isStandalone, reloadKeepingSeat } from '../app/pwa.js';
import { levelOf, raceXp } from '../ui/level.js';
import { saveProfile, recordResult, getRecord, getSetting, setSetting, saveGhost, getGhost } from '../data/db.js';

const $ = id => document.getElementById(id);
const room = new Room();
let host = null, code = null;
$('version').textContent = 'v' + CONFIG.version;
initPwa();
let toastTimer = 0;
function toast(text, ms = 2600) { const t = $('toast'); t.textContent = text; t.classList.remove('hidden'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), ms); }

// ---------- Salon / réseau ----------
// Mode réseau choisi par l'hôte : 'pad' (téléphones-manettes, écran partagé) ou 'online' (chaque PC a sa vue).
let netMode = 'pad';
// Serveur local ouvert en « localhost » : les autres appareils doivent utiliser l'IP de ce PC sur le réseau.
const LAN = (window.KP_LAN || []).filter(Boolean);
let lanIndex = 0;
const isLocal = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(location.hostname);
function baseUrl() { return isLocal && LAN.length ? LAN[lanIndex % LAN.length] : location.href; }
function padUrl(c) { const u = new URL(netMode === 'online' ? 'play.html' : 'pad.html', baseUrl()); u.search = '?room=' + c; u.hash = ''; return u.toString(); }
function showIp() {
  const el = $('ip'); if (!el) return;
  if (!window.KP_WS) { el.classList.add('hidden'); return; }
  const host = new URL(baseUrl()).host;
  el.classList.remove('hidden');
  el.innerHTML = `🖥️ IP du serveur : <b>${host}</b>` + (isLocal && LAN.length > 1 ? ' <small>(clic = autre adresse)</small>' : '') + (isLocal && !LAN.length ? ' <small>(aucun réseau détecté)</small>' : '');
  el.title = LAN.join('  ·  ');
}
$('ip')?.addEventListener('click', () => { if (LAN.length > 1) { lanIndex++; showCode(code); } });
function setNetMode(m, save = true) {
  netMode = m === 'online' ? 'online' : 'pad';
  for (const b of document.querySelectorAll('.netmode button')) b.classList.toggle('on', b.dataset.mode === netMode);
  if (code) showCode(code);
  if (save) setSetting('netMode', netMode);
  renderPlayers();
}
for (const b of document.querySelectorAll('.netmode button')) b.onclick = () => setNetMode(b.dataset.mode);
function showCode(c) {
  showIp();
  $('code').textContent = c;
  const url = padUrl(c);
  $('url').textContent = url.replace(/^https?:\/\//, '');
  const qr = qrcode(0, 'M'); qr.addData(url); qr.make();
  $('qr').innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
}
function setStatus(text, cls = '') { const s = $('status'); s.textContent = text; s.className = 'status ' + cls; }

// Le code du salon survit à un rechargement : les manettes se reconnectent toutes seules.
const savedCode = (() => { try { return sessionStorage.getItem('kp.hostCode'); } catch { return null; } })();
function startNetwork(tries = 0) {
  code = tries < 4 && savedCode ? savedCode : makeRoomCode();
  try { sessionStorage.setItem('kp.hostCode', code); } catch {}
  showCode(code);
  setStatus('Connexion au réseau…');
  host = createHost(code, {
    onReady: () => setStatus(usesServer() ? 'Serveur local prêt ! Ouvre le lien sur les autres appareils.' : 'Prêt ! Les téléphones peuvent rejoindre.', 'ok'),
    onMessage: handle,
    onClose: connId => { if (room.disconnect(connId)) playersChanged(); },
    onError: err => {
      if (err.type === 'unavailable-id' && tries < 8) { // juste après un rechargement, l'ancien code peut être encore réservé quelques secondes
        host.destroy(); setStatus('Reprise du salon…'); return setTimeout(() => startNetwork(tries + 1), savedCode && tries < 4 ? 2500 : 0);
      }
      if (['network', 'server-error', 'socket-error'].includes(err.type)) setStatus('Réseau indisponible, nouvel essai…', 'err');
      console.warn('[host]', err.type, err);
    },
  });
}

// Personnalisation autorisée par l'écran (cases sous le code) : karts/roues et photos.
let custom = { karts: true, photos: true };
function setCustom(c, save = true) {
  custom = { karts: !!c.karts, photos: !!c.photos };
  $('allowKarts').checked = custom.karts; $('allowPhotos').checked = custom.photos;
  for (const p of room.players) p.look = cleanLook(p.look, custom); // une photo interdite disparaît tout de suite
  if (save) setSetting('custom', custom);
  playersChanged();
}
$('allowKarts').addEventListener('change', e => setCustom({ ...custom, karts: e.target.checked }));
$('allowPhotos').addEventListener('change', e => setCustom({ ...custom, photos: e.target.checked }));

function handle(connId, m) {
  if (m.t === MSG.JOIN) {
    m = { ...m, look: cleanLook(m.look, custom) };
    const res = room.join(connId, m);
    if (!res) { host.send(connId, { t: MSG.FULL }); return; }
    const p = res.player;
    host.send(connId, { t: MSG.WELCOME, v: PROTOCOL_VERSION, playerId: p.id, token: p.token, slot: p.slot, color: p.color, name: p.name, character: p.character, reconnected: res.reconnected });
    saveProfile(p).then(pr => { p.xp = pr?.xp || 0; renderPlayers(); }); // v2.7 : niveau du pilote
    if (!res.reconnected) sfx.join();
    playersChanged();
    return;
  }
  const p = room.get(connId);
  if (!p) return;
  p.lastSeen = performance.now();
  switch (m.t) {
    case MSG.IN: {
      if (m.seq >= p.input.seq || m.seq < p.input.seq - 1000) p.input = m;
      break;
    }
    case MSG.LOOK:
      if (game.phase === 'lobby' || game.phase === 'results') { p.look = cleanLook(m.look, custom); playersChanged(); }
      break;
    case MSG.PICK:
      if (game.phase === 'lobby' || game.phase === 'results') { p.character = m.character; saveProfile(p); playersChanged(); }
      break;
    case MSG.PING: host.send(connId, { t: MSG.PONG, ts: m.ts }); break;
    case MSG.RTT: p.rtt = Math.round(m.ms); break;
  }
}

const emoji = id => game?.characters.find(c => c.id === id)?.emoji || '🙂';
function renderPlayers() {
  const leader = room.leader;
  const humans = room.players.map(p => `
    <li class="${p.connected ? '' : 'off'}">
      <span class="emo">${emoji(p.character)}</span><span class="dot" style="background:${p.color}"></span>
      <span class="name">${esc(p.name)}${p.kind === 'pc' ? '<span class="pc">💻</span>' : ''}${p.xp != null ? `<span class="lvl" title="${levelOf(p.xp).title}">Niv. ${levelOf(p.xp).level}</span>` : ''}</span>
      <span class="meta" data-rtt="${p.id}">${p.connected ? (p.rtt != null ? p.rtt + ' ms' : '…') : 'déconnecté'}</span>
    </li>`).join('');
  $('players').innerHTML = humans || (netMode === 'online' ? '<li class="off"><span class="name">En attente de joueurs… ouvre le lien sur les autres PC 💻</span></li>' : '<li class="off"><span class="name">En attente de joueurs… scanne le QR code 📱</span></li>');
  $('botFaces').textContent = botPlayers.map(b => emoji(b.character)).join(' ');
  $('botCount').textContent = botCount;
  $('botLevel').textContent = CONFIG.bots.levels[botLevel].name;
}
const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- Joueurs clavier (jouer sur PC sans téléphone) ----------
// Joueur 1 : flèches, Maj droite = dérapage, Ctrl droit / 0 du pavé / « . » = objet.
// Joueur 2 : WASD (ou ZQSD), Espace = dérapage, E / Maj gauche = objet. Touches physiques (e.code) → marche en QWERTZ/AZERTY.
const keys = new Set();
const KB = [
  { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], drift: ['ShiftRight', 'Numpad1'], item: ['ControlRight', 'Numpad0', 'Period', 'NumpadDecimal'] },
  { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], drift: ['Space'], item: ['KeyE', 'ShiftLeft', 'KeyQ'] },
];
const kbs = [
  { id: 'keyboard', slot: 7, name: 'Flèches', color: '#ffffff', character: 'pingouin', connected: true, input: { s: 0, g: 0, b: 0, d: 0, i: 0 }, used: false, map: KB[0] },
  { id: 'keyboard2', slot: 6, name: 'WASD', color: '#ff9f43', character: 'renard', connected: true, input: { s: 0, g: 0, b: 0, d: 0, i: 0 }, used: false, map: KB[1] },
];
const kb = kbs[0];
const usedKbs = () => kbs.filter(k => k.used);
const isKb = p => kbs.includes(p);
addEventListener('keydown', e => {
  if (e.target instanceof HTMLInputElement) return;
  keys.add(e.code);
  for (const k of kbs) if (Object.values(k.map).some(list => list.includes(e.code))) {
    e.preventDefault();
    if (!k.used && Object.entries(k.map).some(([n, l]) => n !== 'item' && l.includes(e.code))) { k.used = true; playersChanged(); }
  }
  if (e.key === 'Enter' && !(document.activeElement instanceof HTMLButtonElement)) hostAction();
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
function keyboardInput() {
  const on = l => l.some(c => keys.has(c));
  for (const k of kbs) k.input = { s: (on(k.map.right) ? 1 : 0) - (on(k.map.left) ? 1 : 0), g: on(k.map.up) ? 1 : 0, b: on(k.map.down) ? 1 : 0, d: on(k.map.drift) ? 1 : 0, i: on(k.map.item) ? 1 : 0 };
}
// ---------- Bots ----------
let botCount = CONFIG.bots.defaultCount, botLevel = CONFIG.bots.defaultLevel, botPlayers = [];
function rebuildBots() {
  const used = new Set(room.players.map(p => p.slot));
  const free = []; for (let s = 0; s < CONFIG.room.maxPlayers; s++) if (!used.has(s)) free.push(s);
  for (const k of usedKbs()) k.slot = free.shift() ?? k.slot;
  const n = Math.min(botCount, free.length);
  const chars = ['lapin', 'renard', 'panda', 'grenouille', 'chat', 'pingouin', 'ours', 'souris'];
  const taken = new Set([...room.players.map(p => p.color), ...usedKbs().map(k => k.color)]);
  const colors = CONFIG.colors.filter(c => !taken.has(c));
  const prev = new Map(botPlayers.map(b => [b.id, b]));
  botPlayers = [];
  for (let i = 0; i < n; i++) {
    const id = 'bot' + i, b = prev.get(id) || { id, connected: true, input: { s: 0, g: 0, b: 0, d: 0, i: 0 } };
    Object.assign(b, { slot: free[i], name: BOT_NAMES[i], character: chars[(i * 3 + 2) % chars.length], color: colors[i % Math.max(1, colors.length)] || CONFIG.colors[i], bot: { level: botLevel }, look: custom.karts ? { kart: KARTS[(i + 1) % KARTS.length].id, wheels: WHEELS[(i * 3 + 1) % WHEELS.length].id, photo: null } : null });
    botPlayers.push(b);
  }
}
function setBots(count, level = botLevel) {
  if (game.phase !== 'lobby' && game.phase !== 'results') return;
  botCount = Math.max(0, Math.min(CONFIG.bots.max, count)); botLevel = level;
  setSetting('bots', { count: botCount, level: botLevel });
  playersChanged();
}
$('botMinus').addEventListener('click', () => setBots(botCount - 1));
$('botPlus').addEventListener('click', () => setBots(botCount + 1));
$('botLevel').addEventListener('click', () => setBots(botCount, (botLevel + 1) % CONFIG.bots.levels.length));

function allPlayers() { return [...room.players, ...usedKbs(), ...botPlayers]; }

// ---------- Jeu ----------
const game = await createGame($('scene'), { onPhase, onEvent });
function playersChanged() {
  rebuildBots();
  renderPlayers();
  $('startBtn').disabled = allPlayers().length === 0;
  game.syncPlayers(allPlayers());
  // une vue par joueur humain connecté (max 4), dans l'ordre des places
  const humans = room.players.filter(p => p.connected && p.kind !== 'pc'); // un PC en ligne a sa propre vue chez lui
  humans.push(...usedKbs());
  rosterDirty = true;
  game.setViews(humans.map(p => p.id));
  buildViews();
}

// Calques HUD : un par vue, posés exactement sur la zone de l'écran partagé.
function buildViews() {
  const views = game.views;
  const n = views.length;
  $('views').className = 'n' + n; $('hud').className = ($('hud').classList.contains('hidden') ? 'hidden ' : '') + 'n' + n;
  // coin de la vue qui touche le centre de l'écran (mini-carte) : le HUD de ce coin s'en écarte
  const inner = rect => n >= 3 ? 'ic-' + (rect.y < 0.5 ? 'b' : 't') + (rect.x < 0.5 ? 'r' : 'l') : n === 2 ? 'ic-' + (rect.y < 0.5 ? 'b' : 't') : '';
  $('views').innerHTML = views.map(({ racer, rect }) => `
    <div class="view ${inner(rect)}" data-id="${racer.player.id}" style="left:${rect.x * 100}%;top:${rect.y * 100}%;width:${rect.w * 100}%;height:${rect.h * 100}%">
      <span class="who" style="--c:${racer.player.color}">${esc(racer.player.name)}</span>
      <span class="vlap"><small>Tour</small><b class="l">1</b><i>/${game.laps}</i></span>
      <span class="vpos"><small>Pos</small><b class="p">1</b><i class="of">/1</i></span>
      <span class="vspeed" style="--v:0"><svg viewBox="0 0 100 100" aria-hidden="true"><circle class="trk" cx="50" cy="50" r="42" pathLength="100"/><circle class="val" cx="50" cy="50" r="42" pathLength="100"/></svg><b class="kmh">0</b><small>km/h</small></span>
      <span class="vitem"><span class="ic"></span></span>
      <span class="vcoins">🪙 <b class="c">0</b></span>
      <span class="vboost"></span>
      <div class="vbanner hidden"></div>
    </div>`).join('');
}
const viewEl = id => document.querySelector(`.view[data-id="${CSS.escape(id)}"]`);

// ---------- Réglages de l'écran (reglages.json = valeurs de départ, puis IndexedDB) ----------
let settings = { tours: 3, vitesse: '100cc', objets: true, modeEnfant: false, fantome: true, musique: 45, effets: 80 };
async function loadSettings() {
  try { const r = await (await fetch('reglages.json', { cache: 'no-cache' })).json(); for (const k of Object.keys(settings)) if (k in r) settings[k] = r[k]; } catch {}
  settings = { ...settings, ...(await getSetting('host', {})) };
  applySettings();
}
function applySettings() {
  game.setLaps(settings.tours);
  game.setOptions({ speedMul: CONFIG.speedClasses[settings.vitesse] || 1, items: settings.objets, kid: settings.modeEnfant, ghost: settings.fantome });
  setVolumes({ music: settings.musique / 100, sfx: settings.effets / 100 });
  if (game.quality.level !== (settings.graphismes || 'auto')) game.setQuality(settings.graphismes || 'auto');
  renderSettings(); buildViews();
}
function saveSettings() { setSetting('host', settings); applySettings(); }
function renderSettings() {
  $('setLaps').innerHTML = [1, 2, 3, 4, 5].map(n => `<button data-v="${n}" class="${n === settings.tours ? 'sel' : ''}">${n}</button>`).join('');
  $('setSpeed').innerHTML = Object.keys(CONFIG.speedClasses).map(c => `<button data-v="${c}" class="${c === settings.vitesse ? 'sel' : ''}">${c}</button>`).join('');
  const QL = { auto: 'Auto', basse: 'Basse', moyenne: 'Moyenne', haute: 'Haute' };
  $('setQuality').innerHTML = Object.entries(QL).map(([k, n]) => `<button data-v="${k}" class="${k === (settings.graphismes || 'auto') ? 'sel' : ''}" title="${k === 'auto' ? 'Haute avec 1-2 vues, moyenne en écran partagé à 3-4' : ''}">${n}</button>`).join('');
  $('setItems').checked = settings.objets; $('setKid').checked = settings.modeEnfant; $('setGhost').checked = settings.fantome;
  $('setMusic').value = settings.musique; $('setSfx').value = settings.effets;
}
$('setLaps').addEventListener('click', e => { const v = e.target.dataset.v; if (v && game.phase === 'lobby') { settings.tours = +v; saveSettings(); } });
$('setQuality').addEventListener('click', e => { const v = e.target.dataset.v; if (v) { settings.graphismes = v; saveSettings(); } });
$('setSpeed').addEventListener('click', e => { const v = e.target.dataset.v; if (v && game.phase === 'lobby') { settings.vitesse = v; saveSettings(); } });
for (const [id, key] of [['setItems', 'objets'], ['setKid', 'modeEnfant'], ['setGhost', 'fantome']]) $(id).addEventListener('change', e => { settings[key] = e.target.checked; saveSettings(); });
for (const [id, key] of [['setMusic', 'musique'], ['setSfx', 'effets']]) $(id).addEventListener('input', e => { settings[key] = +e.target.value; saveSettings(); });
$('settingsBtn').addEventListener('click', () => { unlock(); $('hostSettings').classList.remove('hidden'); });
$('settingsClose').addEventListener('click', () => $('hostSettings').classList.add('hidden'));

// Son : le navigateur veut un geste avant de jouer
addEventListener('pointerdown', () => { unlock(); if (game.phase === 'lobby') playMusic('lobby'); }, { capture: true });
addEventListener('keydown', () => { unlock(); if (game.phase === 'lobby') playMusic('lobby'); }, { capture: true });

// ---------- Circuits et modes ----------
const trackDefs = {};
let mode = 'race', trackId = 'prairie', gp = null; // gp = { index, tracks, points: Map(id → {name, character, pts}) }
async function loadTrackList() {
  for (const id of CONFIG.tracks) trackDefs[id] = await (await fetch(`data/tracks/${id}.json`)).json();
  renderTracks();
}
function renderTracks() {
  $('tracks').innerHTML = Object.values(trackDefs).map(d => `<button data-track="${d.id}" class="${d.id === trackId ? 'sel' : ''}"><span>${d.emoji || '🏁'}</span>${esc(d.name)}</button>`).join('');
  $('tracks').classList.toggle('gp', mode === 'gp');
  document.querySelectorAll('#modes button').forEach(b => b.classList.toggle('sel', b.dataset.mode === mode));
}
async function selectTrack(id, source) {
  trackId = id;
  await game.loadTrack(source || id);
  game.setGhost(await getGhost(id));
  renderTracks(); showRecord();
}
$('tracks').addEventListener('click', e => {
  if (game.phase !== 'lobby' || mode === 'gp') return;
  const b = e.target.closest('[data-track]'); if (b) selectTrack(b.dataset.track);
});
$('modes').addEventListener('click', e => {
  const b = e.target.closest('[data-mode]'); if (!b || game.phase !== 'lobby') return;
  mode = b.dataset.mode; if (mode === 'gp') selectTrack(CONFIG.grandPrix.tracks[0]); else renderTracks();
});

// ---------- Outils de l'appli ----------
$('shareBtn').addEventListener('click', async () => {
  const msg = await share({ title: 'Kart Party', text: `Viens faire la course ! Code ${code} 🏁`, url: padUrl(code) });
  if (msg) toast(msg);
});
$('installBtn').classList.toggle('hidden', isStandalone());
$('installBtn').addEventListener('click', async () => { const tip = await install(); if (tip) toast(tip, 5000); });
$('fsBtn').addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen?.(); else document.documentElement.requestFullscreen?.()?.catch(() => toast('Plein écran indisponible ici'));
});
$('reloadBtn').addEventListener('click', () => {
  if (game.phase === 'race' && !confirm('Recharger pendant la course ? La course sera arrêtée (les joueurs gardent leur place).')) return;
  reloadKeepingSeat('kp.hostReload');
});

$('startBtn').addEventListener('click', () => hostAction());
$('againBtn').addEventListener('click', () => hostAction());
async function hostAction() {
  if (game.phase === 'lobby') {
    if (!game.racers.size) return;
    if (mode === 'gp') gp = { index: 0, tracks: CONFIG.grandPrix.tracks, points: new Map() };
    else gp = null;
    if (gp && game.def.id !== gp.tracks[0]) await selectTrack(gp.tracks[0]); // circuit 1 pas encore chargé (choix du mode juste avant)
    game.start();
  } else if (game.phase === 'results') {
    if (gp && gp.index < gp.tracks.length - 1) { // Grand Prix : course suivante
      gp.index++; await selectTrack(gp.tracks[gp.index]); game.start();
    } else { gp = null; game.backToLobby(); }
  }
}

function onPhase(phase) {
  document.body.classList.toggle('racing', phase === 'race' || phase === 'countdown');
  $('lobby').classList.toggle('hidden', phase !== 'lobby');
  document.body.classList.toggle('lobby', phase === 'lobby');
  $('hud').classList.toggle('hidden', phase === 'lobby' || phase === 'results');
  $('views').classList.toggle('lobby', phase === 'lobby');
  $('results').classList.toggle('hidden', phase !== 'results');
  $('count').classList.toggle('hidden', phase !== 'countdown');
  if (phase === 'countdown') { $('countNum').textContent = ''; document.querySelectorAll('#count .lamps i').forEach(l => l.classList.remove('on')); }
  if (phase === 'countdown') for (const p of room.players) p.lastRes = null;
  if (phase === 'race') { finalLapMusic = false; for (const { racer } of game.views) if (!(racer.kart.boost > 0)) viewBanner(racer, 'Partez ! 🏁', 900); sfx.go(); playMusic(game.def.theme.decor || 'prairie'); }
  if (phase === 'lobby') playMusic('lobby');
  if (phase === 'results') { stopMusic(); sfx.finish(); }
  if (phase !== 'race') setEngine(0, false);
  if (phase === 'results') showResults();
}

function onEvent(ev, r) {
  const p = r.player;
  const seen = game.views.some(v => v.racer === r); // sons seulement pour les joueurs à l'écran
  if (seen) ({ wall: sfx.wall, bump: sfx.bump, box: sfx.box, got: sfx.got, hit: sfx.hit, shock: sfx.shock, shield: sfx.shield, lap: sfx.lap })[ev]?.();
  if (seen && ev === 'use') ({ turbo: sfx.boost, etoile: sfx.star, pieces: sfx.coin })[arguments[2]]?.() ?? sfx.use();
  if (ev === 'wall') rumble(p, 60);
  if (ev === 'bump') rumble(p, 80);
  if (ev === 'box') rumble(p, 30);
  if (ev === 'got') rumble(p, 50);
  if (ev === 'hit') { rumble(p, 300); viewBanner(r, 'Aïe ! 💫', 900); }
  if (ev === 'trick') { rumble(p, 120); viewBanner(r, 'Figure ! 🤸 Turbo', 1100); if (seen) sfx.boost(); }
  if (ev === 'land') rumble(p, 90);
  if (ev === 'jump' && seen) sfx.box();
  if (ev === 'startboost') { rumble(p, 150); viewBanner(r, 'Départ canon ! 🚀', 1300); if (seen) sfx.boost(); }
  if (ev === 'draft') { viewBanner(r, 'Aspiration ! 💨', 900); if (seen) sfx.boost(); }
  if (ev === 'fall') { rumble(p, 250); viewBanner(r, 'Plouf ! 💦', 1100); if (seen) sfx.hit(); }
  if (ev === 'pad' && seen && !r.kart.padSnd) { sfx.boost(); r.kart.padSnd = true; setTimeout(() => (r.kart.padSnd = false), 600); }
  if (ev === 'shock') { rumble(p, 200); viewBanner(r, '⚡ Rétréci !', 1200); }
  if (ev === 'shield') { rumble(p, 80); viewBanner(r, '🛡️ Protégé !', 900); }
  if (ev === 'use' && arguments[2] === 'etoile') viewBanner(r, '⭐ Invincible !', 1200);
  if (ev === 'lap') {
    const final = r.lap.lap === game.laps;
    rumble(p, final ? 250 : 120); viewBanner(r, final ? 'Dernier tour ! 🔥' : `Tour ${r.lap.lap}`, final ? 1800 : 1200, final ? 'ultra' : '', 2);
    if (final && seen && !finalLapMusic) { finalLapMusic = true; sfx.finalLap(); playMusic(game.def.theme.decor || 'prairie', { fast: true }); } // la musique accélère
  }
  if (ev === 'finish') { rumble(p, 300); viewBanner(r, r.position === 1 ? 'Victoire ! 🏆' : `${ordinal(r.position)} ! 🎉`, 3000, r.position === 1 ? 'ultra' : '', 3); }
  // v2.7 : pièces, mini-turbos, dépassements
  if (ev === 'coin') { if (seen) sfx.pickup(); const c = viewEl(p.id)?.querySelector('.vcoins'); if (c) { c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); } }
  if (ev === 'miniturbo') {
    const lvl = arguments[2]; rumble(p, 30 + lvl * 30);
    if (seen) sfx.turbo(lvl);
    if (lvl >= 2) viewBanner(r, lvl === 3 ? 'ULTRA turbo ! 💜' : 'Super turbo ! 🔥', 800, lvl === 3 ? 'ultra' : '', 0);
  }
  if (ev === 'overtake') { rumble(p, 60); flashPos(r, 'up'); viewBanner(r, `▲ ${ordinal(r.position)} !`, 900, 'good', 0); if (seen) sfx.up(); }
  if (ev === 'overtaken') { flashPos(r, 'down'); viewBanner(r, `▼ ${ordinal(r.position)}`, 700, 'bad', 0); if (seen) sfx.down(); }
}
const lastRumble = new Map();
function rumble(p, ms) {
  if (!p.connId) return;
  const now = performance.now();
  if (now - (lastRumble.get(p.id) || 0) < 250) return;
  lastRumble.set(p.id, now);
  host.send(p.connId, { t: MSG.RUMBLE, ms });
}

let finalLapMusic = false;
function flashPos(r, cls) { const el = viewEl(r.player.id)?.querySelector('.vpos'); if (!el) return; el.classList.remove('up', 'down'); void el.offsetWidth; el.classList.add(cls); }
const bannerTimers = new Map(), bannerPrio = new Map();
// prio : une annonce de dépassement (0) ne cache pas « Dernier tour ! » (2) encore affiché
function viewBanner(r, text, ms, cls = '', prio = 1) {
  const b = viewEl(r.player.id)?.querySelector('.vbanner'); if (!b) return;
  const cur = bannerPrio.get(r.player.id);
  if (cur && cur.until > performance.now() && cur.prio > prio) return;
  bannerPrio.set(r.player.id, { prio, until: performance.now() + ms });
  b.textContent = text; b.className = 'vbanner ' + cls;
  clearTimeout(bannerTimers.get(r.player.id));
  bannerTimers.set(r.player.id, setTimeout(() => b.classList.add('hidden'), ms));
}

const AWARD_TXT = { tour: v => fmtTime(v), remontada: v => `+${v} places`, sniper: v => `${v} touches`, derapage: v => `${v} mini-turbos`, chasseur: v => `${v} dépassements`, pieces: v => `${v} pièces`, voltige: v => `${v} figures`, plouf: v => `${v} plongeons` };
function renderResList(list, xp = {}) {
  $('resList').innerHTML = list.map(r => {
    const x = xp[r.player.id];
    const lv = x ? `<span class="lvl">Niv. ${levelOf(x.after).level}</span><span class="xp${x.levelUp ? ' up' : ''}">+${x.gain} XP${x.levelUp ? ' ⬆️' : ''}</span>` : '';
    return `<li><b>${ordinal(r.position)}</b><span class="emo">${emoji(r.player.character)}</span>${esc(r.player.name)}${r.player.bot ? ' 🤖' : ''}${lv}
    <span class="t">${r.lap.finished ? fmtTime(r.lap.finishTime) : 'abandon'}</span></li>`;
  }).join('');
}
async function showResults() {
  const list = [...game.racers.values()].sort((a, b) => a.position - b.position);
  renderResList(list);
  // v2.7 : trophées (révélés un par un) + expérience
  const aw = game.awards();
  const nameOf = id => game.racers.get(id)?.player;
  $('awards').classList.toggle('hidden', !aw.length);
  $('awardList').innerHTML = aw.map((a, i) => { const pl = nameOf(a.racerId); return `<li style="animation-delay:${0.5 + i * 0.4}s"><span class="ae">${a.emoji}</span><span><b>${a.title}</b><br>${emoji(pl?.character)} ${esc(pl?.name || '')}</span><small>${AWARD_TXT[a.id]?.(a.value) ?? ''}</small></li>`; }).join('');
  aw.forEach((a, i) => setTimeout(() => game.phase === 'results' && sfx.award(), 500 + i * 400));
  const awardCount = id => aw.filter(a => a.racerId === id).length;
  $('resRecord').textContent = '';
  // Grand Prix : points
  $('gpStand').classList.toggle('hidden', !gp);
  $('resSub').textContent = gp ? `Grand Prix · course ${gp.index + 1}/${gp.tracks.length} · ${game.def.name}` : game.def.name;
  if (gp) {
    list.forEach(r => {
      const e = gp.points.get(r.player.id) || { name: r.player.name, character: r.player.character, bot: !!r.player.bot, pts: 0 };
      e.pts += CONFIG.grandPrix.points[r.position - 1] || 0; e.name = r.player.name; gp.points.set(r.player.id, e);
    });
    const stand = [...gp.points.values()].sort((a, b) => b.pts - a.pts);
    const last = gp.index === gp.tracks.length - 1;
    $('gpList').innerHTML = stand.map((e, i) => `<li>${last && i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1 + '.'} <span class="emo">${emoji(e.character)}</span>${esc(e.name)}${e.bot ? ' 🤖' : ''}<span class="pts">${e.pts} pts</span></li>`).join('');
    $('againBtn').textContent = last ? 'Terminer 🏆' : 'Course suivante ▶';
    if (last) $('resSub').textContent = `🏆 ${stand[0].name} gagne le Grand Prix !`;
  } else $('againBtn').textContent = 'Rejouer 🔁';
  const out = await recordResult(game.def.id, list.map(r => ({
    token: r.player.token || null, name: r.player.name, character: r.player.character, position: r.position,
    time: r.lap.finished ? r.lap.finishTime : null, bestLap: r.lap.bestLap || null, bot: !!r.player.bot || isKb(r.player),
    xp: r.player.bot || isKb(r.player) ? 0 : raceXp({ position: r.position, finished: r.lap.finished, awards: awardCount(r.player.id), overtakes: r.stats?.overtakes || 0, coins: r.stats?.coins || 0 }),
  })));
  const xpById = {};
  let anyUp = false;
  for (const r of list) {
    const x = r.player.token && out.xp?.[r.player.token]; if (!x) continue;
    const levelUp = levelOf(x.after).level > levelOf(x.before).level; anyUp ||= levelUp;
    xpById[r.player.id] = { ...x, levelUp };
    const p = room.players.find(q => q.id === r.player.id);
    if (p) { p.xp = x.after; p.lastRes = { gain: x.gain, levelUp, awards: aw.filter(a => a.racerId === p.id).map(a => a.emoji + ' ' + a.title) }; }
  }
  renderResList(list, xpById);
  if (anyUp) setTimeout(() => game.phase === 'results' && sfx.levelUp(), 700 + aw.length * 400);
  // Fantôme : on garde le parcours du nouveau record
  if (out.newRecord) {
    const holder = list.find(r => r.player.name === out.newRecord.name && !r.player.bot);
    if (holder?.trace?.length) { const g = { name: holder.player.name, character: holder.player.character, time: out.newRecord.time, frames: holder.trace }; saveGhost(game.def.id, g); game.setGhost(g); }
  }
  const msgs = [];
  if (out.newRecord) msgs.push(`🏆 Nouveau record du circuit : ${esc(out.newRecord.name)} en ${fmtTime(out.newRecord.time)} !`);
  if (out.newBestLap) msgs.push(`⚡ Meilleur tour : ${esc(out.newBestLap.name)} en ${fmtTime(out.newBestLap.bestLap)}`);
  $('resRecord').innerHTML = msgs.join('<br>');
  showRecord();
}
async function showRecord() {
  const rec = await getRecord(game.def.id);
  $('record').textContent = rec?.bestTime ? `🏆 Record ${game.def.name} : ${fmtTime(rec.bestTime.time)} par ${rec.bestTime.name} ${emoji(rec.bestTime.character)}` : `Circuit ${game.def.name} · pas encore de record`;
}

const itemEmoji = id => game.items.data.items[id]?.emoji || '';
const ROLL = ['🍄', '🍌', '🟢', '🔴', '⚡', '⭐', '🛡️', '🪙'];
// Mini-carte : au milieu de l'écran partagé (là où les vues se rejoignent), en bas à droite en plein écran.
const minimap = createMinimap($('minimap'));
let minimapFor = null;
function updateMinimap() {
  const ph = game.phase, show = ph === 'race' || ph === 'countdown';
  $('minimap').classList.toggle('hidden', !show);
  if (!show) return;
  const n = game.views.length;
  $('hud').classList.toggle('mm-center', n >= 2);
  const key = game.def.id + ':' + $('minimap').clientWidth;
  if (minimapFor !== key) { minimap.layout(game.track, game.def); minimapFor = key; }
  minimap.draw(game.racers, game.views.map(v => v.racer.player.id));
}

function updateHud() {
  updateMinimap();
  const ph = game.phase;
  if (ph === 'countdown') { const n = Math.ceil(CONFIG.race.countdown - game.phaseTime); const txt = n > 0 ? n : 'GO'; if ($('countNum').textContent !== String(txt)) { $('countNum').textContent = txt; if (n > 0) sfx.count(); document.querySelectorAll('#count .lamps i').forEach((l, k) => l.classList.toggle('on', k < 3 ? n > 0 && k < 4 - n : n <= 0)); } }
  if (ph === 'race') { const hs = game.views.map(v => Math.max(0, v.racer.kart.speed) / CONFIG.kart.maxSpeed); setEngine(hs.length ? hs.reduce((a, b) => a + b, 0) / hs.length : 0, hs.length > 0); }
  if (ph !== 'race' && ph !== 'countdown') return;
  const all = [...game.racers.values()].sort((a, b) => a.position - b.position);
  $('hTime').textContent = fmtTime(game.raceTime);
  // v2.7 : après la 1re arrivée, compte à rebours de fin de course
  const end = game.endsIn, endEl = $('hEnd');
  endEl.classList.toggle('hidden', end == null);
  if (end != null) { const n = Math.ceil(end); if (endEl.dataset.n !== String(n)) { endEl.dataset.n = n; endEl.querySelector('b').textContent = n; endEl.classList.toggle('hurry', n <= 10); if (n <= 5 && n > 0) sfx.tick(); } }
  for (const { racer: r } of game.views) {
    const el = viewEl(r.player.id); if (!el) continue;
    el.querySelector('.p').textContent = r.position;
    el.querySelector('.of').textContent = '/' + all.length;
    el.querySelector('.l').textContent = Math.max(1, r.lap.lap);
    el.querySelector('.vlap').classList.toggle('final', r.lap.lap === game.laps && game.laps > 1 && !r.lap.finished);
    el.querySelector('.vboost').textContent = r.kart.boost > 0 ? '🔥' : r.kart.drift ? '💨' : '';
    const k = r.kart, ic = el.querySelector('.ic');
    ic.textContent = k.rolling > 0 ? ROLL[Math.floor(performance.now() / 90) % ROLL.length] : k.item ? itemEmoji(k.item) : '';
    el.querySelector('.vitem').classList.toggle('full', !!k.item);
    el.querySelector('.c').textContent = k.coins || 0;
    el.querySelector('.vcoins').classList.toggle('full', (k.coins || 0) >= CONFIG.items.maxCoins);
    const kmh = Math.round(Math.abs(k.speed) * 3.6), sp = el.querySelector('.vspeed'); // compteur : km/h + arc (75 % du cercle)
    sp.querySelector('.kmh').textContent = kmh; sp.style.setProperty('--v', Math.min(1, Math.abs(k.speed) / (CONFIG.kart.maxSpeed * 1.3)).toFixed(3)); sp.classList.toggle('boost', k.boost > 0);
  }
  const mine = new Set(game.views.map(v => v.racer));
  $('hRank').innerHTML = all.map(x => `<li class="${mine.has(x) ? 'me' : ''}"><b class="n">${x.position}</b><span class="dot" style="background:${x.player.color}"></span>${esc(x.player.name)}${x.lap.finished ? ' <span class="fin">🏁</span>' : ''}</li>`).join('');
}

// ---------- Boucles ----------
setInterval(() => {
  const now = performance.now();
  for (const p of room.players) {
    if (p.connected && now - p.lastSeen > CONFIG.net.padTimeoutMs) { host.kick(p.connId); room.disconnect(p.connId); playersChanged(); }
    if (!p.connected) continue;
    const r = game.racers.get(p.id);
    host.send(p.connId, {
      t: MSG.STATE, custom, phase: game.phase, leader: room.leader === p, players: game.racers.size,
      character: p.character, item: r?.kart?.item || null, rolling: (r?.kart?.rolling || 0) > 0, coins: r?.kart?.coins || 0,
      pos: r?.position || 0, lap: Math.max(1, r?.lap?.lap || 1), laps: game.laps, finished: !!r?.lap?.finished,
      ...(p.xp != null ? { lvl: levelOf(p.xp).level, xpFrac: +levelOf(p.xp).frac.toFixed(2), title: levelOf(p.xp).title } : {}),
      res: game.phase === 'results' ? p.lastRes || null : null, endsIn: game.endsIn == null ? null : Math.ceil(game.endsIn),
    });
    const el = document.querySelector(`[data-rtt="${p.id}"]`);
    if (el && p.rtt != null) el.textContent = p.rtt + ' ms';
  }
}, 1000 / CONFIG.net.stateHz);

// Mode en ligne : instantané du monde à 30 Hz + liste des joueurs pour chaque PC connecté.
let rosterDirty = true, lastTrackSent = null;
setInterval(() => {
  const pcs = room.players.filter(p => p.connected && p.kind === 'pc');
  if (!pcs.length) return;
  if (rosterDirty || lastTrackSent !== game.def.id) {
    const players = allPlayers().map(p => ({ id: p.id, name: p.name, color: p.color, character: p.character, slot: p.slot, look: p.look }));
    for (const p of pcs) host.send(p.connId, { t: MSG.ROSTER, players, track: game.def.id });
    rosterDirty = false; lastTrackSent = game.def.id;
  }
  const snap = { t: MSG.SNAP, ...game.snapshot() };
  for (const p of pcs) host.send(p.connId, snap);
}, 1000 / CONFIG.net.snapHz);
setInterval(() => { rosterDirty = true; }, 3000); // au cas où un message se perd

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

await loadSettings();
setNetMode(await getSetting('netMode', 'pad'), false);
setCustom(await getSetting('custom', { karts: true, photos: true }), false);
await loadTrackList();
game.setGhost(await getGhost(trackId));
const savedBots = await getSetting('bots', null);
if (savedBots) { botCount = savedBots.count; botLevel = savedBots.level; }
playersChanged();
showRecord();
onPhase('lobby');
startNetwork();
requestAnimationFrame(frame);
window.__kp = { room, game, kb, playersChanged, get settings() { return settings; }, saveSettings, selectTrack, hostAction, get gp() { return gp; }, get mode() { return mode; }, get code() { return code; }, setNetMode, get netMode() { return netMode; }, get padUrl() { return padUrl(code); } }; // debug + tests
