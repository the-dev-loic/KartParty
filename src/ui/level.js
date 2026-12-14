// v2.7 — Niveaux de pilote : l'expérience (XP) gagnée à chaque course fait monter de niveau.
// Il faut levelStep × N points pour passer du niveau N au niveau N+1 (60, 120, 180…) : on monte vite au début.
import { CONFIG } from '../core/config.js';

const TITLES = [[1, 'Débutant'], [3, 'Apprenti'], [5, 'Pilote'], [8, 'As du volant'], [12, 'Champion'], [17, 'Légende']];
export function levelOf(xp = 0) {
  const S = CONFIG.thrill.xp.levelStep;
  let level = 1, rest = Math.max(0, xp | 0);
  while (rest >= S * level) { rest -= S * level; level++; }
  const title = TITLES.filter(([l]) => level >= l).pop()[1];
  return { level, into: rest, need: S * level, frac: rest / (S * level), title };
}

// XP d'une course : arrivée, place, trophées, dépassements, pièces.
export function raceXp({ position, finished, awards = 0, overtakes = 0, coins = 0 }) {
  const X = CONFIG.thrill.xp;
  return (finished ? X.finish : 10) + (X.place[position - 1] || 0) + awards * X.award + Math.min(30, overtakes * X.overtake) + Math.min(20, coins * X.coin);
}
