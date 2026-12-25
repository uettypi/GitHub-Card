import http, { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseRepo } from '../src/data.mjs';
import { extraStats } from './extra-stats.mjs';
import { discussionCount } from './discussions.mjs';

// Only the optional server makes outbound Node requests. Respect an explicit
// HTTPS proxy first, then a Windows loopback proxy already in use by the browser.
export function configureNetwork() {
  if (!http.setGlobalProxyFromEnv) return;
  if (process.env.HTTPS_PROXY || process.env.https_proxy) {
    http.setGlobalProxyFromEnv();
    return;
  }
  if (process.platform !== 'win32' || process.env.NODE_USE_ENV_PROXY === '0') return;
  try {
    const reg = join(process.env.SystemRoot, 'System32', 'reg.exe');
    const key = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings';
    const query = field => execFileSync(reg, ['query', key, '/v', field], {
      encoding: 'utf8', windowsHide: true, timeout: 1500, stdio: ['ignore', 'pipe', 'ignore']
    });
    if (!/REG_DWORD\s+0x1\s*$/i.test(query('ProxyEnable'))) return;
    const local = query('ProxyServer').match(/REG_SZ\s+((?:127\.0\.0\.1|localhost):\d{1,5})\s*$/i);
    if (local) http.setGlobalProxyFromEnv({ ...process.env, https_proxy: 'http://' + local[1] });
  } catch { /* Use the system's direct connection. */ }
}

// This optional service only serves the three distribution files and public counters.
const paths = new Map();
for (const file of ['index.html', 'card.html', 'github-card.js']) {
  const content = await readFile(new URL('../dist/' + file, import.meta.url), 'utf8');
  paths.set('/' + file, content.replace('<script id="gh-card">',
    '<script id="gh-card" data-sidebar="./api/sidebar/">'));
}
paths.set('/', paths.get('/index.html'));

export function makeServer(sidebar = extraStats, discussions = discussionCount) {
  const cache = new Map();
  let active = 0;
  return createServer(async (req, res) => {
    const respond = (status, mime, content = '') => {
      res.writeHead(status, {
        'Content-Type': mime + '; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-cache',
        'Referrer-Policy': 'no-referrer'
      });
      res.end(content);
    };
    if (!['GET', 'HEAD'].includes(req.method)) return respond(405, 'text/plain');
    const [path, search] = req.url.split('?');
    if (paths.has(path)) {
      return respond(200, path.endsWith('.js') ? 'text/javascript' : 'text/html', paths.get(path));
    }
    const prefix = '/api/sidebar/';
    if (!path.startsWith(prefix)) return respond(404, 'text/plain');
    const name = path.slice(prefix.length);
    if (!name || parseRepo(name) !== name) return respond(400, 'text/plain');
    res.setHeader('Access-Control-Allow-Origin', '*');
    const includeDiscussions = new URLSearchParams(search).get('discussions') === '1';
    const key = name.toLowerCase() + ':' + includeDiscussions;
    let entry = cache.get(key);
    if (!entry || entry.expires <= Date.now()) {
      if (active >= 8) return respond(503, 'application/json', '{}');
      active++;
      const job = Promise.all([sidebar(name), includeDiscussions ? discussions(name) : undefined])
        .then(([data, count]) => ({ ...data, discussions: count }))
        .finally(() => { active--; });
      entry = { job, expires: Date.now() + 10 * 60_000 };
      if (cache.size >= 500) cache.delete(cache.keys().next().value);
      cache.set(key, entry);
    }
    try {
      const data = await entry.job;
      if (data.contributors == null && data.usedBy == null && data.discussions == null) {
        entry.expires = Date.now() + 60_000;
        return respond(503, 'application/json', '{}');
      }
      respond(200, 'application/json', JSON.stringify(data));
    } catch {
      cache.delete(key);
      respond(502, 'application/json', '{}');
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  configureNetwork();
  const host = process.env.HOST || '127.0.0.1';
  const port = Number(process.env.PORT || 4173);
  makeServer().listen(port, host, () => console.log('GitHub Card: http://' + host + ':' + port));
}
