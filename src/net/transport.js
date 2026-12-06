// Seule porte d'entrée réseau. Aujourd'hui : PeerJS (WebRTC pair-à-pair).
// Pour passer à un relais WebSocket plus tard, ne changer QUE ce fichier.
import { CONFIG } from '../core/config.js';
import { sanitize } from './protocol.js';

const PeerCtor = () => window.Peer || (window.peerjs && window.peerjs.Peer);
const peerOptions = () => ({ debug: 1, config: { iceServers: CONFIG.net.iceServers } });

// ---------- Hôte ----------
// handlers : { onReady(code), onOpen(connId), onMessage(connId, msg), onClose(connId), onError(err) }
export function createHost(code, handlers) {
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

// ---------- Manette ----------
// handlers : { onOpen(), onMessage(msg), onClose(reason), onError(err) }
export function createPad(code, handlers) {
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
