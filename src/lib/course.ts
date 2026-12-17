import type { FlowBar, Interval } from "./footprint";
import type { Setup } from "./auction";
import { netReward } from "./setup";

type Dir = 1 | -1;
type Zone = { low: number; high: number };
export type Evidence = Zone & {
  dir: Dir;
  touches?: number;
  breakout?: number;
  firstTime?: number;
  firstExtreme?: number;
  reaction?: number;
  sweepTime?: number;
  shift?: number;
};
type Reaction = { index: number; price: number };
type Flip = {
  first: number;
  reaction?: Reaction;
  second?: number;
  shift?: number;
  extreme?: number;
};
export type CourseState = {
  bias: number;
  slow: number;
  evidence: Evidence | null;
  flip?: Flip;
};
export const courseState = (): CourseState => ({ bias: 0, slow: 0, evidence: null });
type Decision = { state: string; why: string; setup: Setup | null };
const wait = (state: string, why: string): Decision => ({ state, why, setup: null });
const upper = (b: FlowBar) => Math.max(b.open, b.close);
const lower = (b: FlowBar) => Math.min(b.open, b.close);
const tip = (b: FlowBar, d: Dir) => (d === 1 ? b.low : b.high);
const far = (b: FlowBar, d: Dir) => (d === 1 ? b.high : b.low);
const rounded = (v: number, tick: number, d: Dir) =>
  tick ? d * Math.floor((d * v) / tick + 1e-8) * tick : v;

// Session history starts at 09:30 ET and has passed continuity checks.
// Exclude the signal bar, and discard partial higher timeframe candles.
export function priorStructure(bars: FlowBar[], size: number) {
  const end = Math.floor((bars.length - 1) / size) * size;
  if (end < 2 * size) return null;
  function range(offset: number) {
    const a = bars.slice(offset, offset + size);
    return { high: Math.max(...a.map((b) => b.high)), low: Math.min(...a.map((b) => b.low)) };
  }
  const prev = range(end - 2 * size),
    last = range(end - size);
  const bias: Dir | 0 =
    last.high > prev.high && last.low > prev.low
      ? 1
      : last.high < prev.high && last.low < prev.low
        ? -1
        : 0;
  return { ...last, bias };
}

// Each body pivot needs a closed neighbor on both sides.
// A multi-bar visit counts once. Freeze the level before a closing break.
export function bodyBreak(bars: FlowBar[], d: Dir, tick: number): Evidence | null {
  const i = bars.length - 1;
  if (i < 10) return null;
  const prev = bars[i - 1],
    b = bars[i];
  const recent = bars.slice(Math.max(0, i - 20), i);
  const pad = Math.max(
    tick,
    (recent.reduce((v, c) => v + c.high - c.low, 0) / recent.length) * 0.35,
  );
  const points: { price: number; i: number }[] = [];
  for (let k = Math.max(1, i - 90); k < i - 1; k++) {
    const c = bars[k],
      l = bars[k - 1],
      r = bars[k + 1];
    if (upper(c) > upper(l) && upper(c) >= upper(r)) points.push({ price: upper(c), i: k });
    if (lower(c) < lower(l) && lower(c) <= lower(r)) points.push({ price: lower(c), i: k });
  }
  let best: Evidence | null = null;
  for (const { price } of points) {
    const edge = price + d * pad;
    if (d * (prev.close - edge) > 0 || d * (b.close - edge) <= 0 || d * (b.close - b.open) <= 0)
      continue;
    let last = -10,
      touches = 0;
    for (const p of points)
      if (Math.abs(p.price - price) <= pad) {
        if (p.i - last >= 2) touches++;
        last = p.i;
      }
    if (touches >= 3 && touches > (best?.touches ?? 0))
      best = { low: price - pad, high: price + pad, dir: d, touches, breakout: b.time };
  }
  return best;
}
export function engulfs(prev: FlowBar, b: FlowBar, d: Dir) {
  return (
    d * (prev.close - prev.open) < 0 &&
    d * (b.close - b.open) > 0 &&
    d * (b.open - prev.close) <= 0 &&
    d * (b.close - prev.open) > 0
  );
}

function retest(s: CourseState, bars: FlowBar[], d: Dir, tick: number, cost: number): Decision {
  const b = bars.at(-1)!,
    prev = bars.at(-2)!;
  const z = s.evidence;
  if (!z || z.dir !== d || z.breakout == null || b.time - z.breakout > 1800) {
    s.evidence = bodyBreak(bars, d, tick);
    return s.evidence
      ? wait("Body zone broken", "Wait for a later retest and engulfing close.")
      : wait("Trends aligned", "Need a closing break of a body zone with three distinct pivots.");
  }
  const edge = d === 1 ? z.high : z.low;
  const base = d === 1 ? z.low : z.high;
  if (d * (b.close - base) < 0) {
    s.evidence = null;
    return wait("Retest failed", "Price closed through the opposite side of the zone.");
  }
  const touches = (x: FlowBar) => x.time > z.breakout! && x.low <= z.high && x.high >= z.low;
  if (!touches(b) && !touches(prev))
    return wait(
      "Waiting for retest",
      "The broken zone has not been revisited on this candle pair.",
    );
  if (!engulfs(prev, b, d) || d * (b.close - edge) <= 0)
    return wait(
      "Zone touched",
      "Wait for an opposite body to be engulfed and a close beyond the zone.",
    );
  const buffer = tick || 0.05 * (z.high - z.low);
  const stop = rounded(
    d * Math.min(d * base, d * tip(b, d), d * tip(prev, d)) - d * buffer,
    tick,
    d,
  );
  const risk = d * (b.close - stop);
  const target = rounded(b.close + 2 * d * risk, tick, d);
  s.evidence = null;
  if (
    !(risk > 0 && target > 0 && stop > 0) ||
    (b.close * cost) / 100 > 0.1 * risk ||
    netReward(b.close, stop, target, cost) < 1.3
  )
    return wait("Cost or risk rejected", "The retest leaves insufficient room after costs.");
  const thesis =
    "Two completed timeframes agree. " +
    z.touches +
    " body pivots formed the zone. A closing break, retest and engulfing close confirmed direction.";
  return {
    state: "Retest confirmed",
    why: thesis,
    setup: {
      model: "Body zone retest",
      evidence: z,
      thesis,
      dir: d,
      signal: b.time,
      edge,
      node: edge,
      stop,
      target,
      targetBasis: "2R from signal close",
      pressure: 0,
      relative: 0,
    },
  };
}

function flip(
  s: CourseState,
  bars: FlowBar[],
  minutes: Interval,
  tick: number,
  cost: number,
  context: Zone & { bias: number },
): Decision {
  const i = bars.length - 1,
    b = bars[i],
    a = s.flip,
    z = s.evidence;
  if (!a || !z) {
    const d = context.bias;
    if (d !== 1 && d !== -1)
      return wait("Mixed 15m structure", "Wait for higher highs and lows or lower highs and lows.");
    const past = bars.slice(i - 5, i);
    const pool = d * Math.min(...past.map((x) => d * tip(x, d)));
    const mid = (context.low + context.high) / 2;
    const zone = d === 1 ? { low: context.low, high: mid } : { low: mid, high: context.high };
    if (
      b.low > zone.high ||
      b.high < zone.low ||
      d * (tip(b, d) - pool) >= 0 ||
      d * (b.close - pool) <= 0
    )
      return wait(
        "Waiting for first sweep",
        "Require a five-bar extreme to be swept and reclaimed in the pullback half of the last 15m range.",
      );
    s.evidence = { ...zone, dir: d, firstTime: b.time, firstExtreme: tip(b, d) };
    s.flip = { first: i };
    return wait("First sweep", "Wait for a reaction that fails to break the sweep extreme.");
  }
  const d = z.dir;
  if (
    b.time - bars[a.first].time > 3600 ||
    d * (tip(b, d) - z.firstExtreme!) <= 0 ||
    context.bias === -d
  ) {
    s.evidence = null;
    delete s.flip;
    return wait(
      "Flip cancelled",
      "The first extreme failed, 15m direction reversed or one hour elapsed.",
    );
  }
  if (a.second == null) {
    const prev = bars[i - 1];
    if (
      !a.reaction &&
      i >= a.first + 3 &&
      d * (tip(prev, d) - tip(bars[i - 2], d)) < 0 &&
      d * (tip(prev, d) - tip(b, d)) < 0
    ) {
      a.reaction = { index: i - 1, price: tip(prev, d) };
      z.reaction = a.reaction.price;
    }
    if (!a.reaction)
      return wait("First sweep", "Need a failed counter-move and a confirmed internal pivot.");
    if (d * (tip(b, d) - a.reaction.price) >= 0)
      return wait("Reaction confirmed", "Wait for a second sweep of the reaction pivot.");
    if (d * (b.close - a.reaction.price) <= 0) {
      s.evidence = null;
      delete s.flip;
      return wait("Reaction lost", "The pivot broke without a reclaim.");
    }
    a.second = i;
    a.extreme = tip(b, d);
    a.shift = d * Math.max(...bars.slice(a.reaction.index, i).map((x) => d * far(x, d)));
    z.sweepTime = b.time;
    z.shift = a.shift;
    z.low = d === 1 ? b.low : lower(b);
    z.high = d === 1 ? upper(b) : b.high;
    return wait("Second sweep", "Require a later close beyond the reaction swing.");
  }
  if (d * (tip(b, d) - a.extreme!) < 0) {
    s.evidence = null;
    delete s.flip;
    return wait("Zone failed", "Price broke the second sweep before a shift.");
  }
  if (d * (b.close - a.shift!) <= 0)
    return wait("Waiting for shift", "Require a close beyond the frozen reaction swing.");
  s.evidence = null;
  delete s.flip;
  const limit = rounded(d === 1 ? z.high : z.low, tick, d);
  const stop = rounded(a.extreme! - d * (tick || 0.05 * (z.high - z.low)), tick, d);
  const risk = d * (limit - stop),
    target = limit + 3 * d * risk;
  if (
    !(
      risk > 0 &&
      target > 0 &&
      stop > 0 &&
      limit >= z.low &&
      limit <= z.high &&
      d * (b.close - limit) > 0
    ) ||
    (limit * cost) / 100 > 0.1 * risk ||
    netReward(limit, stop, target, cost) < 1.3
  )
    return wait(
      "Cost or risk rejected",
      "The flip zone is too narrow or the shift closed inside it.",
    );
  const thesis =
    "15m pullback and first sweep. The reaction pivot was swept and reclaimed. A later close confirmed the shift. Stop beyond the second sweep.";
  return {
    state: "Flip confirmed",
    why: thesis,
    setup: {
      model: "Flip and sweep",
      evidence: z,
      thesis,
      dir: d,
      signal: b.time,
      edge: a.shift!,
      node: limit,
      stop,
      target,
      targetBasis: "3R from flip limit",
      pressure: 0,
      relative: 0,
      order: {
        swept: a.reaction!.price,
        extreme: a.extreme!,
        shift: a.shift!,
        sweepTime: z.sweepTime!,
        shiftTime: b.time,
        low: z.low,
        high: z.high,
        limit,
        expires: b.time + minutes * 60 + 1800,
        midpoint: null,
        bias: d,
      },
    },
  };
}

export function stepCourse(
  s: CourseState,
  bars: FlowBar[],
  minutes: Interval,
  tick: number,
  cost: number,
  model: "body" | "flip",
  enabled: boolean,
): Decision {
  const fast = priorStructure(bars, model === "flip" ? 15 / minutes : minutes === 1 ? 5 : 3);
  const slow = model === "body" ? priorStructure(bars, minutes === 1 ? 15 : 6) : fast;
  s.bias = fast?.bias ?? 0;
  s.slow = slow?.bias ?? 0;
  if (!enabled || !fast || !slow) {
    s.evidence = null;
    delete s.flip;
    return wait(
      enabled ? "Building context" : "Suspended",
      enabled
        ? "Need two complete higher timeframe bars."
        : "Waiting for the next eligible candle.",
    );
  }
  if (model === "flip") return flip(s, bars, minutes, tick, cost, fast);
  if (!fast.bias || fast.bias !== slow.bias) {
    s.evidence = null;
    return wait("No alignment", "Both completed timeframes must agree before a retest.");
  }
  return retest(s, bars, fast.bias, tick, cost);
}
