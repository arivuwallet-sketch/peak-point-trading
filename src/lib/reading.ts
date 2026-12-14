import { analyze, trendBias } from "./analysis";
import type { Candle, Timeframe } from "./market.functions";
import { DEFAULT_COST, SIGNAL_WINDOW } from "./setup";

const seconds: Record<Timeframe, number> = {
  "1m": 60,
  "5m": 300,
  "15m": 900,
  "1h": 3600,
  "4h": 14400,
  "1d": 86400,
  "1wk": 604800,
};

// A bar is only confirmed when its successor has started. This also works
// across overnight closures without guessing the trading calendar.
export function closedHigher(higher: Candle[], observedAt: number) {
  let lo = 0,
    hi = higher.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (higher[mid].time <= observedAt) lo = mid + 1;
    else hi = mid;
  }
  const end = Math.max(0, lo - 1);
  return higher.slice(Math.max(0, end - SIGNAL_WINDOW), end);
}

export function readAt(
  cs: Candle[],
  i: number,
  higher?: Candle[],
  cost = DEFAULT_COST,
  window = SIGNAL_WINDOW,
) {
  if (i < 59 || i + 1 >= cs.length) return null;
  const context = higher ? closedHigher(higher, cs[i + 1].time) : null;
  const a = analyze(
    cs.slice(Math.max(0, i + 1 - window), i + 1),
    context && context.length >= 60 ? trendBias(context) : null,
    cost,
  );
  if (context && context.length < 60) {
    a.plan.status = "NO TRADE";
    a.plan.blockers.unshift("Waiting for 60 completed higher-timeframe candles.");
  }
  return a;
}

export function feedIssue(
  last: Candle | undefined,
  quoteTime: number | null,
  tf: Timeframe,
  now: number,
  tolerance = 120,
) {
  if (!last) return "Waiting for price data.";
  if (last.time > now + 60 || (quoteTime != null && quoteTime > now + 60))
    return "Market time is ahead of the device clock.";
  if (now - last.time > seconds[tf] + tolerance)
    return "The chart has stopped updating or the session is closed.";
  if (quoteTime == null || now - quoteTime > tolerance)
    return "Quote is delayed, unavailable or outside the trading session.";
  return null;
}
