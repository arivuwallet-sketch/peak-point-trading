import type { Candle } from "./market.functions";
import { fmtPrice, type TradePlan } from "./analysis";
import { atr, ema, macd } from "./indicators";
import { MIN_REWARD, netReward } from "./setup";

export type ExitStyle = "split" | "target1" | "r1" | "r05" | "r03";
export type Outcome = "stop" | "trail" | "target" | "time" | "reversal";
export type Fill = { time: number; price: number; fraction: number; reason: string };
export type Execution = {
  state: "pending" | "open" | "closed" | "cancelled";
  entry: number | null;
  stop: number;
  nextTarget: number | null;
  outcome: Outcome | null;
  reason: string;
  remaining: number;
  fills: Fill[];
  bars: number;
  consumed: number;
  r: number;
  provisional: boolean;
};
type Options = { exit?: ExitStyle; fillBars?: number; maxHold?: number; forming?: boolean };
const fixed: Partial<Record<ExitStyle, number>> = { r1: 1, r05: 0.5, r03: 1 / 3 };

// history ends at the signal close. Only subsequent bars can fill the ticket.
// The last bar of a live feed can touch standing orders but cannot issue
// close-based instructions. Replaying it is idempotent on every poll.
export function execute(
  plan: TradePlan,
  history: Candle[],
  bars: Candle[],
  opts: Options = {},
): Execution {
  const dir = plan.direction === "LONG" ? 1 : -1;
  const long = dir > 0;
  const market = plan.entryType === "Market";
  const wait = market ? 1 : Math.max(1, opts.fillBars ?? 8);
  const maxHold = Math.max(1, opts.maxHold ?? 60);
  const style = opts.exit ?? "split";
  const out: Execution = {
    state: "pending",
    entry: null,
    stop: plan.stop,
    nextTarget: plan.tp1,
    outcome: null,
    reason: market ? "Awaiting the next open." : "Awaiting the pullback limit.",
    remaining: 1,
    fills: [],
    bars: 0,
    consumed: 0,
    r: 0,
    provisional: false,
  };
  function cancel(reason: string): Execution {
    return { ...out, state: "cancelled", reason, remaining: 0, nextTarget: null };
  }
  if (plan.status !== "ACTIVE SETUP") return cancel("This setup was not confirmed.");
  const seed = history.slice(-120);
  const stream = seed.concat(bars.slice(0, wait + maxHold + 1));
  const prices = stream.map((b) => b.close);
  const vol = atr(stream),
    avg = ema(prices, 20),
    hist = macd(prices).hist;
  let risk = 0,
    entry = 0,
    targets: number[] = [],
    hit = 0;
  let queued: "time" | "reversal" | "trail" | null = null;
  const best: number[] = [];
  const addExit = (
    b: Candle,
    price: number,
    fraction: number,
    reason: string,
    outcome: Outcome,
  ) => {
    out.fills.push({ time: b.time, price, fraction, reason });
    out.r += (fraction * dir * (price - entry)) / risk;
    out.remaining = Math.max(0, Math.round((out.remaining - fraction) * 100) / 100);
    out.reason = reason;
    if (!out.remaining) {
      out.state = "closed";
      out.nextTarget = null;
      out.outcome = outcome;
    }
  };
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i],
      k = seed.length + i;
    out.consumed = i + 1;
    out.provisional = !!opts.forming && i === bars.length - 1;
    let intrabarFill = false;
    if (out.entry === null) {
      if (!market && dir * ((long ? b.low : b.high) - plan.entry) > 0) {
        if (!out.provisional && i + 1 >= wait)
          return cancel("Limit expired after " + wait + " bars without a fill.");
        out.reason =
          "Waiting for " + fmtPrice(plan.entry) + ". Limit bar " + (i + 1) + " of " + wait + ".";
        continue;
      }
      intrabarFill = !market && dir * (b.open - plan.entry) > 0;
      entry = intrabarFill ? plan.entry : b.open;
      risk = dir * (entry - plan.stop);
      if (!(risk > 0)) return cancel("The open crossed the invalidation level before entry.");
      if (netReward(entry, plan.stop, plan.tp1, plan.costPct) < MIN_REWARD)
        return cancel("The opening price left less than " + MIN_REWARD + "R after costs.");
      out.entry = entry;
      out.state = "open";
      const multiple = fixed[style];
      targets =
        style === "split"
          ? [plan.tp1, plan.tp2, plan.tp3]
          : [multiple == null ? plan.tp1 : entry + dir * multiple * risk];
      out.nextTarget = targets[0];
    }
    out.bars++;
    const gap = dir * (b.open - out.stop) <= 0;
    if (queued || gap) {
      const outcome = gap ? (out.stop === plan.stop ? "stop" : "trail") : queued!;
      const reason =
        queued === "trail"
          ? "Close breached the new trail. Exit at the next open."
          : gap
            ? "Opened at or through the protective stop " + fmtPrice(out.stop) + "."
            : queued === "time"
              ? "Holding time expired. Exit at the next open."
              : "Adverse EMA and MACD reversal confirmed. Exit at the next open.";
      addExit(b, b.open, out.remaining, reason, outcome);
      return out;
    }
    // The open is observed first. For an ambiguous high/low path, assume
    // the protective stop occurs before any remaining intrabar target.
    const take = (price: number) => {
      while (hit < targets.length && dir * (price - targets[hit]) >= 0) {
        const fraction = style === "split" ? [0.5, 0.3, 0.2][hit] : 1;
        addExit(
          b,
          targets[hit],
          fraction,
          "TP" + (hit + 1) + " reached. Reduce by " + Math.round(100 * fraction) + "%.",
          "target",
        );
        out.nextTarget = targets[++hit] ?? null;
      }
    };
    if (!intrabarFill) take(b.open);
    if (!out.remaining) return out;
    if (dir * ((long ? b.low : b.high) - out.stop) <= 0) {
      const initial = out.stop === plan.stop;
      addExit(
        b,
        out.stop,
        out.remaining,
        initial
          ? "Initial stop touched. The setup failed."
          : "Tightened stop touched after favorable movement.",
        initial ? "stop" : "trail",
      );
      return out;
    }
    // A limit may have filled after the favorable extreme. Only the close
    // is known to follow an intrabar fill.
    const extreme = intrabarFill ? b.close : long ? b.high : b.low;
    take(extreme);
    if (!out.remaining) return out;
    best.push(dir * extreme);
    if (best.length > 22) best.shift();
    if (!out.provisional) {
      if (hit > 0) out.stop = dir * Math.max(dir * out.stop, dir * entry);
      if (style === "split" && Math.max(...best) - dir * entry >= risk && vol[k] > 0) {
        const chandelier = Math.max(...best) - 3 * vol[k];
        out.stop = dir * Math.max(dir * out.stop, chandelier);
      }
      if (dir * (b.close - out.stop) <= 0) {
        queued = "trail";
      } else if (out.bars >= maxHold || (style === "split" && !hit && out.bars >= 10))
        queued = "time";
      else if (
        style === "split" &&
        dir * (b.close - avg[k]) < 0 &&
        dir * hist[k] < 0 &&
        dir * hist[k - 1] >= 0
      )
        queued = "reversal";
    }
    out.reason =
      queued === "trail"
        ? "Close breached the new trail. Exit at the next open."
        : queued === "time"
          ? "Time limit reached. Exit at the next open."
          : queued
            ? "Close beyond EMA 20 and opposing MACD flip. Exit at the next open."
            : out.stop === plan.stop
              ? "Original stop remains in force. Recheck the trail at the close."
              : "Protection tightened on completed bars. The stop cannot widen.";
  }
  return out;
}
