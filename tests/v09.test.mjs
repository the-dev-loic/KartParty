// v2.3 — Couper à travers la map, 6 circuits, obstacles, bandes d'accélération, glace et lave.
import puppeteer from 'puppeteer-core';
import { readFileSync } from 'node:fs';
const assert = (c, m) => { if (!c) throw new Error(m); };
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 600000 });
const h = await browser.newPage(); await h.setViewport({ width: 640, height: 400 });
await h.evaluateOnNewDocument(readFileSync(new URL('./mock-peer.js', import.meta.url), 'utf8'));
const errors = []; h.on('pageerror', e => errors.push(e.message));
await h.goto('http://localhost:8765/index.html'); await h.waitForFunction(() => window.__kp?.game);

const r = await h.evaluate(async () => {
  const { game, room } = window.__kp, out = {};
  room.join('h', { token: 'th', name: 'Moi', character: 'renard' }); window.__kp.playersChanged();
  const me = room.players[0]; setInterval(() => (me.lastSeen = performance.now()), 300);
  const drive = (ahead, limit = 150) => { // pilote auto : vise un point `ahead` m plus loin (grand = raccourci)
    const R = game.racers.get(me.id); let steps = 0, off = 0;
    while (!R.lap.finished && steps < 60 * limit && game.phase !== 'results') {
      const sp = game.track, k = R.kart, q = sp.pts[(k.trackIndex + ahead) % sp.N];
      let d = Math.atan2(-(q[0] - k.x), -(q[1] - k.z)) - k.heading; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      if (k.speed < 2 && game.raceTime > 3) d = 1.2;
      me.input = { s: Math.max(-1, Math.min(1, -d * 3)), g: 1, b: 0, d: 0, i: 0, seq: 1e9 };
      game.simulateSteps(3); steps += 3; if (Math.abs(k.lateral) > sp.width / 2 + 2) off += 3;
    }
    return { fin: R.lap.finished, t: +R.lap.finishTime.toFixed(1), off: +(off / 60).toFixed(1) };
  };
  const race = async (id, ahead) => { await window.__kp.selectTrack(id); game.setLaps(1); game.start(); game.simulateSteps(60 * 3.2); const res = drive(ahead); game.backToLobby(); game.setLaps(3); return res; };

  out.tracks = [...document.querySelectorAll('#tracks [data-track]')].map(b => b.dataset.track).join();
  out.normal = await race('prairie', 14);
  out.cut = await race('prairie', 45);            // raccourci à travers l'herbe et les collines
  out.ice = await race('neige', 80);              // traverse le lac gelé
  // obstacles / turbos / lave
  await window.__kp.selectTrack('volcan'); game.start(); game.simulateSteps(200);
  const sp = game.track, k = game.racers.get(me.id).kart;
  out.counts = { obstacles: game.def.obstacles.length, movers: game.def.movers.length, pads: game.def.pads.length };
  k.x = -30; k.z = 0; k.heading = -Math.PI / 2; k.vx = 20; k.vz = 0; let fell = false, back = false; me.input = { s: 0, g: 0, b: 0, d: 0, i: 0, seq: 1e9 };
  for (let i = 0; i < 120 && !fell; i++) { game.simulateSteps(1); if (k.fell) { fell = true; back = Math.abs(sp.locate(k.x, k.z, -1).lateral) < 1; } }
  out.lava = { fell, backOnRoad: back };
  const o = game.def.obstacles[0], n = o.i, t = sp.tan[n], p = sp.pts[n];
  const ox = p[0] - t[1] * o.lat, oz = p[1] + t[0] * o.lat;
  k.x = ox + t[0] * 8; k.z = oz + t[1] * 8; k.heading = Math.atan2(t[0], t[1]); k.vx = -t[0] * 20; k.vz = -t[1] * 20; k.spin = 0; k.trackIndex = n; // fonce droit dessus (en marche arrière de la piste)
  let minD = 99; for (let i = 0; i < 40; i++) { game.simulateSteps(1); minD = Math.min(minD, Math.hypot(k.x - ox, k.z - oz)); }
  out.obstacleMinDist = +minD.toFixed(2);
  const pd = game.def.pads[0], pn = pd.i, pt = sp.tan[pn], pp = sp.pts[pn];
  k.x = pp[0] - pt[1] * pd.lat + pt[0] * -4; k.z = pp[1] + pt[0] * pd.lat + pt[1] * -4; k.heading = Math.atan2(-pt[0], -pt[1]); k.vx = pt[0] * 15; k.vz = pt[1] * 15; k.boost = 0; k.trackIndex = pn;
  let boosted = false; for (let i = 0; i < 40; i++) { game.simulateSteps(1); if (k.boost > 0) boosted = true; }
  out.padBoost = boosted;
  game.backToLobby();
  return out;
});
console.log(r);
assert(r.tracks.split(',').length === 6, '6 circuits');
assert(r.normal.fin && r.cut.fin, 'tour compté avec et sans raccourci');
assert(r.cut.off > 2 && r.cut.t < r.normal.t * 1.2, `le raccourci passe hors piste et reste dans la course (${r.cut.t} vs ${r.normal.t})`); // depuis v2.6 la route a ses tremplins/aspiration : un raccourci n'est plus forcément gagnant
assert(r.ice.fin && r.ice.off > 5, 'traverser le lac gelé compte le tour');
assert(r.counts.obstacles >= 3 && r.counts.movers >= 1 && r.counts.pads >= 1, 'obstacles, rochers et turbos présents');
assert(r.lava.fell && r.lava.backOnRoad, 'lave → retour sur la route');
assert(r.obstacleMinDist > 1.5, 'on ne traverse pas un obstacle');
assert(r.padBoost, 'bande d’accélération = turbo');
console.log('erreurs', errors); await browser.close();
if (errors.length) process.exit(1);
console.log('OK v2.3');
