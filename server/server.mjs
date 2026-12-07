// Kart Party — serveur local (aucune dépendance, Node 18+).
//   start.bat (Windows) · sh start.sh (Mac/Linux) · ou node server/server.mjs → http://localhost:8080
//   PORT=9000 node server/server.mjs  → autre port
// Il sert le jeu (dossier parent) et relaie les messages en WebSocket entre l'écran hôte et les joueurs.
// Les autres PC de ton réseau ouvrent http://<ip-affichée>:8080/play.html ; pour Internet, voir server/LISEZMOI.md.
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { join, normalize, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exec } from 'node:child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let PORT = Number(process.env.PORT) || 8080;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' };

// ---------- Fichiers ----------
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.endsWith('/kp-server.js')) { // présent seulement ici : les pages passent en mode WebSocket
    res.writeHead(200, { 'content-type': TYPES['.js'], 'cache-control': 'no-store' });
    const ips = lanIps(); // adresses de ce PC sur le réseau : l'écran les affiche (QR + lien) au lieu de « localhost »
    return res.end(`window.KP_WS = true; window.KP_LAN = ${JSON.stringify(ips.map(ip => `http://${ip}:${PORT}/`))};`);
  }
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
  if (path === '' || path.endsWith('/')) path += 'index.html';
  const file = join(ROOT, path);
  if (!file.startsWith(ROOT) || /(^|[/\\])(\.git|node_modules|server)([/\\]|$)/.test(path)) { res.writeHead(404); return res.end(); }
  try {
    if (!(await stat(file)).isFile()) throw 0;
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(await readFile(file));
  } catch { res.writeHead(404); res.end('introuvable'); }
});

// ---------- WebSocket minimal (RFC 6455, messages texte) ----------
function accept(req, socket) {
  const key = req.headers['sec-websocket-key'];
  const hash = createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${hash}\r\n\r\n`);
  socket.setNoDelay(true);
  const ws = { socket, onmessage: null, onclose: null, open: true };
  let buf = Buffer.alloc(0), frag = [];
  ws.send = text => {
    if (!ws.open) return;
    const data = Buffer.from(text), n = data.length;
    const head = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255]) : Buffer.concat([Buffer.from([0x81, 127]), (() => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b; })()]);
    socket.write(Buffer.concat([head, data]));
  };
  ws.close = () => { if (!ws.open) return; ws.open = false; try { socket.end(Buffer.from([0x88, 0])); } catch {} ws.onclose?.(); };
  socket.on('data', chunk => {
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      if (buf.length < 2) return;
      const fin = buf[0] & 0x80, op = buf[0] & 0x0f, masked = buf[1] & 0x80;
      let len = buf[1] & 0x7f, off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
      if (len > 1 << 20) return ws.close(); // 1 Mo max
      const need = off + (masked ? 4 : 0) + len;
      if (buf.length < need) return;
      let data = buf.subarray(off + (masked ? 4 : 0), need);
      if (masked) { const m = buf.subarray(off, off + 4); data = Buffer.from(data.map((b, i) => b ^ m[i & 3])); }
      buf = buf.subarray(need);
      if (op === 8) return ws.close();
      if (op === 9) { socket.write(Buffer.concat([Buffer.from([0x8a, data.length]), data])); continue; }
      if (op === 1 || op === 0) { frag.push(data); if (fin) { const text = Buffer.concat(frag).toString(); frag = []; ws.onmessage?.(text); } }
    }
  });
  socket.on('close', () => { if (ws.open) { ws.open = false; ws.onclose?.(); } });
  socket.on('error', () => {});
  return ws;
}

// ---------- Salons : 1 hôte + des joueurs, le serveur ne fait que relayer ----------
const rooms = new Map(); // code -> { host, clients: Map(id -> ws) }
let nextId = 1;
server.on('upgrade', (req, socket) => {
  const url = new URL(req.url, 'http://x');
  if (!url.pathname.endsWith('/ws')) return socket.destroy();
  const code = String(url.searchParams.get('code') || '').toUpperCase().slice(0, 8), role = url.searchParams.get('role');
  const ws = accept(req, socket);
  const json = (w, f) => w.send(JSON.stringify(f));
  if (role === 'host') {
    const old = rooms.get(code);
    if (old?.host?.open) { json(ws, { sys: 'taken' }); return ws.close(); }
    const room = old || { clients: new Map() };
    room.host = ws; rooms.set(code, room);
    json(ws, { sys: 'ready' });
    for (const id of room.clients.keys()) json(ws, { sys: 'open', id }); // l'écran a rechargé : les joueurs restés connectés reviennent
    log(`salon ${code} ouvert`);
    ws.onmessage = text => {
      let f; try { f = JSON.parse(text); } catch { return; }
      if (f.sys === 'kick') { room.clients.get(f.id)?.close(); return; }
      const out = JSON.stringify({ m: f.m });
      if (f.to === '*') for (const c of room.clients.values()) c.send(out);
      else room.clients.get(f.to)?.send(out);
    };
    ws.onclose = () => {
      if (room.host !== ws) return;
      room.host = null; log(`salon ${code} : écran parti`);
      setTimeout(() => { if (!room.host) { for (const c of room.clients.values()) c.close(); rooms.delete(code); } }, 30000); // 30 s pour revenir
    };
  } else {
    const room = rooms.get(code);
    if (!room?.host?.open) { json(ws, { sys: 'nohost' }); return ws.close(); }
    const id = 'c' + nextId++;
    room.clients.set(id, ws);
    json(ws, { sys: 'open' });
    json(room.host, { sys: 'open', id });
    ws.onmessage = text => { let m; try { m = JSON.parse(text); } catch { return; } if (room.host?.open) json(room.host, { from: id, m }); };
    ws.onclose = () => { room.clients.delete(id); if (room.host?.open) json(room.host, { sys: 'close', id }); };
  }
});

function lanIps() {
  const all = Object.entries(networkInterfaces()).flatMap(([name, list]) => (list || []).filter(a => a.family === 'IPv4' && !a.internal).map(a => ({ name, ip: a.address })));
  // les vraies cartes réseau d'abord (Wi-Fi / Ethernet en 192.168.x.x ou 10.x), les cartes virtuelles (VirtualBox, WSL, VPN…) à la fin
  const virt = n => /virtual|vbox|vmware|wsl|hyper-v|vethernet|docker|tailscale|zerotier|loopback/i.test(n);
  const score = a => (virt(a.name) ? 10 : 0) + (a.ip.startsWith('192.168.') ? 0 : a.ip.startsWith('10.') ? 1 : 2);
  return all.sort((a, b) => score(a) - score(b)).map(a => a.ip);
}
const log = s => console.log(new Date().toLocaleTimeString('fr-CH'), s);
// Port déjà pris (jeu déjà lancé, autre logiciel) : on essaie les suivants.
let tries = 0;
server.on('error', err => {
  if (err.code === 'EADDRINUSE' && tries++ < 10) { console.log(`  Port ${PORT} déjà utilisé, essai du ${PORT + 1}…`); PORT++; return setTimeout(() => server.listen(PORT), 100); }
  console.error(`\n[ERREUR] Le serveur n'a pas pu démarrer : ${err.message}\n`); process.exit(1);
});
server.listen(PORT, () => {
  const ips = lanIps();
  console.log(`\n🏁 Kart Party est lancé !  (laisse cette fenêtre ouverte, Ctrl+C ou fermer = arrêter)\n`);
  console.log(`  Écran hôte (ce PC)  : http://localhost:${PORT}/`);
  for (const ip of ips) console.log(`  Pour tes amis       : http://${ip}:${PORT}/play.html   (téléphones : http://${ip}:${PORT}/pad.html)`);
  if (!ips.length) console.log('  (aucun réseau détecté : seuls les joueurs sur ce PC peuvent jouer)');
  console.log(`\n  Tes amis ne se connectent pas ? Clic droit sur ouvrir-pare-feu.bat → « Exécuter en tant qu'administrateur ».`);
  console.log(`  Jouer par Internet : voir server/LISEZMOI.md (tunnel gratuit).\n`);
  if (process.env.KP_OPEN) { // ouvre le navigateur seulement maintenant que le serveur répond
    const url = `http://localhost:${PORT}/`;
    exec(process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`, () => {});
  }
});
