// Pulls the latest numbers (and, with --shots, a fresh screenshot) from projects that publish
// their own data, so the portfolio shows what those sites show today: D1 Hoops' model numbers
// and the public stats on my Polymarket US profile.
//
//   node scripts/refresh-live.mjs           numbers only  -> src/data/live.json
//   node scripts/refresh-live.mjs --shots   numbers + screenshots -> src/assets/shots/
//
// Runs in the deploy workflow before every build (on push, daily, and when a project pings).
// If a source is down, the committed snapshot stays and the build goes ahead.
import fs from 'node:fs/promises';

const OUT = 'src/data/live.json';
const HUB = 'https://shaincarrasco.github.io/Sports-Analytics/';
const D1 = `${HUB}d1-hoops/`;
const TENNIS = `${HUB}tennis/`;

const live = JSON.parse(await fs.readFile(OUT, 'utf8').catch(() => '{}'));

async function json(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`${url} -> ${r.status}`);
  return r.json();
}

const pct = (x) => `${(x * 100).toFixed(1)}%`;
const fmt = (n) => n.toLocaleString('en-US');

try {
  const m = await json(`${D1}data/model-2027.json`);
  const bt = m.backtest?.all;
  if (!bt?.games || !m.rankedTeams) throw new Error('model-2027.json is missing backtest or rankedTeams');
  live['d1-hoops'] = {
    asOf: m.updatedAt,
    source: `${D1}data/model-2027.json`,
    metrics: [
      { value: pct(bt.accuracy), label: `of ${fmt(bt.games)} out-of-sample game picks right this season (walk-forward backtest)`, kind: 'measured' },
      { value: String(m.rankedTeams), label: 'Division I teams rated by the model, refreshed hourly in season', kind: 'measured' },
      { value: bt.marginMAE.toFixed(1), label: 'points mean absolute error on the predicted margin', kind: 'measured' },
    ],
  };
  try {
    // Baseline, the tennis site in the same repo, publishes its own walk-forward backtest.
    const t = await json(`${TENNIS}data/app/model.json`);
    const o = t.overall;
    if (o?.n && o.accuracy) {
      live['d1-hoops'].metrics.push({ value: pct(o.accuracy), label: `of ${fmt(o.n)} pro tennis matches called right by Baseline's model, walk-forward (plain Elo: ${pct(o.baseline_elo_accuracy)})`, kind: 'measured', source: `${TENNIS}data/app/model.json` });
    }
  } catch (e) {
    console.warn('tennis: skipped.', e.message);
  }
  console.log('d1-hoops', live['d1-hoops'].metrics.map((x) => x.value).join(' | '));
} catch (e) {
  console.warn('d1-hoops: kept the committed numbers.', e.message);
}

// Polymarket US has no public API for accounts, but public profiles are server-rendered
// with their stats embedded in the page's React payload. Read that, nothing else.
const PM_USER = 'chic';
const PM_URL = `https://polymarket.us/profile/@${PM_USER}`;
try {
  const r = await fetch(PM_URL, { headers: { 'User-Agent': 'Mozilla/5.0 (portfolio stats; +https://shaincarrasco.github.io)' }, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`${PM_URL} -> ${r.status}`);
  const html = await r.text();
  const rsc = [...html.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)].map((m) => JSON.parse(`"${m[1]}"`)).join('');
  const at = rsc.indexOf('{"page":{"userId"');
  if (at < 0) throw new Error('profile payload not found (page layout changed?)');
  const page = rawJson(rsc.slice(at)).page;
  if (page.username !== PM_USER) throw new Error(`profile is ${page.username}, expected ${PM_USER}`);
  const st = page.stats ?? {};
  const money = (t) => (typeof t === 'string' ? t.replace(/^\$\$/, '$') : null);
  live.polymarket = {
    asOf: new Date().toISOString(),
    url: PM_URL,
    username: page.username,
    joined: page.joined ?? null,
    pnl: st.pnl ? { text: st.pnl.text, direction: st.pnl.direction } : null,
    volume: money(st.volume),
    week: st.week
      ? {
          pnl: st.week.pnl ? { text: st.week.pnl.text, direction: st.week.pnl.direction } : null,
          trend: (st.week.trend ?? []).map((p) => ({ at: p.at, pnl: Math.round(p.pnl * 100) / 100 })),
          bestDay: st.week.bestDay ?? null,
        }
      : null,
    openPositions: page.positions?.totalCount ?? null,
  };
  console.log('polymarket', live.polymarket.pnl?.text, live.polymarket.volume, `${live.polymarket.week?.trend.length ?? 0} trend points`);
} catch (e) {
  console.warn('polymarket: kept the committed numbers.', e.message);
}

/** Parse the first complete JSON value at the start of s, ignoring what follows. */
function rawJson(s) {
  let depth = 0, inStr = false, esc = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{' || c === '[') depth++;
    else if ((c === '}' || c === ']') && --depth === 0) return JSON.parse(s.slice(0, i + 1));
  }
  throw new Error('unterminated JSON');
}

await fs.writeFile(OUT, JSON.stringify(live, null, 2) + '\n');

if (process.argv.includes('--shots')) {
  try {
    const { chromium } = await import('@playwright/test');
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: 'dark' });
    await page.goto(D1, { waitUntil: 'networkidle', timeout: 60_000 });
    // Close the first-visit explainer so the shot shows the product, not the onboarding note.
    await page.getByRole('button', { name: /close|dismiss/i }).first().click({ timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await page.screenshot({ path: 'src/assets/shots/d1-hoops.png' });
    await browser.close();
    console.log('d1-hoops screenshot refreshed');
  } catch (e) {
    console.warn('d1-hoops: kept the committed screenshot.', e.message);
  }
}
