'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = __dirname;
const appRoot = path.join(__dirname, '..', 'test-online', 'SEM-Studio-Online');
const routes = new Map([
  ['/', path.join(root, 'index.html')],
  ['/sync-outbox.bundle.js', path.join(root, 'sync-outbox.bundle.js')],
  ['/sync-workspace.bundle.js', path.join(root, 'sync-workspace.bundle.js')],
  ['/sync-migration-lease.bundle.js', path.join(root, 'sync-migration-lease.bundle.js')],
  ['/sem-studio.html', path.join(appRoot, 'index.html')],
  ['/sync-session-fence.cjs', path.join(appRoot, 'sync-session-fence.cjs')]
]);
http.createServer((req, res) => {
  const file = routes.get(new URL(req.url, 'http://127.0.0.1').pathname);
  if (!file) { res.writeHead(404); res.end('Not found'); return; }
  if (!fs.existsSync(file)) { res.writeHead(503); res.end('Test asset unavailable'); return; }
  res.writeHead(200, { 'content-type': file.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8' });
  fs.createReadStream(file).pipe(res);
}).listen(4173, '127.0.0.1');
