// Point d'entrée de l'écran hôte : salon + QR, puis course.
import qrcode from '../../vendor/qrcode.mjs';
import { CONFIG } from '../core/config.js';
import { MSG, PROTOCOL_VERSION } from '../net/protocol.js';
import { createHost } from '../net/transport.js';
import { Room, makeRoomCode } from '../net/room.js';
import { createGame } from '../core/game.js';
import { fmtTime, ordinal } from '../ui/format.js';
import { BOT_NAMES } from '../race/bots.js';
import { unlock, sfx, setEngine, playMusic, stopMusic, setVolumes } from '../audio/sfx.js';
import { initPwa, install, share, isStandalone, reloadKeepingSeat } from '../app/pwa.js';
import { saveProfile, recordResult, getRecord, getSetting, setSetting, saveGhost, getGhost, saveOsmTrack, listOsmTracks, deleteOsmTrack } from '../data/db.js';
import { createCityPicker } from '../osm/picker.js';

const $ = id => document.getElementById(id);
const room = new Room();
let host = null, code = null;
$('version').textContent = 'v' + CONFIG.version;
initPwa();
let toastTimer = 0;
function toast(text, ms = 2600) { const t = $('toast'); t.textContent = text; t.classList.remove('hidden'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), ms); }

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

// Le code du salon survit à un rechargement : les manettes se reconnectent toutes seules.
const savedCode = (() => { try { return sessionStorage.getItem('kp.hostCode'); } catch { return null; } })();
function startNetwork(tries = 0) {
  code = tries < 4 && savedCode ? savedCode : makeRoomCode();
  try { sessionStorage.setItem('kp.hostCode', code); } catch {}
  showCode(code);
  setStatus('Connexion au réseau…');
  host = createHost(code, {
    onReady: () => setStatus('Prêt ! Les téléphones peuvent rejoindre.', 'ok'),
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

function handle(connId, m) {
  if (m.t === MSG.JOIN) {
    const res = room.join(connId, m);
    if (!res) { host.send(connId, { t: MSG.FULL }); return; }
    const p = res.player;
    host.send(connId, { t: MSG.WELCOME, v: PROTOCOL_VERSION, playerId: p.id, token: p.token, slot: p.slot, color: p.color, name: p.name, character: p.character, reconnected: res.reconnected });
    saveProfile(p);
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
      <span class="name">${esc(p.name)}</span>
      <span class="meta" data-rtt="${p.id}">${p.connected ? (p.rtt != null ? p.rtt + ' ms' : '…') : 'déconnecté'}</span>
    </li>`).join('');
  $('players').innerHTML = humans || '<li class="off"><span class="name">En attente de joueurs… scanne le QR code 📱</span></li>';
  $('botFaces').textContent = botPlayers.map(b => emoji(b.character)).join(' ');
  $('botCount').textContent = botCount;
  $('botLevel').textContent = CONFIG.bots.levels[botLevel].name;
}
const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- Joueur clavier (test sans téléphone) ----------
const keys = new Set();
const kb = { id: 'keyboard', slot: 7, name: 'Clavier', color: '#ffffff', character: 'pingouin', connected: true, input: { s: 0, g: 0, b: 0, d: 0, i: 0 } };
let kbUsed = false;
addEventListener('keydown', e => {
  if (e.target instanceof HTMLInputElement || !$('cityPicker').classList.contains('hidden')) return; // on tape une adresse
  keys.add(e.key);
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) { e.preventDefault(); if (!kbUsed) { kbUsed = true; playersChanged(); } }
  if (e.key === 'Enter' && !(document.activeElement instanceof HTMLButtonElement)) hostAction();
});
addEventListener('keyup', e => keys.delete(e.key));
function keyboardInput() {
  kb.input = { s: (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0), g: keys.has('ArrowUp') ? 1 : 0, b: keys.has('ArrowDown') ? 1 : 0, d: keys.has(' ') ? 1 : 0, i: 0 };
}
// ---------- Bots ----------
let botCount = CONFIG.bots.defaultCount, botLevel = CONFIG.bots.defaultLevel, botPlayers = [];
function rebuildBots() {
  const used = new Set(room.players.map(p => p.slot));
  const free = []; for (let s = 0; s < CONFIG.room.maxPlayers; s++) if (!used.has(s)) free.push(s);
  if (kbUsed) kb.slot = free.shift() ?? 7;
  const n = Math.min(botCount, free.length);
  const chars = ['lapin', 'renard', 'panda', 'grenouille', 'chat', 'pingouin', 'ours', 'souris'];
  const taken = new Set([...room.players.map(p => p.color), kbUsed ? kb.color : null]);
  const colors = CONFIG.colors.filter(c => !taken.has(c));
  const prev = new Map(botPlayers.map(b => [b.id, b]));
  botPlayers = [];
  for (let i = 0; i < n; i++) {
    const id = 'bot' + i, b = prev.get(id) || { id, connected: true, input: { s: 0, g: 0, b: 0, d: 0, i: 0 } };
    Object.assign(b, { slot: free[i], name: BOT_NAMES[i], character: chars[(i * 3 + 2) % chars.length], color: colors[i % Math.max(1, colors.length)] || CONFIG.colors[i], bot: { level: botLevel } });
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

function allPlayers() { return [...room.players, ...(kbUsed ? [kb] : []), ...botPlayers]; }

// ---------- Jeu ----------
const game = await createGame($('scene'), { onPhase, onEvent });
function playersChanged() {
  rebuildBots();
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
      <span class="vlap">Tour <b class="l">1</b>/${game.laps}</span>
      <span class="vpos"><b class="p">1</b><small class="of">/1</small></span>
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
  renderSettings(); buildViews();
}
function saveSettings() { setSetting('host', settings); applySettings(); }
function renderSettings() {
  $('setLaps').innerHTML = [1, 2, 3, 4, 5].map(n => `<button data-v="${n}" class="${n === settings.tours ? 'sel' : ''}">${n}</button>`).join('');
  $('setSpeed').innerHTML = Object.keys(CONFIG.speedClasses).map(c => `<button data-v="${c}" class="${c === settings.vitesse ? 'sel' : ''}">${c}</button>`).join('');
  $('setItems').checked = settings.objets; $('setKid').checked = settings.modeEnfant; $('setGhost').checked = settings.fantome;
  $('setMusic').value = settings.musique; $('setSfx').value = settings.effets;
}
$('setLaps').addEventListener('click', e => { const v = e.target.dataset.v; if (v && game.phase === 'lobby') { settings.tours = +v; saveSettings(); } });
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
  $('tracks').innerHTML = Object.values(trackDefs).map(d => `<button data-track="${d.id}" class="${d.id === trackId ? 'sel' : ''}"><span>${d.emoji || '🏁'}</span>${esc(d.name)}</button>`).join('') + extraTrackButtons();
  $('tracks').classList.toggle('gp', mode === 'gp');
  document.querySelectorAll('#modes button').forEach(b => b.classList.toggle('sel', b.dataset.mode === mode));
}
// Circuits « Ma ville » enregistrés + bouton pour en créer un
let osmTracks = [];
let extraTrackButtons = () => osmTracks.map(d => `<button data-track="${d.id}" class="osm ${d.id === trackId ? 'sel' : ''}"><span>🏙️</span>${esc(d.name)}<i class="del" data-del="${d.id}" title="Supprimer">✕</i></button>`).join('')
  + '<button data-city="1" class="add"><span>🗺️</span>Ma ville</button>';
async function refreshOsm() { osmTracks = await listOsmTracks(); renderTracks(); }

// Villes réelles pré-fabriquées (data/cities, générées par GitHub depuis OpenStreetMap)
let cityList = [];
async function loadCities() {
  try { cityList = await (await fetch('data/cities/index.json', { cache: 'no-cache' })).json(); } catch { cityList = []; }
  renderCities();
}
function renderCities() {
  const by = new Map();
  for (const c of cityList) { if (!by.has(c.city)) by.set(c.city, []); by.get(c.city).push(c); }
  const order = { court: 0, moyen: 1, long: 2 };
  $('cities').innerHTML = [...by].map(([city, list]) => `<div class="cityrow"><b>${list[0].emoji} ${esc(city)}</b>${list.sort((a, b) => order[a.size] - order[b.size]).map(c => `<button data-cityfile="${c.file}" data-id="${c.id}" class="${c.id === trackId ? 'sel' : ''}" title="${c.buildings} bâtiments · ${c.climb} m de dénivelé">${c.label} ${(c.length / 1000).toFixed(1)} km</button>`).join('')}</div>`).join('');
  $('cities').classList.toggle('gp', mode === 'gp');
}
$('cities').addEventListener('click', async e => {
  const b = e.target.closest('[data-cityfile]'); if (!b || game.phase !== 'lobby' || mode === 'gp') return;
  try { const def = await (await fetch(b.dataset.cityfile)).json(); await selectTrack(def.id, def); }
  catch { toast('Circuit indisponible'); }
});
const city = createCityPicker({
  el: $('cityPicker'), toast,
  onCreate: async def => { await saveOsmTrack(def); await refreshOsm();
await loadCities(); await selectTrack(def.id, def); toast(`Circuit « ${def.name} » créé : ${(def.length / 1000).toFixed(2)} km 🏁`); },
});
async function selectTrack(id, source) {
  trackId = id;
  await game.loadTrack(source || id);
  game.setGhost(await getGhost(id));
  renderTracks(); renderCities(); showRecord();
}
$('tracks').addEventListener('click', async e => {
  if (game.phase !== 'lobby') return;
  const del = e.target.closest('[data-del]');
  if (del) { e.stopPropagation(); if (confirm('Supprimer ce circuit ?')) { await deleteOsmTrack(del.dataset.del); if (trackId === del.dataset.del) await selectTrack('prairie'); await refreshOsm();
await loadCities(); } return; }
  if (e.target.closest('[data-city]')) { if (mode === 'gp') { mode = 'race'; renderTracks(); } city.open(osmTracks[0]?.center); return; }
  const b = e.target.closest('[data-track]'); if (!b || mode === 'gp') return;
  const osmDef = osmTracks.find(d => d.id === b.dataset.track);
  selectTrack(b.dataset.track, osmDef);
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
  if (phase === 'race') { for (const { racer } of game.views) viewBanner(racer, 'Partez ! 🏁', 900); sfx.go(); playMusic(game.def.theme.decor || 'prairie'); }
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
  if (ev === 'shock') { rumble(p, 200); viewBanner(r, '⚡ Rétréci !', 1200); }
  if (ev === 'shield') { rumble(p, 80); viewBanner(r, '🛡️ Protégé !', 900); }
  if (ev === 'use' && arguments[2] === 'etoile') viewBanner(r, '⭐ Invincible !', 1200);
  if (ev === 'lap') { rumble(p, 120); viewBanner(r, r.lap.lap === game.laps ? 'Dernier tour !' : `Tour ${r.lap.lap}`, 1200); }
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

async function showResults() {
  const list = [...game.racers.values()].sort((a, b) => a.position - b.position);
  $('resList').innerHTML = list.map(r => `<li><b>${ordinal(r.position)}</b><span class="emo">${emoji(r.player.character)}</span>${esc(r.player.name)}${r.player.bot ? ' 🤖' : ''}
    <span class="t">${r.lap.finished ? fmtTime(r.lap.finishTime) : 'abandon'}</span></li>`).join('');
  $('resRecord').textContent = '';
  const out = await recordResult(game.def.id, list.map(r => ({
    token: r.player.token || null, name: r.player.name, character: r.player.character, position: r.position,
    time: r.lap.finished ? r.lap.finishTime : null, bestLap: r.lap.bestLap || null, bot: !!r.player.bot || r.player === kb,
  })));
  // Fantôme : on garde le parcours du nouveau record
  if (out.newRecord) {
    const holder = list.find(r => r.player.name === out.newRecord.name && !r.player.bot);
    if (holder?.trace?.length) { const g = { name: holder.player.name, character: holder.player.character, time: out.newRecord.time, frames: holder.trace }; saveGhost(game.def.id, g); game.setGhost(g); }
  }
  // Grand Prix : points
  $('gpStand').classList.toggle('hidden', !gp);
  $('resSub').textContent = gp ? `Grand Prix · course ${gp.index + 1}/${gp.tracks.length} · ${game.def.name}` : game.def.name + (game.def.attribution ? ' · ' + game.def.attribution : '');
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
function updateHud() {
  const ph = game.phase;
  if (ph === 'countdown') { const n = Math.ceil(CONFIG.race.countdown - game.phaseTime); const txt = n > 0 ? n : 'GO'; if ($('count').textContent !== String(txt)) { $('count').textContent = txt; if (n > 0) sfx.count(); } }
  if (ph === 'race') { const hs = game.views.map(v => Math.max(0, v.racer.kart.speed) / CONFIG.kart.maxSpeed); setEngine(hs.length ? hs.reduce((a, b) => a + b, 0) / hs.length : 0, hs.length > 0); }
  if (ph !== 'race' && ph !== 'countdown') return;
  const all = [...game.racers.values()].sort((a, b) => a.position - b.position);
  $('hTime').textContent = fmtTime(game.raceTime);
  for (const { racer: r } of game.views) {
    const el = viewEl(r.player.id); if (!el) continue;
    el.querySelector('.p').textContent = r.position;
    el.querySelector('.of').textContent = '/' + all.length;
    el.querySelector('.l').textContent = Math.max(1, r.lap.lap);
    el.querySelector('.vboost').textContent = r.kart.boost > 0 ? '🔥' : r.kart.drift ? '💨' : '';
    const k = r.kart, ic = el.querySelector('.ic');
    ic.textContent = k.rolling > 0 ? ROLL[Math.floor(performance.now() / 90) % ROLL.length] : k.item ? itemEmoji(k.item) : '';
    el.querySelector('.vitem').classList.toggle('full', !!k.item);
    el.querySelector('.c').textContent = k.coins || 0;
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
      character: p.character, item: r?.kart?.item || null, rolling: (r?.kart?.rolling || 0) > 0, coins: r?.kart?.coins || 0,
      pos: r?.position || 0, lap: Math.max(1, r?.lap?.lap || 1), laps: game.laps, finished: !!r?.lap?.finished,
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

await loadSettings();
await loadTrackList();
await refreshOsm();
await loadCities();
game.setGhost(await getGhost(trackId));
const savedBots = await getSetting('bots', null);
if (savedBots) { botCount = savedBots.count; botLevel = savedBots.level; }
playersChanged();
showRecord();
onPhase('lobby');
startNetwork();
requestAnimationFrame(frame);
window.__kp = { room, game, kb, playersChanged, city, get settings() { return settings; }, saveSettings, selectTrack, hostAction, get gp() { return gp; }, get mode() { return mode; }, get code() { return code; } }; // debug + tests
