#!/usr/bin/env node
/* Nova Streak server — zero dependencies.
 *   node server.js [port]      (or: npm start)
 * Serves the game files and hosts a network table that any device on the same
 * Wi-Fi / mobile hotspot can join from a browser. */
'use strict';
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Room } = require('./server/room');

const root = __dirname;
const port = Number(process.argv[2] || process.env.PORT || 8080);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
};

const room = new Room();
room.addressFn = () => lanAddresses();

function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal && !/^(docker|veth|br-|vmnet|vboxnet|utun|lo)/i.test(name)) {
        out.push(`http://${a.address}:${port}`);
      }
    }
  }
  return out;
}

function sendJSON(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 10000) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(data || '{}'));
      } catch (e) {
        resolve({});
      }
    });
  });
}

const validToken = (t) => typeof t === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(t);

async function api(req, res, route, url) {
  if (route === 'info' && req.method === 'GET') {
    return sendJSON(res, 200, { ok: true, addresses: lanAddresses(), phase: room.phase });
  }

  if (route === 'events' && req.method === 'GET') {
    const token = url.searchParams.get('token');
    if (!validToken(token)) return sendJSON(res, 400, { error: 'Bad token' });
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    req.socket.setNoDelay(true);
    req.socket.setKeepAlive(true);
    room.connect(token, req.headers['last-event-id'] || url.searchParams.get('last'), res);
    return;
  }

  if (req.method !== 'POST') return sendJSON(res, 405, { error: 'Method not allowed' });
  const body = await readBody(req);
  if (!validToken(body.token)) return sendJSON(res, 400, { error: 'Bad token' });
  let out;
  switch (route) {
    case 'join':
      out = room.join(body.token, body.name);
      break;
    case 'leave':
      out = room.leave(body.token);
      break;
    case 'host':
      out = room.hostAction(body.token, body.action, body.value);
      break;
    case 'input':
      out = room.input(body.token, body.seq, body.value);
      break;
    case 'ready':
      out = room.markReady(body.token, body.seq);
      break;
    default:
      return sendJSON(res, 404, { error: 'Unknown endpoint' });
  }
  sendJSON(res, 200, out);
}

function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(root, rel));
  const relToRoot = path.relative(root, file);
  if (
    !file.startsWith(root + path.sep) ||
    relToRoot.split(path.sep).some((seg) => seg.startsWith('.') || seg === 'node_modules')
  ) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  let url;
  try {
    url = new URL(req.url, 'http://localhost');
  } catch (e) {
    res.writeHead(400).end();
    return;
  }
  if (url.pathname.startsWith('/api/')) {
    api(req, res, url.pathname.slice(5), url).catch((e) => {
      console.error(e);
      if (!res.headersSent) sendJSON(res, 500, { error: 'Server error' });
    });
  } else serveStatic(req, res, url);
});

server.keepAliveTimeout = 0;
server.requestTimeout = 0;
setInterval(() => room.heartbeat(), 15000);

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') console.error(`Port ${port} is already in use. Try: node server.js ${port + 1}`);
  else console.error(e);
  process.exit(1);
});

server.listen(port, () => {
  const line = '─'.repeat(52);
  console.log(`\n  ★ Nova Streak server is running\n  ${line}`);
  console.log(`  On this computer:   http://localhost:${port}`);
  const addrs = lanAddresses();
  if (addrs.length) {
    console.log('  Friends on the same Wi-Fi / hotspot open:');
    for (const a of addrs) console.log(`     ${a}`);
  } else {
    console.log('  (No network address found — connect this computer to the Wi-Fi/hotspot first.)');
  }
  console.log(`  ${line}\n  Press Ctrl+C to stop.\n`);
});
