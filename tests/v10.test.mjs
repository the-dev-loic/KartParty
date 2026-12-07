// v2.6 — Personnalisation (karts, roues, photo, l'hôte peut couper) + piment (tremplins/figures, départ canon, aspiration).
import puppeteer from 'puppeteer-core';
import { readFileSync } from 'node:fs';
const assert = (c, m) => { if (!c) throw new Error(m); };
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 600000 });
const h = await browser.newPage(); await h.setViewport({ width: 900, height: 560 });
await h.evaluateOnNewDocument(readFileSync(new URL('./mock-peer.js', import.meta.url), 'utf8'));
const errors = []; h.on('pageerror', e => errors.push(e.message));
await h.goto('http://localhost:8765/index.html'); await h.waitForFunction(() => window.__kp?.game);

const r = await h.evaluate(async () => {
  const { game, room } = window.__kp, out = {};
  game.setQuality('basse');
  const { sanitize } = await import('/src/net/protocol.js');
  // petite photo valide (1 pixel jpeg encodé via canvas)
  const c = document.createElement('canvas'); c.width = c.height = 8; c.getContext('2d').fillStyle = '#f00'; c.getContext('2d').fillRect(0, 0, 8, 8);
  const photo = c.toDataURL('image/jpeg', 0.8);
  const m = sanitize({ t: 'join', v: 2, token: 't1', name: 'Zoé', character: 'renard', look: { kart: 'buggy', wheels: 'neon', photo } });
  const bad = sanitize({ t: 'join', v: 2, token: 't2', name: 'X', look: { kart: 'tank', wheels: '<script>', photo: 'javascript:alert(1)' } });
  out.sanitized = m.look; out.bad = bad.look;
  room.join('c1', m); window.__kp.playersChanged();
  const me = room.players[0]; setInterval(() => (me.lastSeen = performance.now()), 300);
  const mesh = game.racers.get(me.id).mesh;
  out.hasFace = !!mesh.userData.head.children.find(o => o.geometry?.type === 'CircleGeometry');
  out.wheelR = +mesh.userData.steer[0].position.y.toFixed(2);
  document.getElementById('allowPhotos').click(); await new Promise(r => setTimeout(r, 50)); // l'hôte coupe les photos
  out.photoAfterOff = me.look.photo; out.kartAfterOff = me.look.kart;
  document.getElementById('allowKarts').click(); await new Promise(r => setTimeout(r, 50));
  out.kartAfterKartsOff = me.look.kart;
  document.getElementById('allowPhotos').click(); document.getElementById('allowKarts').click();

  // ---- départ canon : gaz enfoncé dans la dernière demi-seconde
  await window.__kp.selectTrack('desert'); game.start();
  me.input = { s: 0, g: 0, b: 0, d: 0, i: 0, seq: 1e9 };
  game.simulateSteps(Math.round(60 * 2.7));
  me.input = { s: 0, g: 1, b: 0, d: 0, i: 0, seq: 1e9 };
  game.simulateSteps(30);
  const k = game.racers.get(me.id).kart;
  out.startBoost = game.phase === 'race' && k.boost > 0.5;
  // ---- tremplin + figure
  const sp = game.track, ramp = game.def.ramps[0], n = ramp.i, t = sp.tan[n], p = sp.pts[(n - 25 + sp.N) % sp.N];
  Object.assign(k, { x: p[0], z: p[1], heading: Math.atan2(-t[0], -t[1]), vx: t[0] * 28, vz: t[1] * 28, speed: 28, boost: 0, trackIndex: (n - 25 + sp.N) % sp.N, spin: 0 });
  let flew = false, maxJy = 0, trickDone = false;
  const evs = [];
  for (let i = 0; i < 160; i++) {
    const tt = sp.tan[k.trackIndex], q = sp.pts[(k.trackIndex + 12) % sp.N];
    let d = Math.atan2(-(q[0] - k.x), -(q[1] - k.z)) - k.heading; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    me.input = { s: Math.max(-1, Math.min(1, -d * 3)), g: 1, b: 0, d: k.air && !trickDone ? 1 : 0, i: 0, seq: 1e9 };
    if (k.air) trickDone = true;
    game.simulateSteps(1); if (k.air) flew = true; maxJy = Math.max(maxJy, k.jy || 0);
    if (!k.air && flew && k.boost > 0.5) { evs.push('trickBoost'); break; }
  }
  out.jump = { flew, maxJy: +maxJy.toFixed(1), trickBoost: evs.includes('trickBoost') };
  // ---- aspiration : un kart pile devant pendant plus d'une seconde
  const other = [...game.racers.values()].find(x => x !== game.racers.get(me.id));
  k.boost = 0; k.draft = 0;
  let drafted = false;
  for (let i = 0; i < 120 && !drafted; i++) {
    const fx = -Math.sin(k.heading), fz = -Math.cos(k.heading);
    Object.assign(other.kart, { x: k.x + fx * 9, z: k.z + fz * 9, heading: k.heading, vx: k.vx, vz: k.vz, speed: k.speed });
    k.speed = Math.max(k.speed, 25); k.boost = 0;
    game.simulateSteps(1); if (k.boost > 0.5) drafted = true;
  }
  out.draft = drafted;
  game.backToLobby();
  return out;
});
console.log(r);
assert(r.sanitized.kart === 'buggy' && r.sanitized.wheels === 'neon' && r.sanitized.photo?.startsWith('data:image/jpeg'), 'look valide accepté');
assert(r.bad.kart === 'classique' && r.bad.wheels === 'standard' && r.bad.photo === null, 'look invalide nettoyé');
assert(r.hasFace, 'visage sur le casque');
assert(r.photoAfterOff === null && r.kartAfterOff === 'buggy', 'l’hôte coupe les photos (le kart reste)');
assert(r.kartAfterKartsOff === 'classique', 'l’hôte coupe la personnalisation des karts');
assert(r.startBoost, 'départ canon');
assert(r.jump.flew && r.jump.maxJy > 1 && r.jump.trickBoost, 'tremplin + figure = turbo');
assert(r.draft, 'aspiration');
console.log('erreurs', errors); await browser.close();
if (errors.length) process.exit(1);
console.log('OK v2.6');
