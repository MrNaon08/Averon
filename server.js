// Sezan Studio Games: sayfayı sunar ve online odalar için WebSocket aktarıcısı çalıştırır.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 10000;
const page = () => fs.readFileSync(path.join(__dirname, 'index.html'));

const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/' || url === '/index.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    return res.end(page());
  }
  if (url === '/health') { res.writeHead(200); return res.end('ok'); }
  if (url === '/vendor/three.module.min.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=604800' });
    return fs.createReadStream(path.join(__dirname, 'vendor', 'three.module.min.js')).pipe(res);
  }
  res.writeHead(404); res.end('Bulunamadı');
});

const rooms = new Map(); // oda adı -> Map(peerId -> {ws, pr})
let nextId = 1;
const MAX_MSG = 16 * 1024, MAX_PEERS = 8;

function send(ws, obj) { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); }

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: MAX_MSG });
wss.on('connection', ws => {
  let room = null, id = null;
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('message', (raw, isBinary) => {
    if (isBinary) {
      // sesli konuşma: ses paketini odadaki diğer kişilere gönderen kimliğiyle ilet
      if (!room || raw.length > 4096) return;
      const r = rooms.get(room); if (!r) return;
      const idb = Buffer.from(id), out = Buffer.concat([Buffer.from([idb.length]), idb, raw]);
      for (const [k, v] of r) if (k !== id && v.ws.readyState === 1) v.ws.send(out, { binary: true });
      return;
    }
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'join' && !room && typeof m.room === 'string' && /^[a-z0-9-]{1,40}$/.test(m.room)) {
      if (!rooms.has(m.room)) rooms.set(m.room, new Map());
      const r = rooms.get(m.room);
      if (r.size >= MAX_PEERS) { ws.close(4001, 'full'); return; }
      room = m.room; id = 'p' + (nextId++).toString(36);
      const peers = {}; for (const [k, v] of r) peers[k] = v.pr;
      r.set(id, { ws, pr: {} });
      send(ws, { t: 'hi', me: id, peers });
    } else if (m.t === 'p' && room && m.patch && typeof m.patch === 'object') {
      const r = rooms.get(room), me = r && r.get(id); if (!me) return;
      me.pr = Object.assign({}, me.pr, m.patch);
      for (const [k, v] of r) if (k !== id) send(v.ws, { t: 'p', peer: id, pr: me.pr });
    }
  });
  ws.on('close', () => {
    if (!room) return;
    const r = rooms.get(room); if (!r) return;
    r.delete(id);
    for (const v of r.values()) send(v.ws, { t: 'bye', peer: id });
    if (!r.size) rooms.delete(room);
  });
});

// kopan bağlantıları temizle
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false; ws.ping();
  }
}, 30000);

server.listen(PORT, () => console.log('Sezan Studio Games: port ' + PORT));
