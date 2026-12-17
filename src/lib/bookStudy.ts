import type { Candle } from "./market.functions";
import type { Setup } from "./auction";
import { adx, atr, bollinger, ema, macd } from "./indicators";
import { MIN_REWARD, netReward } from "./setup";

export const BOOK_WARMUP = 40;

// Cash per point is for one tradable increment, including any FX conversion.
// Never infer it from a symbol or substitute leverage for the risk budget.
export function paperSize(
  entry: number,
  initialStop: number,
  costPct: number,
  cash: number,
  pointValue: number,
) {
  if (
    ![entry, initialStop, cash, pointValue].every((x) => Number.isFinite(x) && x > 0) ||
    entry === initialStop ||
    !(costPct >= 0 && costPct < 100)
  )
    return null;
  const perIncrement = (Math.abs(entry - initialStop) + (entry * costPct) / 100) * pointValue;
  if (!Number.isFinite(perIncrement) || !(perIncrement > 0)) return null;
  let count = Math.floor(cash / perIncrement);
  if (!Number.isSafeInteger(count)) return null;
  if (count * perIncrement > cash) count--;
  return { count, perIncrement, atRisk: count * perIncrement };
}

// This frame is informational on the main chart. The scalper restarts the
// calculation each New York session and consumes only confirmed indices.
export type BookFrame = {
  high: number;
  mid: number;
  low: number;
  slope: number;
  direction: -1 | 0 | 1;
  atr: number;
  histogram: number;
  strength: number;
  rising: boolean;
  z: number;
  mean: number;
  inner: number;
  zone: string;
};

export function bookFrames(bars: Candle[]): (BookFrame | null)[] {
  if (bars.length < BOOK_WARMUP) return bars.map(() => null);
  const close = bars.map((b) => b.close);
  const high = ema(
    bars.map((b) => b.high),
    34,
  );
  const mid = ema(close, 34);
  const low = ema(
    bars.map((b) => b.low),
    34,
  );
  const volatility = atr(bars);
  const { hist } = macd(close);
  const { adx: strength } = adx(bars);
  const bands = bollinger(close, 20, 1);
  return bars.map((b, i) => {
    const v = volatility[i - 1];
    const inner = bands.up[i] - bands.mid[i];
    if (i + 1 < BOOK_WARMUP || !(v > 0 && inner > 0) || !Number.isFinite(strength[i])) return null;
    const slopes = [high, mid, low].map((line) => (line[i] - line[i - 5]) / v);
    const z = (b.close - bands.mid[i]) / inner;
    return {
      high: high[i],
      mid: mid[i],
      low: low[i],
      slope: slopes[1],
      direction: slopes.every((x) => x >= 0.18) ? 1 : slopes.every((x) => x <= -0.18) ? -1 : 0,
      atr: v,
      histogram: hist[i],
      strength: strength[i],
      rising: strength[i] > strength[i - 1],
      z,
      mean: bands.mid[i],
      inner,
      zone:
        Math.abs(z) > 2 ? "Extended" : z >= 1 ? "Upper trend" : z <= -1 ? "Lower trend" : "Middle",
    };
  });
}

export type BookDecision = { setup: Setup | null; why: string; level: number | null };

export function bookDecision(
  history: Candle[],
  frame: BookFrame | null,
  cost: number,
  tick: number,
): BookDecision {
  const wait = (why: string, level: number | null = null) => ({ setup: null, why, level });
  if (!frame || history.length < BOOK_WARMUP)
    return wait("Need 40 completed bars with usable volatility.");
  const b = history.at(-1)!;
  const { direction: d, atr: v, z, strength, histogram } = frame;
  if (!d) return wait("The three Wave slopes are flat or disagree. Wait for a directional trend.");
  const prior = history.slice(-7, -1);
  const top = Math.max(...prior.map((x) => x.high));
  const bottom = Math.min(...prior.map((x) => x.low));
  const outside = d > 0 ? frame.high : frame.low;
  const inside = d > 0 ? frame.low : frame.high;
  const extreme = d > 0 ? b.low : b.high;
  const edge = d > 0 ? top : bottom;
  const buildup = top - bottom <= 2.5 * v && d * (b.close - edge) > 0;
  const pullback =
    d * (extreme - outside) <= 0 &&
    d * (extreme - inside) >= -0.25 * v &&
    d * (b.close - outside) > 0 &&
    prior.some((x) => d * (x.close - outside) > 0);
  if (!pullback && !buildup)
    return wait(
      "Wait for a Wave touch and reclaim or a close beyond a tight six-bar range.",
      outside,
    );
  const level = pullback ? outside : edge;
  if (
    d * (b.close - outside) <= 0 ||
    d * (b.close - b.open) <= 0 ||
    d * (b.close - extreme) < 0.65 * (b.high - b.low)
  )
    return wait("Need a directional close beyond the Wave in the outer 35% of the bar.", level);
  if (!pullback && d * histogram <= 0)
    return wait("Range broke without MACD histogram confirmation.", level);
  if (d * z <= 0 || d * z > 2)
    return wait("Close is on the wrong side of the 20-bar mean or beyond the second band.", level);
  const strong = strength > 25 && frame.rising;
  if (!strong && d * z < 1)
    return wait("Middle band without rising ADX above 25. Wait for momentum.", level);
  // Invalidation is structural. Never squeeze the stop to meet the reward threshold.
  const anchor = pullback
    ? d > 0
      ? Math.min(inside, extreme)
      : Math.max(inside, extreme)
    : d > 0
      ? bottom
      : top;
  const round = (price: number) => (tick ? d * Math.floor((d * price) / tick) * tick : price);
  const stop = round(anchor - d * v);
  const risk = d * (b.close - stop);
  if (!(stop > 0 && risk > 0 && risk <= 4 * v) || (b.close * cost) / 100 > 0.1 * risk)
    return wait("Stop exceeds four ATR, is invalid, or costs exceed 10% of risk.", level);
  // Only completed, two-sided pivots known before the signal are obstacles.
  const pivots = history.slice(-35, -1).map((c) => (d > 0 ? c.high : c.low));
  let raw = b.close + d * 2 * risk;
  let targetBasis = "2R projection";
  for (let j = 2; j < pivots.length - 2; j++) {
    const p = pivots[j];
    if (
      d * (p - b.close) > 0 &&
      d * (raw - p) > 0 &&
      pivots.slice(j - 2, j + 3).every((x) => d * (p - x) >= 0)
    ) {
      raw = p;
      targetBasis = d > 0 ? "prior swing high" : "prior swing low";
    }
  }
  const target = round(raw);
  if (!(target > 0 && netReward(b.close, stop, target, cost) >= MIN_REWARD))
    return wait("Too little room to the " + targetBasis + " for 1.3R after costs.", level);
  const thesis =
    (pullback ? "Wave reclaimed" : "Six-bar buildup broke with MACD agreement") +
    (strong ? " and rising ADX at " + strength.toFixed(1) : " inside the directional bands") +
    ". Stop one ATR beyond the " +
    (pullback ? "Wave and rejection extreme" : "buildup") +
    ".";
  const setup: Setup = {
    model: pullback ? "Wave pullback" : "Buildup break",
    thesis,
    dir: d,
    edge: level,
    node: level,
    stop,
    target,
    targetBasis,
    signal: b.time,
    pressure: 0,
    relative: 0,
    maxRisk: Math.min(4 * v, 1.1 * risk),
  };
  return { setup, why: thesis + " Recheck the level, gap and reward at the next open.", level };
}

export function bookExit(s: Setup, close: number, f: BookFrame | null) {
  if (s.dir * (close - s.edge) < 0) return "Setup level lost on a completed bar";
  if (f && s.dir * f.z < 0 && s.dir * f.histogram < 0) return "20-bar mean lost with opposing MACD";
  return null;
}
