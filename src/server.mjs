import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile, stat, mkdir, access } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';
import { GameCatalog } from './catalog.mjs';
import { RoomManager } from './rooms.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const publicDir = path.join(rootDir, 'public');
const catalogDir = path.join(rootDir, 'catalog');
const dataDir = process.env.DATA_DIR || path.join(rootDir, 'data');

const PORT = Number(process.env.PORT || 8099);
const LAN_HTTPS_PORT = Number(process.env.LAN_HTTPS_PORT || 8450);
const TAILSCALE_HOST = process.env.TAILSCALE_HOST || 'home-pi-1.tailef077e.ts.net';
const TAILSCALE_HTTPS_PORT = Number(process.env.TAILSCALE_HTTPS_PORT || 8449);
const TAILSCALE_IP = process.env.TAILSCALE_IP || '100.93.193.84';

function detectLanIp() {
  if (process.env.LAN_IP) return process.env.LAN_IP;
  const nets = os.networkInterfaces();
  for (const [name, addrs] of Object.entries(nets)) {
    if (name.startsWith('tailscale') || name.startsWith('docker') || name.startsWith('br-') || name === 'lo') continue;
    for (const addr of addrs || []) {
      if (addr.family === 'IPv4' && !addr.internal) return addr.address;
    }
  }
  return '192.168.0.99';
}

const LAN_IP = detectLanIp();

async function ensureLanCerts() {
  const certDir = path.join(dataDir, 'certs');
  await mkdir(certDir, { recursive: true });
  const caKey = path.join(certDir, 'ca.key');
  const caCrt = path.join(certDir, 'ca.crt');
  const srvKey = path.join(certDir, 'lan.key');
  const srvCsr = path.join(certDir, 'lan.csr');
  const srvCrt = path.join(certDir, 'lan.crt');
  const extFile = path.join(certDir, 'lan.ext');

  let hasCerts = true;
  for (const f of [caCrt, srvKey, srvCrt]) {
    try { await access(f); } catch { hasCerts = false; break; }
  }

  if (!hasCerts) {
    const { writeFile } = await import('node:fs/promises');
    await execFileAsync('openssl', [
      'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
      '-keyout', caKey, '-out', caCrt, '-days', '3650',
      '-subj', '/CN=TV Games LAN CA'
    ]);
    await execFileAsync('openssl', [
      'req', '-newkey', 'rsa:2048', '-nodes',
      '-keyout', srvKey, '-out', srvCsr,
      '-subj', `/CN=${LAN_IP}`
    ]);
    await writeFile(extFile, [
      'basicConstraints=CA:FALSE',
      'keyUsage=digitalSignature,keyEncipherment',
      'extendedKeyUsage=serverAuth',
      `subjectAltName=IP:${LAN_IP},IP:127.0.0.1,DNS:localhost`
    ].join('\n') + '\n');
    await execFileAsync('openssl', [
      'x509', '-req', '-in', srvCsr, '-CA', caCrt, '-CAkey', caKey,
      '-CAcreateserial', '-out', srvCrt, '-days', '825', '-sha256', '-extfile', extFile
    ]);
  }

  return {
    caPath: caCrt,
    key: await readFile(srvKey),
    cert: await readFile(srvCrt)
  };
}

const catalog = new GameCatalog({ catalogDir, dataDir });
await catalog.init();
const rooms = new RoomManager({ catalog });
let lanTls = null;
try {
  lanTls = await ensureLanCerts();
} catch (e) {
  console.error('LAN TLS cert setup skipped:', e.message);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf'
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(data));
}

function getInfo() {
  return {
    lanPhoneUrl: `http://${LAN_IP}:${PORT}/`,
    lanHttpsUrl: lanTls ? `https://${LAN_IP}:${LAN_HTTPS_PORT}/` : null,
    lanIp: LAN_IP,
    port: PORT,
    lanHttpsPort: LAN_HTTPS_PORT,
    tailscaleUrl: `https://${TAILSCALE_HOST}:${TAILSCALE_HTTPS_PORT}/`,
    tailscaleIpUrl: `http://${TAILSCALE_IP}:${PORT}/`,
    lanTvUrl: `http://${LAN_IP}:${PORT}/tv/`,
    tailscaleIp: TAILSCALE_IP,
    tailscaleHost: TAILSCALE_HOST
  };
}

function createHandler() {
  return async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');

    try {
      const url = new URL(req.url, 'http://localhost');
      let p = url.pathname;
      if (p === '/games') {
        res.writeHead(302, { Location: '/games/' + (url.search || '') });
        return res.end();
      }
      if (p.startsWith('/games/')) p = p.slice('/games'.length);

      if (p === '/api/health' && req.method === 'GET') {
        return sendJson(res, 200, { ok: true, rooms: rooms.listRooms().length, tvOnline: rooms.tvHubClients.size > 0, lanHttps: Boolean(lanTls) });
      }

      if (p === '/api/info' && req.method === 'GET') {
        return sendJson(res, 200, getInfo());
      }

      if (p === '/cert' && req.method === 'GET' && lanTls) {
        const pem = await readFile(lanTls.caPath);
        res.writeHead(200, {
          'Content-Type': 'application/x-x509-ca-cert',
          'Content-Disposition': 'attachment; filename="tv-games-lan-ca.crt"',
          'Cache-Control': 'no-store'
        });
        return res.end(pem);
      }

      if (p === '/api/catalog' && req.method === 'GET') {
        return sendJson(res, 200, {
          games: catalog.list(),
          recentMatches: catalog.getRecentMatches(),
          rooms: rooms.listRooms(),
          activeTvRoomCode: rooms.activeTvRoomCode,
          tvOnline: rooms.tvHubClients.size > 0
        });
      }

      if (p === '/api/rooms' && req.method === 'GET') {
        return sendJson(res, 200, {
          rooms: rooms.listRooms(),
          activeTvRoomCode: rooms.activeTvRoomCode,
          tvOnline: rooms.tvHubClients.size > 0
        });
      }

      const installMatch = p.match(/^\/api\/games\/([a-z0-9-]+)\/(install|uninstall)$/);
      if (installMatch && req.method === 'POST') {
        const [, gameId, op] = installMatch;
        const game = op === 'install' ? await catalog.install(gameId) : await catalog.uninstall(gameId);
        rooms.broadcastHubState();
        return sendJson(res, 200, { ok: true, game, games: catalog.list() });
      }

      if (p === '/api/qr' && req.method === 'GET') {
        const text = (url.searchParams.get('text') || getInfo().lanPhoneUrl).slice(0, 300);
        const svg = await QRCode.toString(text, {
          type: 'svg',
          margin: 1,
          errorCorrectionLevel: 'M',
          color: { dark: '#0A0A0C', light: '#FFFFFF' }
        });
        res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=300' });
        return res.end(svg);
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return sendJson(res, 405, { error: 'Method not allowed' });
      }

      let relFile;
      if (p === '/' || p === '/play' || p === '/play/') relFile = 'phone.html';
      else if (p === '/tv' || p === '/tv/') relFile = 'tv.html';
      else relFile = p.replace(/^\/+/, '');

      const fullPath = path.resolve(publicDir, relFile);
      if (!fullPath.startsWith(publicDir + path.sep)) {
        return sendJson(res, 403, { error: 'Forbidden' });
      }

      const st = await stat(fullPath);
      if (!st.isFile()) return sendJson(res, 404, { error: 'Not found' });
      const ext = path.extname(fullPath);
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache'
      });
      if (req.method === 'HEAD') return res.end();
      const buf = await readFile(fullPath);
      return res.end(buf);
    } catch (err) {
      if (err?.code === 'ENOENT') return sendJson(res, 404, { error: 'Not found' });
      if (err?.status) return sendJson(res, err.status, { error: err.message });
      console.error('tv-games error:', err);
      return sendJson(res, 500, { error: 'Internal server error' });
    }
  };
}

const wss = new WebSocketServer({ noServer: true, maxPayload: 65536, perMessageDeflate: false });
wss.on('connection', ws => rooms.handleConnection(ws));

function attachUpgrade(srv) {
  srv.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, 'http://localhost');
    if (!['/ws', '/games/ws'].includes(url.pathname)) {
      socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      return;
    }
    wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req));
  });
}

const bindHosts = Array.from(new Set(
  (process.env.BIND_HOSTS ? process.env.BIND_HOSTS.split(',') : ['127.0.0.1', LAN_IP, TAILSCALE_IP])
    .map(s => s.trim())
    .filter(Boolean)
));

const servers = [];
for (const host of bindHosts) {
  const srv = http.createServer(createHandler());
  attachUpgrade(srv);
  srv.on('error', err => console.error(`Failed to listen on ${host}:${PORT}:`, err.message));
  srv.listen(PORT, host, () => console.log(`TV Games HTTP listening on http://${host}:${PORT}`));
  servers.push(srv);
}

// LAN HTTPS listener (enables iOS/Android Gyroscope Tilt Steering directly over Wi-Fi without Tailscale!)
if (lanTls) {
  for (const host of Array.from(new Set(['127.0.0.1', LAN_IP]))) {
    const httpsSrv = https.createServer({ key: lanTls.key, cert: lanTls.cert }, createHandler());
    attachUpgrade(httpsSrv);
    httpsSrv.on('error', err => console.error(`Failed to listen HTTPS on ${host}:${LAN_HTTPS_PORT}:`, err.message));
    httpsSrv.listen(LAN_HTTPS_PORT, host, () => console.log(`TV Games LAN HTTPS listening on https://${host}:${LAN_HTTPS_PORT}`));
    servers.push(httpsSrv);
  }
}

process.on('SIGTERM', () => {
  for (const s of servers) s.close();
  process.exit(0);
});
