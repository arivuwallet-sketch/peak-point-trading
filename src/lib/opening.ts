import { signedVolume, type FlowBar } from "./footprint";
import { netReward } from "./setup";
import type { Reading, Setup } from "./auction";

export type OpeningRange = {
  high: number;
  low: number;
  volume: number;
  sessions: number;
  ratio: number | null;
};

// Freeze at 09:45 ET. Only completed earlier sessions supply the denominator.
export function openingRange(bars: FlowBar[], prior: number[]): OpeningRange {
  const ordered = [...prior].sort((a, b) => a - b);
  const n = ordered.length;
  const median = n >= 3 ? (ordered[(n - 1) >> 1] + ordered[n >> 1]) / 2 : 0;
  const volume = bars.reduce((sum, b) => sum + b.volume, 0);
  return {
    high: Math.max(...bars.map((b) => b.high)),
    low: Math.min(...bars.map((b) => b.low)),
    volume,
    sessions: n,
    ratio: median > 0 ? volume / median : null,
  };
}

export function openingCandidate(
  bars: FlowBar[],
  r: Reading,
  rangeBars: number,
  used: Set<number>,
  tick: number,
  cost: number,
): Setup | null {
  const range = r.opening;
  const wait = (why: string) => {
    r.why = why;
    return null;
  };
  r.state = "Opening range";
  if (!range) return wait("Building the 09:30–09:45 ET range.");
  const { high, low, ratio } = range;
  if (ratio == null) return wait("Need three complete earlier sessions for opening volume.");
  if (ratio <= 1) return wait("Opening volume did not exceed its prior median. Skip this session.");
  if (high <= low || r.vwap == null) return wait("No usable opening range or VWAP.");
  if (used.size === 2) return wait("Both directional attempts used for this session.");

  const b = bars.at(-1)!;
  const prev = bars.at(-2)!;
  const side = (c: FlowBar): 1 | -1 | 0 => (c.close > high ? 1 : c.close < low ? -1 : 0);
  const dir = side(prev);
  const fresh = bars.length >= rangeBars + 2 && side(bars.at(-3)!) === 0;
  if (!dir || !fresh || used.has(dir)) {
    const current = side(b);
    if (bars.length > rangeBars && current && !dir && !used.has(current)) {
      r.state = "Breakout under review";
      return wait("Wait for a separate directional close beyond the breakout close.");
    }
    return wait("Wait for a fresh break from inside the range on an unused side.");
  }
  r.state = "Checking follow-through";
  const edge = dir > 0 ? high : low;
  const pressure = (dir * r.delta) / b.volume;
  if (
    dir * (prev.close - prev.open) <= 0 ||
    dir * (b.close - prev.close) <= 0 ||
    dir * (b.close - b.open) <= 0
  )
    return wait("The breakout lacked two advancing directional closes. Wait for a reset.");
  if (dir * (b.close - r.vwap) <= 0)
    return wait("The confirmation closed on the wrong side of session VWAP.");
  if (dir * signedVolume(prev) <= 0 || pressure < 0.2)
    return wait("Need aligned breakout pressure and at least 20% pressure on confirmation.");

  const width = high - low;
  const buffer = tick || width * 0.02;
  const extreme = dir > 0 ? Math.min(edge, prev.low, b.low) : Math.max(edge, prev.high, b.high);
  const raw = extreme - dir * buffer;
  const stop = tick ? dir * Math.floor((dir * raw) / tick) * tick : raw;
  const risk = dir * (b.close - stop);
  if (stop <= 0 || risk <= 0 || risk > width)
    return wait("Stop beyond the breakout would risk more than the opening range.");
  const projection = b.close + dir * 2 * risk;
  const target = tick ? dir * Math.floor((dir * projection) / tick) * tick : projection;
  if ((b.close * cost) / 100 > 0.1 * risk)
    return wait("Estimated trading costs exceed 10% of initial risk.");
  if (target <= 0 || netReward(b.close, stop, target, cost) < 1.3)
    return wait("The projected target is invalid or offers less than 1.3R net.");

  used.add(dir);
  r.state = dir > 0 ? "Confirmed upside break" : "Confirmed downside break";
  r.why = "Two closes, opening volume, VWAP and pressure agree. Recheck the next open.";
  return {
    model: "Opening range",
    dir,
    edge,
    node: edge,
    stop,
    target,
    targetBasis: "2R projection from confirmation",
    signal: b.time,
    pressure,
    relative: ratio,
    maxRisk: width,
  };
}
