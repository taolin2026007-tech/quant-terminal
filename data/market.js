// Real-time Market Center (行情中心) data module — 100% live OHLCV & Quotes, Zero API Key

const BROWSER_HDR = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept': 'application/json, text/plain, */*'
};

const klineCache = new Map();
const quoteCache = new Map();

export const MARKET_CATALOG = [
  // Crypto Perpetuals & Cross
  { symbol: 'BTC',     name: '比特币永续',       category: 'crypto',  source: 'okx', okxId: 'BTC-USDT-SWAP', hlCoin: 'BTC', tv: 'BINANCE:BTCUSDT.P', unit: 'USD' },
  { symbol: 'ETH',     name: '以太坊永续',       category: 'crypto',  source: 'okx', okxId: 'ETH-USDT-SWAP', hlCoin: 'ETH', tv: 'BINANCE:ETHUSDT.P', unit: 'USD' },
  { symbol: 'SOL',     name: 'Solana 永续',      category: 'crypto',  source: 'okx', okxId: 'SOL-USDT-SWAP', hlCoin: 'SOL', tv: 'BINANCE:SOLUSDT.P', unit: 'USD' },
  { symbol: 'HYPE',    name: 'Hyperliquid 永续', category: 'crypto',  source: 'hl',  hlCoin: 'HYPE',          tv: 'OKX:HYPEUSDT.P',      unit: 'USD' },
  { symbol: 'XRP',     name: '瑞波币永续',       category: 'crypto',  source: 'okx', okxId: 'XRP-USDT-SWAP', hlCoin: 'XRP', tv: 'BINANCE:XRPUSDT.P', unit: 'USD' },
  { symbol: 'DOGE',    name: '狗狗币永续',       category: 'crypto',  source: 'okx', okxId: 'DOGE-USDT-SWAP',hlCoin: 'DOGE',tv: 'BINANCE:DOGEUSDT.P',unit: 'USD' },
  { symbol: 'ETH-BTC', name: 'ETH / BTC 汇率',   category: 'crypto',  source: 'okx', okxId: 'ETH-BTC',       tv: 'BINANCE:ETHBTC',      unit: 'BTC' },

  // US Sector ETFs (12)
  { symbol: 'SMH',  name: '半导体 ETF',     category: 'sectors', source: 'yahoo', yahooSym: 'SMH',  tv: 'NASDAQ:SMH',  unit: 'USD' },
  { symbol: 'XLK',  name: '科技软件 ETF',   category: 'sectors', source: 'yahoo', yahooSym: 'XLK',  tv: 'AMEX:XLK',    unit: 'USD' },
  { symbol: 'XLC',  name: '通讯互联网 ETF', category: 'sectors', source: 'yahoo', yahooSym: 'XLC',  tv: 'AMEX:XLC',    unit: 'USD' },
  { symbol: 'XLF',  name: '华尔街金融 ETF', category: 'sectors', source: 'yahoo', yahooSym: 'XLF',  tv: 'AMEX:XLF',    unit: 'USD' },
  { symbol: 'XLV',  name: '医药医疗 ETF',   category: 'sectors', source: 'yahoo', yahooSym: 'XLV',  tv: 'AMEX:XLV',    unit: 'USD' },
  { symbol: 'XLE',  name: '传统能源 ETF',   category: 'sectors', source: 'yahoo', yahooSym: 'XLE',  tv: 'AMEX:XLE',    unit: 'USD' },
  { symbol: 'XLY',  name: '可选消费 ETF',   category: 'sectors', source: 'yahoo', yahooSym: 'XLY',  tv: 'AMEX:XLY',    unit: 'USD' },
  { symbol: 'XLP',  name: '必选消费 ETF',   category: 'sectors', source: 'yahoo', yahooSym: 'XLP',  tv: 'AMEX:XLP',    unit: 'USD' },
  { symbol: 'XLI',  name: '高端工业 ETF',   category: 'sectors', source: 'yahoo', yahooSym: 'XLI',  tv: 'AMEX:XLI',    unit: 'USD' },
  { symbol: 'XLB',  name: '基础材料 ETF',   category: 'sectors', source: 'yahoo', yahooSym: 'XLB',  tv: 'AMEX:XLB',    unit: 'USD' },
  { symbol: 'XLU',  name: '电力公用 ETF',   category: 'sectors', source: 'yahoo', yahooSym: 'XLU',  tv: 'AMEX:XLU',    unit: 'USD' },
  { symbol: 'XLRE', name: '房地产 REIT',    category: 'sectors', source: 'yahoo', yahooSym: 'XLRE', tv: 'AMEX:XLRE',   unit: 'USD' },

  // Macro, Bonds, Vol & CFTC Futures (clean URL-safe symbol IDs; yahooSym kept internal)
  { symbol: 'VIX',     name: '标普波动率 VIX',      category: 'macro', source: 'yahoo', yahooSym: '^VIX',     tv: 'CBOE:VIX',      unit: 'pt' },
  { symbol: 'VIX9D',   name: '9日超短波动率 VIX9D', category: 'macro', source: 'yahoo', yahooSym: '^VIX9D',   tv: 'CBOE:VIX9D',    unit: 'pt' },
  { symbol: 'VIX3M',   name: '3月远期波动率 VIX3M', category: 'macro', source: 'yahoo', yahooSym: '^VIX3M',   tv: 'CBOE:VIX3M',    unit: 'pt' },
  { symbol: 'US2Y',    name: '2Y 美债收益率',       category: 'macro', source: 'yahoo', yahooSym: '2YY=F',    tv: 'TVC:US02Y',     unit: '%' },
  { symbol: 'US10Y',   name: '10Y 美债收益率',      category: 'macro', source: 'yahoo', yahooSym: '^TNX',     tv: 'TVC:US10Y',     unit: '%' },
  { symbol: 'US30Y',   name: '30Y 美债收益率',      category: 'macro', source: 'yahoo', yahooSym: '^TYX',     tv: 'TVC:US30Y',     unit: '%' },
  { symbol: 'DXY',     name: '美元指数 DXY',        category: 'macro', source: 'yahoo', yahooSym: 'DX-Y.NYB', tv: 'TVC:DXY',       unit: 'pt' },
  { symbol: 'GOLD',    name: 'COMEX 黄金主力',      category: 'macro', source: 'yahoo', yahooSym: 'GC=F',     tv: 'COMEX:GC1!',    unit: 'USD' },
  { symbol: 'SILVER',  name: 'COMEX 白银主力',      category: 'macro', source: 'yahoo', yahooSym: 'SI=F',     tv: 'COMEX:SI1!',    unit: 'USD' },
  { symbol: 'COPPER',  name: 'COMEX 美铜主力',      category: 'macro', source: 'yahoo', yahooSym: 'HG=F',     tv: 'COMEX:HG1!',    unit: 'USD' },
  { symbol: 'WTI',     name: 'NYMEX WTI 原油',      category: 'macro', source: 'yahoo', yahooSym: 'CL=F',     tv: 'NYMEX:CL1!',    unit: 'USD' },
  { symbol: 'NDX',     name: '纳斯达克 100 指数',   category: 'macro', source: 'yahoo', yahooSym: '^NDX',     tv: 'NASDAQ:NDX',    unit: 'pt' },
  { symbol: 'SPX',     name: '标普 500 指数',       category: 'macro', source: 'yahoo', yahooSym: '^GSPC',    tv: 'SP:SPX',        unit: 'pt' },
  { symbol: 'NQ',      name: 'CME 纳指 100 期货',   category: 'macro', source: 'yahoo', yahooSym: 'NQ=F',     tv: 'CME_MINI:NQ1!', unit: 'pt' },
  { symbol: 'ES',      name: 'CME 标普 500 期货',   category: 'macro', source: 'yahoo', yahooSym: 'ES=F',     tv: 'CME_MINI:ES1!', unit: 'pt' },
  { symbol: 'CME_BTC', name: 'CME 比特币期货',      category: 'macro', source: 'yahoo', yahooSym: 'BTC=F',    tv: 'CME:BTC1!',     unit: 'USD' },
  { symbol: 'EUR',     name: 'CME 欧元期货',        category: 'macro', source: 'yahoo', yahooSym: '6E=F',     tv: 'CME:6E1!',      unit: 'USD' },
  { symbol: 'ZN',      name: 'CBOT 10Y 美债期货',   category: 'macro', source: 'yahoo', yahooSym: 'ZN=F',     tv: 'CBOT:ZN1!',     unit: 'pt' },

  // Major US Leaders
  { symbol: 'NVDA',  name: '英伟达 NVIDIA',    category: 'leaders', source: 'yahoo', yahooSym: 'NVDA',  tv: 'NASDAQ:NVDA',  unit: 'USD' },
  { symbol: 'AAPL',  name: '苹果 Apple',       category: 'leaders', source: 'yahoo', yahooSym: 'AAPL',  tv: 'NASDAQ:AAPL',  unit: 'USD' },
  { symbol: 'MSFT',  name: '微软 Microsoft',   category: 'leaders', source: 'yahoo', yahooSym: 'MSFT',  tv: 'NASDAQ:MSFT',  unit: 'USD' },
  { symbol: 'META',  name: 'Meta Platforms',   category: 'leaders', source: 'yahoo', yahooSym: 'META',  tv: 'NASDAQ:META',  unit: 'USD' },
  { symbol: 'GOOGL', name: '谷歌 Alphabet',    category: 'leaders', source: 'yahoo', yahooSym: 'GOOGL', tv: 'NASDAQ:GOOGL', unit: 'USD' },
  { symbol: 'AMZN',  name: '亚马逊 Amazon',    category: 'leaders', source: 'yahoo', yahooSym: 'AMZN',  tv: 'NASDAQ:AMZN',  unit: 'USD' },
  { symbol: 'TSLA',  name: '特斯拉 Tesla',     category: 'leaders', source: 'yahoo', yahooSym: 'TSLA',  tv: 'NASDAQ:TSLA',  unit: 'USD' },
  { symbol: 'TSM',   name: '台积电 TSMC',      category: 'leaders', source: 'yahoo', yahooSym: 'TSM',   tv: 'NYSE:TSM',     unit: 'USD' },
  { symbol: 'AVGO',  name: '博通 Broadcom',    category: 'leaders', source: 'yahoo', yahooSym: 'AVGO',  tv: 'NASDAQ:AVGO',  unit: 'USD' },
  { symbol: 'JPM',   name: '摩根大通 JPMorgan',category: 'leaders', source: 'yahoo', yahooSym: 'JPM',   tv: 'NYSE:JPM',     unit: 'USD' },
  { symbol: 'LLY',   name: '礼来 Eli Lilly',   category: 'leaders', source: 'yahoo', yahooSym: 'LLY',   tv: 'NYSE:LLY',     unit: 'USD' },
  { symbol: 'XOM',   name: '埃克森美孚 Exxon', category: 'leaders', source: 'yahoo', yahooSym: 'XOM',   tv: 'NYSE:XOM',     unit: 'USD' }
];

const CATALOG_MAP = new Map(MARKET_CATALOG.map(m => [m.symbol.toUpperCase(), m]));
const YAHOO_ALIAS_MAP = new Map(MARKET_CATALOG.filter(m => m.yahooSym).map(m => [m.yahooSym.toUpperCase(), m]));

async function fetchJson(url, opts = {}, timeoutMs = 6500) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...opts, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

export function resolveInstrument(rawSymbol) {
  const sym = (rawSymbol || 'BTC').trim();
  const upper = sym.toUpperCase();
  const baseCrypto = upper.replace(/-USDT(-SWAP)?$/, '');
  if (CATALOG_MAP.has(upper)) return CATALOG_MAP.get(upper);
  if (YAHOO_ALIAS_MAP.has(upper)) return YAHOO_ALIAS_MAP.get(upper);
  if (CATALOG_MAP.has(baseCrypto)) return CATALOG_MAP.get(baseCrypto);
  return {
    symbol: upper,
    name: upper,
    category: 'leaders',
    source: 'yahoo',
    yahooSym: sym,
    tv: upper,
    unit: 'USD'
  };
}

// =========================================================================
// LIVE OHLCV K-LINE FETCHERS (OKX / Hyperliquid / Yahoo Finance)
// =========================================================================
async function fetchOkxCandles(instId, interval) {
  const barMap = { '15m': '15m', '1H': '1H', '4H': '4H', '1D': '1D', '1W': '1W' };
  const bar = barMap[interval] || '1H';
  const [candleJson, tickerJson] = await Promise.all([
    fetchJson(`https://www.okx.com/api/v5/market/candles?instId=${encodeURIComponent(instId)}&bar=${bar}&limit=100`),
    fetchJson(`https://www.okx.com/api/v5/market/ticker?instId=${encodeURIComponent(instId)}`)
  ]);
  const rows = (candleJson?.data || []).slice().reverse();
  const candles = rows.map(r => ({
    t: Number(r[0]),
    o: Number(r[1]),
    h: Number(r[2]),
    l: Number(r[3]),
    c: Number(r[4]),
    v: Number(r[7] || r[5] || 0)
  })).filter(c => Number.isFinite(c.c) && c.c > 0);

  const tk = tickerJson?.data?.[0];
  const last = Number(tk?.last || candles.at(-1)?.c || 0);
  const open24h = Number(tk?.open24h || candles[0]?.o || last);
  const chgPct = open24h ? ((last - open24h) / open24h) * 100 : 0;

  return {
    provider: 'OKX 实盘',
    price: last,
    chgPct: +chgPct.toFixed(2),
    high24h: Number(tk?.high24h || Math.max(...candles.slice(-24).map(c => c.h))),
    low24h: Number(tk?.low24h || Math.min(...candles.slice(-24).map(c => c.l))),
    vol24h: Number(tk?.volCcy24h || 0) * (instId.endsWith('-BTC') ? 1 : last),
    candles
  };
}

async function fetchHyperliquidCandles(coin, interval) {
  const ivMap = { '15m': ['15m', 15 * 60 * 1000], '1H': ['1h', 3600 * 1000], '4H': ['4h', 4 * 3600 * 1000], '1D': ['1d', 86400 * 1000], '1W': ['1w', 7 * 86400 * 1000] };
  const [hlIv, stepMs] = ivMap[interval] || ivMap['1H'];
  const endTime = Date.now();
  const startTime = endTime - stepMs * 100;

  const [candlesRaw, metaCtx] = await Promise.all([
    fetchJson('https://api.hyperliquid.xyz/info', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'candleSnapshot', req: { coin, interval: hlIv, startTime, endTime } })
    }),
    fetchJson('https://api.hyperliquid.xyz/info', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'metaAndAssetCtxs' })
    })
  ]);

  const candles = (candlesRaw || []).map(r => ({
    t: Number(r.t),
    o: Number(r.o),
    h: Number(r.h),
    l: Number(r.l),
    c: Number(r.c),
    v: Number(r.v || 0) * Number(r.c || 1)
  })).filter(c => Number.isFinite(c.c) && c.c > 0);

  let price = candles.at(-1)?.c || 0;
  let chgPct = 0, vol24h = 0, funding8h = null, oiUsd = null;
  if (Array.isArray(metaCtx) && metaCtx.length === 2) {
    const idx = (metaCtx[0]?.universe || []).findIndex(u => u.name === coin);
    const ctx = idx >= 0 ? metaCtx[1][idx] : null;
    if (ctx) {
      price = Number(ctx.markPx || price);
      const prev = Number(ctx.prevDayPx || price);
      chgPct = prev ? ((price - prev) / prev) * 100 : 0;
      vol24h = Number(ctx.dayNtlVlm || 0);
      funding8h = Number(ctx.funding || 0) * 100 * 8;
      oiUsd = Number(ctx.openInterest || 0) * price;
    }
  }

  const recent = candles.slice(-24);
  return {
    provider: 'Hyperliquid 实盘',
    price,
    chgPct: +chgPct.toFixed(2),
    high24h: recent.length ? Math.max(...recent.map(c => c.h)) : price,
    low24h: recent.length ? Math.min(...recent.map(c => c.l)) : price,
    vol24h,
    funding8h: funding8h != null ? +funding8h.toFixed(4) : null,
    oiUsd,
    candles
  };
}

function aggregate4H(hourlyCandles) {
  const out = [];
  for (let i = 0; i < hourlyCandles.length; i += 4) {
    const chunk = hourlyCandles.slice(i, i + 4);
    if (!chunk.length) continue;
    out.push({
      t: chunk[0].t,
      o: chunk[0].o,
      h: Math.max(...chunk.map(c => c.h)),
      l: Math.min(...chunk.map(c => c.l)),
      c: chunk[chunk.length - 1].c,
      v: chunk.reduce((s, c) => s + c.v, 0)
    });
  }
  return out;
}

async function fetchYahooCandles(yahooSym, interval) {
  const cfgMap = {
    '15m': { range: '5d',  iv: '15m', agg4h: false },
    '1H':  { range: '1mo', iv: '60m', agg4h: false },
    '4H':  { range: '3mo', iv: '60m', agg4h: true  },
    '1D':  { range: '6mo', iv: '1d',  agg4h: false },
    '1W':  { range: '2y',  iv: '1wk', agg4h: false }
  };
  const cfg = cfgMap[interval] || cfgMap['1D'];
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSym)}?range=${cfg.range}&interval=${cfg.iv}`;
  const json = await fetchJson(url, { headers: BROWSER_HDR });
  const res = json?.chart?.result?.[0];
  if (!res) throw new Error(`Yahoo chart empty for ${yahooSym}`);
  const meta = res.meta || {};
  const ts = res.timestamp || [];
  const q = res.indicators?.quote?.[0] || {};
  let candles = [];
  for (let i = 0; i < ts.length; i++) {
    const o = q.open?.[i], h = q.high?.[i], l = q.low?.[i], c = q.close?.[i];
    if (o == null || h == null || l == null || c == null) continue;
    candles.push({ t: ts[i] * 1000, o: +o, h: +h, l: +l, c: +c, v: Number(q.volume?.[i] || 0) });
  }
  if (cfg.agg4h && candles.length > 8) candles = aggregate4H(candles);
  candles = candles.slice(-100);

  const price = Number(meta.regularMarketPrice ?? candles.at(-1)?.c ?? 0);
  let prevClose = 0;
  if (interval === '1D' && candles.length >= 2) {
    prevClose = candles[candles.length - 2].c;
  } else {
    prevClose = Number(meta.previousClose ?? meta.regularMarketPreviousClose ?? (candles.length >= 2 ? candles[candles.length - 2].c : price));
  }
  const chgPct = prevClose ? ((price - prevClose) / prevClose) * 100 : 0;

  return {
    provider: `Yahoo Finance (${meta.exchangeName || 'US'})`,
    exchange: meta.fullExchangeName || meta.exchangeName || '',
    currency: meta.currency || 'USD',
    price,
    chgPct: +chgPct.toFixed(2),
    high24h: Number(meta.regularMarketDayHigh || candles.at(-1)?.h || price),
    low24h: Number(meta.regularMarketDayLow || candles.at(-1)?.l || price),
    vol24h: Number(meta.regularMarketVolume || candles.at(-1)?.v || 0),
    candles
  };
}

export async function getMarketKline(rawSymbol, interval = '1D') {
  const inst = resolveInstrument(rawSymbol);
  const validIv = ['15m', '1H', '4H', '1D', '1W'].includes(interval) ? interval : (inst.category === 'crypto' ? '1H' : '1D');
  const cacheKey = `${inst.symbol}_${validIv}`;
  const cached = klineCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < 45 * 1000) {
    return cached.data;
  }

  let payload;
  if (inst.source === 'okx') {
    try {
      payload = await fetchOkxCandles(inst.okxId, validIv);
    } catch (e) {
      if (inst.hlCoin) payload = await fetchHyperliquidCandles(inst.hlCoin, validIv);
      else throw e;
    }
  } else if (inst.source === 'hl') {
    payload = await fetchHyperliquidCandles(inst.hlCoin, validIv);
  } else {
    payload = await fetchYahooCandles(inst.yahooSym, validIv);
  }

  const result = {
    symbol: inst.symbol,
    name: inst.name,
    category: inst.category,
    unit: inst.unit,
    tv: inst.tv,
    interval: validIv,
    updatedAt: new Date().toISOString(),
    ...payload
  };
  klineCache.set(cacheKey, { ts: Date.now(), data: result });
  return result;
}

// =========================================================================
// BATCH QUOTES FOR SECTOR LEADERS & MARKET CENTER LIST
// =========================================================================
export async function getBatchYahooQuotes(symbols = []) {
  const unique = [...new Set(symbols.map(s => s.trim()).filter(Boolean))].slice(0, 40);
  const out = [];
  const res = await Promise.allSettled(unique.map(async sym => {
    const c = quoteCache.get(sym);
    if (c && Date.now() - c.ts < 60 * 1000) return c.data;
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=5d&interval=1d`;
    const json = await fetchJson(url, { headers: BROWSER_HDR });
    const r = json?.chart?.result?.[0];
    if (!r) throw new Error('empty');
    const meta = r.meta || {};
    const closes = (r.indicators?.quote?.[0]?.close || []).filter(v => v != null);
    const price = Number(meta.regularMarketPrice ?? closes.at(-1) ?? 0);
    const prev = Number(closes.length >= 2 ? closes[closes.length - 2] : (meta.previousClose ?? price));
    const chgPct = prev ? ((price - prev) / prev) * 100 : 0;
    const item = {
      symbol: sym,
      name: meta.shortName || sym,
      price: +price.toFixed(2),
      chgPct: +chgPct.toFixed(2),
      volume: Number(meta.regularMarketVolume || 0)
    };
    quoteCache.set(sym, { ts: Date.now(), data: item });
    return item;
  }));
  res.forEach(r => { if (r.status === 'fulfilled') out.push(r.value); });
  return out;
}

export async function getMarketCenterList(dashboardData = null) {
  const cacheKey = '__market_list__';
  const cached = quoteCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < 60 * 1000) return cached.data;

  // Reuse already-fetched live quotes from dashboardData where possible, plus fetch remaining leaders & futures
  const quoteMap = new Map();

  if (dashboardData) {
    for (const r of (dashboardData.futures?.oiRows || [])) {
      quoteMap.set(r.sym, { price: r.price, chgPct: r.chg24, extra: `OI $${(r.oiUsd / 1e9).toFixed(2)}B` });
    }
    if (dashboardData.macro?.ratios?.ethBtc) {
      quoteMap.set('ETH-BTC', { price: dashboardData.macro.ratios.ethBtc.value, chgPct: dashboardData.macro.ratios.ethBtc.chgPct, extra: '汇率' });
    }
    for (const s of (dashboardData.macro?.sectors || [])) {
      quoteMap.set(s.ticker, { price: s.price, chgPct: s.chgPct, extra: '行业ETF' });
    }
    const vix = dashboardData.macro?.vix;
    if (vix) {
      quoteMap.set('VIX',   { price: vix.vix.price,   chgPct: vix.vix.chgPct,   extra: '30D 波动率' });
      quoteMap.set('VIX9D', { price: vix.vix9d.price, chgPct: vix.vix9d.chgPct, extra: '9D 波动率' });
      quoteMap.set('VIX3M', { price: vix.vix3m.price, chgPct: vix.vix3m.chgPct, extra: '3M 波动率' });
    }
    const y = dashboardData.macro?.yields;
    if (y) {
      quoteMap.set('US2Y',  { price: y.y2,        chgPct: y.y2Chg ?? 0,  extra: '短端利率' });
      quoteMap.set('US10Y', { price: y.y10,       chgPct: y.y10Chg ?? 0, extra: '基准利率' });
      quoteMap.set('US30Y', { price: y.y30,       chgPct: y.y30Chg ?? 0, extra: '长端利率' });
      quoteMap.set('DXY',   { price: y.dxy,       chgPct: y.dxyChg ?? 0, extra: '美元指数' });
      quoteMap.set('GOLD',  { price: y.goldPrice, chgPct: y.goldChg ?? 0,extra: '避险锚' });
    }
  }

  // Fetch missing Yahoo quotes in parallel
  const missingItems = MARKET_CATALOG.filter(item => item.source === 'yahoo' && !quoteMap.has(item.symbol));
  if (missingItems.length) {
    const batch = await getBatchYahooQuotes(missingItems.map(i => i.yahooSym));
    const byYahoo = new Map(batch.map(b => [b.symbol, b]));
    for (const item of missingItems) {
      const b = byYahoo.get(item.yahooSym);
      if (b) quoteMap.set(item.symbol, { price: b.price, chgPct: b.chgPct, extra: b.volume ? `量 ${(b.volume / 1e6).toFixed(1)}M` : '' });
    }
  }

  const list = MARKET_CATALOG.map(item => {
    const q = quoteMap.get(item.symbol) || { price: null, chgPct: null, extra: '' };
    return {
      symbol: item.symbol,
      name: item.name,
      category: item.category,
      unit: item.unit,
      tv: item.tv,
      price: q.price,
      chgPct: q.chgPct,
      extra: q.extra
    };
  });

  const payload = { updatedAt: new Date().toISOString(), items: list };
  quoteCache.set(cacheKey, { ts: Date.now(), data: payload });
  return payload;
}
