// Sons et musique synthétisés avec WebAudio (aucun fichier à charger).
// Le navigateur exige un geste de l'utilisateur avant de jouer : unlock() au premier clic / touche.
let ctx = null, master = null, sfxGain = null, musicGain = null, engine = null;
let vol = { master: 0.8, music: 0.45, sfx: 0.8 };

export function unlock() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.connect(ctx.destination);
  sfxGain = ctx.createGain(); sfxGain.connect(master);
  musicGain = ctx.createGain(); musicGain.connect(master);
  applyVolumes();
}
export function setVolumes(v) { vol = { ...vol, ...v }; applyVolumes(); }
export const volumes = () => ({ ...vol });
function applyVolumes() { if (!ctx) return; master.gain.value = vol.master; sfxGain.gain.value = vol.sfx; musicGain.gain.value = vol.music * 0.5; }

// ---------- Petites briques ----------
function tone({ f = 440, f2 = null, type = 'square', t = 0.12, v = 0.25, delay = 0, out = sfxGain }) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t0);
  if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t0 + t);
  g.gain.setValueAtTime(v, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + t);
  o.connect(g); g.connect(out); o.start(t0); o.stop(t0 + t + 0.02);
}
function noise({ t = 0.2, v = 0.3, f = 1200, delay = 0 }) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay, len = Math.ceil(ctx.sampleRate * t), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = ctx.createBufferSource(), flt = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = buf; flt.type = 'lowpass'; flt.frequency.value = f; g.gain.value = v;
  s.connect(flt); flt.connect(g); g.connect(sfxGain); s.start(t0);
}

// ---------- Effets du jeu ----------
export const sfx = {
  count: () => tone({ f: 523, t: 0.18, v: 0.3 }),
  go: () => { tone({ f: 1047, t: 0.45, v: 0.32 }); tone({ f: 1319, t: 0.45, v: 0.2, delay: 0.02 }); },
  box: () => { for (let i = 0; i < 4; i++) tone({ f: 600 + i * 180, t: 0.06, v: 0.15, delay: i * 0.05, type: 'triangle' }); },
  got: () => tone({ f: 880, f2: 1320, t: 0.15, v: 0.2, type: 'triangle' }),
  use: () => tone({ f: 440, f2: 220, t: 0.15, v: 0.2, type: 'sawtooth' }),
  boost: () => { tone({ f: 200, f2: 900, t: 0.4, v: 0.18, type: 'sawtooth' }); noise({ t: 0.4, v: 0.12, f: 3000 }); },
  hit: () => { noise({ t: 0.35, v: 0.35, f: 900 }); tone({ f: 600, f2: 120, t: 0.5, v: 0.22, type: 'square' }); },
  bump: () => noise({ t: 0.12, v: 0.25, f: 500 }),
  wall: () => noise({ t: 0.1, v: 0.2, f: 400 }),
  shield: () => tone({ f: 1200, f2: 600, t: 0.25, v: 0.18, type: 'sine' }),
  star: () => { for (let i = 0; i < 8; i++) tone({ f: [784, 988, 1175, 1568][i % 4], t: 0.08, v: 0.13, delay: i * 0.07, type: 'square' }); },
  shock: () => { noise({ t: 0.5, v: 0.3, f: 4000 }); tone({ f: 1500, f2: 80, t: 0.6, v: 0.2, type: 'sawtooth' }); },
  coin: () => { tone({ f: 988, t: 0.07, v: 0.18 }); tone({ f: 1319, t: 0.2, v: 0.18, delay: 0.07 }); },
  lap: () => [659, 784, 1047].forEach((f, i) => tone({ f, t: 0.14, v: 0.22, delay: i * 0.1, type: 'triangle' })),
  finish: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone({ f, t: i === 5 ? 0.6 : 0.16, v: 0.25, delay: i * 0.13, type: 'square' })),
  click: () => tone({ f: 700, t: 0.05, v: 0.12, type: 'triangle' }),
  // v2.7
  pickup: () => { tone({ f: 1319, t: 0.05, v: 0.12, type: 'square' }); tone({ f: 1976, t: 0.12, v: 0.12, delay: 0.05, type: 'square' }); },
  up: () => [784, 1047].forEach((f, i) => tone({ f, t: 0.1, v: 0.16, delay: i * 0.06, type: 'triangle' })),
  down: () => tone({ f: 330, f2: 220, t: 0.18, v: 0.12, type: 'triangle' }),
  turbo: lvl => { tone({ f: 260 + lvl * 90, f2: 900 + lvl * 300, t: 0.3 + lvl * 0.08, v: 0.16, type: 'sawtooth' }); noise({ t: 0.3, v: 0.1, f: 2500 + lvl * 800 }); if (lvl >= 3) [1047, 1319, 1568].forEach((f, i) => tone({ f, t: 0.09, v: 0.12, delay: 0.05 + i * 0.05, type: 'square' })); },
  finalLap: () => [523, 523, 523, 698, 880, 1047].forEach((f, i) => tone({ f, t: i === 5 ? 0.5 : 0.1, v: 0.24, delay: [0, 0.12, 0.24, 0.36, 0.5, 0.64][i], type: 'square' })),
  award: () => [1047, 1319, 1568, 2093].forEach((f, i) => tone({ f, t: 0.12, v: 0.12, delay: i * 0.07, type: 'triangle' })),
  levelUp: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone({ f, t: i === 4 ? 0.5 : 0.12, v: 0.2, delay: i * 0.09, type: 'square' })),
  tick: () => tone({ f: 1760, t: 0.04, v: 0.1, type: 'square' }),
  join: () => [523, 784].forEach((f, i) => tone({ f, t: 0.12, v: 0.2, delay: i * 0.08, type: 'triangle' })),
};

// ---------- Moteur : un ronronnement qui suit la vitesse (moyenne des joueurs humains) ----------
export function setEngine(speedFrac, on) {
  if (!ctx) return;
  if (!engine) {
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), flt = ctx.createBiquadFilter();
    o.type = 'sawtooth'; o2.type = 'square'; flt.type = 'lowpass'; flt.frequency.value = 700; g.gain.value = 0;
    o.connect(flt); o2.connect(flt); flt.connect(g); g.connect(sfxGain); o.start(); o2.start();
    engine = { o, o2, g };
  }
  const t = ctx.currentTime, f = 55 + speedFrac * 110;
  engine.o.frequency.setTargetAtTime(f, t, 0.08); engine.o2.frequency.setTargetAtTime(f * 1.5, t, 0.08);
  engine.g.gain.setTargetAtTime(on ? 0.05 + speedFrac * 0.05 : 0, t, 0.15);
}

// ---------- Musique : petites chansons joyeuses (batterie, basse, accords, mélodie), une par circuit ----------
// Les mélodies sont des degrés de la gamme majeure (0 = do) ; null = silence. 16 croches par mesure, 4 mesures.
const SONGS = {
  prairie: { bpm: 140, root: 60, lead: 'square', prog: [0, 4, 5, 3],
    mel: [0,null,2,4, 4,null,2,0, 1,null,1,2, 4,null,null,null, 4,null,5,6, 7,null,6,4, 5,null,4,2, 1,null,null,null,
          0,null,2,4, 4,null,2,0, 1,null,1,2, 4,null,4,5, 7,null,6,5, 4,null,2,1, 2,null,1,0, 0,null,null,null] },
  plage:   { bpm: 120, root: 62, lead: 'triangle', prog: [0, 3, 4, 3],
    mel: [4,null,4,5, 4,null,2,null, 0,null,2,4, 5,null,null,null, 5,null,5,6, 5,null,4,null, 2,null,4,5, 4,null,null,null,
          7,null,6,5, 4,null,5,null, 4,null,2,0, 1,null,null,null, 2,null,4,5, 4,null,2,null, 1,null,0,1, 0,null,null,null] },
  chateau: { bpm: 150, root: 64, lead: 'square', prog: [0, 5, 3, 4],
    mel: [7,6,7,null, 4,null,2,null, 5,4,5,null, 2,null,0,null, 3,null,4,5, 6,null,5,4, 4,null,5,null, 7,null,null,null,
          7,6,7,null, 9,null,7,null, 8,7,8,null, 5,null,3,null, 4,null,5,6, 7,null,6,5, 4,null,2,null, 0,null,null,null] },
  lobby:   { bpm: 104, root: 65, lead: 'triangle', prog: [0, 4, 3, 4],
    mel: [0,null,null,4, null,null,2,null, 3,null,null,2, 1,null,null,null, 0,null,null,4, null,null,5,null, 4,null,2,null, 0,null,null,null,
          0,null,null,4, null,null,2,null, 3,null,null,5, 4,null,null,null, 2,null,1,null, 0,null,1,null, 2,null,1,null, 0,null,null,null] },
};
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const deg = (root, d) => root + MAJOR[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7);
let music = null;
const midi = n => 440 * Math.pow(2, (n - 69) / 12);
function kick(t) { if (!ctx) return; const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18); o.connect(g); g.connect(musicGain); o.start(t); o.stop(t + 0.2); }
// fast = dernier tour : un peu plus vite et un ton plus haut (ça monte la pression)
export function playMusic(name, { fast = false } = {}) {
  if (!ctx) return;
  if (music?.name === name && music.fast === fast) return;
  stopMusic();
  const S0 = SONGS[name] || SONGS.prairie, S = fast ? { ...S0, bpm: S0.bpm * 1.18, root: S0.root + 2 } : S0, step16 = 60 / S.bpm / 4;
  let step = 0, next = ctx.currentTime + 0.1;
  const timer = setInterval(() => {
    while (next < ctx.currentTime + 0.25) {
      const d = next - ctx.currentTime, bar = Math.floor(step / 16) % 4, chord = S.prog[bar], s16 = step % 16;
      // batterie : grosse caisse sur les temps, caisse claire sur 2 et 4, charleston sur les croches
      if (s16 % 4 === 0) kick(next);
      if (s16 === 4 || s16 === 12) noise({ t: 0.12, v: 0.14, f: 2500, delay: d });
      if (s16 % 2 === 0) noise({ t: 0.03, v: 0.04, f: 8000, delay: d });
      // basse : fondamentale / quinte en croches
      if (s16 % 2 === 0) tone({ f: midi(deg(S.root - 24, chord + (s16 % 8 === 6 ? 4 : 0))), type: 'triangle', t: step16 * 1.8, v: 0.28, delay: d, out: musicGain });
      // accords en petites notes piquées
      if (s16 % 4 === 2) for (const k of [0, 2, 4]) tone({ f: midi(deg(S.root - 12, chord + k)), type: 'square', t: step16 * 0.9, v: 0.025, delay: d, out: musicGain });
      // mélodie
      const n = S.mel[step % S.mel.length];
      if (n !== null && n !== undefined) tone({ f: midi(deg(S.root, n)), type: S.lead, t: step16 * 1.7, v: 0.075, delay: d, out: musicGain });
      next += step16; step++;
    }
  }, 50);
  music = { name, timer, fast };
}
export function stopMusic() { if (music) { clearInterval(music.timer); music = null; } }
