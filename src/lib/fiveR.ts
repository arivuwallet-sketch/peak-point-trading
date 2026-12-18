import type { Position } from "./auction";

export const exitPlans = {
  standard: "Original · 1.5R cap",
  five: "5R · 30 minutes",
  extended: "5R · 90 minutes",
  staircase: "5R · 90 minutes with trailing stop",
} as const;
export type ExitPlan = keyof typeof exitPlans;
export function holdingMinutes(plan?: ExitPlan) {
  return plan === "extended" || plan === "staircase" ? 90 : 30;
}

// R uses the original fill-to-stop distance. Add the modeled round-trip
// charge and round away from entry to cover it at the target price.
export function fivePrice(entry: number, stop: number, dir: 1 | -1, costPct: number, tick: number) {
  const risk = dir * (entry - stop);
  if (!(risk > 0 && entry > 0 && stop > 0 && costPct >= 0 && tick >= 0)) return null;
  const raw = entry + dir * (5 * risk + (entry * costPct) / 100);
  const target = tick ? dir * Math.ceil((dir * raw) / tick - 1e-8) * tick : raw;
  return target > 0 && Number.isFinite(target) && dir * (target - entry) > 0 ? target : null;
}

export function fiveOrder(p: Position, costPct: number) {
  const target = fivePrice(p.entry, p.initialStop, p.dir, costPct, p.blend?.tick ?? 0);
  if (target == null) return false;
  p.target = target;
  p.targetBasis = "5R after modeled cost";
  return true;
}

export function tightenSteps(p: Position, close: number) {
  if (p.blend?.plan !== "staircase") return;
  const d = p.dir,
    tick = p.blend.tick;
  const stage = Math.min(4, Math.floor((d * (close - p.entry)) / p.risk + 1e-9));
  if (stage < 2) return;
  const raw = p.entry + d * (stage - 1) * p.risk;
  const stop = tick ? d * Math.floor((d * raw) / tick + 1e-8) * tick : raw;
  if (stop > 0 && d * (close - stop) > 0 && d * (stop - p.stop) > 0) {
    p.stop = stop;
    p.stepStop = stop;
  }
}

export function profitComparison(baseline: number, result: number) {
  if (!(baseline > 0)) return null;
  const goal = baseline * 5;
  return { goal, ratio: result / baseline, reached: result >= goal };
}
