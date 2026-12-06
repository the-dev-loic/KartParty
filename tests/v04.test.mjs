// v0.4 : bots, personnages, records, rechargement de l'écran et de la manette sans perdre sa place.
import { createRequire } from 'module'; const puppeteer = createRequire(import.meta.url)('puppeteer-core');
import { readFileSync } from 'fs';
const mock = readFileSync(new URL('./mock-peer.js', import.meta.url), 'utf8');
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader'], protocolTimeout: 60000 });
const errors = [];
const watch = p => { p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type()==='error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text())); };
const assert = (c, m) => { if (!c) throw new Error(m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const host = await browser.newPage(); watch(host); await host.setViewport({ width: 1280, height: 720 }); await host.evaluateOnNewDocument(mock);
await host.goto('http://localhost:8765/index.html');
await host.waitForFunction(() => window.__kp?.game && document.getElementById('status').classList.contains('ok'));
const code = await host.evaluate(() => window.__kp.code);

// manette : choisit le renard avant de rejoindre
const pad = await browser.newPage(); watch(pad); await pad.setViewport({ width: 844, height: 390 }); await pad.evaluateOnNewDocument(mock);
await pad.goto('http://localhost:8765/pad.html?room=' + code);
await pad.waitForSelector('[data-ch=renard]');
await pad.evaluate(() => { document.getElementById('name').value = 'Loïc'; document.querySelector('#charsJoin [data-ch=renard]').click(); document.getElementById('go').click(); });
await pad.waitForSelector('#pad:not(.hidden)');
await sleep(400);
let st = await host.evaluate(() => ({ ch: window.__kp.room.players[0].character, racers: window.__kp.game.racers.size }));
console.log('après join', st); assert(st.ch === 'renard', 'personnage reçu'); assert(st.racers === 4, '1 joueur + 3 bots par défaut');
// changement de personnage depuis le salon
await pad.evaluate(() => { setTimeout(() => document.querySelector('#charsLobby [data-ch=panda]').click()); }); await sleep(500);
assert(await host.evaluate(() => window.__kp.room.players[0].character) === 'panda', 'changement de personnage');
// le chef voit « Lancer » ; bots +/-
assert(await pad.evaluate(() => !document.getElementById('startBtn').classList.contains('hidden')), 'bouton Lancer pour le chef');
await host.evaluate(() => { document.getElementById('botPlus').click(); document.getElementById('botLevel').click(); });
st = await host.evaluate(() => ({ n: window.__kp.game.racers.size, lvl: document.getElementById('botLevel').textContent }));
console.log('bots', st); assert(st.n === 5 && st.lvl === 'Difficile', 'réglage des bots');
await host.screenshot({ path: 'tests/lobby4.png' });

// course complète simulée (humain autopiloté)
const res = await host.evaluate(async () => {
  const { game, room } = window.__kp; const sp = game.track; const me = room.players[0];
  game.start(); let steps = 0;
  while (game.phase !== 'results' && steps < 60 * 400) {
    const r = game.racers.get(me.id), k = r.kart, p = sp.pts[(k.trackIndex + 14) % sp.N];
    let d = Math.atan2(-(p[0] - k.x), -(p[1] - k.z)) - k.heading; while (d > Math.PI) d -= 2*Math.PI; while (d < -Math.PI) d += 2*Math.PI;
    me.input = { s: Math.max(-1, Math.min(1, -d * 3)), g: 1, b: 0, d: 0, i: 0, seq: 1e9 }; me.lastSeen = performance.now();
    game.simulateSteps(6); steps += 6;
  }
  await new Promise(r => setTimeout(r, 500));
  return { phase: game.phase, list: [...game.racers.values()].map(r => ({ n: r.player.name, bot: !!r.player.bot, fin: r.lap.finished, pos: r.position })), rec: document.getElementById('resRecord').textContent };
});
console.log('course', JSON.stringify(res));
assert(res.phase === 'results', 'course terminée');
assert(res.list.filter(r => r.bot).every(r => r.fin), 'les bots finissent');
assert(/record/i.test(res.rec), 'record enregistré');

// la manette voit les résultats + Rejouer (chef)
await sleep(400);
assert(await pad.$eval('#resultsPanel', e => !e.classList.contains('hidden')), 'résultats sur le téléphone');
await pad.evaluate(() => { setTimeout(() => document.getElementById('againBtn').click()); }); await sleep(600);
assert(await host.evaluate(() => window.__kp.game.phase) === 'lobby', 'rejouer depuis le téléphone');

// 🔄 sur la manette : on revient tout seul, même place
const slotBefore = await host.evaluate(() => window.__kp.room.players[0].slot);
await pad.evaluate(() => { setTimeout(() => document.getElementById('reloadBtn').click()); });
await pad.waitForSelector('#pad:not(.hidden)', { timeout: 10000 });
await sleep(300);
st = await host.evaluate(() => ({ n: window.__kp.room.players.length, c: window.__kp.room.players.filter(p => p.connected).length, slot: window.__kp.room.players[0].slot }));
console.log('après 🔄 manette', st); assert(st.n === 1 && st.c === 1 && st.slot === slotBefore, 'même place après rechargement');

// 🔄 sur l'écran : même code, la manette revient toute seule
await host.bringToFront();
await host.evaluate(() => { setTimeout(() => document.getElementById('reloadBtn').click()); });
await host.waitForFunction(c => window.__kp?.code === c && document.getElementById('status').classList.contains('ok'), { timeout: 20000 }, code);
await pad.bringToFront(); // un vrai téléphone est toujours au premier plan
await host.waitForFunction(() => window.__kp.room.players.some(p => p.connected), { timeout: 20000, polling: 300 }); // l'écran est en arrière-plan : pas de rAF
st = await host.evaluate(() => ({ code: window.__kp.code, p: window.__kp.room.players.map(p => p.name + ':' + p.character) }));
console.log('après 🔄 écran', st); assert(st.code === code && st.p[0] === 'Loïc:panda', 'salon repris');
// records conservés (IndexedDB)
assert(/Record/.test(await host.$eval('#record', e => e.textContent)), 'record affiché au salon');
await pad.screenshot({ path: 'tests/padlobby.png' });

console.log('erreurs', errors); await browser.close();
if (errors.length) process.exit(1); console.log('OK v0.4');
