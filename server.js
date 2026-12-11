// Sezan Studio Games: sayfayı sunar ve online odalar için WebSocket aktarıcısı çalıştırır.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 10000;
const ROOT = __dirname;
const page = () => fs.readFileSync(path.join(ROOT, 'index.html'));
const crypto = require('crypto');

// ---- Stüdyo: yayınlanan oyunlar (diskte JSON) ----
const DATA = process.env.DATA_DIR || path.join(ROOT, 'data', 'games');
fs.mkdirSync(DATA, { recursive: true });
const MAX_GAME = 25 * 1024 * 1024;
const games = new Map(); // id -> özet
for (const f of fs.readdirSync(DATA)) {
  if (!f.endsWith('.json')) continue;
  try { const g = JSON.parse(fs.readFileSync(path.join(DATA, f))); games.set(g.id, summary(g)); } catch {}
}
function summary(g) { return { id: g.id, title: g.title, author: g.author, desc: g.desc, thumb: g.thumb, home: !!g.home, dim: g.dim || '3d', created: g.created, updated: g.updated, plays: g.plays || 0 }; }
const hashKey = k => crypto.createHash('sha256').update('sz-studio|' + k).digest('hex');
const clip = (v, n) => String(v || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const pubLog = new Map(); // ip -> zamanlar
function json(res, code, obj) { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); }
function readBody(req, max) {
  return new Promise((ok, bad) => {
    let n = 0; const parts = [];
    req.on('data', c => { n += c.length; if (n > max) { bad(new Error('big')); req.destroy(); } else parts.push(c); });
    req.on('end', () => ok(Buffer.concat(parts)));
    req.on('error', bad);
  });
}
async function api(req, res, url) {
  if (req.method === 'GET' && url === '/api/games') {
    const list = [...games.values()].sort((a, b) => b.updated - a.updated).slice(0, 200);
    return json(res, 200, { games: list });
  }
  let m = url.match(/^\/api\/games\/([a-z0-9]{6,16})$/);
  if (m && req.method === 'GET') {
    const f = path.join(DATA, m[1] + '.json');
    if (!fs.existsSync(f)) return json(res, 404, { error: 'yok' });
    const g = JSON.parse(fs.readFileSync(f));
    g.plays = (g.plays || 0) + 1; try { fs.writeFileSync(f, JSON.stringify(g)); games.set(g.id, summary(g)); } catch {}
    delete g.keyHash; return json(res, 200, g);
  }
  if (m && req.method === 'DELETE') {
    const f = path.join(DATA, m[1] + '.json'); if (!fs.existsSync(f)) return json(res, 404, { error: 'yok' });
    const g = JSON.parse(fs.readFileSync(f)); const key = req.headers['x-edit-key'] || '';
    if (!key || hashKey(key) !== g.keyHash) return json(res, 403, { error: 'izin yok' });
    fs.unlinkSync(f); games.delete(g.id); return json(res, 200, { ok: true });
  }
  if (req.method === 'POST' && url === '/api/games') {
    const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    const now = Date.now(), log = (pubLog.get(ip) || []).filter(t => now - t < 3600e3);
    if (log.length >= 30) return json(res, 429, { error: 'Çok sık yayınladın, biraz bekle.' });
    let body; try { body = JSON.parse(await readBody(req, MAX_GAME)); } catch (e) { return json(res, e.message === 'big' ? 413 : 400, { error: e.message === 'big' ? 'Oyun çok büyük (en fazla 25 MB).' : 'Bozuk veri' }); }
    if (!body || typeof body.data !== 'object') return json(res, 400, { error: 'Bozuk veri' });
    let id = typeof body.id === 'string' && /^[a-z0-9]{6,16}$/.test(body.id) ? body.id : null, old = null;
    if (id) {
      const f = path.join(DATA, id + '.json');
      if (fs.existsSync(f)) { old = JSON.parse(fs.readFileSync(f)); if (!body.key || hashKey(body.key) !== old.keyHash) return json(res, 403, { error: 'Bu oyunu sadece yapan kişi güncelleyebilir.' }); }
      else id = null;
    }
    const key = old ? body.key : crypto.randomBytes(12).toString('hex');
    if (!id) id = crypto.randomBytes(5).toString('hex');
    const thumb = typeof body.thumb === 'string' && body.thumb.startsWith('data:image/') && body.thumb.length < 300000 ? body.thumb : '';
    const g = { id, title: clip(body.title, 40) || 'Adsız oyun', author: clip(body.author, 20) || 'Anonim', desc: clip(body.desc, 200), thumb, home: !!body.home, dim: body.dim === '2d' ? '2d' : '3d',
      created: old ? old.created : now, updated: now, plays: old ? old.plays || 0 : 0, keyHash: hashKey(key), data: body.data };
    fs.writeFileSync(path.join(DATA, id + '.json'), JSON.stringify(g));
    games.set(id, summary(g)); log.push(now); pubLog.set(ip, log);
    return json(res, 200, { id, key });
  }
  json(res, 404, { error: 'yok' });
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.glb': 'model/gltf-binary' };
function serveFile(res, rel, cache) {
  const f = path.normalize(path.join(ROOT, rel));
  if (!f.startsWith(ROOT + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); return res.end('Bulunamadı'); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': cache ? 'public, max-age=604800' : 'no-cache' });
  fs.createReadStream(f).pipe(res);
}

const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/' || url === '/index.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    return res.end(page());
  }
  if (url === '/health') { res.writeHead(200); return res.end('ok'); }
  if (url.startsWith('/api/')) return api(req, res, url).catch(() => json(res, 500, { error: 'Sunucu hatası' }));
  if (url === '/studio') { res.writeHead(301, { Location: '/studio/' }); return res.end(); }
  if (url === '/studio/') return serveFile(res, 'studio/index.html', false);
  if (url.startsWith('/studio/')) return serveFile(res, url.slice(1), false);
  if (url.startsWith('/vendor/')) return serveFile(res, url.slice(1), true);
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
