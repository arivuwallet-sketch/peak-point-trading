import type { Reading, Setup } from "./auction";
import type { FlowBar } from "./footprint";
import { netReward } from "./setup";

// A breach is observable. A trader's intent or an actual run on stops is not.
export function rejectionCandidate(
  bars: FlowBar[],
  r: Reading,
  rangeBars: number,
  used: Set<number>,
  tick: number,
  costPct: number,
): Setup | null {
  r.state = "Range rejection";
  const wait = (message: string) => {
    r.why = message;
    return null;
  };
  const range = r.opening;
  if (!range || bars.length <= rangeBars)
    return wait("Freeze the first 30 minutes at 10:00 ET, then wait for a test outside.");
  if (used.size === 2) return wait("Both directional attempts used for this session.");
  const { high, low } = range;
  if (!(high > low) || r.vwap == null) return wait("Need a usable range and session VWAP.");

  const b = bars.at(-1)!;
  const prev = bars.at(-2)!;
  const inside = (c: FlowBar) => c.close >= low && c.close <= high;
  const two = !inside(prev);
  if (two && (bars.length < rangeBars + 2 || !inside(bars.at(-3)!)))
    return wait("Price held outside for more than one close. Wait for a fresh test.");
  const top = two ? Math.max(prev.high, b.high) : b.high;
  const bottom = two ? Math.min(prev.low, b.low) : b.low;
  if (top > high && bottom < low) return wait("Both edges broke. The sequence is ambiguous.");
  if (top <= high && bottom >= low) return wait("Wait for price to trade beyond an edge.");
  const dir = bottom < low ? 1 : -1;
  const edge = dir > 0 ? low : high;
  r.node = edge;
  if (used.has(dir)) return wait("This side already had an attempt today.");
  if (b.close <= low || b.close >= high)
    return wait("Need a close strictly back inside the range on this bar or the next.");
  r.state = dir > 0 ? "Low reclaimed" : "High rejected";
  const pressure = (dir * r.delta) / b.volume;
  if (dir * (b.close - b.open) <= 0 || pressure < 0.2)
    return wait("Need an inward candle body and at least 20% pressure toward the range.");
  if (r.relative < 0.8) return wait("Reversal volume is below 0.8× the recent median.");

  // Lock the observed VWAP before entry. Later trades cannot move this objective.
  const roundDown = (price: number) =>
    tick ? dir * Math.floor((dir * price) / tick) * tick : price;
  const extreme = dir > 0 ? bottom : top;
  const stop = roundDown(extreme - dir * (tick || (high - low) * 0.02));
  const target = roundDown(r.vwap);
  const risk = dir * (b.close - stop);
  if (stop <= 0 || risk <= 0 || dir * (target - b.close) <= 0 || target <= low || target >= high)
    return wait("The stop or VWAP is outside the plan, or price already passed VWAP.");
  if ((b.close * costPct) / 100 > 0.1 * risk)
    return wait("Round-trip costs exceed 10% of the distance to the stop.");
  if (netReward(b.close, stop, target, costPct) < 1.3)
    return wait("Too little room back to session VWAP for 1.3R after costs.");

  used.add(dir);
  r.why = "Range reclaimed. Recheck the edge, costs and distance to the fixed VWAP at next open.";
  return {
    model: "Range rejection",
    dir,
    edge,
    node: edge,
    stop,
    target,
    targetBasis: "VWAP at confirmation",
    signal: b.time,
    pressure,
    relative: r.relative,
    probe: { extreme, bars: two ? 2 : 1 },
  };
}
