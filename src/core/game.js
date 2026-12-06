// Déroulé d'une partie : lobby → countdown → race → results → lobby.
// Possède le rendu (scène, caméra de poursuite) et la simulation à pas fixe.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { buildSpline } from '../track/spline.js';
import { buildTrack } from '../track/builder.js';
import { createKart, stepKart, makeKartMesh, updateKartMesh } from '../race/kart.js';
import { createLapState, updateLap, rank } from '../race/ranking.js';

const STEP = 1 / 60;

export async function createGame(canvas, { onPhase, onEvent } = {}) {
  const def = await (await fetch('data/tracks/prairie.json')).json();
  const sp = buildSpline(def);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(def.theme.sky);
  scene.fog = new THREE.Fog(def.theme.sky, 90, 260);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9ad08a, 1.4));
  const sun = new THREE.DirectionalLight(0xffffff, 1.5); sun.position.set(30, 60, 20); scene.add(sun);
  scene.add(buildTrack(sp, def));

  const camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, 1, 0.1, 400);
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();

  const racers = new Map(); // id -> { player, kart, mesh, lap, position }
  let phase = 'lobby', phaseTime = 0, raceTime = 0, firstFinish = 0, acc = 0, focusId = null;

  function setPhase(p) { phase = p; phaseTime = 0; onPhase?.(p); }

  function gridPosition(slot) {
    // derrière la ligne, 2 par rangée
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
    updateKartMesh(r.mesh, r.kart, 0);
  }

  // Synchronise les karts avec la liste des joueurs (arrivées / départs).
  function syncPlayers(players) {
    const ids = new Set(players.map(p => p.id));
    for (const [id, r] of racers) if (!ids.has(id)) { scene.remove(r.mesh); racers.delete(id); }
    for (const p of players) {
      let r = racers.get(p.id);
      if (!r) { r = { player: p, mesh: makeKartMesh(p.color) }; scene.add(r.mesh); racers.set(p.id, r); placeOnGrid(r); }
      r.player = p;
    }
    if (!focusId || !racers.has(focusId)) focusId = players[0]?.id || null;
  }

  function start() {
    if (phase !== 'lobby' && phase !== 'results') return;
    for (const r of racers.values()) placeOnGrid(r);
    raceTime = 0; firstFinish = 0;
    setPhase('countdown');
  }

  function backToLobby() { for (const r of racers.values()) placeOnGrid(r); setPhase('lobby'); }

  function simulate(dt) {
    phaseTime += dt;
    if (phase === 'countdown' && phaseTime >= CONFIG.race.countdown) setPhase('race');
    const racing = phase === 'race';
    if (racing) raceTime += dt;
    for (const r of racers.values()) {
      const frozen = phase === 'countdown' || r.lap.finished && phase !== 'lobby';
      const input = r.lap.finished ? { s: 0, g: 0, b: 1, d: 0 } : r.player.input;
      stepKart(r.kart, input, dt, sp, frozen && !r.lap.finished);
      if (r.kart.hitWall && Math.abs(r.kart.speed) > 8) onEvent?.('wall', r);
      if (racing) {
        const ev = updateLap(r.lap, r.kart, sp, raceTime, CONFIG.race.laps);
        if (ev) onEvent?.(ev, r);
        if (ev === 'finish' && !firstFinish) firstFinish = raceTime;
      }
    }
    if (racing) {
      rank([...racers.values()]);
      const all = [...racers.values()];
      if (all.length && (all.every(r => r.lap.finished) || (firstFinish && raceTime - firstFinish > CONFIG.race.endAfterFirstSec))) setPhase('results');
    }
  }

  function updateCamera(dt, snap) {
    const r = racers.get(focusId);
    const C = CONFIG.camera;
    if (!r) { camera.position.set(sp.pts[0][0] + 30, 40, sp.pts[0][1] + 30); camera.lookAt(sp.pts[0][0], 0, sp.pts[0][1]); return; }
    const k = r.kart, fx = -Math.sin(k.heading), fz = -Math.cos(k.heading);
    const target = new THREE.Vector3(k.x - fx * C.distance, C.height, k.z - fz * C.distance);
    const look = new THREE.Vector3(k.x + fx * C.lookAhead, 1.2, k.z + fz * C.lookAhead);
    const a = snap ? 1 : 1 - Math.exp(-C.smooth * dt);
    camPos.lerp(target, a); camLook.lerp(look, a);
    camera.position.copy(camPos); camera.lookAt(camLook);
    camera.fov = C.fov + Math.max(0, k.speed) / CONFIG.kart.maxSpeed * 10 + (k.boost > 0 ? 6 : 0);
    camera.updateProjectionMatrix();
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize); resize();

  let lastFocus = null;
  function frame(dt) {
    acc += Math.min(dt, 0.1);
    while (acc >= STEP) { simulate(STEP); acc -= STEP; }
    for (const r of racers.values()) updateKartMesh(r.mesh, r.kart, dt);
    updateCamera(dt, lastFocus !== focusId); lastFocus = focusId;
    renderer.render(scene, camera);
  }

  return {
    frame, syncPlayers, start, backToLobby,
    simulateSteps(n) { for (let i = 0; i < n; i++) simulate(STEP); }, // tests : avance sans rendu
    get phase() { return phase; }, get phaseTime() { return phaseTime; }, get raceTime() { return raceTime; },
    get racers() { return racers; }, get focus() { return racers.get(focusId); },
    setFocus(id) { if (racers.has(id)) focusId = id; },
    track: sp, def, renderer,
  };
}
