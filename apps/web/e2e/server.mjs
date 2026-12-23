// Statický server pro testy: servíruje dist se stejnými hlavičkami (hlavně CSP) jako Firebase Hosting.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';

const root = process.env.E2E_DIST || new URL('../dist', import.meta.url).pathname;
const conf = JSON.parse(readFileSync(new URL('../firebase.json', import.meta.url), 'utf8')).hosting.headers[0].headers;
const headers = Object.fromEntries(conf
  .filter((h) => h.key !== 'Strict-Transport-Security') // na http://localhost nedává smysl
  .map((h) => [h.key, h.value.replace('__API_ORIGIN__', 'https://api.topwebster.com').replace('; upgrade-insecure-requests', '')]));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8' };

createServer(async (req, res) => {
  let path = join(root, normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  try {
    if ((await stat(path)).isDirectory()) path = join(path, 'index.html');
    const body = await readFile(path);
    res.writeHead(200, { ...headers, 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end('404'); }
}).listen(Number(process.env.E2E_PORT || 4330), '127.0.0.1');
