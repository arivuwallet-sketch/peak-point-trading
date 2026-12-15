import type { FlowBar } from "./footprint";
import type { Setup } from "./auction";

// Separate confirmation quality from the strategy's pressure estimate. For an
// OHLCV bar those two measures are correlated, so never count them as votes.
export function screenEntry(setup: Setup, b: FlowBar, relative: number) {
  const width = b.high - b.low;
  const advance = setup.dir === 1 ? b.close - b.low : b.high - b.close;
  if (width <= 0 || advance * 3 < width * 2)
    return "Signal did not close in the directional outer third of its range.";
  if (!(relative >= 1)) return "Signal volume was below the recent median.";
  return null;
}

export function screenOpen(s: Setup, open: number) {
  if (!s.screen) return null;
  if (s.dir * (open - s.node) <= 0) return "The open crossed back through the setup level.";
  if (s.dir * (open - s.screen.close) > 0.1 * Math.abs(s.screen.close - s.stop))
    return "The open moved more than 0.10R beyond the signal close.";
  return null;
}

// A tightened stop applies to subsequent bars only. Round toward the entry and
// reject an unusable tick instead of displaying a price that cannot be filled.
export function protectionPrice(
  dir: 1 | -1,
  entry: number,
  risk: number,
  tick: number,
  costPct: number,
) {
  const raw = entry + dir * 0.25 * risk;
  const price = tick ? dir * Math.floor((dir * raw) / tick) * tick : raw;
  return dir * (price - entry) > (entry * costPct) / 100 ? price : null;
}

// Two-sided 95% Wilson score interval for the displayed historical proportion.
// It assumes independent observations and is descriptive only for serial trades.
export function winInterval(wins: number, n: number) {
  if (!Number.isInteger(n) || !Number.isInteger(wins) || n <= 0 || wins < 0 || wins > n)
    return null;
  const z = 1.959963984540054;
  const p = wins / n;
  const denom = 1 + z ** 2 / n;
  const center = (p + z ** 2 / (2 * n)) / denom;
  const radius = (z * Math.sqrt((p * (1 - p) + z ** 2 / (4 * n)) / n)) / denom;
  return {
    low: wins === 0 ? 0 : 100 * (center - radius),
    high: wins === n ? 100 : 100 * (center + radius),
  };
}
