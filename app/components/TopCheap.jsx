'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { pct, fix, money, dateStr, ratioColor } from '../../lib/format';
import { candidatesFor, pickTop, parseTickers, DEFAULT_UNIVERSE, MAX_UNIVERSE } from '../../lib/topcheap';
import { PERIODS } from '../../lib/periods';
import { valuationRead } from '../../lib/valuation';
import { useLanguage } from './LanguageContext';
import { useFavorites } from './FavoritesContext';

// Same screener defaults as the Insiders tab — this is an overview, not a pricing form.
const RATE = 4.3;
const COMM = 0.65;
const CONCURRENCY = 2; // each ticker already fans out ~30 Yahoo calls server-side

const TONE_COLOR = { good: 'var(--cheap)', ok: 'var(--warm)', bad: 'var(--rich)' };
const periodLabel = { p7: 'periodP7', p50: 'periodP50', p90: 'periodP90', p3m: 'periodP3m' };

export default function TopCheap({ onOpenInScreener }) {
  const { t, lang } = useLanguage();
  const { tickers: favTickers, isOptionFav, toggleOption } = useFavorites();

  const [custom, setCustom] = useState('');
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [byTicker, setByTicker] = useState({}); // ticker -> raw API payload
  const [failed, setFailed] = useState([]);
  const [scanned, setScanned] = useState(false);

  const [side, setSide] = useState('all');
  // ~90 days by default: the entry horizon the Insiders tab recommends (exit
  // before the last 30 DTE). "Any DTE" ranks 2-year LEAPS first, because long
  // expiries structurally carry a lower IV/HV.
  const [period, setPeriod] = useState('p90');
  const [minPop, setMinPop] = useState(30);
  const [pegFilter, setPegFilter] = useState(false);
  const [sort, setSort] = useState('cheapest');

  const alive = useRef(true);
  // Set true in the body too: React StrictMode runs mount → cleanup → mount in
  // dev, which would otherwise leave this false and silently drop all results.
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  const customList = parseTickers(custom);
  const universeAll = customList.length
    ? customList
    : [...new Set([...favTickers, ...DEFAULT_UNIVERSE])];
  const universe = universeAll.slice(0, MAX_UNIVERSE);

  async function scan() {
    if (scanning || universe.length === 0) return;
    setScanning(true);
    setScanned(false);
    setByTicker({});
    setFailed([]);
    setProgress({ done: 0, total: universe.length });

    const queue = [...universe];
    let done = 0;
    const bad = [];

    async function worker() {
      while (queue.length && alive.current) {
        const tk = queue.shift();
        // The free Yahoo feed fails transiently; one retry recovers most of it.
        let ok = false;
        for (let attempt = 0; attempt < 2 && !ok && alive.current; attempt++) {
          try {
            const q = new URLSearchParams({ ticker: tk, rate: String(RATE), commission: String(COMM) });
            const res = await fetch(`/api/options?${q}`);
            const json = await res.json();
            if (!res.ok || !json.rows?.length) throw new Error(json.error || 'no rows');
            if (alive.current) setByTicker((cur) => ({ ...cur, [tk]: json }));
            ok = true;
          } catch {
            if (attempt === 0) await new Promise((r) => setTimeout(r, 800));
          }
        }
        if (!ok) bad.push(tk);
        done += 1;
        if (alive.current) setProgress({ done, total: universe.length });
      }
    }

    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    if (!alive.current) return;
    setFailed(bad);
    setScanned(true);
    setScanning(false);
  }

  // Analysis is re-done only when data or language changes (verdict text is translated).
  const candidates = useMemo(
    () => Object.values(byTicker).flatMap((d) => candidatesFor(d, { rate: RATE, comm: COMM, lang })),
    [byTicker, lang]
  );

  const top = useMemo(
    () => pickTop(candidates, { side, period, minPop: minPop / 100, pegFilter, sort }),
    [candidates, side, period, minPop, pegFilter, sort]
  );

  const favOf = (r) => ({
    ticker: r.ticker,
    type: r.type,
    strike: r.strike,
    expiration: r.expiration,
    contractSymbol: r.contractSymbol,
    premium: r.premium,
  });

  return (
    <>
      <div className="controls">
        <div className="field full">
          <label>{t('tcCustomLabel')}</label>
          <input
            value={custom}
            placeholder={t('tcCustomPlaceholder')}
            onChange={(e) => setCustom(e.target.value.toUpperCase())}
            onKeyDown={(e) => e.key === 'Enter' && scan()}
          />
        </div>
        <button className="run" onClick={scan} disabled={scanning || universe.length === 0}>
          {scanning ? t('tcScanningBtn') : t('tcScan')}
        </button>
      </div>

      <div className="tcuniverse">
        {t('tcScanning', { list: universe.join(', ') })}{' '}
        {!customList.length && <span>{t('tcDefaultUniverse')}</span>}
        {universeAll.length > MAX_UNIVERSE && (
          <span className="tcwarn"> · {t('tcTrimmed', { n: MAX_UNIVERSE })}</span>
        )}
      </div>

      {scanning && (
        <div className="tcprogress">
          <div className="tcbar"><div style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }} /></div>
          <span>{t('tcProgress', progress)}</span>
        </div>
      )}

      {!scanned && !scanning && (
        <div className="hint" dangerouslySetInnerHTML={{ __html: t('tcHint') }} />
      )}

      {(scanned || candidates.length > 0) && (
        <>
          <div className="tablefilters" style={{ marginTop: 18 }}>
            <div className="field">
              <label>{t('tcFilterSide')}</label>
              <div className="filters">
                {['all', 'call', 'put'].map((s) => (
                  <button key={s} className={side === s ? 'on' : ''} onClick={() => setSide(s)}>
                    {s === 'all' ? t('all') : s === 'call' ? t('calls') : t('puts')}
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <label>{t('tcFilterPeriod')}</label>
              <div className="filters">
                <button className={period === 'all' ? 'on' : ''} onClick={() => setPeriod('all')}>{t('tcAnyPeriod')}</button>
                {PERIODS.map((p) => (
                  <button key={p.id} className={period === p.id ? 'on' : ''} onClick={() => setPeriod(p.id)}>
                    {t(periodLabel[p.id])}
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <label>{t('tcMinChance')}</label>
              <select value={minPop} onChange={(e) => setMinPop(+e.target.value)}>
                {[0, 20, 30, 40, 50].map((v) => <option key={v} value={v}>{v}%</option>)}
              </select>
            </div>
            <div className="field">
              <label>{t('statPeg')}</label>
              <div className="filters">
                <button className={pegFilter ? 'on' : ''} onClick={() => setPegFilter(!pegFilter)}>{t('tcPegOnly')}</button>
              </div>
            </div>
            <div className="field">
              <label>{t('tcSort')}</label>
              <div className="filters">
                {[['cheapest', 'tcSortCheapest'], ['chance', 'tcSortChance'], ['deal', 'tcSortDeal']].map(([k, lk]) => (
                  <button key={k} className={sort === k ? 'on' : ''} onClick={() => setSort(k)}>{t(lk)}</button>
                ))}
              </div>
            </div>
          </div>

          {failed.length > 0 && <div className="tcwarn" style={{ marginBottom: 10 }}>{t('tcFailed', { list: failed.join(', ') })}</div>}

          <div className="tablehead"><h2>{t('tcResults', { n: top.length })}</h2></div>

          {top.length === 0 ? (
            <div className="msg err" style={{ marginTop: 0 }}>{t('tcNoResults')}</div>
          ) : (
            <div className="tablebox tcrows">
              <table>
                <thead>
                  <tr>
                    <th className="starcol" aria-hidden="true"></th>
                    <th>{t('tcColTicker')}</th>
                    <th>{t('colType')}</th>
                    <th>{t('colStrike')}</th>
                    <th>{t('colExpiry')}</th>
                    <th>{t('colDte')}</th>
                    <th>{t('colIvHv')}</th>
                    <th>{t('colPremium')}</th>
                    <th>{t('colChance')}</th>
                    <th>{t('colDeal')}</th>
                    <th>{t('tcColPe')}</th>
                    <th>{t('tcColPeg')}</th>
                  </tr>
                </thead>
                <tbody>
                  {top.map((r) => {
                    const val = valuationRead(r.fundamentals);
                    return (
                      <tr key={r.contractSymbol || `${r.ticker}${r.type}${r.strike}${r.expiration}`} onClick={() => onOpenInScreener && onOpenInScreener(r.ticker)}>
                        <td className="starcol" onClick={(e) => e.stopPropagation()}>
                          <button
                            className={`star ${isOptionFav(r) ? 'on' : ''}`}
                            onClick={() => toggleOption(favOf(r))}
                            aria-label={t('favOptions')}
                            aria-pressed={isOptionFav(r)}
                          >
                            {isOptionFav(r) ? '★' : '☆'}
                          </button>
                        </td>
                        <td style={{ fontWeight: 700 }}>{r.ticker}</td>
                        <td><span className={`tag ${r.type}`}>{r.type === 'call' ? 'C' : 'P'}</span></td>
                        <td className={r.inTheMoney ? 'itm' : ''}>{fix(r.strike, 2)}</td>
                        <td>{dateStr(r.expiration)}</td>
                        <td>{r.dte}</td>
                        <td style={{ color: ratioColor(r.ivHv), fontWeight: 600 }}>{fix(r.ivHv, 2)}</td>
                        <td>{money(r.premium)}</td>
                        <td style={{ color: r.pop >= 0.5 ? 'var(--cheap)' : r.pop >= 0.4 ? 'var(--warm)' : 'var(--rich)' }}>{(r.pop * 100).toFixed(0)}%</td>
                        <td style={{ color: TONE_COLOR[r.dealTone], fontWeight: 600 }}>{r.dealBadge}</td>
                        <td style={{ color: val?.peTone ? TONE_COLOR[val.peTone] : 'var(--muted)' }}>{val?.pe != null ? val.pe.toFixed(1) : t('valNa')}</td>
                        <td style={{ color: val?.pegTone ? TONE_COLOR[val.pegTone] : 'var(--muted)' }}>{val?.peg != null ? val.peg.toFixed(2) : t('valNa')}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="foot" dangerouslySetInnerHTML={{ __html: t('tcFoot') }} />
        </>
      )}
    </>
  );
}
