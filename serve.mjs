// Static server for the demo and the browser tests.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const root = import.meta.dirname;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const port = Number(process.env.PORT) || 4178;
createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  const status = pathname.match(/^\/status\/(\d{3})/);
  if (status) { res.writeHead(Number(status[1])); res.end('test body'); return; }
  if (pathname.startsWith('/slow')) { setTimeout(() => res.end('slow'), 300); return; }
  try {
    const path = normalize(decodeURIComponent(pathname)).replace(/\/$/, '/index.html');
    const body = await readFile(join(root, path));
    res.writeHead(200, { 'content-type': `${types[extname(path)] || 'application/octet-stream'}; charset=utf-8`, 'cache-control': 'no-store' });
    res.end(body);
  } catch { res.writeHead(404); res.end('Not found'); }
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/`));
