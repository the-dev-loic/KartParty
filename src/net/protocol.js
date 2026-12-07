// Messages échangés hôte ↔ manette. Courts, versionnés, validés à la réception.
import { cleanLook } from '../ui/look.js';
export const PROTOCOL_VERSION = 2;

export const MSG = {
  JOIN: 'join',       // pad → host  { v, token, name, color }
  WELCOME: 'welcome', // host → pad  { playerId, slot, color, name, leader }
  FULL: 'full',       // host → pad  salon plein
  IN: 'in',           // pad → host  { s, g, b, d, i, a (aide au pilotage), seq }
  MENU: 'menu',       // pad → host  { action }  (ok = lancer / rejouer, pour le chef)
  PICK: 'pick',       // pad → host  { character }
  LOOK: 'look',       // pad/PC → host  { kart, wheels, photo } (v2.6, personnalisation)
  PING: 'ping',       // pad → host  { ts }
  PONG: 'pong',       // host → pad  { ts }
  RTT: 'rtt',         // pad → host  { ms }
  STATE: 'state',     // host → pad  { phase, pos, lap, item, coins, players }
  RUMBLE: 'rumble',   // host → pad  { ms }
  SNAP: 'snap',       // host → PC en ligne : instantané du monde (30 Hz) { ph, pt, rt, tr, laps, k[], it }
  ROSTER: 'roster',   // host → PC en ligne : joueurs { players[{id,name,color,character,slot}] }
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, Number(v) || 0));
const bit = v => (v ? 1 : 0);

// Renvoie un message propre ou null si invalide.
export function sanitize(msg) {
  if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return null;
  switch (msg.t) {
    case MSG.JOIN:
      return {
        t: MSG.JOIN, v: msg.v | 0,
        token: String(msg.token || '').slice(0, 64),
        name: String(msg.name || 'Joueur').trim().slice(0, 12) || 'Joueur',
        color: /^#[0-9a-f]{6}$/i.test(msg.color) ? msg.color : null,
        character: /^[a-z]{1,16}$/.test(msg.character) ? msg.character : null,
        kind: msg.kind === 'pc' ? 'pc' : 'pad',
        look: cleanLook(msg.look),
      };
    case MSG.LOOK:
      return { t: MSG.LOOK, look: cleanLook(msg.look) };
    case MSG.PICK:
      return /^[a-z]{1,16}$/.test(msg.character) ? { t: MSG.PICK, character: msg.character } : null;
    case MSG.IN:
      return { t: MSG.IN, s: clamp(msg.s, -1, 1), g: bit(msg.g), b: bit(msg.b), d: bit(msg.d), i: bit(msg.i), a: bit(msg.a), seq: msg.seq | 0 };
    case MSG.MENU:
      return ['up', 'down', 'left', 'right', 'ok', 'back'].includes(msg.action) ? { t: MSG.MENU, action: msg.action } : null;
    case MSG.PING: case MSG.PONG:
      return { t: msg.t, ts: Number(msg.ts) || 0 };
    case MSG.RTT:
      return { t: MSG.RTT, ms: clamp(msg.ms, 0, 10000) };
    default:
      return msg; // messages hôte → pad : confiance (même appli)
  }
}
