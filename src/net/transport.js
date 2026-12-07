// Seule porte d'entrée réseau. Deux moteurs, même interface :
//  • PeerJS (WebRTC pair-à-pair, serveur public 0.peerjs.com) — version GitHub Pages ;
//  • WebSocket vers le serveur local `server/server.mjs` — quand la page est servie par lui
//    (il fournit /kp-server.js qui pose window.KP_WS = true). Passe les pare-feu, aucun pair-à-pair.
import { CONFIG } from '../core/config.js';
import { sanitize } from './protocol.js';

const PeerCtor = () => window.Peer || (window.peerjs && window.peerjs.Peer);
const peerOptions = () => ({ debug: 1, config: { iceServers: CONFIG.net.iceServers } });
export const usesServer = () => !!window.KP_WS;
const wsUrl = q => { const u = new URL('ws', location.href); u.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'; u.search = q; return u.toString(); };

// ---------- Hôte ----------
// handlers : { onReady(code), onOpen(connId), onMessage(connId, msg), onClose(connId), onError(err) }
export function createHost(code, handlers) {
  return usesServer() ? wsHost(code, handlers) : peerHost(code, handlers);
}
function peerHost(code, handlers) {
  const Peer = PeerCtor();
  const peer = new Peer(CONFIG.net.peerPrefix + code, peerOptions());
  const conns = new Map();
  peer.on('open', () => handlers.onReady?.(code));
  peer.on('connection', conn => {
    conn.on('open', () => { conns.set(conn.connectionId, conn); handlers.onOpen?.(conn.connectionId); });
    conn.on('data', raw => { const m = sanitize(raw); if (m) handlers.onMessage?.(conn.connectionId, m); });
    const closed = () => { if (conns.delete(conn.connectionId)) handlers.onClose?.(conn.connectionId); };
    conn.on('close', closed);
    conn.on('error', closed);
  });
  peer.on('disconnected', () => { try { peer.reconnect(); } catch {} }); // perte du serveur de signalisation : les manettes déjà connectées continuent
  peer.on('error', err => handlers.onError?.(err));
  return {
    send(connId, msg) { const c = conns.get(connId); if (c && c.open) c.send(msg); },
    broadcast(msg) { for (const c of conns.values()) if (c.open) c.send(msg); },
    kick(connId) { conns.get(connId)?.close(); },
    destroy() { peer.destroy(); },
  };
}
function wsHost(code, handlers) {
  let ws = null, dead = false;
  const conns = new Set();
  function open() {
    ws = new WebSocket(wsUrl(`?role=host&code=${code}`));
    ws.onmessage = e => {
      const f = JSON.parse(e.data);
      if (f.sys === 'ready') handlers.onReady?.(code);
      else if (f.sys === 'taken') handlers.onError?.({ type: 'unavailable-id' });
      else if (f.sys === 'open') { conns.add(f.id); handlers.onOpen?.(f.id); }
      else if (f.sys === 'close') { if (conns.delete(f.id)) handlers.onClose?.(f.id); }
      else if (f.from != null) { const m = sanitize(f.m); if (m) handlers.onMessage?.(f.from, m); }
    };
    ws.onclose = () => {
      for (const id of conns) handlers.onClose?.(id);
      conns.clear();
      if (!dead) { handlers.onError?.({ type: 'network' }); setTimeout(open, 1500); }
    };
  }
  open();
  const out = f => { if (ws.readyState === 1) ws.send(JSON.stringify(f)); };
  return {
    send(connId, msg) { out({ to: connId, m: msg }); },
    broadcast(msg) { out({ to: '*', m: msg }); },
    kick(connId) { out({ sys: 'kick', id: connId }); },
    destroy() { dead = true; ws.close(); },
  };
}

// ---------- Manette / PC en ligne ----------
// handlers : { onOpen(), onMessage(msg), onClose(reason), onError(err) }
export function createPad(code, handlers) {
  return usesServer() ? wsPad(code, handlers) : peerPad(code, handlers);
}
function peerPad(code, handlers) {
  const Peer = PeerCtor();
  let peer = null, conn = null, closedByUs = false;
  function connect() {
    cleanup();
    closedByUs = false;
    peer = new Peer(peerOptions());
    peer.on('open', () => {
      conn = peer.connect(CONFIG.net.peerPrefix + code, { serialization: 'json', reliable: true });
      conn.on('open', () => handlers.onOpen?.());
      conn.on('data', raw => { const m = sanitize(raw); if (m) handlers.onMessage?.(m); });
      conn.on('close', () => { if (!closedByUs) handlers.onClose?.('closed'); });
      conn.on('error', () => { if (!closedByUs) handlers.onClose?.('error'); });
    });
    peer.on('error', err => handlers.onError?.(err));
  }
  function cleanup() {
    closedByUs = true;
    try { conn?.close(); } catch {}
    try { peer?.destroy(); } catch {}
    conn = null; peer = null;
  }
  connect();
  return {
    send(msg) { if (conn && conn.open) conn.send(msg); },
    isOpen() { return !!(conn && conn.open); },
    reconnect: connect,
    destroy: cleanup,
  };
}
function wsPad(code, handlers) {
  let ws = null, ready = false, closedByUs = false;
  function connect() {
    cleanup(); closedByUs = false;
    ws = new WebSocket(wsUrl(`?role=client&code=${code}`));
    ws.onmessage = e => {
      const f = JSON.parse(e.data);
      if (f.sys === 'open') { ready = true; handlers.onOpen?.(); }
      else if (f.sys === 'nohost') handlers.onError?.({ type: 'peer-unavailable' });
      else if (f.m) { const m = sanitize(f.m); if (m) handlers.onMessage?.(m); }
    };
    ws.onclose = () => { const was = ready; ready = false; if (!closedByUs && was) handlers.onClose?.('closed'); };
  }
  function cleanup() { closedByUs = true; ready = false; try { ws?.close(); } catch {} ws = null; }
  connect();
  return {
    send(msg) { if (ready && ws?.readyState === 1) ws.send(JSON.stringify(msg)); },
    isOpen() { return ready; },
    reconnect: connect,
    destroy: cleanup,
  };
}
