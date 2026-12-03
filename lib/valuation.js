// Valuation read from Yahoo fundamentals (P/E, forward P/E, PEG).
// Pure function, no I/O. Thresholds follow the common screener convention
// (Finviz / Yahoo / most retail screeners):
//   PEG  < 1 undervalued vs growth · 1–2 fair · > 2 expensive
//   P/E  < 15 cheap-ish · 15–25 normal · > 25 rich (sector-dependent — tech
//        legitimately trades higher, so this is a rough tone, not a verdict)
// Missing or non-positive values (no PEG for ETFs, no P/E for loss-makers,
// negative growth) become null rather than being guessed.

const tone = (v, good, ok) => (v == null ? null : v < good ? 'good' : v <= ok ? 'ok' : 'bad');
const pos = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);

export function valuationRead(f) {
  if (!f) return null;
  const peg = pos(f.pegRatio);
  const pe = pos(f.trailingPE);
  const fpe = pos(f.forwardPE);
  return {
    peg,
    pe,
    fpe,
    pegTone: tone(peg, 1, 2),
    peTone: tone(pe, 15, 25),
    fpeTone: tone(fpe, 15, 25),
    // Forward P/E below trailing = analysts expect earnings to grow.
    earningsRising: pe != null && fpe != null ? fpe < pe : null,
  };
}

// Used by the Top-cheap filter: growth-adjusted price is not stretched.
// A missing PEG passes (we can't tell, and ETFs would otherwise vanish).
export function pegOk(f) {
  const peg = pos(f?.pegRatio);
  return peg == null || peg <= 2;
}
