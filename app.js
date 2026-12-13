/* GraveWatch — the Solana revival index.
   All price data: CoinGecko API (public endpoints). Holder data: Solana JSON-RPC. */
'use strict';

const CG = 'https://api.coingecko.com/api/v3';
const SOL_RPC_ENDPOINTS = [
  'https://solana-rpc.publicnode.com',
  'https://api.mainnet-beta.solana.com',
  'https://solana.api.onfinality.io/public',
];
const CACHE_TTL = 12 * 60 * 60 * 1000; // 12h
const PAGES = 3; // 300 tokens from the solana-ecosystem category
const STABLES = new Set(['usdt','usdc','usds','dai','fdusd','usde','pyusd','usd1','susds','usdy','usd-coin','tether','first-digital-usd','paypal-usd','true-usd','busd','eurs','eurt','usdd','frax','usdp','gusd','lusd','crvusd','usdx','usdb','usd0','usdtb']);
const MAJORS = new Set(['solana','wrapped-solana','jito-governance-token','jupiter-exchange-solana','raydium','marinade','jito-staked-sol','mantle-staked-sol','blazestake-staked-sol','dogwifcoin','bonk','popcat','pnut','fwog']);

function cacheGet(key) {
  try {
    const v = JSON.parse(localStorage.getItem('gw:' + key));
    if (v && Date.now() - v.t < CACHE_TTL) return v.d;
  } catch (e) {}
  return null;
}
function cacheSet(key, d) {
  try { localStorage.setItem('gw:' + key, JSON.stringify({ t: Date.now(), d })); } catch (e) {}
}
async function cgFetch(path, key) {
  const c = cacheGet(key || path);
  if (c) return c;
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const r = await fetch(CG + path);
      if (r.status === 429 || r.status >= 500) {
        lastErr = new Error(r.status === 429
          ? 'CoinGecko rate limit hit — the free tier allows ~30 calls/min. Wait a minute and reload.'
          : 'CoinGecko API error ' + r.status);
        await new Promise(res => setTimeout(res, 2500 * (attempt + 1)));
        continue;
      }
      if (!r.ok) throw new Error('CoinGecko API error ' + r.status);
      const d = await r.json();
      cacheSet(key || path, d);
      return d;
    } catch (e) {
      lastErr = e;
      await new Promise(res => setTimeout(res, 1500 * (attempt + 1)));
    }
  }
  throw lastErr || new Error('Could not reach the CoinGecko API');
}

async function loadUniverse() {
  const all = [];
  for (let p = 1; p <= PAGES; p++) {
    const key = 'markets:p' + p;
    const part = await cgFetch('/coins/markets?vs_currency=usd&category=solana-ecosystem&order=market_cap_desc&per_page=100&page=' + p + '&price_change_percentage=7d,30d', key);
    if (Array.isArray(part)) all.push(...part);
  }
  return all;
}

/* Fallback: bundled data snapshot, so the page still works if the API is unreachable */
let usingSnapshot = false;
async function loadUniverseOrSnapshot() {
  try {
    const u = await loadUniverse();
    if (u.length) return u;
    throw new Error('empty');
  } catch (e) {
    const r = await fetch('snapshot.json');
    const snap = await r.json();
    usingSnapshot = true;
    return snap.markets;
  }
}

/* Classification */
function classify(t) {
  const dd = -t.ath_change_percentage; // positive = how far below ATH
  const d7 = t.price_change_percentage_7d_in_currency ?? 0;
  const d30 = t.price_change_percentage_30d_in_currency ?? 0;
  if (dd >= 95 && d30 >= 50) return 'reviving';
  if (dd >= 95) return 'grave';
  if (dd >= 80) return 'resting';
  return 'alive';
}
const LABEL = { reviving: ['⚡ Reviving', 'reviving'], grave: ['☠️ In the grave', 'grave'], resting: ['🪦 Resting', 'resting'], alive: ['✅ Alive', 'alive'] };

function fmtPrice(v) {
  if (v == null) return '—';
  if (v >= 1) return '$' + v.toLocaleString('en-US', { maximumFractionDigits: 2 });
  return '$' + v.toPrecision(4);
}
function fmtMcap(v) {
  if (v == null) return '—';
  if (v >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'B';
  if (v >= 1e6) return '$' + (v / 1e6).toFixed(2) + 'M';
  if (v >= 1e3) return '$' + (v / 1e3).toFixed(1) + 'K';
  return '$' + v;
}
function pct(v) {
  if (v == null || isNaN(v)) return '—';
  const s = v >= 0 ? '+' : '';
  const cls = v >= 0 ? 'up' : 'down';
  return `<span class="${cls}">${s}${v.toFixed(1)}%</span>`;
}

/* State */
let universe = [];
let filtered = [];
let tab = 'graveyard';
let sortK = 'ath_change_percentage';
let sortDir = 1;

function applyFilters() {
  const ddMin = parseFloat(document.getElementById('f-drawdown').value);
  const mcMin = parseFloat(document.getElementById('f-mcap').value);
  const noMajor = document.getElementById('f-nomajor').checked;
  filtered = universe.filter(t => {
    const dd = -t.ath_change_percentage;
    if (noMajor && (STABLES.has(t.id) || MAJORS.has(t.id))) return false;
    if (mcMin && (t.market_cap || 0) < mcMin) return false;
    if (tab === 'graveyard') return dd >= ddMin;
    if (tab === 'revivals') return dd >= ddMin && (t.price_change_percentage_30d_in_currency ?? -999) >= 50;
    return true;
  });
  filtered.sort((a, b) => {
    let va = a[sortK], vb = b[sortK];
    if (sortK === 'name') { va = (va || '').toLowerCase(); vb = (vb || '').toLowerCase(); return sortDir * va.localeCompare(vb); }
    va = va ?? -Infinity; vb = vb ?? -Infinity;
    return sortDir * (vb - va);
  });
}

function renderTable() {
  applyFilters();
  const tb = document.querySelector('#tbl tbody');
  tb.innerHTML = filtered.slice(0, 120).map((t, i) => {
    const [lbl, cls] = LABEL[classify(t)];
    return `<tr data-id="${t.id}">
      <td>${i + 1}</td>
      <td><b>${esc(t.name)}</b><span class="sym">${esc((t.symbol || '').toUpperCase())}</span></td>
      <td class="num">${fmtPrice(t.current_price)}</td>
      <td class="num">${pct(t.ath_change_percentage)}</td>
      <td class="num">${pct(t.price_change_percentage_7d_in_currency)}</td>
      <td class="num">${pct(t.price_change_percentage_30d_in_currency)}</td>
      <td class="num">${fmtMcap(t.market_cap)}</td>
      <td><span class="pill ${cls}">${lbl}</span></td>
    </tr>`;
  }).join('');
  const when = usingSnapshot ? 'bundled snapshot (live API unreachable)' : `live data, fetched ${new Date(cacheTs('markets:p1') || Date.now()).toLocaleTimeString()}`;
  document.getElementById('updated').textContent = `${filtered.length} tokens shown · ${when}`;
}
function cacheTs(key) { try { return JSON.parse(localStorage.getItem('gw:' + key)).t; } catch (e) { return null; } }
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

function renderInsights() {
  const pool = universe.filter(t => !STABLES.has(t.id) && !MAJORS.has(t.id) && (t.market_cap || 0) >= 100000);
  const n = pool.length;
  if (!n) return;
  const deep = pool.filter(t => -t.ath_change_percentage >= 95).length;
  const rev30 = pool.filter(t => -t.ath_change_percentage >= 95 && (t.price_change_percentage_30d_in_currency ?? 0) >= 50).length;
  const d7up = pool.filter(t => -t.ath_change_percentage >= 95 && (t.price_change_percentage_7d_in_currency ?? 0) >= 25).length;
  const best = [...pool.filter(t => -t.ath_change_percentage >= 95)].sort((a, b) => (b.price_change_percentage_30d_in_currency ?? -1e9) - (a.price_change_percentage_30d_in_currency ?? -1e9))[0];
  const cards = [
    `<b>${Math.round(100 * deep / n)}%</b> of tracked Solana tokens (mcap ≥ $100k) sit <b>95%+ below their ATH</b> — ${deep} of ${n}.`,
    rev30
      ? `<b>${rev30}</b> of them bounced <b>+50% or more in the last 30 days</b>. That is a ${(100 * rev30 / Math.max(deep, 1)).toFixed(1)}% revival rate for the graveyard.`
      : `None of the buried tokens has bounced +50% in the last 30 days — the graveyard is quiet this month.`,
    d7up
      ? `<b>${d7up}</b> grave tokens moved <b>+25% in the last 7 days</b> — early revival signals to watch.`
      : `No grave tokens are up 25% this week.`,
    best ? `Biggest 30d resurrection right now: <b>${esc(best.name)}</b> (${esc((best.symbol || '').toUpperCase())}) at ${pct(best.price_change_percentage_30d_in_currency)} from ${pct(best.ath_change_percentage)} below ATH.` : ''
  ];
  document.getElementById('insights').innerHTML = cards.filter(Boolean).map(c => `<div class="insight-card">${c}</div>`).join('');
}

/* Solana JSON-RPC with endpoint fallback and retry on 429 */
async function solRpc(method, params) {
  const urls = [...SOL_RPC_ENDPOINTS, ...SOL_RPC_ENDPOINTS]; // 2 passes: rate limits are often transient
  let lastErr;
  for (const url of urls) {
    try {
      const r = await fetch(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
      });
      if (r.status === 429) { lastErr = new Error('rate limited'); await new Promise(res => setTimeout(res, 1500)); continue; }
      const j = await r.json();
      if (j.error) { lastErr = new Error(j.error.message); continue; }
      return j.result;
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('all Solana RPC endpoints failed');
}

/* Detail dialog */
async function showDetail(id) {
  const t = universe.find(x => x.id === id);
  if (!t) return;
  const dlg = document.getElementById('detail');
  document.getElementById('d-name').textContent = `${t.name} (${(t.symbol || '').toUpperCase()})`;
  const body = document.getElementById('d-body');
  body.innerHTML = 'Loading…';
  dlg.showModal();

  const [chart, coin] = await Promise.allSettled([
    cgFetch(`/coins/${id}/market_chart?vs_currency=usd&days=90&interval=daily`, 'chart:' + id),
    cgFetch(`/coins/${id}?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=false`, 'coin:' + id)
  ]);

  let spark = '';
  if (chart.status === 'fulfilled' && chart.value.prices) {
    const pts = chart.value.prices;
    const w = 500, h = 120, min = Math.min(...pts.map(p => p[1])), max = Math.max(...pts.map(p => p[1]));
    const rng = max - min || 1;
    const path = pts.map((p, i) => `${i ? 'L' : 'M'}${(i / (pts.length - 1) * w).toFixed(1)},${(h - (p[1] - min) / rng * (h - 10) - 5).toFixed(1)}`).join('');
    spark = `<svg class="spark" viewBox="0 0 ${w} ${h}"><path d="${path}" fill="none" stroke="var(--accent)" stroke-width="2"/></svg>
      <div class="muted">90-day price, from ${fmtPrice(min)} to ${fmtPrice(max)}</div>`;
  }

  let holderHtml = '<div class="muted">On-chain holder data unavailable.</div>';
  if (coin.status === 'fulfilled') {
    const mint = coin.value.platforms && coin.value.platforms.solana;
    if (mint) {
      try {
        const res = await solRpc('getTokenLargestAccounts', [mint]);
        if (res && res.value) {
          const accs = res.value;
          const supRes = await solRpc('getTokenSupply', [mint]);
          const sup = supRes.value.uiAmount;
          const top10 = accs.slice(0, 10).reduce((s, a) => s + (a.uiAmount || 0), 0);
          const share = sup ? 100 * top10 / sup : 0;
          const bars = accs.slice(0, 10).map(a => `<span style="width:${sup ? 100 * (a.uiAmount || 0) / sup : 0}%"></span>`).join('');
          const healthy = share < 30 ? '✅ Low — revivals have room to run' : share < 60 ? '⚠️ Moderate' : '🚨 High — a few wallets control the float';
          holderHtml = `<div class="stat-row"><span>Top-10 holders (on-chain, Solana)</span><b>${share.toFixed(1)}% of supply</b></div>
            <div class="holder-bar">${bars}</div><div class="muted">${healthy}</div>
            <div class="muted" style="font-size:12px">Mint: <code>${mint}</code></div>`;
        }
      } catch (e) { holderHtml = `<div class="muted">Solana RPC error: ${esc(e.message)}</div>`; }
    } else {
      holderHtml = '<div class="muted">No Solana mint registered on CoinGecko for this token.</div>';
    }
  }

  const dd = -t.ath_change_percentage;
  const athDate = t.ath_date ? new Date(t.ath_date).toLocaleDateString() : '—';
  body.innerHTML = `
    ${spark}
    <div class="stat-row"><span>Current price</span><b>${fmtPrice(t.current_price)}</b></div>
    <div class="stat-row"><span>Drawdown from ATH</span><b>${dd.toFixed(1)}%</b></div>
    <div class="stat-row"><span>ATH (date)</span><b>${fmtPrice(t.ath)} (${athDate})</b></div>
    <div class="stat-row"><span>7d / 30d</span><b>${pct(t.price_change_percentage_7d_in_currency)} / ${pct(t.price_change_percentage_30d_in_currency)}</b></div>
    <div class="stat-row"><span>Market cap</span><b>${fmtMcap(t.market_cap)}</b></div>
    <div style="margin-top:12px">${holderHtml}</div>
    <div class="muted" style="margin-top:10px;font-size:12px">Prices: CoinGecko API. Holders: live Solana RPC read. <a href="https://www.coingecko.com/en/coins/${id}" target="_blank" rel="noopener">Full profile ↗</a></div>`;
}

/* Wire up */
function setTab(name) {
  const b = document.querySelector(`.tab[data-tab="${name}"]`);
  if (!b) return;
  document.querySelectorAll('.tab').forEach(x => x.classList.remove('active'));
  b.classList.add('active');
  tab = name;
  renderTable();
}
function openDetail(id) {
  const t = universe.find(x => x.id === id);
  if (t) showDetail(id);
}

function applyHash() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (!h) return;
  const [cmd, arg] = h.split('=');
  if (cmd === 'tab') setTab(arg);
  if (cmd === 'token' && arg) openDetail(arg);
}
window.addEventListener('hashchange', applyHash);

document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => {
  location.hash = 'tab=' + b.dataset.tab;
}));
['f-drawdown', 'f-mcap', 'f-nomajor'].forEach(id => document.getElementById(id).addEventListener('change', renderTable));
document.querySelectorAll('th.sortable').forEach(th => th.addEventListener('click', () => {
  const k = th.dataset.k;
  sortDir = (k === sortK) ? -sortDir : (k === 'name' ? 1 : -1);
  sortK = k;
  renderTable();
}));
document.querySelector('#tbl tbody').addEventListener('click', e => {
  const tr = e.target.closest('tr[data-id]');
  if (tr) location.hash = 'token=' + tr.dataset.id;
});
document.getElementById('d-close').addEventListener('click', () => {
  history.replaceState(null, '', location.pathname + location.search);
  document.getElementById('detail').close();
});

(async function init() {
  try {
    universe = await loadUniverseOrSnapshot();
    renderInsights();
    renderTable();
    applyHash();
  } catch (e) {
    const el = document.getElementById('error');
    el.hidden = false;
    el.textContent = e.message;
    document.querySelectorAll('.skeleton').forEach(s => s.classList.remove('skeleton'));
  }
})();
