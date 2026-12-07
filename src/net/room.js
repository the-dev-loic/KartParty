// Salon : code, joueurs, places (slots), reconnexion par jeton, chef de salon.
import { CONFIG } from '../core/config.js';

export function makeRoomCode(rng = Math.random) {
  const L = CONFIG.net.codeLetters;
  let s = '';
  for (let i = 0; i < CONFIG.net.codeLength; i++) s += L[Math.floor(rng() * L.length)];
  return s;
}

export class Room {
  constructor() {
    this.players = []; // { id, token, slot, name, color, connId, connected, lastSeen, rtt, input }
    this.byConn = new Map();
  }

  // Un téléphone dit bonjour. Renvoie { player, reconnected } ou null si plein.
  join(connId, { token, name, color, character, kind, look }) {
    let p = token && this.players.find(x => x.token === token);
    const reconnected = !!p;
    if (!p) {
      if (this.players.length >= CONFIG.room.maxPlayers) return null;
      const slot = this.freeSlot();
      p = {
        id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()),
        token: token || String(Math.random()).slice(2),
        slot, name, color: this.pickColor(color, slot), character: character || null,
        input: { s: 0, g: 0, b: 0, d: 0, i: 0, seq: 0 }, rtt: null,
      };
      this.players.push(p);
      this.players.sort((a, b) => a.slot - b.slot);
    } else {
      if (p.connId) this.byConn.delete(p.connId); // ancienne connexion morte
      p.name = name || p.name;
      if (character) p.character = character;
    }
    p.kind = kind || 'pad';
    if (look) p.look = look;
    p.connId = connId;
    p.connected = true;
    p.lastSeen = performance.now();
    this.byConn.set(connId, p);
    return { player: p, reconnected };
  }

  freeSlot() { let s = 0; while (this.players.some(p => p.slot === s)) s++; return s; }

  pickColor(wanted, slot) {
    const used = new Set(this.players.map(p => p.color));
    if (wanted && !used.has(wanted)) return wanted;
    return CONFIG.colors.find(c => !used.has(c)) || CONFIG.colors[slot % CONFIG.colors.length];
  }

  get(connId) { return this.byConn.get(connId); }

  // Déconnexion : on GARDE la place (reconnexion possible avec le même jeton).
  disconnect(connId) {
    const p = this.byConn.get(connId);
    if (!p) return null;
    this.byConn.delete(connId);
    p.connected = false;
    p.connId = null;
    p.input = { s: 0, g: 0, b: 0, d: 0, i: 0, seq: p.input.seq };
    return p;
  }

  remove(id) { this.players = this.players.filter(p => p.id !== id); }

  // Chef de salon = joueur connecté avec la plus petite place.
  get leader() { return this.players.find(p => p.connected) || null; }
}
