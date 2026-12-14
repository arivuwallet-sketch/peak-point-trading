import type { Candle } from "./market.functions";
import type { Factor, Level } from "./analysis";

export const DEFAULT_COST = 0.05; // round-trip % of entry
export const MIN_REWARD = 1.3;
export const SIGNAL_WINDOW = 400;
export const WARMUP = 120;

export function netReward(entry: number, stop: number, target: number, costPct: number) {
  const cost = (Math.abs(entry) * costPct) / 100;
  return ((target - entry) * Math.sign(entry - stop) - cost) / (Math.abs(entry - stop) + cost);
}

// Indicators in the same family share a vote budget. A stack of correlated
// averages cannot supply all of the confirmation by itself.
export function weighEvidence(factors: Factor[]) {
  const families = new Map<string, { bull: number; bear: number }>();
  for (const f of factors) {
    if (f.bias === "neutral") continue;
    const key = /volume|order flow/i.test(f.group)
      ? "Participation"
      : /momentum|divergence/i.test(f.group)
        ? "Momentum"
        : /trend|ichimoku/i.test(f.group)
          ? "Trend"
          : f.group;
    const pair = families.get(key) ?? { bull: 0, bear: 0 };
    pair[f.bias] += f.weight;
    families.set(key, pair);
  }
  let bullMass = 0,
    bearMass = 0;
  let score = 0;
  for (const f of factors) {
    if (f.bias === "bull") {
      bullMass += f.weight;
      score += f.weight;
    }
    if (f.bias === "bear") {
      bearMass += f.weight;
      score -= f.weight;
    }
  }
  const votes: number[] = [];
  for (const { bull, bear } of families.values()) {
    const scale = Math.min(1, 4 / (bull + bear || 1));
    votes.push((bull - bear) * scale);
  }
  return {
    score,
    bullMass,
    bearMass,
    breadth: votes.filter((v) => v * Math.sign(score) >= 0.5).length,
  };
}

export function confirmation(
  cs: Candle[],
  dir: number,
  priorAtr: number,
  ema20: number,
  trending: boolean,
  triggered: boolean,
  fmt: (x: number) => string,
) {
  const b = cs[cs.length - 1];
  const prior = cs.slice(-21, -1);
  const long = dir > 0;
  const upper = Math.max(...prior.map((x) => x.high));
  const lower = Math.min(...prior.map((x) => x.low));
  const edge = long ? upper : lower;
  const opposite = long ? lower : upper;
  const near = long ? b.low : b.high;
  const range = b.high - b.low;
  const location = range > 0 ? (dir * (b.close - near)) / range : 0;
  const volumes = prior
    .map((x) => x.volume)
    .filter((v) => v > 0)
    .sort((x, y) => x - y);
  const relative = volumes.length >= 16 ? b.volume / volumes[Math.floor(volumes.length / 2)] : null;
  const breakOut = dir * (b.close - edge) >= 0.08 * priorAtr;
  const reclaim = dir * (near - opposite) < 0 && dir * (b.close - opposite) > 0;
  const retest =
    trending &&
    dir * (near - ema20) <= 0.25 * priorAtr &&
    dir * (b.close - ema20) > 0 &&
    dir * (b.close - prior[prior.length - 1].close) > 0;
  const continuation =
    trending && dir * (b.close - (long ? prior.at(-1)!.high : prior.at(-1)!.low)) > 0;
  const trigger = breakOut
    ? "20-bar breakout through " + fmt(edge)
    : reclaim
      ? "Failed break and reclaim of " + fmt(opposite)
      : triggered
        ? "Price-action trigger in the setup direction"
        : retest
          ? "20 EMA retest and close back through " + fmt(ema20)
          : continuation
            ? "Trend continuation beyond the previous candle"
            : null;
  const checks: string[] = [];
  if (!trigger)
    checks.push("No qualifying breakout through " + fmt(edge) + ", retest or reversal.");
  if (location < 0.6 || dir * (b.close - b.open) <= 0)
    checks.push(
      "The candle lacks a directional body closing in the " +
        (long ? "top" : "bottom") +
        " 40% of its range.",
    );
  if (breakOut && relative !== null && relative < 0.85)
    checks.push("Breakout volume is below 0.85× its recent median.");
  if (range > 3 * priorAtr || Math.abs(b.open - prior.at(-1)!.close) > 1.5 * priorAtr)
    checks.push("Abnormal range or opening gap increases entry uncertainty.");
  return {
    checks,
    detail:
      (trigger ?? "No confirmed trigger") +
      " at the close of " +
      fmt(b.close) +
      ". Close strength " +
      Math.round(location * 100) +
      "% in the setup direction. " +
      (relative == null
        ? "Volume unavailable, so participation is unconfirmed."
        : "Volume " + relative.toFixed(2) + "× the previous 20-bar median."),
  };
}

export function objectives(
  entry: number,
  stop: number,
  dir: number,
  levels: Level[],
  pool: number | undefined,
  extension: number,
  fmt: (x: number) => string,
) {
  const risk = Math.abs(entry - stop);
  const distance = (price: number) => (price - entry) * dir;
  const candidates = levels.map((l) => ({
    price: l.price,
    why: l.kind + " (" + l.touches + " pivot touches)",
  }));
  if (pool != null) candidates.push({ price: pool, why: dir > 0 ? "equal highs" : "equal lows" });
  const ahead = candidates
    .filter((l) => distance(l.price) > 0)
    .sort((a, b) => distance(a.price) - distance(b.price));
  // Display first friction separately even if the first full-R objective
  // lies beyond it. A nearby pivot is not automatically a profit objective.
  const obstacle = ahead.find((l) => distance(l.price) < risk);
  const first = ahead.find((l) => distance(l.price) >= risk) ?? {
    price: entry + dir * 1.5 * risk,
    why: "1.5R projection, no opposing level beyond 1R",
  };
  const secondFloor = Math.max(2.5 * risk, distance(first.price) + 0.5 * risk);
  const second = ahead.find((l) => distance(l.price) >= secondFloor) ?? {
    price: entry + dir * secondFloor,
    why: "measured risk projection",
  };
  const thirdFloor = distance(second.price) + 0.5 * risk;
  const third =
    distance(extension) >= thirdFloor
      ? { price: extension, why: "1.618 swing extension" }
      : { price: entry + dir * Math.max(4 * risk, thirdFloor), why: "runner projection" };
  const ladder = [first, second, third];
  const rr = ladder.map((t) => distance(t.price) / risk) as [number, number, number];
  const tpReason = ladder.map(
    (t, i) =>
      "TP" +
      (i + 1) +
      " at " +
      fmt(t.price) +
      " uses " +
      t.why +
      ". Model exits " +
      [50, 30, 20][i] +
      "% of the original size at " +
      rr[i].toFixed(2) +
      "R.",
  );
  const warning = obstacle
    ? "First obstacle at " +
      fmt(obstacle.price) +
      " (" +
      obstacle.why +
      ") is just " +
      (distance(obstacle.price) / risk).toFixed(2) +
      "R away. TP1 requires a break through it."
    : null;
  if (warning) tpReason.unshift(warning);
  return { warning, tp1: first.price, tp2: second.price, tp3: third.price, rr, tpReason };
}
