import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDashboardData, getHealthStatus } from './data/aggregator.js';
import { getMarketCenterList, getMarketKline, getBatchYahooQuotes } from './data/market.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT || 3000);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'application/javascript; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg':  'image/svg+xml',
  '.ico':  'image/x-icon'
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-cache',
    'Access-Control-Allow-Origin': '*'
  });
  res.end(JSON.stringify(data));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://localhost:${PORT}`);
  console.log(`[req] ${req.method} ${url.pathname}${url.search}`);

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  try {
    if (url.pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }

    // Unified /api/dashboard handler (supports ?action=list|kline|quotes as well as REST /api/market/*)
    if (url.pathname === '/api/dashboard') {
      const action = url.searchParams.get('action');
      if (action === 'list') {
        const dash = await getDashboardData(false);
        return sendJson(res, 200, await getMarketCenterList(dash));
      }
      if (action === 'kline') {
        const symbol = url.searchParams.get('symbol') || 'BTC';
        const interval = url.searchParams.get('interval') || '';
        return sendJson(res, 200, await getMarketKline(symbol, interval));
      }
      if (action === 'quotes') {
        const raw = url.searchParams.get('symbols') || '';
        const syms = raw.split(',').map(s => s.trim()).filter(Boolean);
        return sendJson(res, 200, { quotes: await getBatchYahooQuotes(syms) });
      }
      const force = url.searchParams.get('force') === '1';
      return sendJson(res, 200, await getDashboardData(force));
    }

    if (url.pathname === '/api/market/list') {
      const dash = await getDashboardData(false);
      return sendJson(res, 200, await getMarketCenterList(dash));
    }

    if (url.pathname === '/api/market/kline') {
      const symbol = url.searchParams.get('symbol') || 'BTC';
      const interval = url.searchParams.get('interval') || '';
      return sendJson(res, 200, await getMarketKline(symbol, interval));
    }

    if (url.pathname === '/api/market/quotes') {
      const raw = url.searchParams.get('symbols') || '';
      const syms = raw.split(',').map(s => s.trim()).filter(Boolean);
      return sendJson(res, 200, { quotes: await getBatchYahooQuotes(syms) });
    }

    if (url.pathname === '/api/health') {
      return sendJson(res, 200, { ok: true, sources: getHealthStatus() });
    }

    if (url.pathname === '/api/refresh' && req.method === 'POST') {
      const data = await getDashboardData(true);
      return sendJson(res, 200, { ok: true, generatedAt: data.generatedAt, health: data.health });
    }

    // Static file serving
    const rel = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\/+/, '');
    const filePath = path.resolve(PUBLIC_DIR, rel);
    if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    console.error('[err]', url.pathname, err.message);
    return sendJson(res, 500, { error: err.message });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[quant-terminal] listening on http://localhost:${PORT}`);
});
