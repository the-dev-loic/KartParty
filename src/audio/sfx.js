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

// ---------- Musique : petite boucle joyeuse, une ambiance par circuit ----------
const SONGS = {
  prairie: { bpm: 132, scale: [0, 2, 4, 7, 9], root: 60, lead: 'square', prog: [0, 5, 3, 4] },
  plage:   { bpm: 118, scale: [0, 2, 4, 7, 9], root: 62, lead: 'triangle', prog: [0, 3, 4, 3] },
  chateau: { bpm: 140, scale: [0, 3, 5, 7, 10], root: 64, lead: 'square', prog: [0, 4, 5, 3] },
  ville:   { bpm: 126, scale: [0, 2, 3, 7, 8], root: 57, lead: 'sawtooth', prog: [0, 3, 4, 2] },
  lobby:   { bpm: 100, scale: [0, 2, 4, 7, 9], root: 65, lead: 'triangle', prog: [0, 4, 3, 4] },
};
let music = null;
const midi = n => 440 * Math.pow(2, (n - 69) / 12);
export function playMusic(name) {
  if (!ctx) return;
  if (music?.name === name) return;
  stopMusic();
  const S = SONGS[name] || SONGS.prairie, beat = 60 / S.bpm / 2; // croches
  let step = 0, next = ctx.currentTime + 0.1, seed = name.length * 7;
  const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  const melody = Array.from({ length: 32 }, (_, i) => (i % 8 === 7 ? null : S.scale[Math.floor(rnd() * S.scale.length)] + (rnd() < 0.25 ? 12 : 0)));
  const timer = setInterval(() => {
    while (next < ctx.currentTime + 0.25) {
      const bar = Math.floor(step / 8) % S.prog.length, chordRoot = S.root - 12 + S.prog[bar] * (S.prog[bar] > 5 ? 1 : 2) % 12;
      if (step % 2 === 0) tone({ f: midi(chordRoot - 12 + (step % 4 === 0 ? 0 : 7)), type: 'triangle', t: beat * 1.6, v: 0.22, delay: next - ctx.currentTime, out: musicGain });
      const n = melody[step % 32];
      if (n !== null && step % 1 === 0 && (step % 3 !== 2)) tone({ f: midi(S.root + n), type: S.lead, t: beat * 0.9, v: 0.07, delay: next - ctx.currentTime, out: musicGain });
      if (step % 4 === 2) noise({ t: 0.05, v: 0.06, f: 6000, delay: next - ctx.currentTime });
      next += beat; step++;
    }
  }, 60);
  music = { name, timer };
}
export function stopMusic() { if (music) { clearInterval(music.timer); music = null; } }
