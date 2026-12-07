// Tours, points de passage (anti-raccourci) et positions.
// La piste est coupée en 4 quarts ; un tour compte si on les passe dans l'ordre (un seul quart peut être sauté par un raccourci).
const Q = 4;

// Les karts partent derrière la ligne (dernier quart) → cp = Q-1, tour 0.
export function createLapState() { return { lap: 0, cp: Q - 1, progress: 0, finished: false, finishTime: 0, lastLapTime: 0, lapStart: 0, bestLap: 0 }; }

export function updateLap(st, k, sp, raceTime, laps) {
  const quarter = Math.min(Q - 1, Math.floor(k.trackIndex / sp.N * Q));
  let event = null;
  // un quart peut être sauté (raccourci à travers la map), pas deux
  if (!st.finished && (quarter === (st.cp + 1) % Q || quarter === (st.cp + 2) % Q)) {
    st.cp = quarter;
    if (quarter === 0) {
      if (st.lap >= 1) { const t = raceTime - st.lapStart; st.lastLapTime = t; if (!st.bestLap || t < st.bestLap) st.bestLap = t; }
      st.lap++;
      st.lapStart = raceTime;
      event = st.lap > 1 ? 'lap' : null;
      if (st.lap > laps) { st.finished = true; st.finishTime = raceTime; st.lap = laps; event = 'finish'; }
    }
  }
  let s = k.trackIndex * sp.step;
  if (st.cp === 0 && quarter === Q - 1) s -= sp.length; // recule juste derrière la ligne
  st.progress = st.finished ? 1e9 - st.finishTime : st.lap * sp.length + s;
  return event;
}

export function rank(racers) {
  const sorted = [...racers].sort((a, b) => b.lap.progress - a.lap.progress);
  sorted.forEach((r, i) => (r.position = i + 1));
  return sorted;
}
