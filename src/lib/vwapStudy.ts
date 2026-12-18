import type { FlowBar } from "./footprint";
import type { Setup, Position } from "./auction";
import { netReward } from "./setup";

type Direction = 1 | -1;
export type BandFrame = {
  time: number;
  mean: number;
  upper: number;
  lower: number;
  atr: number | null;
  drift: number | null;
};
export type VwapSignal = {
  frame: BandFrame;
  reference: string;
  trail: boolean;
  ticks: number;
};
export function newBands() {
  return { mass: 0, mean: 0, m2: 0, tr: 0, previous: 0, count: 0, means: [] as number[] };
}

// Weighted online variance avoids subtracting large squared prices.
// Actual price-level prints contribute separately when available.
export function addBar(acc: ReturnType<typeof newBands>, b: FlowBar): BandFrame {
  function add(x: number, w: number) {
    if (!(w > 0)) return;
    const delta = x - acc.mean;
    acc.mass += w;
    acc.mean += delta * (w / acc.mass);
    acc.m2 += delta * (x - acc.mean) * w;
  }
  if (b.levels?.length) for (const row of b.levels) add(row.price, row.buy + row.sell);
  else add((b.high + b.low + b.close) / 3, b.volume);
  const span = acc.count
    ? Math.max(b.high, acc.previous) - Math.min(b.low, acc.previous)
    : b.high - b.low;
  acc.previous = b.close;
  acc.count++;
  acc.tr = acc.count <= 14 ? acc.tr + span : (acc.tr * 13) / 14 + span;
  const atr = acc.count >= 14 ? acc.tr / 14 : null;
  const drift =
    acc.means.length === 5 && atr != null && atr > 0 ? (acc.mean - acc.means[0]) / atr : null;
  acc.means.push(acc.mean);
  if (acc.means.length > 5) acc.means.shift();
  const band = 2 * Math.sqrt(Math.max(0, acc.m2 / acc.mass));
  return {
    time: b.time,
    mean: acc.mean,
    upper: acc.mean + band,
    lower: acc.mean - band,
    atr,
    drift,
  };
}

export const flatLimit = 0.15;
type Decision = { state: string; why: string; setup: Setup | null };
const wait = (state: string, why: string): Decision => ({ state, why, setup: null });
const grid = (x: number, tick: number, d: Direction) =>
  tick ? d * Math.floor((d * x) / tick + 1e-8) * tick : x;
export function vwapTarget(entry: number, stop: number, d: Direction, tick: number) {
  return grid(entry + 2 * (entry - stop), tick, d);
}
export function vwapDecision(
  bars: FlowBar[],
  f: BandFrame,
  prior: BandFrame | undefined,
  balance: { high: number; low: number } | null,
  model: "bands" | "pullback",
  tick: number,
  cost: number,
  relative: number,
  trail: boolean,
): Decision {
  if (bars.length < 21 || f.drift == null || !f.atr || !prior || f.upper <= f.lower)
    return wait(
      "Building VWAP",
      "Need 21 complete session bars with volume and nonzero dispersion.",
    );
  const b = bars.at(-1)!,
    prev = bars.at(-2)!;
  const flat = Math.abs(f.drift) <= flatLimit;
  const padding = tick || 0.05 * f.atr;
  let d: Direction, edge: number, extreme: number, reference: string, thesis: string;
  if (model === "bands") {
    if (!flat)
      return wait("VWAP trending", "Avoid fading a directional move. Wait for a flatter VWAP.");
    const up = b.high >= f.upper,
      down = b.low <= f.lower;
    if (up === down)
      return wait(
        up ? "Ambiguous range" : "Inside bands",
        up
          ? "Both outer bands traded. The sequence is unknown."
          : "Wait for a test of either second deviation band.",
      );
    d = down ? 1 : -1;
    const past = bars.slice(-21, -1);
    const swing =
      d === 1 ? Math.min(...past.map((x) => x.low)) : Math.max(...past.map((x) => x.high));
    const levels = [{ v: swing, name: d === 1 ? "20-bar low" : "20-bar high" }];
    if (balance)
      levels.push({
        v: d === 1 ? balance.low : balance.high,
        name: d === 1 ? "prior value low" : "prior value high",
      });
    extreme = d === 1 ? b.low : b.high;
    const level = levels.find(
      (x) => d * (prev.close - x.v) >= 0 && d * (extreme - x.v) < 0 && d * (b.close - x.v) > 0,
    );
    const band = d === 1 ? f.lower : f.upper;
    if (
      !level ||
      d * (b.close - band) <= 0 ||
      d * (b.close - b.open) <= 0 ||
      d * (f.mean - b.close) <= 0
    )
      return wait(
        "Band tested",
        "Need a wick beyond a known level, then a directional close back inside the band before VWAP.",
      );
    reference = level.name;
    edge = level.v;
    thesis =
      "Flat VWAP. The outer band was tested and the " +
      reference +
      " was swept and reclaimed. Stop beyond the failed break.";
  } else {
    if (
      flat ||
      prior.drift == null ||
      f.drift * prior.drift <= 0 ||
      Math.abs(prior.drift) <= flatLimit
    )
      return wait(
        "Waiting for trend",
        "Both the pullback and confirmation need a sloping VWAP in the same direction.",
      );
    d = f.drift > 0 ? 1 : -1;
    if (
      prev.low > prior.mean ||
      prev.high < prior.mean ||
      d * (prev.close - prior.mean) <= 0 ||
      d * (bars.at(-3)!.close - prior.mean) <= 0
    )
      return wait(
        "Waiting for pullback",
        "Need a touch of VWAP from the trend side and a close back on that side.",
      );
    edge = d === 1 ? prev.high : prev.low;
    const width = b.high - b.low;
    const advance = d === 1 ? b.close - b.low : b.high - b.close;
    if (
      d * (b.close - edge) <= 0 ||
      d * (b.close - f.mean) <= 0 ||
      d * (b.close - b.open) <= 0 ||
      width <= 0 ||
      advance * 3 < width * 2 ||
      relative < 1
    )
      return wait(
        "Break unconfirmed",
        "Require a close beyond the pullback in the outer third with at least median volume.",
      );
    extreme = d === 1 ? Math.min(prev.low, b.low) : Math.max(prev.high, b.high);
    reference = d === 1 ? "pullback high" : "pullback low";
    thesis =
      "Directional VWAP pullback followed by a strong closing break with volume confirmation. Stop beyond both candles.";
  }
  const stop = grid(extreme - d * padding, tick, d);
  const risk = d * (b.close - stop);
  const target = vwapTarget(b.close, stop, d, tick);
  if (
    !(risk > 0 && stop > 0 && target > 0) ||
    (b.close * cost) / 100 > risk * 0.1 ||
    netReward(b.close, stop, target, cost) < 1.3
  )
    return wait(
      "Cost or risk rejected",
      "Invalid price, cost above 10% of initial risk or less than 1.3R net reward.",
    );
  return {
    state: "VWAP confirmed",
    why: thesis + " Recheck the next open.",
    setup: {
      model: model === "bands" ? "VWAP failure test" : "VWAP pullback",
      vwapSignal: { frame: f, reference, trail, ticks: tick },
      dir: d,
      signal: b.time,
      edge,
      node: edge,
      stop,
      target,
      targetBasis: "2R from fill",
      maxRisk: risk * 1.25,
      thesis,
      pressure: 0,
      relative,
    },
  };
}

// Called after existing stop/target checks. A new stop is first active next bar.
export function tightenVwap(p: Position, b: FlowBar, atr: number | null) {
  const v = p.vwapSignal;
  if (!v?.trail || atr == null || atr <= 0) return;
  const d = p.dir;
  if (d * (b.close - p.entry) < p.risk && !p.trailArmed) return;
  p.trailArmed = true;
  const next = grid(b.close - d * 2 * atr, v.ticks, d);
  if (next > 0 && d * (next - p.stop) > 0) {
    p.stop = next;
    p.atrStop = next;
  }
}
