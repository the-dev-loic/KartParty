// Déroulé d'une partie : lobby → countdown → race → results → lobby.
// Possède le rendu (scène, écran partagé avec une caméra de poursuite par joueur) et la simulation à pas fixe.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { buildSpline } from '../track/spline.js';
import { buildTrack } from '../track/builder.js';
import { createKart, stepKart, makeKartMesh, updateKartMesh } from '../race/kart.js';
import { setKartDetail } from '../race/kartModel.js';
import { createLapState, updateLap, rank } from '../race/ranking.js';
import { createBrain, botInput } from '../race/bots.js';
import { createItems } from '../race/items.js';
import { createObstacles } from '../race/obstacles.js';
import { createCoins } from '../race/coins.js';
import { createSky } from '../render/sky.js';
import { createPost } from '../render/post.js';
import { makeEnvironment, buildGrass, resolveQuality, SUN_DIR } from '../render/quality.js';
import { createParticles, CONFETTI } from '../render/particles.js';
import { toonColors, mergeColored, withOutline } from '../render/style.js';

const STEP = 1 / 60;

export async function createGame(canvas, { onPhase, onEvent: onEventRaw } = {}) {
  // Événements de jeu → l'hôte (sons, bannières) ; certains font aussi trembler la caméra du joueur concerné
  const SHAKE = { hit: 0.9, wall: 0.35, bump: 0.3, land: 0.45, trick: 0.5, fall: 0.8, shock: 0.6 };
  const onEvent = (ev, r, ...a) => { if (SHAKE[ev] && r?.cam) r.cam.shake = Math.max(r.cam.shake || 0, SHAKE[ev]); if (phase === 'race') countStat(ev, r, a[0]); onEventRaw?.(ev, r, ...a); };
  // v2.7 : statistiques de course (pour les trophées et l'expérience)
  const newStats = () => ({ coins: 0, tricks: 0, drafts: 0, falls: 0, turbos: 0, ultras: 0, overtakes: 0, hits: 0, startboost: 0 });
  function countStat(ev, r, a) {
    const s = r?.stats; if (!s) return;
    if (ev === 'coin') s.coins++;
    else if (ev === 'trick') s.tricks++;
    else if (ev === 'draft') s.drafts++;
    else if (ev === 'fall') s.falls++;
    else if (ev === 'startboost') s.startboost++;
    else if (ev === 'miniturbo') { s.turbos++; if (a === 3) s.ultras++; }
    else if (ev === 'overtake') s.overtakes += a || 1;
    else if ((ev === 'hit' || ev === 'shock') && a && a !== r && a.stats) a.stats.hits++;
  }
  let def = null, sp = null, items = null, trackGroup = null, obstacles = null, coins = null;
  const characters = await (await fetch('data/characters.json')).json();
  const charOf = id => characters.find(c => c.id === id) || null;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const post = createPost(renderer); // v3.0 : HDR + halo + étalonnage (qualité moyenne et haute)
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xbfe9ff);
  scene.fog = new THREE.Fog(0xbfe9ff, 140, 900);
  const hemi = new THREE.HemisphereLight(0xcfe3ff, 0x6b5a40, 1.1); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.6); sun.position.copy(SUN_DIR).multiplyScalar(150); scene.add(sun); scene.add(sun.target);
  // Ombres portées (qualité haute) : une boîte de ±60 m autour du kart de chaque vue
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  sun.shadow.camera.left = sun.shadow.camera.bottom = -60; sun.shadow.camera.right = sun.shadow.camera.top = 60;
  sun.shadow.camera.near = 20; sun.shadow.camera.far = 400; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.6;
  let quality = resolveQuality('auto', 1), qualityLevel = 'auto', grass = null;
  const itemData = await (await fetch('data/items.json')).json();
  const sky = createSky(scene), fx = createParticles(scene);

  // Charge un circuit (fichier de data/tracks ou définition déjà construite, ex. « Ma ville »).
  async function loadTrack(source) {
    const d = typeof source === 'string' ? await (await fetch(`data/tracks/${source}.json`)).json() : source;
    setGhost(null);
    if (trackGroup) { scene.remove(trackGroup); trackGroup.traverse(o => { o.geometry?.dispose?.(); }); }
    items?.dispose(); obstacles?.dispose(); coins?.dispose();
    def = d; sp = buildSpline(def);
    sky.setColors(def.theme.sky); scene.background.copy(sky.horizon); scene.fog.color.copy(sky.horizon); scene.fog.near = def.terrain ? 160 : 90; scene.fog.far = def.terrain ? 950 : 260; fx.clear(); // brume = couleur de l'horizon (perspective aérienne)
    hemi.groundColor.set(def.terrain ? '#5a4c36' : def.theme.grass);
    trackGroup = buildTrack(sp, def); scene.add(trackGroup);
    if (grass) { scene.remove(grass); grass.geometry.dispose(); }
    grass = buildGrass(sp, def, 9000); if (grass) { grass.receiveShadow = true; scene.add(grass); }
    scene.environment?.dispose?.();
    { const top = new THREE.Color(def.theme.sky).offsetHSL(0.01, 0.1, -0.2), hor = new THREE.Color(def.theme.sky).lerp(new THREE.Color('#ffffff'), 0.5); scene.environment = makeEnvironment(renderer, top, hor); }
    applyQuality();
    obstacles = createObstacles(scene, sp, def);
    buildPodium();
    coins = createCoins(scene, sp, def, { onEvent: (...a) => onEvent?.(...a) });
    items = createItems(scene, sp, itemData, { onEvent: (...a) => onEvent?.(...a) });
    items.setEnabled(opts.items);
    for (const r of racers.values()) placeOnGrid(r);
    if (phase !== 'lobby') setPhase('lobby');
    return def;
  }

  const overview = new THREE.PerspectiveCamera(50, 1, 0.1, 1300); // quand aucune vue joueur
  const racers = new Map(); // id -> { player, kart, mesh, lap, position, cam }
  let viewIds = [];          // karts qui ont une vue, dans l'ordre (max 4)
  let phase = 'lobby', phaseTime = 0, raceTime = 0, firstFinish = 0, acc = 0, laps = CONFIG.race.laps;
  let ghost = null; // { frames, mesh }
  const podiumCam = new THREE.PerspectiveCamera(45, 1, 0.1, 1300);
  let podium = null;
  const opts = { speedMul: 1, items: true, kid: false, ghost: true };
  await loadTrack('prairie');

  function setPhase(p) { phase = p; phaseTime = 0; onPhase?.(p); }

  // ---------- Grille / joueurs ----------
  function gridPosition(slot) {
    const row = Math.floor(slot / 2), col = slot % 2;
    const back = Math.round((CONFIG.race.gridRowGap * row + 6) / sp.step);
    const i = (sp.N - back) % sp.N;
    const p = sp.pts[i], t = sp.tan[i], nx = -t[1], nz = t[0];
    const off = (col ? 1 : -1) * CONFIG.race.gridSpacing / 2 * 1.4;
    return { x: p[0] + nx * off, z: p[1] + nz * off, heading: Math.atan2(-t[0], -t[1]), i };
  }
  function placeOnGrid(r) {
    const g = gridPosition(r.player.slot);
    r.kart = createKart(g.x, g.z, g.heading); r.kart.trackIndex = g.i;
    r.lap = createLapState(); r.position = r.player.slot + 1;
    items.resetKart(r.kart); r.kart.classMul = opts.speedMul; r.prevUse = 0; r.botUseAt = 0; r.trace = [];
    r.cam.snap = true; r.podium = false; r.startPress = null; r.prevD = 0; r.lastIndex = null;
    r.stats = newStats(); r.shownPos = null; r.posT = 0; r.startPos = r.player.slot + 1;
    updateKartMesh(r.mesh, r.kart, 0, sp);
  }
  const lookKey = l => l ? `${l.kart}|${l.wheels}|${l.photo ? l.photo.length + l.photo.slice(-24) : ''}` : '';
  function syncPlayers(players) {
    const ids = new Set(players.map(p => p.id));
    for (const [id, r] of racers) if (!ids.has(id)) { scene.remove(r.mesh); racers.delete(id); }
    for (const p of players) {
      let r = racers.get(p.id);
      const lk = lookKey(p.look);
      if (r && (r.charId !== p.character || r.color !== p.color || r.lookKey !== lk)) { // personnage, couleur ou kart changés : nouveau modèle
        scene.remove(r.mesh); r.mesh = makeKartMesh(p.color, charOf(p.character), p.look || {}); r.charId = p.character; r.color = p.color; r.lookKey = lk; scene.add(r.mesh); setKartShadow(r.mesh); updateKartMesh(r.mesh, r.kart, 0, sp);
      }
      if (!r) {
        r = { player: p, charId: p.character, color: p.color, lookKey: lk, mesh: makeKartMesh(p.color, charOf(p.character), p.look || {}), cam: { camera: new THREE.PerspectiveCamera(CONFIG.camera.fov, 1, 0.1, 1300), pos: new THREE.Vector3(), look: new THREE.Vector3(), snap: true } };
        scene.add(r.mesh); racers.set(p.id, r); placeOnGrid(r); setKartShadow(r.mesh);
      }
      if (p.bot && !r.brain) r.brain = createBrain(p.bot.level, p.slot + 1);
      if (p.bot) r.brain.L = createBrain(p.bot.level, 0).L;
      r.player = p;
    }
    const kept = viewIds.filter(id => racers.has(id));
    if (kept.length !== viewIds.length) { viewIds = kept; resize(); }
  }

  function start() {
    if (phase !== 'lobby' && phase !== 'results') return;
    for (const r of racers.values()) placeOnGrid(r);
    items.reset(racers); coins.reset();
    raceTime = 0; firstFinish = 0;
    setPhase('countdown');
  }
  function backToLobby() { for (const r of racers.values()) placeOnGrid(r); items.reset(racers); setPhase('lobby'); }

  // ---------- Simulation ----------
  function simulate(dt) {
    phaseTime += dt;
    if (phase === 'countdown' && phaseTime >= CONFIG.race.countdown) {
      // Départ canon : gaz enfoncé pendant la dernière fenêtre du décompte (pas avant !)
      const F = CONFIG.fun;
      for (const r of racers.values()) {
        const t = r.brain ? (Math.random() < r.brain.L.startSkill ? CONFIG.race.countdown - 0.3 : -1) : r.startPress;
        if (t != null && t >= CONFIG.race.countdown - F.startWindow) { r.kart.boost = F.startBoostTime; r.kart.boostMul = F.startBoostMul; onEvent('startboost', r); }
      }
      setPhase('race');
    }
    const racing = phase === 'race';
    if (racing) raceTime += dt;
    for (const r of racers.values()) {
      const done = r.lap.finished && phase !== 'lobby';
      const input = done ? { s: 0, g: 0, b: 1, d: 0 } : r.brain ? (phase === 'lobby' ? { s: 0, g: 0, b: 0, d: 0 } : botInput(r.brain, r.kart, sp, dt)) : r.player.input;
      if (phase === 'countdown' && !r.brain) { if (input.g && r.startPress == null) r.startPress = phaseTime; if (!input.g) r.startPress = null; } // il faut garder le gaz enfoncé depuis l'appui
      let assisted = !r.brain && !done && (opts.kid || input.a) ? assist(r.kart, input) : input;
      if (r.kart.air) { // en l'air : Dérapage = figure (pas de dérapage)
        if (input.d && !r.prevD && !r.kart.trick) { r.kart.trick = 1; r.kart.trickA = 0; }
        assisted = { ...assisted, d: 0 };
      }
      r.prevD = input.d;
      r.kart.noOffroad = !r.brain && (opts.kid || !!input.a);
      const charge = r.kart.drift ? r.kart.driftCharge : 0;
      stepKart(r.kart, assisted, dt, sp, phase === 'countdown');
      if (charge && !r.kart.drift && r.kart.boost > 0) { // dérapage relâché : mini-turbo bleu / orange / ultra violet
        const D = CONFIG.kart.drift, lvl = D.levels.filter(l => charge >= l).length;
        if (lvl && r.kart.boostMul === D.boost[lvl - 1]) onEvent('miniturbo', r, lvl);
      }
      airStep(r, dt);
      draftStep(r, dt);
      const ob = obstacles.collide(r.kart);
      if (ob && !ob.pad && phase === 'race' && Math.abs(r.kart.speed) > 5) onEvent?.('wall', r);
      if (ob?.pad && phase === 'race') onEvent?.('pad', r);
      if (r.kart.fell) onEvent?.('fall', r);
      // 🎁 : utiliser l'objet (appui, pas maintien)
      if (racing && !done) {
        const press = r.brain ? botWantsItem(r, dt) : (input.i && !r.prevUse);
        if (press) items.use(r, racers);
        r.prevUse = input.i;
      }
      if (r.kart.hitWall && Math.abs(r.kart.speed) > 8) onEvent?.('wall', r);
      if (racing && !r.player.bot && !r.lap.finished && raceTime >= (r.trace.length) / CONFIG.ghost.hz) r.trace.push([+r.kart.x.toFixed(2), +r.kart.z.toFixed(2), +r.kart.heading.toFixed(3)]);
      if (racing) {
        const ev = updateLap(r.lap, r.kart, sp, raceTime, laps);
        if (ev) onEvent?.(ev, r);
        if (ev === 'finish') { r.kart.celebrate = 4; for (let c = 0; c < 6; c++) fx.emit(r.kart.x, (r.kart.y || 0) + 3, r.kart.z, { vy: 9, spread: 5, color: CONFETTI[c], size: 0.45, life: 2.2, gravity: 9, growth: 1, count: 14 }); }
        if (ev === 'finish' && !firstFinish) firstFinish = raceTime;
      }
    }
    bumpKarts();
    obstacles.update(raceTime);
    items.update(dt, racers, racing);
    coins.update(dt, racers, racing);
    if (racing) {
      const all = rank([...racers.values()]);
      announcePositions(all, dt);
      catchUp(all);
      if (all.length && (all.every(r => r.lap.finished) || (firstFinish && raceTime - firstFinish > CONFIG.race.endAfterFirstSec))) setPhase('results');
    }
  }

  // ---------- v2.7 : dépassements annoncés, rattrapage ----------
  // Une nouvelle place doit tenir un instant (deux karts côte à côte ne font pas clignoter l'annonce).
  function announcePositions(all, dt) {
    for (const r of all) {
      if (r.shownPos == null) { r.shownPos = r.position; r.startPos = r.position; continue; }
      if (r.position === r.shownPos || r.lap.finished) { r.posT = 0; continue; }
      r.posT += dt;
      if (r.posT < CONFIG.thrill.posHold) continue;
      const gain = r.shownPos - r.position; r.shownPos = r.position; r.posT = 0;
      onEvent(gain > 0 ? 'overtake' : 'overtaken', r, Math.abs(gain));
    }
  }
  // Rattrapage : un peu plus de vitesse quand on est loin du 1er ; un bot loin devant le meilleur humain ralentit un peu.
  // Les courses restent serrées, donc palpitantes jusqu'au bout.
  function catchUp(all) {
    const C = CONFIG.thrill.catchup, live = all.filter(r => !r.lap.finished);
    for (const r of all) r.kart.catchMul = 1;
    if (!C.enabled || live.length < 2) return;
    const lead = live[0].lap.progress, humans = live.filter(r => !r.brain), best = humans.length && all.some(r => r.brain) ? humans[0].lap.progress : null;
    const f = x => Math.max(0, Math.min(1, x / C.dist));
    for (const r of live) {
      let m = 1 + C.bonus * f(lead - r.lap.progress);
      if (r.brain && best != null) m *= 1 - C.botAheadSlow * f(r.lap.progress - best);
      r.kart.catchMul = m;
    }
  }
  // Trophées de fin de course : chacun peut briller pour autre chose que la victoire.
  const AWARDS = [
    { id: 'tour', emoji: '⚡', title: 'Tour le plus rapide', val: r => r.lap.bestLap ? -r.lap.bestLap : null, min: -Infinity },
    { id: 'remontada', emoji: '🚀', title: 'Remontada', val: r => (r.startPos || 0) - r.position, min: 2 },
    { id: 'sniper', emoji: '🎯', title: 'Tireur d’élite', val: r => r.stats.hits, min: 2 },
    { id: 'derapage', emoji: '🌀', title: 'Roi du dérapage', val: r => r.stats.turbos + r.stats.ultras * 0.5, min: 3 },
    { id: 'chasseur', emoji: '💨', title: 'Chasseur', val: r => r.stats.overtakes, min: 4 },
    { id: 'pieces', emoji: '🪙', title: 'Collectionneur', val: r => r.stats.coins, min: 6 },
    { id: 'voltige', emoji: '🤸', title: 'Voltigeur', val: r => r.stats.tricks, min: 2 },
    { id: 'plouf', emoji: '💦', title: 'Roi du plongeon', val: r => r.stats.falls, min: 2 },
  ];
  function awards(max = 5) {
    const out = [];
    for (const A of AWARDS) {
      let top = null, best = A.min;
      for (const r of racers.values()) { const v = r.stats ? A.val(r) : null; if (v != null && v >= best && (top == null || v > best)) { best = v; top = r; } }
      if (top) out.push({ id: A.id, emoji: A.emoji, title: A.title, racerId: top.player.id, value: A.id === 'tour' ? -best : A.id === 'derapage' ? top.stats.turbos : best, human: !top.brain });
    }
    out.sort((a, b) => b.human - a.human); // les humains d'abord
    return out.slice(0, max);
  }

  // ---------- Tremplins (sauts + figures) et aspiration ----------
  function airStep(r, dt) {
    const k = r.kart, F = CONFIG.fun;
    if (!k.air) {
      const ramp = obstacles.rampAt(k, r.lastIndex ?? k.trackIndex);
      if (ramp && k.speed > F.rampMinSpeed) { k.air = true; k.vy = Math.min(F.jumpMax, k.speed * F.jumpFactor); k.jy = 0.05; k.trick = r.brain && Math.random() < r.brain.L.startSkill ? 1 : 0; k.trickA = 0; onEvent('jump', r); }
    } else {
      k.jy += k.vy * dt; k.vy -= F.gravity * dt;
      if (k.trick) k.trickA = Math.min(Math.PI * 2, (k.trickA || 0) + dt * 14);
      if (k.jy <= 0) {
        k.jy = 0; k.air = false;
        if (k.trick) { k.boost = F.trickBoostTime; k.boostMul = F.trickBoostMul; onEvent('trick', r); } else onEvent('land', r);
        k.trick = 0; k.trickA = 0;
      }
    }
    r.lastIndex = k.trackIndex;
  }
  function draftStep(r, dt) {
    const k = r.kart, F = CONFIG.fun;
    if (phase !== 'race' || k.speed < F.draftMinSpeed || k.boost > 0) { k.draft = Math.max(0, (k.draft || 0) - dt * 2); return; }
    const fx = -Math.sin(k.heading), fz = -Math.cos(k.heading);
    let behind = false;
    for (const o of racers.values()) {
      if (o === r) continue;
      const dx = o.kart.x - k.x, dz = o.kart.z - k.z, along = dx * fx + dz * fz, side = Math.abs(dx * -fz + dz * fx);
      if (along > 3 && along < F.draftDist && side < 2.2) { behind = true; break; }
    }
    k.draft = behind ? (k.draft || 0) + dt : Math.max(0, (k.draft || 0) - dt * 2);
    if (k.draft >= F.draftTime) { k.draft = 0; k.boost = F.draftBoostTime; k.boostMul = F.draftBoostMul; onEvent('draft', r); }
  }

  // Aide au pilotage : on mélange la direction du joueur avec celle de la piste (il ne peut presque plus sortir).
  function assist(k, input) {
    const A = CONFIG.assist, i = (k.trackIndex + Math.round(A.lookAhead / sp.step)) % sp.N, p = sp.pts[i], t = sp.tan[i];
    let line = 0; // centre de la route, sauf obstacle devant : on vise l'espace libre (comme les bots)
    for (const o of sp.avoid?.() || []) {
      let di = o.n - k.trackIndex; if (di < 0) di += sp.N;
      if (di <= 0 || di > 30 / sp.step || Math.abs(o.lat - line) >= o.r + 2.2) continue;
      const half = sp.width / 2 - 1.5, up = half - (o.lat + o.r), down = (o.lat - o.r) + half;
      line = up > down ? (o.lat + o.r + half) / 2 + 0.6 : (o.lat - o.r - half) / 2 - 0.6;
    }
    const px = p[0] - t[1] * line, pz = p[1] + t[0] * line;
    let d = Math.atan2(-(px - k.x), -(pz - k.z)) - k.heading;
    while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    const auto = Math.max(-1, Math.min(1, -d * A.gain));
    const s = Math.max(-1, Math.min(1, input.s * (1 - A.blend) + auto * A.blend + input.s * 0.35));
    // virage serré devant et trop vite : on lève le pied (comme les bots)
    const here = sp.tan[k.trackIndex]; let bend = 0;
    for (let dist = 14; dist <= 20 + Math.max(0, k.speed) * 1.3; dist += 6) { const f = sp.tan[(k.trackIndex + Math.round(dist / sp.step)) % sp.N]; bend = Math.max(bend, 1 - (f[0] * here[0] + f[1] * here[1])); }
    const cap = CONFIG.kart.maxSpeed * CONFIG.assist.maxSpeed; // aide = un peu moins vite (on freine aussi en descente)
    if (k.speed > cap) return { ...input, s, g: 0, b: k.speed > cap + 1.5 ? 1 : 0 };
    if (bend > 0.08 && k.speed > CONFIG.kart.maxSpeed * (bend > 0.3 ? 0.5 : bend > 0.15 ? 0.6 : 0.72)) return { ...input, s, g: 0, b: bend > 0.3 ? 1 : 0 };
    return { ...input, s };
  }

  // Les bots gardent leur objet un petit moment puis s'en servent.
  function botWantsItem(r, dt) {
    const k = r.kart;
    if (!k.item || k.rolling > 0) { r.botUseAt = 0; return false; }
    if (!r.botUseAt) { const [a, b] = CONFIG.items.botUseDelay; r.botUseAt = raceTime + a + Math.random() * (b - a); }
    if (raceTime < r.botUseAt) return false;
    if (k.item === 'rouge' && r.position === 1) return false; // personne devant
    r.botUseAt = 0; return true;
  }

  // Chocs entre karts : on les écarte et on échange un peu de vitesse.
  function bumpKarts() {
    const list = [...racers.values()], R = CONFIG.kart.radius * 2;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i].kart, b = list[j].kart;
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      if (d >= R || d === 0) continue;
      const nx = dx / d, nz = dz / d, push = (R - d) / 2;
      a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
      const rel = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
      if (rel < 0) { const k = -rel * CONFIG.kart.bump; a.vx -= nx * k; a.vz -= nz * k; b.vx += nx * k; b.vz += nz * k; }
      if (phase === 'race' && Math.abs(rel) > 3) { onEvent?.('bump', list[i]); onEvent?.('bump', list[j]); }
    }
  }

  // ---------- Caméras / écran partagé ----------
  function updateCamera(r, dt) {
    const C = CONFIG.camera, c = r.cam, k = r.kart;
    const fx = -Math.sin(k.heading), fz = -Math.cos(k.heading);
    const ky = k.y || 0, behindY = sp.hasRelief ? sp.heightAt(k.x - fx * C.distance, k.z - fz * C.distance, k.trackIndex) : 0;
    const target = new THREE.Vector3(k.x - fx * C.distance, Math.max(ky, behindY) + C.height, k.z - fz * C.distance);
    const look = new THREE.Vector3(k.x + fx * C.lookAhead, ky + 1.2, k.z + fz * C.lookAhead);
    const a = c.snap ? 1 : 1 - Math.exp(-C.smooth * dt);
    c.snap = false;
    c.pos.lerp(target, a); c.look.lerp(look, a);
    c.camera.position.copy(c.pos);
    if (c.shake > 0.01) { const a = c.shake * 0.5; c.camera.position.x += (Math.random() - 0.5) * a; c.camera.position.y += (Math.random() - 0.5) * a; c.camera.position.z += (Math.random() - 0.5) * a; c.shake *= Math.exp(-6 * dt); }
    c.camera.lookAt(c.look);
    c.camera.fov = C.fov + Math.max(0, k.speed) / CONFIG.kart.maxSpeed * 10 + (k.boost > 0 ? 6 : 0);
  }

  // Fractions de l'écran, y depuis le haut. 2 joueurs : haut/bas ; 3-4 : quarts (le 4e quart sert au classement si 3).
  function layout(n) {
    if (n <= 1) return [{ x: 0, y: 0, w: 1, h: 1 }];
    if (n === 2) return [{ x: 0, y: 0, w: 1, h: 0.5 }, { x: 0, y: 0.5, w: 1, h: 0.5 }];
    return [{ x: 0, y: 0, w: 0.5, h: 0.5 }, { x: 0.5, y: 0, w: 0.5, h: 0.5 }, { x: 0, y: 0.5, w: 0.5, h: 0.5 }, { x: 0.5, y: 0.5, w: 0.5, h: 0.5 }].slice(0, n);
  }

  // Qualité : ombres, herbe, finesse de l'image. « auto » suit le nombre de vues (écran partagé = plus léger).
  function applyQuality() {
    const q = resolveQuality(qualityLevel, Math.max(1, viewIds.length));
    const shadowsChanged = q.shadows !== renderer.shadowMap.enabled;
    quality = q;
    renderer.shadowMap.enabled = q.shadows; sun.castShadow = q.shadows;
    if (q.shadows && sun.shadow.mapSize.x !== q.shadowSize) { sun.shadow.mapSize.set(q.shadowSize, q.shadowSize); sun.shadow.map?.dispose(); sun.shadow.map = null; }
    if (shadowsChanged) scene.traverse(o => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; });
    for (const r of racers.values()) setKartShadow(r.mesh);
    items?.setShadows?.(q.shadows);
    if (grass) grass.count = Math.round(grass.userData.max * q.grass);
    post.configure({ msaa: q.msaa ?? 4, bloom: !!q.bloom });
    renderer.toneMappingExposure = q.post ? 1.0 : 1.05;
  }
  function setKartShadow(mesh) {
    mesh.traverse(o => { if (o.isMesh) { if (o.userData.blob) o.visible = !quality.shadows; else o.castShadow = quality.shadows; } });
  }

  let rects = [], W = 1, H = 1;
  function resize() {
    W = Math.max(1, canvas.clientWidth); H = Math.max(1, canvas.clientHeight);
    const n = Math.min(4, Math.max(1, viewIds.length));
    if (qualityLevel === 'auto' && resolveQuality('auto', n).name !== quality.name) applyQuality();
    renderer.setPixelRatio(Math.min(devicePixelRatio, CONFIG.view.maxPixelRatio[n - 1], quality.pixelRatio));
    renderer.setSize(W, H, false);
    rects = layout(viewIds.length);
    if (quality.post) { const v = renderer.getDrawingBufferSize(new THREE.Vector2()); post.setSize(v.x, v.y); }
  }
  addEventListener('resize', resize); resize();

  // Rendu : directement à l'écran (qualité basse) ou dans la texture HDR du post-traitement (moyenne / haute).
  let tPost = 0;
  function render(dt) {
    renderer.info.autoReset = false; renderer.info.reset(); // compte toute l'image (vues + passes de post-traitement)
    const usePost = !!quality.post, pr = renderer.getPixelRatio();
    if (usePost) { const v = renderer.getDrawingBufferSize(new THREE.Vector2()); post.setSize(v.x, v.y); post.begin(); tPost += dt; }
    else renderer.setRenderTarget(null);
    renderer.setScissorTest(true);
    // x, y, w, h en pixels CSS, origine en bas à gauche
    const area = (x, y, w, h) => { if (usePost) post.rect(Math.round(x * pr), Math.round(y * pr), Math.round(w * pr), Math.round(h * pr)); else { renderer.setViewport(x, y, w, h); renderer.setScissor(x, y, w, h); } };
    const finish = views => { if (usePost) post.end(views, grade, tPost); };
    const grade = def?.theme?.grade || {};
    if (phase === 'results' && podium) {
      podiumCam.aspect = W / H; podiumCam.updateProjectionMatrix(); sky.follow(podiumCam); fx.setScale(H * pr);
      area(0, 0, W, H); renderer.render(scene, podiumCam);
      return finish([]);
    }
    if (!viewIds.length) {
      const p = sp.pts[0];
      overview.aspect = W / H; overview.updateProjectionMatrix();
      overview.position.set(p[0] + 70, 75 + (sp.h?.[0] || 0), p[1] + 50); overview.lookAt(p[0] + 45, (sp.h?.[0] || 0), p[1] - 30); sky.follow(overview);
      area(0, 0, W, H);
      renderer.render(scene, overview);
      return finish([]);
    }
    const pv = [];
    viewIds.forEach((id, i) => {
      const r = racers.get(id), q = rects[i]; if (!r || !q) return;
      updateCamera(r, dt);
      const x = Math.round(q.x * W), w = Math.round(q.w * W), h = Math.round(q.h * H), y = Math.round(H - (q.y + q.h) * H);
      r.cam.camera.aspect = w / h; r.cam.camera.updateProjectionMatrix();
      sky.follow(r.cam.camera); fx.setScale(h * pr);
      const cp = r.cam.camera.position;
      for (const o of racers.values()) { const d2 = (o.mesh.position.x - cp.x) ** 2 + (o.mesh.position.z - cp.z) ** 2; o.mesh.visible = o === r || d2 > 20; setKartDetail(o.mesh, d2); } // un kart collé à la caméra masquerait la vue ; détail selon la distance
      if (quality.shadows) { // le soleil suit le kart de cette vue : ombres nettes autour de lui
        const k = r.kart, fx0 = -Math.sin(k.heading) * 25, fz0 = -Math.cos(k.heading) * 25, ky = k.y || 0;
        sun.target.position.set(k.x + fx0, ky, k.z + fz0); sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 150);
        sun.target.updateMatrixWorld();
      }
      area(x, y, w, h);
      renderer.render(scene, r.cam.camera);
      // flou de vitesse : surtout pendant un turbo, un peu à pleine vitesse
      const k = r.kart, want = k.boost > 0 ? 1 : Math.max(0, (k.speed / CONFIG.kart.maxSpeed - 0.85) * 2);
      r.cam.blur = (r.cam.blur || 0) + (want - (r.cam.blur || 0)) * Math.min(1, dt * 6);
      pv.push({ ...q, speed: r.cam.blur });
    });
    if (viewIds.length === 3) { // 4e quart vide : fond sombre sous le classement (DOM)
      const x = Math.round(W / 2), h = Math.round(H / 2);
      area(x, 0, W - x, h);
      if (usePost) post.clear(0x0b0d12); else { const prev = renderer.getClearColor(new THREE.Color()); renderer.setClearColor(0x0b0d12); renderer.clear(); renderer.setClearColor(prev); }
      pv.push({ x: 0.5, y: 0.5, w: 0.5, h: 0.5, speed: 0 });
    }
    finish(pv);
  }

  // Effets cartoon : poussière hors piste, fumée de dérapage, flammes du turbo, étoiles quand on est touché.
  function emitEffects(r, dt) {
    const k = r.kart, sp2 = Math.abs(k.speed), y = k.y || 0;
    if (phase === 'lobby' && sp2 < 1) return;
    const fx0 = -Math.sin(k.heading), fz0 = -Math.cos(k.heading), rx = -fz0, rz = fx0; // avant / droite
    const back = (side, d = 1.45) => [k.x - fx0 * d + rx * side, k.z - fz0 * d + rz * side];
    const chance = p => Math.random() < p * dt * 60;
    if (k.offroad && sp2 > 6 && chance(0.3)) for (const s2 of [-1, 1]) { const [x, z] = back(s2 * 1.05); fx.emit(x, y + 0.3, z, { vy: 1.2, spread: 1, color: '#a8977a', size: 0.55, life: 0.8, growth: 3 }); }
    if (k.drift && chance(0.6)) for (const s2 of [-1, 1]) { const [x, z] = back(s2 * 1.05); fx.emit(x, y + 0.2, z, { vy: 1, spread: 0.8, color: '#d6d6d6', size: 0.55, life: 0.9, growth: 3.2 }); }
    if (k.boost > 0 && chance(1)) for (const s2 of [-0.32, 0.32]) { const [x, z] = back(s2, 1.95); fx.emit(x, y + 0.62, z, { vx: -fx0 * 6, vz: -fz0 * 6, spread: 0.6, color: Math.random() < 0.5 ? '#ffd23f' : '#ff9f43', size: 0.55, life: 0.3, growth: 0.4 }); }
    if (k.draft > 0.25 && chance(0.8)) { const [x, z] = back((Math.random() - 0.5) * 2.4, -1.5); fx.emit(x, y + 0.6 + Math.random(), z, { vx: -fx0 * 10, vz: -fz0 * 10, spread: 0.2, color: '#ffffff', size: 0.18, life: 0.35, growth: 0.2 }); } // aspiration : filets d'air
    if (k.spin > 0 && chance(0.25)) fx.emit(k.x, y + 2.6, k.z, { vy: 1.5, spread: 2, color: '#ffd23f', size: 0.5, life: 0.6, growth: 1 });
    if (sp2 > 3 && !k.offroad && chance(0.04)) { const [x, z] = back(0, 2); fx.emit(x, y + 0.5, z, { vy: 0.6, spread: 0.3, color: '#ececf2', size: 0.35, life: 0.5, growth: 2 }); }
  }

  // Fantôme : kart transparent qui rejoue le record.
  function setGhost(g) {
    if (ghost) { scene.remove(ghost.mesh); ghost = null; }
    if (!g || !g.frames?.length) return;
    const mesh = makeKartMesh('#ffffff', charOf(g.character));
    mesh.traverse(o => { if (o.material) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.35; o.material.depthWrite = false; } });
    mesh.visible = false; scene.add(mesh);
    ghost = { frames: g.frames, mesh, name: g.name };
  }
  function updateGhost() {
    if (!ghost) return;
    if (!opts.ghost) { ghost.mesh.visible = false; return; }
    const f = ghost.frames, t = raceTime * CONFIG.ghost.hz, i = Math.floor(t);
    ghost.mesh.visible = (phase === 'race' || phase === 'countdown') && i < f.length - 1;
    if (!ghost.mesh.visible) return;
    const a = f[Math.max(0, i)], b = f[Math.min(f.length - 1, i + 1)], u = t - i;
    let dh = b[2] - a[2]; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
    const gx = a[0] + (b[0] - a[0]) * u, gz = a[1] + (b[1] - a[1]) * u;
    ghost.mesh.position.set(gx, sp.hasRelief ? sp.heightAt(gx, gz) + 0.35 : 0, gz);
    ghost.mesh.rotation.y = a[2] + dh * u;
  }

  // ---------- Podium 3D (fin de course) ----------
  function buildPodium() {
    // un endroit dégagé à côté de la ligne de départ
    const p0 = sp.pts[0], t0 = sp.tan[0];
    let off = sp.width / 2 + 90, x = 0, z = 0; // loin du décor (les arbres s'arrêtent à ~50 m de la piste)
    for (let tries = 0; tries < 12; tries++, off += 15) { x = p0[0] - t0[1] * off; z = p0[1] + t0[0] * off; if (sp.locate(x, z).dist > 80) break; }
    const y = sp.hasRelief ? sp.heightAt(x, z) : 0, ang = Math.atan2(t0[0], t0[1]);
    const steps = [[0, 2.6, '#ffd23f'], [-4.2, 1.7, '#d9d9e3'], [4.2, 1.1, '#ff9f43']]; // 1er, 2e, 3e
    const parts = [];
    for (const [sx, h, c] of steps) {
      parts.push({ geometry: new THREE.BoxGeometry(4, h, 4).translate(sx, h / 2, 0), color: c });
      parts.push({ geometry: new THREE.BoxGeometry(4.2, 0.25, 4.2).translate(sx, h, 0), color: '#ffffff' });
    }
    parts.push({ geometry: new THREE.CylinderGeometry(9, 9.5, 0.3, 24).translate(0, 0.15, 0), color: '#ff8fab' });
    const mesh = withOutline(new THREE.Mesh(mergeColored(parts), toonColors()));
    const g = new THREE.Group(); g.add(mesh); g.position.set(x, y, z); g.rotation.y = ang + Math.PI / 2;
    scene.add(g);
    if (podium) scene.remove(podium.group);
    podium = { group: g, steps: steps.map(([sx, h]) => new THREE.Vector3(sx, h, 0)) };
    // caméra devant le podium
    const up = new THREE.Vector3(0, 1, 0), front = new THREE.Vector3(0, 6, 21).applyAxisAngle(up, g.rotation.y), aim = new THREE.Vector3(3.5, 2.6, 0).applyAxisAngle(up, g.rotation.y);
    podiumCam.position.set(x + front.x, y + front.y, z + front.z);
    podiumCam.lookAt(x + aim.x, y + aim.y, z + aim.z); // podium à gauche, le panneau des résultats à droite
  }
  function placePodium(dt) {
    const top = [...racers.values()].sort((a, b) => a.position - b.position).slice(0, 3);
    top.forEach((r, i) => {
      const w = podium.steps[i].clone().applyMatrix4(podium.group.matrixWorld);
      r.mesh.position.copy(w); r.mesh.rotation.set(0, podium.group.rotation.y + Math.PI, 0); // face à la caméra
      r.kart.celebrate = Math.max(r.kart.celebrate || 0, 1); r.kart.steerIn = 0;
      r.podium = true;
    });
    if (Math.random() < dt * 8) fx.emit(podium.group.position.x + (Math.random() - 0.5) * 10, podium.group.position.y + 9, podium.group.position.z + (Math.random() - 0.5) * 6, { vy: 1, spread: 2, color: CONFETTI[Math.floor(Math.random() * 6)], size: 0.4, life: 3, gravity: 3, growth: 1 });
  }

  // Feux de départ : un rouge par seconde du décompte, puis tout vert
  function updateLights() {
    const L = trackGroup?.userData.lights; if (!L) return;
    const n = phase === 'countdown' ? Math.min(3, Math.floor(phaseTime) + 1) : 0, go = phase === 'race' && phaseTime < 2.5;
    L.forEach((m, k) => m.material.color.set(go ? (k === 3 ? '#38e07b' : '#40323a') : k < n && k < 3 ? '#ff3b3b' : '#40323a'));
  }

  // ---------- Mode en ligne : l'hôte envoie des instantanés, un PC distant les affiche ----------
  const KF = ['x', 'z', 'y', 'heading', 'speed', 'steerIn', 'drift', 'driftCharge', 'boost', 'spin', 'spinAngle', 'shield', 'shock', 'star', 'celebrate', 'trackIndex', 'lateral', 'coins', 'rolling', 'jy', 'trickA', 'draft'];
  const r2 = v => typeof v === 'number' ? Math.round(v * 100) / 100 : v ? 1 : 0;
  function snapshot() {
    return {
      ph: phase, pt: r2(phaseTime), rt: r2(raceTime), tr: def.id, laps, ff: r2(firstFinish), co: coins.exportState(),
      k: [...racers.values()].map(r => [r.player.id, ...KF.map(f => r2(r.kart[f] || 0)), r.kart.offroad ? 1 : 0, r.kart.item || '', r.position, r.lap.lap || 1, r.lap.finished ? 1 : 0, r2(r.lap.finishTime || 0)]),
      it: items.exportState(),
    };
  }
  let remote = false, snaps = []; // instantanés reçus [{ at, s }]
  function applySnapshot(s) {
    if (s.tr !== def?.id) return; // circuit en cours de chargement
    snaps.push({ at: performance.now(), s }); if (snaps.length > 6) snaps.shift();
    if (s.ph !== phase) { setPhase(s.ph); if (s.ph === 'countdown' || s.ph === 'lobby') for (const r of racers.values()) r.cam.snap = true; }
    phaseTime = s.pt; raceTime = s.rt; laps = s.laps;
    for (const row of s.k) {
      const r = racers.get(row[0]); if (!r) continue;
      const n = KF.length;
      r.kart.offroad = !!row[n + 1]; r.kart.item = row[n + 2] || null; r.position = row[n + 3];
      r.lap.lap = row[n + 4]; r.lap.finished = !!row[n + 5]; r.lap.finishTime = row[n + 6];
      for (let f = 5; f < n; f++) r.kart[KF[f]] = row[f + 1];
    }
    items.applyRemote(s.it); coins.applyRemote(s.co); firstFinish = s.ff || 0;
  }
  // Interpolation entre les 2 derniers instantanés, avec ~1 instantané de retard pour rester fluide.
  function interpolate() {
    if (snaps.length < 2) return;
    const gap = snaps[snaps.length - 1].at - snaps[snaps.length - 2].at || 33;
    const t = performance.now() - gap;
    let a = snaps[0], b = snaps[1];
    for (let i = 0; i < snaps.length - 1; i++) if (snaps[i].at <= t) { a = snaps[i]; b = snaps[i + 1]; }
    const u = Math.max(0, Math.min(1.2, (t - a.at) / Math.max(1, b.at - a.at)));
    const ia = new Map(a.s.k.map(row => [row[0], row]));
    for (const row of b.s.k) {
      const r = racers.get(row[0]), ra = ia.get(row[0]); if (!r || !ra) continue;
      let dh = row[4] - ra[4]; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
      if (Math.hypot(row[1] - ra[1], row[2] - ra[2]) > 30) { r.kart.x = row[1]; r.kart.z = row[2]; r.kart.y = row[3]; r.kart.heading = row[4]; r.cam.snap = true; continue; } // téléportation (grille)
      r.kart.x = ra[1] + (row[1] - ra[1]) * u; r.kart.z = ra[2] + (row[2] - ra[2]) * u; r.kart.y = ra[3] + (row[3] - ra[3]) * u;
      r.kart.heading = ra[4] + dh * u; r.kart.speed = ra[5] + (row[5] - ra[5]) * u;
    }
  }

  function frame(dt) {
    updateLights();
    if (remote) { interpolate(); phaseTime += dt; if (phase === 'race') raceTime += dt; obstacles.update(raceTime); coins.animate(dt); }
    else {
      acc += Math.min(dt, 0.1);
      while (acc >= STEP) { simulate(STEP); acc -= STEP; }
    }
    for (const r of racers.values()) { r.mesh.visible = true; if (phase === 'results' && r.podium) continue; updateKartMesh(r.mesh, r.kart, dt, sp); emitEffects(r, dt); }
    if (phase === 'results' && podium) placePodium(dt);
    updateGhost(); sky.update(dt); fx.update(dt);
    for (const t of trackGroup?.userData.water || []) { t.offset.x += dt * 0.012; t.offset.y += dt * 0.007; }
    render(dt);
  }

  return {
    frame, syncPlayers, start, backToLobby, snapshot, applySnapshot, setRemote(v) { remote = !!v; }, get remote() { return remote; },
    simulateSteps(n) { for (let i = 0; i < n; i++) simulate(STEP); }, // tests : avance sans rendu
    get phase() { return phase; }, get phaseTime() { return phaseTime; }, get raceTime() { return raceTime; },
    get racers() { return racers; },
    setViews(ids) {
      const next = ids.filter(id => racers.has(id)).slice(0, 4);
      if (next.join() === viewIds.join()) return;
      for (const id of next) if (!viewIds.includes(id)) racers.get(id).cam.snap = true;
      viewIds = next; resize();
    },
    get views() { return viewIds.map((id, i) => ({ racer: racers.get(id), rect: rects[i] })); },
    setGhost, get hasGhost() { return !!ghost; },
    awards, get coins() { return coins; },
    get endsIn() { return phase === 'race' && firstFinish ? Math.max(0, CONFIG.race.endAfterFirstSec - (raceTime - firstFinish)) : null; },
    setLaps(n) { laps = n; }, get laps() { return laps; },
    setQuality(level) { qualityLevel = level || 'auto'; applyQuality(); resize(); }, get quality() { return { level: qualityLevel, ...quality }; },
    setOptions(o) { Object.assign(opts, o); items?.setEnabled(opts.items); for (const r of racers.values()) r.kart.classMul = opts.speedMul; },
    get options() { return { ...opts }; },
    fx, loadTrack, get track() { return sp; }, get def() { return def; }, renderer, characters, get items() { return items; }, scene,
  };
}
