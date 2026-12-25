import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDashboardData } from '../data/aggregator.js';
import { getMarketCenterList, getMarketKline, getBatchYahooQuotes } from '../data/market.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'docs');
const DATA_DIR = path.join(OUT_DIR, 'data');
const KLINE_DIR = path.join(DATA_DIR, 'klines');

fs.mkdirSync(KLINE_DIR, { recursive: true });

console.log('[build-pages] 1/4 Fetching live dashboard snapshot...');
const dash = await getDashboardData(true);
fs.writeFileSync(path.join(DATA_DIR, 'dashboard.json'), JSON.stringify(dash));

console.log('[build-pages] 2/4 Fetching 49-instrument live Market Center list...');
const mlist = await getMarketCenterList(dash);
fs.writeFileSync(path.join(DATA_DIR, 'market-list.json'), JSON.stringify(mlist));

// Also pre-fetch all sector leader stock quotes for instant static sector drill-down
const leaderSyms = [...new Set((dash.macro?.sectors || []).flatMap(s => s.leaders || []))];
const leaderQuotes = await getBatchYahooQuotes(leaderSyms);
fs.writeFileSync(path.join(DATA_DIR, 'leaders.json'), JSON.stringify({ quotes: leaderQuotes }));

console.log(`[build-pages] 3/4 Fetching real K-lines for ${mlist.items.length} instruments...`);
let okCount = 0;
const concurrency = 6;
const items = mlist.items || [];
for (let i = 0; i < items.length; i += concurrency) {
  const chunk = items.slice(i, i + concurrency);
  await Promise.allSettled(chunk.map(async it => {
    const iv = it.category === 'crypto' ? '1H' : '1D';
    try {
      const k = await getMarketKline(it.symbol, iv);
      fs.writeFileSync(path.join(KLINE_DIR, `${it.symbol}.json`), JSON.stringify(k));
      okCount++;
    } catch (e) {
      console.warn(`  [warn] ${it.symbol}: ${e.message}`);
    }
  }));
}
console.log(`[build-pages] Built ${okCount}/${items.length} real K-line snapshots.`);

console.log('[build-pages] 4/4 Writing docs/index.html & .nojekyll...');
const srcHtml = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
fs.writeFileSync(path.join(OUT_DIR, 'index.html'), srcHtml);
fs.writeFileSync(path.join(OUT_DIR, '.nojekyll'), '');
console.log('[build-pages] Done! Ready for GitHub Pages deployment.');
