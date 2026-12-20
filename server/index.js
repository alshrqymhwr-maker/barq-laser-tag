import express from 'express';
import https from 'node:https';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import selfsigned from 'selfsigned';
import qrcode from 'qrcode-terminal';
import { attachGame } from './game.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const PORT = Number(process.env.PORT) || 3443;
const HTTP_PORT = Number(process.env.HTTP_PORT) || 3000;
const QUIET = !!process.env.QUIET;

function lanIPs() {
  return Object.values(os.networkInterfaces()).flat()
    .filter(i => i && i.family === 'IPv4' && !i.internal)
    .map(i => i.address);
}

// Phones only allow the camera on HTTPS pages, so the server runs HTTPS with a
// self-signed certificate made for this computer's LAN addresses (free, no internet needed).
// To avoid the browser warning, pass your own cert (e.g. from mkcert) with CERT_FILE / KEY_FILE.
function getCert() {
  if (process.env.CERT_FILE && process.env.KEY_FILE) {
    return { cert: fs.readFileSync(process.env.CERT_FILE), key: fs.readFileSync(process.env.KEY_FILE) };
  }
  const dir = path.join(ROOT, 'certs');
  const kp = path.join(dir, 'key.pem'), cp = path.join(dir, 'cert.pem'), meta = path.join(dir, 'ips.json');
  const ips = lanIPs();
  try {
    const old = JSON.parse(fs.readFileSync(meta, 'utf8'));
    if (fs.existsSync(kp) && fs.existsSync(cp) && ips.every(ip => old.includes(ip))) {
      return { key: fs.readFileSync(kp), cert: fs.readFileSync(cp) };
    }
  } catch { /* make a new one */ }
  const altNames = [{ type: 2, value: 'localhost' }, { type: 7, ip: '127.0.0.1' }, ...ips.map(ip => ({ type: 7, ip }))];
  const pems = selfsigned.generate([{ name: 'commonName', value: 'Barq Laser Tag LAN' }], {
    days: 825, keySize: 2048, algorithm: 'sha256',
    extensions: [
      { name: 'basicConstraints', cA: false },
      { name: 'keyUsage', digitalSignature: true, keyEncipherment: true },
      { name: 'extKeyUsage', serverAuth: true },
      { name: 'subjectAltName', altNames },
    ],
  });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(kp, pems.private);
  fs.writeFileSync(cp, pems.cert);
  fs.writeFileSync(meta, JSON.stringify(ips));
  return { key: pems.private, cert: pems.cert };
}

const app = express();
const dist = path.join(ROOT, 'dist');
app.get('/health', (_req, res) => res.json({ ok: true }));
if (fs.existsSync(path.join(dist, 'index.html'))) {
  app.use(express.static(dist, {
    setHeaders(res, file) {
      if (file.endsWith('sw.js') || file.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
    },
  }));
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
} else {
  app.get('*', (_req, res) => res.status(503).send('Game not built yet. Run: npm run build'));
}

// On Render (or any host that gives you HTTPS) run plain HTTP; the host adds the certificate.
const HOSTED = !!(process.env.RENDER || process.env.HOSTED);
const server = HOSTED ? http.createServer(app) : https.createServer(getCert(), app);
const io = new Server(server, { cors: { origin: true }, pingInterval: 5000, pingTimeout: 8000 });
attachGame(io);

// Plain-HTTP port that just forwards people to the HTTPS address (LAN mode only).
if (!HOSTED) http.createServer((req, res) => {
  const host = (req.headers.host || 'localhost').split(':')[0];
  res.writeHead(301, { Location: `https://${host}:${PORT}${req.url}` });
  res.end();
}).on('error', () => {}).listen(HTTP_PORT, '0.0.0.0');

server.listen(PORT, '0.0.0.0', () => {
  if (QUIET) { console.log(`READY ${PORT}`); return; }
  if (HOSTED) { console.log(`Barq Laser Tag running on port ${PORT} (hosted mode, HTTPS from the host)`); return; }
  const ips = lanIPs();
  console.log('\n  ⚡ Barq Laser Tag — WiFi server is running\n');
  console.log(`  On this PC:        https://localhost:${PORT}`);
  ips.forEach(ip => console.log(`  On phones (WiFi):  https://${ip}:${PORT}`));
  if (ips[0]) {
    console.log('\n  Scan with both phones (same WiFi):\n');
    qrcode.generate(`https://${ips[0]}:${PORT}`, { small: true });
  }
  console.log('  First visit shows a certificate warning: tap "Advanced" → "Proceed". It is your own server.\n');
});
