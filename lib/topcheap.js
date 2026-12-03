// "Top cheap options": turn one ticker's /api/options payload into analyzed
// candidate contracts, then filter / rank / diversify across many tickers.
// Pure functions, no I/O.
//
// Cheap volatility alone is not enough (a cheap long-shot is just a cheaper
// bad bet — see lib/analysis.js), so every candidate is run through the same
// verdict engine as the Screener and must clear a minimum chance of profit.

import { analyze } from './analysis.js';
import { PERIODS } from './periods.js';
import { pegOk } from './valuation.js';

// Delta window, like the delta filter in Barchart-style option screeners:
// below MIN the strike is a lottery ticket with no payoff sensitivity; above
// MAX it is deep in the money, i.e. a stock substitute with a huge premium
// rather than a "cheap option". Without the upper bound, the lowest IV/HV is
// dominated by 2-year deep-ITM puts.
const MIN_DELTA = 0.2;
const MAX_DELTA = 0.7;

function ivRankFromBand(iv, band) {
  if (!band || band.max <= band.min) return null;
  return Math.max(0, Math.min(100, ((iv - band.min) / (band.max - band.min)) * 100));
}

export function candidatesFor(data, { rate, comm, lang }) {
  const hvPct = data.hv?.hv30 ? data.hv.hv30 * 100 : data.hv?.hv20 ? data.hv.hv20 * 100 : null;
  const out = [];
  for (const r of data.rows || []) {
    const d = Math.abs(r.delta);
    if (r.ivHv == null || !(r.premium > 0) || d < MIN_DELTA || d > MAX_DELTA) continue;
    const a = analyze({
      type: r.type,
      spot: data.spot,
      strike: r.strike,
      premium: r.premium,
      dteDays: r.dte,
      ivPct: r.iv * 100,
      hvPct,
      ivRankPct: ivRankFromBand(r.iv, data.hv?.band52w),
      ratePct: rate,
      commission: comm,
      contracts: 1,
      driftMode: 'rf',
      lang,
    });
    out.push({
      ...r,
      ticker: data.ticker,
      name: data.name,
      spot: data.spot,
      fundamentals: data.fundamentals || null,
      pop: a.pop,
      dealScore: a.verdict.score,
      dealBadge: a.verdict.badge,
      dealTone: a.verdict.badgeTone,
    });
  }
  return out;
}

const SORTERS = {
  cheapest: (a, b) => a.ivHv - b.ivHv,
  chance: (a, b) => b.pop - a.pop,
  deal: (a, b) => b.dealScore - a.dealScore || a.ivHv - b.ivHv,
};

export function pickTop(
  candidates,
  { side = 'all', period = 'all', minPop = 0.3, pegFilter = false, sort = 'cheapest', perTicker = 2, limit = 25 } = {}
) {
  const bucket = PERIODS.find((p) => p.id === period);
  const eligible = candidates.filter(
    (c) =>
      (side === 'all' || c.type === side) &&
      (!bucket || (c.dte >= bucket.dteMin && c.dte <= bucket.dteMax)) &&
      c.pop >= minPop &&
      (!pegFilter || pegOk(c.fundamentals))
  );
  eligible.sort(SORTERS[sort] || SORTERS.cheapest);

  // Diversify: at most `perTicker` rows per symbol, and never two strikes of
  // the same ticker/side/expiry (they're near-duplicates), so one name can't
  // fill the whole list.
  const seen = {};
  const taken = new Set();
  const out = [];
  for (const c of eligible) {
    const slot = `${c.ticker}|${c.type}|${c.expiration}`;
    if (taken.has(slot)) continue;
    if ((seen[c.ticker] || 0) >= perTicker) continue;
    taken.add(slot);
    seen[c.ticker] = (seen[c.ticker] || 0) + 1;
    out.push(c);
    if (out.length >= limit) break;
  }
  return out;
}

// Liquid names that reliably have good option chains — the default universe
// when the user hasn't typed their own list.
export const DEFAULT_UNIVERSE = [
  'SPY', 'QQQ', 'AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META',
  'TSLA', 'AMD', 'NFLX', 'JPM', 'BA', 'DIS',
];

export const MAX_UNIVERSE = 20;

export function parseTickers(text) {
  return [
    ...new Set(
      String(text || '')
        .toUpperCase()
        .split(/[\s,;]+/)
        .map((s) => s.trim())
        .filter((s) => /^[A-Z.\-]{1,6}$/.test(s))
    ),
  ];
}
