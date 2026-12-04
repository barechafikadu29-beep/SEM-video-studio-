'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = __dirname;
const routes = new Map([
  ['/', 'index.html'],
  ['/sync-outbox.bundle.js', 'sync-outbox.bundle.js']
]);
http.createServer((req, res) => {
  const file = routes.get(new URL(req.url, 'http://127.0.0.1').pathname);
  if (!file) { res.writeHead(404); res.end('Not found'); return; }
  const fullPath = path.join(root, file);
  if (!fs.existsSync(fullPath)) { res.writeHead(503); res.end('Browser bundle not built'); return; }
  res.writeHead(200, { 'content-type': file.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8' });
  fs.createReadStream(fullPath).pipe(res);
}).listen(4173, '127.0.0.1');