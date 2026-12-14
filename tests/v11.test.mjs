// v2.7 — Adrénaline : pièces sur la piste, ultra mini-turbo, dépassements annoncés, rattrapage, fin imminente, trophées, XP/niveaux.
import puppeteer from 'puppeteer-core';
import { readFileSync } from 'node:fs';
const assert = (c, m) => { if (!c) throw new Error(m); };
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 600000 });
const h = await browser.newPage(); await h.setViewport({ width: 900, height: 560 });
await h.evaluateOnNewDocument(readFileSync(new URL('./mock-peer.js', import.meta.url), 'utf8'));
const errors = []; h.on('pageerror', e => errors.push(e.message)); h.on('console', m => m.type() === 'error' && errors.push(m.text()));
await h.goto('http://localhost:8765/index.html'); await h.waitForFunction(() => window.__kp?.game);

const r = await h.evaluate(async () => {
  const { game, room } = window.__kp, out = {};
  const { CONFIG } = await import('/src/core/config.js');
  const { levelOf, raceXp } = await import('/src/ui/level.js');
  game.setQuality('basse');
  out.levels = [levelOf(0).level, levelOf(59).level, levelOf(60).level, levelOf(180).level, levelOf(5000).title];
  out.xpWin = raceXp({ position: 1, finished: true, awards: 2, overtakes: 3, coins: 6 });
  room.join('c1', { t: 'join', v: 2, token: 'tok-v11', name: 'Lou', character: 'lapin', kind: 'pad', look: null });
  window.__kp.playersChanged();
  const me = room.players[0]; setInterval(() => (me.lastSeen = performance.now()), 300);
  const { saveProfile } = await import('/src/data/db.js'); me.xp = (await saveProfile(me)).xp || 0; window.__kp.playersChanged(); // comme à la connexion
  await new Promise(r => setTimeout(r, 200));
  out.lobbyLevel = document.querySelector('#players .lvl')?.textContent;
  window.__kp.settings.tours = 1; window.__kp.saveSettings();
  game.start(); game.simulateSteps(60 * 3 + 5);
  const R = game.racers.get(me.id), k = R.kart, sp = game.track;
  const idle = { s: 0, g: 0, b: 0, d: 0, i: 0, seq: 1e9 };
  me.input = idle;
  // ---- pièces : on pose le kart sur une pièce
  const coins = game.coins.coins;
  out.coinCount = coins.length;
  const c0 = coins.find(c => c.respawn <= 0);
  Object.assign(k, { x: c0.x, z: c0.z, vx: 0, vz: 0, speed: 0, coins: 0 });
  game.simulateSteps(2);
  out.coinPicked = { coins: k.coins, stat: R.stats.coins, hidden: c0.respawn > 0, state: game.snapshot().co.includes('0') };
  game.simulateSteps(Math.round(60 * (CONFIG.thrill.coinRespawn + 0.2)));
  out.coinBack = c0.respawn <= 0;
  // ---- ultra mini-turbo : dérapage chargé au 3e niveau puis relâché
  const i0 = 40, t = sp.tan[i0], p = sp.pts[i0];
  Object.assign(k, { x: p[0], z: p[1], heading: Math.atan2(-t[0], -t[1]), vx: t[0] * 25, vz: t[1] * 25, speed: 25, drift: 1, driftCharge: 3.2, boost: 0, spin: 0, trackIndex: i0 });
  me.input = { ...idle, g: 1, s: 1, d: 0 };
  game.simulateSteps(1);
  out.ultra = { boostMul: k.boostMul, ultras: R.stats.ultras, turbos: R.stats.turbos };
  me.input = idle;
  // ---- rattrapage : un kart loin derrière le 1er va un peu plus vite ; un bot loin devant l'humain ralentit
  const bots = [...game.racers.values()].filter(x => x.player.bot);
  const lead = bots[0];
  lead.lap.lap = R.lap.lap + 1; // un tour d'avance
  game.simulateSteps(1);
  out.catch = { me: +k.catchMul.toFixed(3), bot: +lead.kart.catchMul.toFixed(3) };
  // ---- dépassement annoncé (place tenue un instant)
  const evs = [];
  const before = R.stats.overtakes;
  await new Promise(r => setTimeout(r, 1000)); // « Partez ! » a disparu
  R.shownPos = 4; // on était 4e…
  for (const b of bots) { b.lap.lap = -5; Object.assign(b.kart, { vx: 0, vz: 0, speed: 0 }); } // …tout le monde derrière
  game.simulateSteps(Math.round(60 * (CONFIG.thrill.posHold + 0.2)));
  out.overtake = { pos: R.position, shown: R.shownPos, gained: R.stats.overtakes - before };
  out.banner = document.querySelector(`.view[data-id="${me.id}"] .vbanner`)?.textContent;
  // ---- arrivée du 1er → compte à rebours de fin de course
  R.lap.lap = 1; R.lap.cp = 3;
  const j = sp.N - 12, tj = sp.tan[j], pj = sp.pts[j];
  Object.assign(k, { x: pj[0], z: pj[1], heading: Math.atan2(-tj[0], -tj[1]), vx: tj[0] * 25, vz: tj[1] * 25, speed: 25, trackIndex: j });
  me.input = { ...idle, g: 1 };
  for (let n = 0; n < 120 && !R.lap.finished; n++) game.simulateSteps(1);
  out.finished = R.lap.finished;
  out.endsIn = game.endsIn;
  await new Promise(r => setTimeout(r, 100));
  out.endChip = !document.getElementById('hEnd').classList.contains('hidden');
  R.stats.hits = 3; // pour un trophée « Tireur d'élite »
  game.simulateSteps(60 * (CONFIG.race.endAfterFirstSec + 1));
  out.phase = game.phase;
  await new Promise(r => setTimeout(r, 2500));
  out.awards = game.awards().map(a => a.id + ':' + (game.racers.get(a.racerId)?.player.name));
  out.awardDom = document.querySelectorAll('#awardList li').length;
  out.xpDom = document.querySelector('#resList .xp')?.textContent;
  out.lastRes = me.lastRes;
  out.meXp = me.xp; out.err = window.__err; out.tok = me.token; out.prof = await (await import('/src/data/db.js')).getProfile(me.token);
  return out;
});
console.log(JSON.stringify(r));
assert(r.levels.join() === '1,1,2,3,Champion', 'niveaux');
assert(r.xpWin > 150, 'XP d’une victoire');
assert(r.lobbyLevel === 'Niv. 1', 'niveau affiché au salon');
assert(r.coinCount >= 16, 'pièces posées sur la piste');
assert(r.coinPicked.coins === 1 && r.coinPicked.stat === 1 && r.coinPicked.hidden && r.coinPicked.state, 'pièce ramassée');
assert(r.coinBack, 'pièce revenue');
assert(r.ultra.boostMul === 1.55 && r.ultra.ultras === 1, 'ultra mini-turbo');
assert(r.catch.me > 1 && r.catch.bot < 1, 'rattrapage');
assert(r.overtake.pos === 1 && r.overtake.shown === 1 && r.overtake.gained === 3, 'dépassement compté');
assert(r.banner?.includes('1er'), 'dépassement annoncé');
assert(r.finished && r.endsIn > 20 && r.endChip, 'compte à rebours de fin');
assert(r.phase === 'results', 'résultats');
assert(r.awards.some(a => a === 'sniper:Lou') && r.awards.some(a => a.startsWith('tour:')) && r.awardDom >= 2, 'trophées');
assert(r.xpDom?.startsWith('+') && r.lastRes?.gain > 100 && r.meXp === r.lastRes.gain, 'XP gagnée et enregistrée');
console.log('erreurs', errors); await browser.close();
if (errors.length) process.exit(1);
console.log('OK v2.7');
