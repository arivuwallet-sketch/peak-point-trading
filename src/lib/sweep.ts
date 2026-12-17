import type { FlowBar } from "./footprint";
import type { Setup } from "./auction";
import { netReward } from "./setup";

export type GapOrder = {
  swept: number;
  extreme: number;
  shift: number;
  sweepTime: number;
  shiftTime: number;
  low: number;
  high: number;
  limit: number;
  expires: number;
  midpoint: number | null;
  bias: -1 | 0 | 1;
};
type Sweep = {
  dir: 1 | -1;
  swept: number;
  extreme: number;
  shift: number;
  index: number;
  shiftIndex?: number;
};
export type SweepState = {
  high?: number;
  low?: number;
  active: Sweep | null;
};
// Two completed 15-minute blocks preceding the sweep. Fixed before the reversal.
export function contextBefore(bars: FlowBar[], index: number, seconds: number) {
  const n = 900 / seconds;
  if (index < 2 * n) return { bias: 0 as const, midpoint: null };
  const prev = bars.slice(index - 2 * n, index - n),
    last = bars.slice(index - n, index);
  const high = (a: FlowBar[]) => Math.max(...a.map((b) => b.high));
  const low = (a: FlowBar[]) => Math.min(...a.map((b) => b.low));
  const bias: 1 | -1 | 0 =
    high(last) > high(prev) && low(last) > low(prev)
      ? 1
      : high(last) < high(prev) && low(last) < low(prev)
        ? -1
        : 0;
  return {
    bias,
    midpoint: (Math.max(high(prev), high(last)) + Math.min(low(prev), low(last))) / 2,
  };
}

export type GapMode = "first" | "extreme";
type Decision = { state: string; why: string; setup: Setup | null };

export function sweepState(): SweepState {
  return { active: null };
}

// Only confirm the middle pivot after two bars on the right have closed.
// Register it after testing the old levels, so the current bar never sweeps itself.
function pivots(s: SweepState, bars: FlowBar[]) {
  if (bars.length < 5) return;
  const five = bars.slice(-5),
    c = five[2];
  if (five.every((x, j) => j === 2 || (j < 2 ? x.high < c.high : x.high <= c.high)))
    s.high = c.high;
  if (five.every((x, j) => j === 2 || (j < 2 ? x.low > c.low : x.low >= c.low))) s.low = c.low;
}

function gapFor(bars: FlowBar[], a: Sweep, mode: GapMode) {
  const d = a.dir;
  const choices: { low: number; high: number; limit: number }[] = [];
  for (let j = a.index + 2; j < bars.length; j++) {
    const left = bars[j - 2],
      right = bars[j];
    const low = d === 1 ? left.high : right.high;
    const high = d === 1 ? right.low : left.low;
    if (!(high > low)) continue;
    const limit = d === 1 ? high : low;
    if (bars.slice(j + 1).some((x) => (d === 1 ? x.low <= limit : x.high >= limit))) continue;
    choices.push({ low, high, limit });
  }
  // First on a retracement is closest to current price.
  choices.sort((x, y) => d * (y.limit - x.limit));
  return mode === "first" ? choices[0] : choices.at(-1);
}

export function stepSweep(
  s: SweepState,
  bars: FlowBar[],
  seconds: number,
  tick: number,
  cost: number,
  mode: GapMode,
  reward: 3 | 4 | 5,
  enabled = true,
  aligned = false,
): Decision {
  const i = bars.length - 1,
    b = bars[i];
  const wait = (state: string, why: string): Decision => ({ state, why, setup: null });
  const high = s.high,
    low = s.low;
  const up = high != null && b.high > high;
  const down = low != null && b.low < low;
  if (up) delete s.high;
  if (down) delete s.low;
  pivots(s, bars);
  if (!enabled) {
    s.active = null;
    return wait("Monitoring", "No new sweep while entries are suspended.");
  }
  if (s.active) {
    const a = s.active;
    const broken = a.dir === 1 ? b.low < a.extreme : b.high > a.extreme;
    if (broken || b.time - bars[a.index].time > 30 * 60) {
      s.active = null;
      return wait(
        "Sweep cancelled",
        broken
          ? "The sweep extreme failed before entry."
          : "No confirmed shift and gap within 30 minutes.",
      );
    }
    if (a.shiftIndex == null && a.dir * (b.close - a.shift) > 0) a.shiftIndex = i;
    if (a.shiftIndex == null)
      return wait("Sweep confirmed", "Need a later close through the opposing swing.");
    const gap = gapFor(bars, a, mode);
    if (!gap && i === a.shiftIndex)
      return wait("Structure shifted", "One more closed bar can complete a three-candle gap.");
    s.active = null;
    if (!gap)
      return wait("No fresh gap", "The shift left no untouched directional fair value gap.");
    const d = a.dir;
    const stop = tick
      ? d * (Math.floor((d * a.extreme) / tick + 1e-8) - 1) * tick
      : a.extreme - d * 0.05 * (bars[a.index].high - bars[a.index].low);
    const limit = tick ? d * Math.floor((d * gap.limit) / tick + 1e-8) * tick : gap.limit;
    const context = contextBefore(bars, a.index, seconds);
    if (
      aligned &&
      (context.bias !== d || context.midpoint == null || d * (limit - context.midpoint) >= 0)
    )
      return wait(
        "Context rejected",
        "Require trend agreement and a discount for longs or premium for shorts.",
      );
    const risk = d * (limit - stop);
    const target = limit + d * reward * risk;
    if (!(
      risk > 0 &&
      stop > 0 &&
      target > 0 &&
      limit >= gap.low &&
      limit <= gap.high &&
      d * (b.close - limit) > 0
    ))
      return wait("Invalid levels", "No tradable gap price between current price and stop.");
    if ((limit * cost) / 100 > 0.1 * risk || netReward(limit, stop, target, cost) < 1.3)
      return wait("Cost filter", "Fees exceed 10% of risk or leave under 1.3R.");
    const thesis =
      (d === 1
        ? "Low swept and reclaimed. Close above the opposing high. "
        : "High swept and rejected. Close below the opposing low. ") +
      (mode === "first" ? "Nearest" : "Deepest") +
      " untouched gap. Stop beyond the sweep.";
    const order: GapOrder = {
      ...gap,
      ...context,
      limit,
      sweepTime: bars[a.index].time,
      shiftTime: bars[a.shiftIndex].time,
      swept: a.swept,
      extreme: a.extreme,
      shift: a.shift,
      expires: b.time + seconds + 30 * 60,
    };
    return {
      state: "Gap ready",
      why: thesis + " Waiting for a later return to the gap.",
      setup: {
        model: "Sweep and shift",
        thesis,
        order,
        dir: d,
        signal: b.time,
        edge: a.shift,
        node: limit,
        stop,
        target,
        targetBasis: reward + "R from gap entry",
        pressure: 0,
        relative: 0,
      },
    };
  }
  if (up && down)
    return wait("Ambiguous sweep", "Both swings traded through. Intrabar order is unknown.");
  if (
    high != null &&
    low != null &&
    high > low &&
    b.close > low &&
    b.close < high &&
    (up || down)
  ) {
    s.active = {
      index: i,
      dir: down ? 1 : -1,
      swept: down ? low : high,
      extreme: down ? b.low : b.high,
      shift: down ? high : low,
    };
    return wait(
      "Liquidity swept",
      "Wick beyond a confirmed swing and close back inside. Wait for a structure shift.",
    );
  }
  return wait(
    "Looking for liquidity",
    "Need confirmed swing levels, a wick beyond one and a close back inside.",
  );
}

// A gap across a resting order can fill and hit its stop immediately.
// Keep the planned fill price even if the opening print would be better.
export function gapFill(s: Setup, b: FlowBar) {
  if (!s.order || b.time <= s.signal || b.time >= s.order.expires) return null;
  const entry = s.order.limit;
  if (s.dir === 1 ? b.low > entry : b.high < entry) return null;
  return {
    ...s,
    time: b.time,
    entry,
    risk: Math.abs(entry - s.stop),
    initialStop: s.stop,
    exitNext: null,
  };
}
