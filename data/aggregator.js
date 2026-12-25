// Zero-dependency real-time cross-market aggregator — 100% live public APIs, zero simulated quotes

const BROWSER_HDR = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept': 'application/json, text/plain, */*',
  'Accept-Language': 'en-US,en;q=0.9'
};

const TIER_TTL = {
  high: 2 * 60 * 1000,       // 2 min: Hyperliquid, OKX, Deribit
  mid:  15 * 60 * 1000,      // 15 min: CNN, Alt.me, Yahoo, DeFiLlama, Polymarket
  low:  6 * 60 * 60 * 1000   // 6 hr: CFTC COT
};

const cache = new Map();
const health = {};

function setHealth(key, name, tier, status, note) {
  health[key] = { key, name, tier, status, note, updatedAt: new Date().toISOString() };
}

async function fetchJson(url, opts = {}, timeoutMs = 7000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...opts, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function cachedFetch(key, name, tier, fetcher, force = false) {
  const entry = cache.get(key);
  const ttl = TIER_TTL[tier] || TIER_TTL.mid;
  if (!force && entry && Date.now() - entry.ts < ttl) {
    return entry.data;
  }
  try {
    const data = await fetcher();
    cache.set(key, { ts: Date.now(), data });
    setHealth(key, name, tier, 'live', '实时 HTTP 200');
    return data;
  } catch (err) {
    if (entry) {
      setHealth(key, name, tier, 'stale', `使用上次真实缓存 (${err.message})`);
      return entry.data;
    }
    setHealth(key, name, tier, 'error', `上游暂不可用 (${err.message})`);
    return null;
  }
}

function ratingCn(score) {
  if (score <= 25) return '极度恐慌';
  if (score <= 45) return '恐慌';
  if (score <= 55) return '中性';
  if (score <= 75) return '贪婪';
  return '极度贪婪';
}

// =========================================================================
// 1. CNN Fear & Greed + 7 Factors + 60-Day History
// =========================================================================
async function fetchCnnFng() {
  const json = await fetchJson('https://production.dataviz.cnn.io/index/fearandgreed/graphdata', {
    headers: { ...BROWSER_HDR, Referer: 'https://edition.cnn.com/markets/fear-and-greed' }
  });
  const fg = json.fear_and_greed;
  if (!fg || fg.score == null) throw new Error('CNN payload missing score');
  const histRaw = json.fear_and_greed_historical?.data || [];
  const history60 = histRaw.slice(-60).map(p => ({ x: p.x, y: Math.round(Number(p.y)) }));

  const factorDefs = [
    ['market_momentum_sp500', '市场动量'],
    ['stock_price_strength',  '股价强度'],
    ['stock_price_breadth',   '市场广度'],
    ['put_call_options',      '期权多空'],
    ['market_volatility_vix', '波动恐慌'],
    ['safe_haven_demand',     '避险需求'],
    ['junk_bond_demand',      '信用利差']
  ];

  const factors = factorDefs.map(([k, label]) => {
    const obj = json[k] || {};
    const score = Math.round(Number(obj.score));
    const h = (obj.data || []).slice(-60).map(p => ({ x: p.x, y: Number(Number(p.y).toFixed(2)) }));
    return { key: k, name: label, score, rating: ratingCn(score), history: h };
  });

  const score = Math.round(Number(fg.score));
  const prev = Math.round(Number(fg.previous_close));
  const week = Math.round(Number(fg.previous_1_week));
  const month = Math.round(Number(fg.previous_1_month));
  return { score, rating: ratingCn(score), prev, delta: score - prev, week, month, history60, factors };
}

// =========================================================================
// 2. Alternative.me Crypto Fear & Greed (60-Day History)
// =========================================================================
async function fetchAltFng() {
  const json = await fetchJson('https://api.alternative.me/fng/?limit=60');
  const rows = json.data || [];
  if (!rows.length) throw new Error('Alt.me empty');
  const latest = Number(rows[0].value);
  const prev = Number(rows[1]?.value ?? latest);
  const week = Number(rows[7]?.value ?? latest);
  const history60 = rows.slice(0, 60).reverse().map(r => ({
    x: Number(r.timestamp) * 1000,
    y: Number(r.value)
  }));
  return { score: latest, rating: ratingCn(latest), prev, delta: latest - prev, week, history60 };
}

// =========================================================================
// 3. Yahoo Finance Real-Time Bundle (VIX, Yields, Ratios, 12 Sector ETFs)
// =========================================================================
async function fetchYahooQuote(symbol, range = '1mo') {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=1d`;
  const json = await fetchJson(url, { headers: BROWSER_HDR });
  const res = json?.chart?.result?.[0];
  if (!res) throw new Error(`No data for ${symbol}`);
  const meta = res.meta || {};
  const closes = (res.indicators?.quote?.[0]?.close || []).filter(v => v != null);
  const ts = res.timestamp || [];
  const price = Number(meta.regularMarketPrice ?? closes[closes.length - 1]);
  const prevClose = Number(closes.length >= 2 ? closes[closes.length - 2] : (meta.previousClose ?? price));
  const chgPct = prevClose ? ((price - prevClose) / prevClose) * 100 : 0;
  const slice = closes.slice(-30);
  const history = slice.map((y, idx) => ({
    x: (ts[ts.length - slice.length + idx] || Date.now() / 1000) * 1000,
    y: Number(y.toFixed(3))
  }));
  return { symbol, price, prevClose, chgPct, history };
}

const SECTOR_META = [
  { ticker: 'XLC',  name: '通讯互联网', leaders: ['META', 'GOOGL', 'NFLX', 'TMUS', 'DIS'] },
  { ticker: 'XLRE', name: '房地产REIT', leaders: ['PLD', 'AMT', 'EQIX', 'WELL', 'SPG'] },
  { ticker: 'XLF',  name: '华尔街金融', leaders: ['BRK-B', 'JPM', 'V', 'MA', 'BAC'] },
  { ticker: 'XLV',  name: '医药医疗',   leaders: ['LLY', 'UNH', 'JNJ', 'ABBV', 'MRK'] },
  { ticker: 'XLE',  name: '传统能源',   leaders: ['XOM', 'CVX', 'COP', 'EOG', 'SLB'] },
  { ticker: 'XLB',  name: '基础材料',   leaders: ['LIN', 'SHW', 'FCX', 'ECL', 'NEM'] },
  { ticker: 'XLU',  name: '电力公用',   leaders: ['NEE', 'SO', 'DUK', 'CEG', 'VST'] },
  { ticker: 'XLP',  name: '必选消费',   leaders: ['COST', 'PG', 'WMT', 'KO', 'PEP'] },
  { ticker: 'XLI',  name: '高端工业',   leaders: ['GE', 'CAT', 'RTX', 'UNP', 'UBER'] },
  { ticker: 'XLY',  name: '可选消费',   leaders: ['AMZN', 'TSLA', 'HD', 'MCD', 'BKNG'] },
  { ticker: 'XLK',  name: '科技软件',   leaders: ['AAPL', 'NVDA', 'MSFT', 'AVGO', 'ORCL'] },
  { ticker: 'SMH',  name: '半导体',     leaders: ['NVDA', 'TSM', 'AVGO', 'AMD', 'ASML'] }
];

async function fetchYahooBundle() {
  const syms = [
    '^VIX9D', '^VIX', '^VIX3M', '^SKEW',
    '2YY=F', '^TNX', '^TYX', 'DX-Y.NYB',
    'GC=F', 'SI=F', 'HG=F', '^NDX', '^GSPC',
    ...SECTOR_META.map(s => s.ticker)
  ];
  const results = await Promise.allSettled(syms.map(s => fetchYahooQuote(s, '1mo')));
  const map = {};
  syms.forEach((s, i) => {
    if (results[i].status === 'fulfilled') map[s] = results[i].value;
  });
  if (Object.keys(map).length < 5) throw new Error('Yahoo bundle returned too few symbols');

  const vix9d = map['^VIX9D'];
  const vix   = map['^VIX'];
  const vix3m = map['^VIX3M'];
  const skew  = map['^SKEW'];

  const y2  = map['2YY=F'];
  const y10 = map['^TNX'];
  const y30 = map['^TYX'];
  const dxy = map['DX-Y.NYB'];

  const xau = map['GC=F'];
  const xag = map['SI=F'];
  const hg  = map['HG=F'];
  const ndx = map['^NDX'];
  const spx = map['^GSPC'];

  const goldSilver = xau && xag ? { value: +(xau.price / xag.price).toFixed(1), chgPct: +(xau.chgPct - xag.chgPct).toFixed(2), marketSymbol: 'GC=F', altSymbol: 'SI=F' } : null;
  const copperGold = hg && xau  ? { value: +((hg.price / xau.price) * 1000).toFixed(2), chgPct: +(hg.chgPct - xau.chgPct).toFixed(2), marketSymbol: 'HG=F', altSymbol: 'GC=F' } : null;
  const ndxSpx     = ndx && spx ? { value: +(ndx.price / spx.price).toFixed(3), chgPct: +(ndx.chgPct - spx.chgPct).toFixed(2), marketSymbol: '^NDX', altSymbol: '^GSPC' } : null;

  const sectors = SECTOR_META
    .filter(meta => map[meta.ticker])
    .map(meta => {
      const q = map[meta.ticker];
      return {
        ticker: meta.ticker,
        marketSymbol: meta.ticker,
        name: meta.name,
        price: Number(q.price.toFixed(2)),
        chgPct: Number(q.chgPct.toFixed(2)),
        leaders: meta.leaders
      };
    }).sort((a, b) => b.chgPct - a.chgPct);

  return {
    vix: (vix9d && vix && vix3m) ? {
      vix9d: { price: +vix9d.price.toFixed(2), chgPct: +vix9d.chgPct.toFixed(2), marketSymbol: '^VIX9D' },
      vix:   { price: +vix.price.toFixed(2),   chgPct: +vix.chgPct.toFixed(2),   marketSymbol: '^VIX', history: vix.history },
      vix3m: { price: +vix3m.price.toFixed(2), chgPct: +vix3m.chgPct.toFixed(2), marketSymbol: '^VIX3M' },
      skew:  skew ? { price: +skew.price.toFixed(1), chgPct: +skew.chgPct.toFixed(2) } : null,
      ratio: +(vix.price / vix3m.price).toFixed(3)
    } : null,
    yields: (y2 && y10 && y30) ? {
      y2: +y2.price.toFixed(3), y2Chg: +y2.chgPct.toFixed(2),
      y10: +y10.price.toFixed(3), y10Chg: +y10.chgPct.toFixed(2),
      y30: +y30.price.toFixed(3), y30Chg: +y30.chgPct.toFixed(2),
      spreadBp: Math.round((y10.price - y2.price) * 100),
      dxy: dxy ? +dxy.price.toFixed(2) : null,
      dxyChg: dxy ? +dxy.chgPct.toFixed(2) : null,
      y10History: y10.history || [],
      goldPrice: xau ? +xau.price.toFixed(1) : null,
      goldChg: xau ? +xau.chgPct.toFixed(2) : null,
      goldHistory: xau?.history || []
    } : null,
    ratios: { goldSilver, copperGold, ndxSpx },
    sectors
  };
}

// =========================================================================
// 4. DeFiLlama Stablecoin Printer & Dominance + Top 8
// =========================================================================
async function fetchStablecoins() {
  const json = await fetchJson('https://stablecoins.llama.fi/stablecoins?includePrices=false');
  const assets = (json.peggedAssets || []).filter(a => a.pegType === 'peggedUSD' || a.circulating?.peggedUSD > 0);
  if (!assets.length) throw new Error('DeFiLlama stablecoins empty');
  let totalNow = 0, total7d = 0, total30d = 0;

  const parsed = assets.map(a => {
    const now = Number(a.circulating?.peggedUSD || 0);
    const prevW = Number(a.circulatingPrevWeek?.peggedUSD || now);
    const prevM = Number(a.circulatingPrevMonth?.peggedUSD || now);
    totalNow += now;
    total7d += prevW;
    total30d += prevM;
    return { name: a.name, symbol: a.symbol, mcap: now, chg7d: now - prevW, chg30d: now - prevM };
  }).sort((a, b) => b.mcap - a.mcap);

  const top8 = parsed.slice(0, 8).map(s => ({
    ...s,
    share: totalNow ? +((s.mcap / totalNow) * 100).toFixed(1) : 0
  }));

  const shareOf = sym => {
    const m = parsed.find(s => s.symbol === sym)?.mcap || 0;
    return totalNow ? +((m / totalNow) * 100).toFixed(1) : 0;
  };
  const usdtPct = shareOf('USDT');
  const usdcPct = shareOf('USDC');
  const usdePct = shareOf('USDe');
  const otherPct = +(Math.max(0, 100 - usdtPct - usdcPct - usdePct)).toFixed(1);

  return {
    totalUsd: totalNow,
    chg7dUsd: totalNow - total7d,
    chg30dUsd: totalNow - total30d,
    dominance: [
      { symbol: 'USDT', pct: usdtPct },
      { symbol: 'USDC', pct: usdcPct },
      { symbol: 'USDe', pct: usdePct },
      { symbol: '其他', pct: otherPct }
    ],
    top8
  };
}

// =========================================================================
// 5. Polymarket: FOMC Meetings + Hot Macro/Crypto Predictions
// =========================================================================
function parseOutcomeProbs(market) {
  try {
    const outcomes = typeof market.outcomes === 'string' ? JSON.parse(market.outcomes) : (market.outcomes || []);
    const prices = typeof market.outcomePrices === 'string' ? JSON.parse(market.outcomePrices) : (market.outcomePrices || []);
    return outcomes.map((o, i) => ({ label: o, pct: +(Number(prices[i] || 0) * 100).toFixed(1) }));
  } catch { return []; }
}

function cnFedOutcome(title) {
  const t = (title || '').toLowerCase();
  if (t.includes('no change')) return '维持不变';
  if (t.includes('decrease') && t.includes('50')) return '降息 50+bp';
  if (t.includes('decrease') && t.includes('25')) return '降息 25bp';
  if (t.includes('increase') && t.includes('50')) return '加息 50+bp';
  if (t.includes('increase') && t.includes('25')) return '加息 25bp';
  return title;
}

async function fetchPolymarket() {
  const [fedRes, hotRes] = await Promise.allSettled([
    fetchJson('https://gamma-api.polymarket.com/events?active=true&closed=false&limit=50&tag_slug=fed-rates'),
    fetchJson('https://gamma-api.polymarket.com/events?active=true&closed=false&limit=35&order=volume24hr&ascending=false')
  ]);

  const fedEvents = fedRes.status === 'fulfilled' ? fedRes.value : [];
  const hotEvents = hotRes.status === 'fulfilled' ? hotRes.value : [];

  const fomcMeetings = fedEvents
    .filter(e => /fed decision in/i.test(e.title || '') && Array.isArray(e.markets) && e.markets.length >= 3)
    .slice(0, 3)
    .map(e => {
      const mMatch = (e.title || '').match(/in\s+([A-Za-z]+)(?:\s+(\d{4}))?/i);
      const monthMap = { January:'1月', February:'2月', March:'3月', April:'4月', May:'5月', June:'6月', July:'7月', August:'8月', September:'9月', October:'10月', November:'11月', December:'12月' };
      const mCn = mMatch ? (monthMap[mMatch[1]] || mMatch[1]) : '下次';
      const yr = mMatch?.[2] || '2027';
      const outcomes = e.markets.map(m => {
        const probs = parseOutcomeProbs(m);
        const yes = probs.find(p => p.label.toLowerCase() === 'yes')?.pct ?? 0;
        const name = cnFedOutcome(m.groupItemTitle || m.question);
        let tone = 'gold';
        if (name.includes('加息')) tone = 'green';
        else if (name.includes('降息')) tone = 'red';
        return { label: name, pct: yes, tone };
      }).sort((a, b) => b.pct - a.pct);

      return {
        id: e.id,
        tabLabel: `${yr}年${mCn}`,
        title: `${yr}年${mCn}议息决议`,
        vol24h: Number(e.volume24hr || 0),
        totalVol: Number(e.volume || 0),
        slug: e.slug,
        outcomes
      };
    });

  const combinedHot = [...hotEvents, ...fedEvents].filter((e, idx, arr) => arr.findIndex(x => x.id === e.id) === idx);
  const scoredHot = combinedHot
    .filter(e => Array.isArray(e.markets) && e.markets.length > 0 && Number(e.volume24hr || 0) > 5000)
    .filter(e => !/nfl|nba|soccer|football|tennis|champions league|premier league|mlb|nhl|ufc|dota|valorant|cs2|csgo|esports|bo3|bo5|\bvs\b|match|open:|cup /i.test((e.title || '') + ' ' + (e.slug || '')))
    .filter(e => !/fed decision in/i.test(e.title || ''))
    .slice(0, 5)
    .map(e => {
      const t = (e.title || '').toLowerCase();
      let tag = '全球宏观', relatedSymbol = null;
      if (/bitcoin|btc/.test(t)) { tag = 'BTC定价'; relatedSymbol = 'BTC'; }
      else if (/ethereum|eth/.test(t)) { tag = 'ETH预测'; relatedSymbol = 'ETH'; }
      else if (/crypto|token|solana/.test(t)) { tag = '加密预测'; relatedSymbol = 'SOL'; }
      else if (/oil|iran|strait|hormuz/.test(t)) { tag = '地缘原油'; relatedSymbol = 'CL=F'; }
      else if (/apple|nvidia|tesla|largest company/.test(t)) { tag = '科技龙头'; relatedSymbol = 'AAPL'; }

      const subMarkets = e.markets.map(m => {
        const probs = parseOutcomeProbs(m);
        const yes = probs.find(p => p.label.toLowerCase() === 'yes')?.pct ?? (probs[0]?.pct ?? 0);
        return { label: m.groupItemTitle || (probs[0]?.label || 'Yes'), pct: yes, vol24h: Number(m.volume24hr || 0) };
      }).sort((a, b) => b.pct - a.pct);

      const lead = subMarkets[0] || { label: 'Yes', pct: 50 };
      return {
        id: e.id, tag, relatedSymbol, title: e.title,
        leadLabel: lead.label, leadPct: lead.pct,
        vol24h: Number(e.volume24hr || 0), totalVol: Number(e.volume || 0),
        url: `https://polymarket.com/event/${e.slug}`,
        subMarkets: subMarkets.slice(0, 6)
      };
    });

  return { fomcMeetings, predictions: scoredHot };
}

// =========================================================================
// 6. Hyperliquid + OKX: 100% REAL Perps OI, 24h OI Chg, Funding, Liquidations, Top Trader vs Retail & Taker
// =========================================================================
function ratioToLongPct(r) {
  const n = Number(r);
  if (!Number.isFinite(n) || n <= 0) return null;
  return +((n / (1 + n)) * 100).toFixed(1);
}

async function fetchSmartCoinMetrics(coin) {
  const inst = `${coin}-USDT-SWAP`;
  const [topPos, topAcc, retailAcc, taker, oiHist] = await Promise.allSettled([
    fetchJson(`https://www.okx.com/api/v5/rubik/stat/contracts/long-short-position-ratio-contract-top-trader?instId=${inst}&period=1H&limit=3`),
    fetchJson(`https://www.okx.com/api/v5/rubik/stat/contracts/long-short-account-ratio-contract-top-trader?instId=${inst}&period=1H&limit=3`),
    fetchJson(`https://www.okx.com/api/v5/rubik/stat/contracts/long-short-account-ratio?ccy=${coin}&period=1H`),
    fetchJson(`https://www.okx.com/api/v5/rubik/stat/taker-volume-contract?instId=${inst}&period=1H&limit=3`),
    fetchJson(`https://www.okx.com/api/v5/rubik/stat/contracts/open-interest-volume?ccy=${coin}&period=1H`)
  ]);

  const topPosLong = topPos.status === 'fulfilled' ? ratioToLongPct(topPos.value?.data?.[0]?.[1]) : null;
  const topAccLong = topAcc.status === 'fulfilled' ? ratioToLongPct(topAcc.value?.data?.[0]?.[1]) : null;
  const retailLong = retailAcc.status === 'fulfilled' ? ratioToLongPct(retailAcc.value?.data?.[0]?.[1]) : null;

  let takerBuyPct = null;
  if (taker.status === 'fulfilled' && taker.value?.data?.length) {
    // OKX taker-volume-contract returns [ts, sellVol, buyVol]
    const sellVol = Number(taker.value.data[0][1] || 0);
    const buyVol = Number(taker.value.data[0][2] || 0);
    if (sellVol + buyVol > 0) takerBuyPct = +((buyVol / (sellVol + buyVol)) * 100).toFixed(1);
  }

  let oiChg24 = null;
  if (oiHist.status === 'fulfilled' && oiHist.value?.data?.length >= 25) {
    const nowOi = Number(oiHist.value.data[0][1]);
    const prevOi = Number(oiHist.value.data[24][1]);
    if (prevOi > 0) oiChg24 = +(((nowOi - prevOi) / prevOi) * 100).toFixed(2);
  }

  return { topPosLong, topAccLong, retailLong, takerBuyPct, oiChg24 };
}

async function fetchFutures() {
  const [hlRes, okxOiRes, okxLiqBtc, okxLiqEth, okxLiqSol, smBtc, smEth, smSol, smXrp, smDoge] = await Promise.allSettled([
    fetchJson('https://api.hyperliquid.xyz/info', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'metaAndAssetCtxs' })
    }),
    fetchJson('https://www.okx.com/api/v5/public/open-interest?instType=SWAP'),
    fetchJson('https://www.okx.com/api/v5/public/liquidation-orders?instType=SWAP&uly=BTC-USDT&state=filled&limit=10'),
    fetchJson('https://www.okx.com/api/v5/public/liquidation-orders?instType=SWAP&uly=ETH-USDT&state=filled&limit=10'),
    fetchJson('https://www.okx.com/api/v5/public/liquidation-orders?instType=SWAP&uly=SOL-USDT&state=filled&limit=10'),
    fetchSmartCoinMetrics('BTC'),
    fetchSmartCoinMetrics('ETH'),
    fetchSmartCoinMetrics('SOL'),
    fetchSmartCoinMetrics('XRP'),
    fetchSmartCoinMetrics('DOGE')
  ]);

  const hlMap = {};
  if (hlRes.status === 'fulfilled' && Array.isArray(hlRes.value) && hlRes.value.length === 2) {
    const univ = hlRes.value[0]?.universe || [];
    const ctxs = hlRes.value[1] || [];
    univ.forEach((u, i) => { if (ctxs[i]) hlMap[u.name] = ctxs[i]; });
  }

  const okxOiMap = {};
  if (okxOiRes.status === 'fulfilled') {
    for (const d of (okxOiRes.value?.data || [])) {
      const m = d.instId?.match(/^([A-Z]+)-USDT-SWAP$/);
      if (m) okxOiMap[m[1]] = Number(d.oiCcy || 0);
    }
  }

  const smMap = {
    BTC: smBtc.status === 'fulfilled' ? smBtc.value : {},
    ETH: smEth.status === 'fulfilled' ? smEth.value : {},
    SOL: smSol.status === 'fulfilled' ? smSol.value : {},
    XRP: smXrp.status === 'fulfilled' ? smXrp.value : {},
    DOGE: smDoge.status === 'fulfilled' ? smDoge.value : {}
  };

  const tracked = ['BTC', 'ETH', 'SOL', 'HYPE', 'XRP', 'DOGE'];
  const oiRows = tracked.map(sym => {
    const c = hlMap[sym];
    const price = Number(c?.markPx || 0);
    const prev = Number(c?.prevDayPx || price);
    const chg24 = prev ? ((price - prev) / prev) * 100 : 0;
    const hlOiUsd = Number(c?.openInterest || 0) * price;
    const okxOiUsd = (okxOiMap[sym] || 0) * price;
    const totalOiUsd = hlOiUsd + okxOiUsd;
    const funding8h = c?.funding !== undefined ? +(Number(c.funding) * 100 * 8).toFixed(4) : null;
    const annualizedPrem = c?.premium !== undefined ? +(Number(c.premium) * 100 * 365 * 0.25).toFixed(1) : null;
    const oiChg24 = smMap[sym]?.oiChg24 ?? null;

    let regime = '结构观察';
    if (oiChg24 != null) {
      if (chg24 >= 0 && oiChg24 >= 0) regime = '多头增仓上攻';
      else if (chg24 >= 0 && oiChg24 < 0) regime = '空头回补';
      else if (chg24 < 0 && oiChg24 < 0) regime = '多头踩踏减仓';
      else regime = '空头加仓打压';
    } else if (funding8h != null) {
      regime = funding8h >= 0.02 ? '多头拥挤' : funding8h < 0 ? '负费率逼空' : '杠杆温和';
    }

    return {
      sym, marketSymbol: sym,
      price, chg24: +chg24.toFixed(2),
      oiUsd: totalOiUsd, oiChg24,
      funding: funding8h, basis: annualizedPrem, regime
    };
  }).filter(r => r.price > 0);

  const btcPx = hlMap['BTC'] ? Number(hlMap['BTC'].markPx) : 0;
  const ethPx = hlMap['ETH'] ? Number(hlMap['ETH'].markPx) : 0;
  const solPx = hlMap['SOL'] ? Number(hlMap['SOL'].markPx) : 0;
  const btcPrev = hlMap['BTC'] ? Number(hlMap['BTC'].prevDayPx) : btcPx;
  const ethPrev = hlMap['ETH'] ? Number(hlMap['ETH'].prevDayPx) : ethPx;
  const ethBtc = btcPx && ethPx ? {
    value: +(ethPx / btcPx).toFixed(4),
    chgPct: (btcPrev && ethPrev) ? +((((ethPx / btcPx) - (ethPrev / btcPrev)) / (ethPrev / btcPrev)) * 100).toFixed(2) : 0,
    marketSymbol: 'ETH-BTC'
  } : null;

  // Real OKX Liquidation Orders across BTC, ETH, SOL
  const liqOrders = [];
  let longUsd = 0, shortUsd = 0;
  const liqSets = [
    [okxLiqBtc, 'BTC-USDT', 'BTC', btcPx, 0.01],
    [okxLiqEth, 'ETH-USDT', 'ETH', ethPx, 0.1],
    [okxLiqSol, 'SOL-USDT', 'SOL', solPx, 1]
  ];
  for (const [res, pair, marketSymbol, refPx, ctVal] of liqSets) {
    if (res.status !== 'fulfilled') continue;
    for (const block of (res.value?.data || [])) {
      for (const det of (block.details || [])) {
        const bkPx = Number(det.bkPx || refPx);
        const sz = Number(det.sz || 0);
        const usd = sz * ctVal * bkPx;
        if (!usd) continue;
        const side = det.posSide === 'long' || det.side === 'sell' ? 'long' : 'short';
        if (side === 'long') longUsd += usd;
        else shortUsd += usd;
        liqOrders.push({ sym: pair, marketSymbol, side, px: bkPx, usd, ts: Number(det.ts || Date.now()) });
      }
    }
  }
  liqOrders.sort((a, b) => b.ts - a.ts);

  return {
    exchanges: [
      { name: 'Hyperliquid', ok: hlRes.status === 'fulfilled' },
      { name: 'OKX', ok: okxOiRes.status === 'fulfilled' }
    ],
    oiRows,
    ethBtc,
    liquidations: { longUsd, shortUsd, feed: liqOrders.slice(0, 8) },
    smartMoney: {
      BTC: { ...smMap.BTC, marketSymbol: 'BTC' },
      ETH: { ...smMap.ETH, marketSymbol: 'ETH' },
      SOL: { ...smMap.SOL, marketSymbol: 'SOL' }
    }
  };
}

// =========================================================================
// 7. Deribit: Live DVOL + Options Chain Max Pain & OI Wall
// =========================================================================
async function fetchDeribitCurrency(currency) {
  const now = Date.now();
  const [optRes, dvolRes] = await Promise.allSettled([
    fetchJson(`https://www.deribit.com/api/v2/public/get_book_summary_by_currency?currency=${currency}&kind=option`),
    fetchJson(`https://www.deribit.com/api/v2/public/get_volatility_index_data?currency=${currency}&resolution=3600&start_timestamp=${now - 48 * 3600 * 1000}&end_timestamp=${now}`)
  ]);

  let dvol = null, dvolChg = null, dvolHistory = [];
  if (dvolRes.status === 'fulfilled' && dvolRes.value?.result?.data?.length) {
    const arr = dvolRes.value.result.data;
    dvol = +Number(arr[arr.length - 1][4]).toFixed(1);
    const prev = Number(arr[Math.max(0, arr.length - 25)][4]);
    dvolChg = prev ? +(((dvol - prev) / prev) * 100).toFixed(2) : 0;
    dvolHistory = arr.slice(-24).map(r => ({ x: r[0], y: +Number(r[4]).toFixed(2) }));
  }

  const list = optRes.status === 'fulfilled' ? (optRes.value?.result || []) : [];
  const byExp = {};
  let spot = 0;
  for (const item of list) {
    const parts = (item.instrument_name || '').split('-');
    if (parts.length !== 4) continue;
    const [, exp, strikeStr, cp] = parts;
    const k = Number(strikeStr);
    const oi = Number(item.open_interest || 0);
    if (!spot && item.underlying_price) spot = Number(item.underlying_price);
    if (!byExp[exp]) byExp[exp] = { exp, totalOi: 0, strikes: {} };
    if (!byExp[exp].strikes[k]) byExp[exp].strikes[k] = { k, call: 0, put: 0 };
    if (cp === 'C') byExp[exp].strikes[k].call += oi;
    else byExp[exp].strikes[k].put += oi;
    byExp[exp].totalOi += oi;
  }

  function solveExpiry(bucket) {
    const all = Object.values(bucket.strikes).sort((a, b) => a.k - b.k);
    let bestK = spot, minPain = Infinity;
    for (const s of all) {
      let pain = 0;
      for (const o of all) {
        if (s.k > o.k) pain += (s.k - o.k) * o.call;
        if (s.k < o.k) pain += (o.k - s.k) * o.put;
      }
      if (pain < minPain) { minPain = pain; bestK = s.k; }
    }
    let callWall = all[0] || { k: spot, call: 0 }, putWall = all[0] || { k: spot, put: 0 };
    let totalCall = 0, totalPut = 0;
    for (const s of all) {
      totalCall += s.call;
      totalPut += s.put;
      if (s.call > callWall.call) callWall = s;
      if (s.put > putWall.put) putWall = s;
    }
    const loK = Math.min(spot * 0.80, putWall.k, bestK);
    const hiK = Math.max(spot * 1.20, callWall.k, bestK);
    const near = all.filter(s => s.k >= loK && s.k <= hiK && (s.call + s.put) > 0);
    const step = Math.max(1, Math.floor(near.length / 9));
    const picked = new Map();
    near.forEach((s, idx) => {
      if (idx % step === 0 || s.k === bestK || s.k === callWall.k || s.k === putWall.k) {
        picked.set(s.k, s);
      }
    });
    const sampled = [...picked.values()].sort((a, b) => a.k - b.k).slice(0, 12);
    return {
      exp: bucket.exp, spot: Math.round(spot), maxPain: bestK,
      callWall: callWall.k, callOi: Math.round(callWall.call),
      putWall: putWall.k, putOi: Math.round(putWall.put),
      pcr: totalCall > 0 ? +(totalPut / totalCall).toFixed(2) : 0,
      notionalUsd: (totalCall + totalPut) * spot,
      strikes: sampled
    };
  }

  const ranked = Object.values(byExp).sort((a, b) => b.totalOi - a.totalOi);
  return {
    marketSymbol: currency,
    dvol, dvolChg, dvolHistory,
    major: ranked[0] ? solveExpiry(ranked[0]) : null,
    second: ranked[1] ? solveExpiry(ranked[1]) : (ranked[0] ? solveExpiry(ranked[0]) : null)
  };
}

async function fetchDeribit() {
  const [btc, eth] = await Promise.all([fetchDeribitCurrency('BTC'), fetchDeribitCurrency('ETH')]);
  return { BTC: btc, ETH: eth };
}

// =========================================================================
// 8. CFTC COT Official Weekly Institutional Positioning (with marketSymbol links)
// =========================================================================
async function fetchCftc() {
  const finUrl = 'https://publicreporting.cftc.gov/resource/gpe5-46if.json?$limit=120&$order=report_date_as_yyyy_mm_dd%20DESC';
  const rows = await fetchJson(finUrl);
  const wanted = [
    { match: 'NASDAQ MINI',    label: '纳指 100 (NQ)', marketSymbol: 'NQ=F' },
    { match: 'E-MINI S&P 500', label: '标普 500 (ES)', marketSymbol: 'ES=F' },
    { match: 'BITCOIN - CHICAGO', label: 'CME 比特币', marketSymbol: 'BTC=F' },
    { match: 'EURO FX - CHICAGO', label: '欧元期货 (6E)', marketSymbol: '6E=F' },
    { match: 'UST 10Y NOTE',   label: '10Y 美债期货', marketSymbol: 'ZN=F' }
  ];
  const asOf = rows[0]?.report_date_as_yyyy_mm_dd?.slice(0, 10) || '--';
  const out = [];
  for (const w of wanted) {
    const r = rows.find(x => (x.market_and_exchange_names || '').toUpperCase().includes(w.match));
    if (!r) continue;
    const oi = Number(r.open_interest_all || 1);
    const amNet = ((Number(r.asset_mgr_positions_long || 0) - Number(r.asset_mgr_positions_short || 0)) / oi) * 100;
    const amChg = ((Number(r.change_in_asset_mgr_long || 0) - Number(r.change_in_asset_mgr_short || 0)) / oi) * 100;
    const hfNet = ((Number(r.lev_money_positions_long || 0) - Number(r.lev_money_positions_short || 0)) / oi) * 100;
    const hfChg = ((Number(r.change_in_lev_money_long || 0) - Number(r.change_in_lev_money_short || 0)) / oi) * 100;
    let tag = '多空均衡';
    if (amChg > 0.5 && hfChg > 0.5) tag = '机构共振加多';
    else if (amNet > 10 && hfNet < -10) tag = '资管多/对冲空';
    else if (amChg < -0.5) tag = '资管减仓';
    else if (amChg > 0.5) tag = '资管增仓';
    out.push({
      name: w.label, marketSymbol: w.marketSymbol,
      amNet: +amNet.toFixed(1), amChg: +amChg.toFixed(1),
      hfNet: +hfNet.toFixed(1), hfChg: +hfChg.toFixed(1),
      tag
    });
  }
  return { asOf, rows: out };
}

// =========================================================================
// MAIN AGGREGATED PAYLOAD
// =========================================================================
export async function getDashboardData(force = false) {
  const [cnn, alt, yahoo, stables, poly, futures, deribit, cftc] = await Promise.all([
    cachedFetch('cnn', 'CNN 美股恐慌贪婪 (7维)', 'mid', fetchCnnFng, force),
    cachedFetch('alt', 'Alternative.me 加密情绪', 'mid', fetchAltFng, force),
    cachedFetch('yahoo', 'Yahoo 波动率/美债/比值/板块', 'mid', fetchYahooBundle, force),
    cachedFetch('stables', 'DeFiLlama 稳定币印钞机', 'mid', fetchStablecoins, force),
    cachedFetch('poly', 'Polymarket FOMC & 宏观预测', 'mid', fetchPolymarket, force),
    cachedFetch('futures', 'Hyperliquid + OKX 合约/爆仓/大户', 'high', fetchFutures, force),
    cachedFetch('deribit', 'Deribit 期权链 & DVOL', 'high', fetchDeribit, force),
    cachedFetch('cftc', 'CFTC COT 机构周报', 'low', fetchCftc, force)
  ]);

  return {
    generatedAt: new Date().toISOString(),
    health: Object.values(health),
    macro: {
      cnn,
      alt,
      vix: yahoo?.vix || null,
      dvol: {
        btc: deribit?.BTC?.dvol ?? null,
        btcChg: deribit?.BTC?.dvolChg ?? null,
        btcHistory: deribit?.BTC?.dvolHistory ?? [],
        eth: deribit?.ETH?.dvol ?? null,
        ethChg: deribit?.ETH?.dvolChg ?? null,
        ethHistory: deribit?.ETH?.dvolHistory ?? []
      },
      ratios: {
        goldSilver: yahoo?.ratios?.goldSilver || null,
        copperGold: yahoo?.ratios?.copperGold || null,
        ndxSpx:     yahoo?.ratios?.ndxSpx     || null,
        ethBtc:     futures?.ethBtc           || null
      },
      stables,
      fomcMeetings: poly?.fomcMeetings || [],
      yields: yahoo?.yields || null,
      predictions: poly?.predictions || [],
      sectors: yahoo?.sectors || []
    },
    futures: {
      exchanges: futures?.exchanges || [],
      oiRows: futures?.oiRows || [],
      liquidations: futures?.liquidations || { longUsd: 0, shortUsd: 0, feed: [] },
      smartMoney: futures?.smartMoney || {},
      cftc: cftc || { asOf: '--', rows: [] }
    },
    options: {
      BTC: deribit?.BTC || null,
      ETH: deribit?.ETH || null
    }
  };
}

export function getHealthStatus() {
  return Object.values(health);
}
