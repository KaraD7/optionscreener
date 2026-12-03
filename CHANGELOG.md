# Changelog
All notable changes to this project are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/), versioning
follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [2.1.0] - 2026-12-03
### Added
- **P/E, Forward P/E and PEG** in the Screener's summary strip, colour-coded
  with the usual screener thresholds (PEG < 1 cheap for its growth, 1–2 fair,
  > 2 expensive; P/E < 15 / 15–25 / > 25) and explained in tooltips. Data comes
  from Yahoo's `quoteSummary` via a new `getFundamentals()` in `lib/yahoo.js`.
  Missing values (no PEG for ETFs, no P/E for loss-makers, negative growth) are
  shown as "n/a" — never guessed. A failed fundamentals call can't break a scan.
- **"Cheap options" tab** — scans a list of tickers (your favorites + liquid
  defaults, or your own list, up to 20) and ranks the cheapest-volatility
  contracts (lowest IV/HV). Cheap vol alone isn't enough, so candidates go
  through the same verdict engine as the Screener and must clear a minimum
  chance of profit (default 30%). Filters: side, horizon (7d / 50–60d / ~90d /
  3m+, default ~90d), min chance, "PEG ≤ 2 only", and rank by cheapest vol /
  best chance / best deal. Delta window 0.2–0.7 (no lottery tickets, no deep-ITM
  stock substitutes); max 2 contracts per ticker and one per expiry. P/E and PEG
  are shown per row; click a row to open the ticker in the Screener, or star it
  to save the contract. The tab stays mounted, so a scan survives a round trip
  to the Screener.
- New pure modules `lib/valuation.js` and `lib/topcheap.js`. Full EN/BG strings.

### Fixed
- **Intermittent 502s on concurrent cold requests.** The Yahoo cookie+crumb
  handshake in `lib/yahoo.js` wasn't safe under concurrency: simultaneous cold
  requests each fetched their own cookie and overwrote the shared pair, leaving
  a mismatched cookie/crumb that Yahoo rejects with 401. The handshake is now
  single-flight and publishes the pair atomically. The new scan also retries a
  failed ticker once.

## [2.0.0] - 2026-07-05
### Added
- **Server-persisted favorites** (Vercel Postgres). Saved tickers and options
  now sync to a database so they survive a browser wipe and follow you across
  devices, instead of living only in `localStorage`. New `lib/db.js` (isolated
  like `lib/yahoo.js`/`lib/edgar.js`) + `/api/favorites` (GET/PUT a single
  JSON blob). Existing localStorage favorites migrate up to the DB
  automatically on first load. A small sync-status pill shows synced/saving/
  offline in the Favorites tab.
- **Passcode gate** (optional, free, no accounts). A root `middleware.js`
  guards every page and API route; unauthenticated visits are redirected to a
  new `/unlock` page. Entering the passcode (checked against `APP_PASSCODE`)
  sets an HMAC-signed, httpOnly cookie for ~90 days via `/api/unlock`, so you
  sign in once per device. `lib/auth.js` holds the shared sign/verify logic
  (Web Crypto, runs in both Edge and Node).
- `.env.example` documenting the new environment variables.

### Changed
- **BREAKING (architecture):** the app is no longer strictly backend-stateless
  — it now optionally uses a database and env-var configuration. Both new
  systems are **off by default and degrade gracefully**: with no `APP_PASSCODE`
  the gate is disabled, and with no `POSTGRES_URL` favorites fall back to
  localStorage-only, so the app runs unchanged until you configure them in
  Vercel.

## [1.5.0] - 2026-07-05
### Added
- New "Favorites" tab with two separate lists — **Tickers** and **Options** —
  persisted to the browser via localStorage (no account, no backend).
- Star buttons throughout the Screener: on the ticker summary (save a
  ticker), on every contract row, and on the Best call/put and Selected
  contract cards (save an option contract).
- Saved tickers show a one-click "Scan" that jumps to the Screener with the
  ticker preloaded and the scan already running.
- **Price alerts** on saved options: set a target buy price per contract;
  while the tab is open the app re-checks prices every ~2 minutes (and on
  demand via "Check prices now"), and when a contract trades at or below
  your target you get a browser notification (opt-in) plus a green "below
  target" badge on the card and a count badge on the Favorites tab.
- Full EN/BG translations for the new tab and all alert states.

## [1.4.0] - 2026-07-04
### Added
- New "Insiders" tab: pulls a company's SEC Form 4 filings straight from
  EDGAR (official, free, no API key), shows recent open-market insider buys
  and sales, and scores **cluster buys** (several distinct insiders buying
  within a 30-day window; strong / moderate / weak / none, with a caution
  flag when sales drown out purchases).
- Entry-horizon comparison in the Insiders tab: the live option chain is
  bucketed into 7d / 50–60d / ~90d / 3+ months by DTE, each bucket's best
  contract is scored (verdict score + chance of profit − theta drag +
  insider-horizon alignment bonus), and the best horizon is recommended
  with per-bucket reasons — including the "exit before the final 30 days"
  rule and a lottery-ticket warning on the 7d bucket.
- "Open in Screener" cross-link: jumps from the Insiders tab to the
  Screener with the ticker preloaded and the scan already running.
- New isolated data module `lib/edgar.js` (same swap-friendly pattern as
  `lib/yahoo.js`) + `/api/insiders` route + pure scoring modules
  `lib/insiders.js` and `lib/periods.js`. Full EN/BG strings.

## [1.3.1] - 2026-07-04
### Changed
- Upgraded Next.js 14.2.5 → 16.2.10 and React 18.3.1 → 19.2.7. Closes all
  Next.js security advisories that applied to the 14.2.5 line (including the
  middleware authorization bypass, CVE-2025-29927). No app-facing behavior
  changes; build and live API verified after the upgrade.

## [1.3.0] - 2026-07-01
### Added
- Selected-contract mini-analysis: clicking a row now also runs it through
  the same verdict engine as the Trade analyzer (badge, chance of profit,
  "why it's a good pick" / "why it's a risky pick" reasons) instead of just
  showing raw Greeks.
- "Sort by: Best chance / Best deal" quick filters in the liquid-contracts
  table, plus new Chance and Deal columns — every visible row is scored the
  same way (probability of profit; overall verdict), so you can jump straight
  to the highest-probability or best-scoring contract in the whole chain.

### Changed
- `lib/analysis.js`'s `analyze()` now also returns a single comparable
  `verdict.score` (used for the "Best deal" sort) alongside the existing
  badge/summary/factors.

## [1.2.0] - 2026-07-01
### Added
- Full English/Bulgarian language switcher (EN/BG toggle in the header),
  persisted to localStorage, covering the whole app — screener, analyzer,
  tooltips, and the verdict/factor text generated by the analysis engine.
- App version shown in the header, read from `package.json`.
- Click a row in the screener's contract table to pin it as a "Selected
  contract" card (same layout as Best Call/Best Put), with a close button.

### Fixed
- Best Call/Best Put and the contract table could show a contract with
  near-zero Delta/Theta but a plausible-looking Gamma. Root cause: Yahoo's
  IV solver silently falls back to one of a small fixed template of values
  (within ~2% of an exact power of two × 1/128 — 0.0078125, 0.03125, 0.125,
  0.25, ...) when it can't organically price a contract, instead of a real
  per-contract solve. That pattern recurred identically across unrelated
  tickers/strikes/expiries, which is what exposed it. Those values are now
  detected and skipped outright, and "best" picks additionally require a
  non-trivial Delta (`> 0.05`) so a far-OTM, short-dated contract with
  negligible payoff sensitivity can never win the ranking even with a
  genuine IV. When no contract passes, the screener now says so explicitly
  instead of showing a hollow "best" pick.

### Changed
- `MIN_DTE_FOR_RANK` (skip 0-1 DTE contracts) now applies to the whole
  contract table, not just Best Call/Best Put and the ATM IV figure.

## [1.1.0] - 2026-07-01
### Added
- Manual Greeks override in Trade analyzer (Delta/Gamma/Theta/Vega), with a
  per-contract (IBKR ×100) / per-share scale toggle.
- IBKR-matching field names in Trade analyzer: "IV last %", "IV Hist Vol %",
  "52w IV Rank".
- Bulgarian tooltip ("ⓘ") explanations on Risk-free %, Commission, IV last,
  IV Hist Vol, IV Rank, Target price, Drift assumption, Premium, Vega.
- Explicit "Calculate" button in Trade analyzer (previously computed silently
  on every keystroke).
- Screener table filters: expiration date, min/max strike, min volume; added
  a Volume column.
- "52w IV Rank" verdict factor and a "Long-shot" verdict badge for cases where
  cheap volatility is masking a very low probability of profit.

### Fixed
- Screener could surface a contract with 0.0% IV as "cheapest volatility" —
  Yahoo returns unreliable near-zero IV for deep ITM/OTM contracts with 0-1
  days to expiry (no time value left to solve IV from). Now filtered out
  (`MIN_IV = 2%`, `MIN_DTE_FOR_RANK = 2`) from both the Best call/put picks
  and the ATM IV headline figure.

## [1.0.0] - 2026-06-30
### Added
- Screener: ticker search, live option chain via Yahoo Finance, Black-Scholes
  Greeks, IV/HV ranking, Best call/Best put cards, sortable contract table.
- Trade analyzer: manual single-option entry, P&L scenario table, interactive
  payoff chart with holding-horizon slider, probability of profit, transparent
  verdict scoring.
