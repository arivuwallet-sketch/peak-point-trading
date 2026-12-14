// Node 22.18+ with native TypeScript stripping. Reads daily OHLCV data in
// date,open,high,low,close,volume,Name format, sorted within each symbol.
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";

registerHooks({
  resolve(name, context, next) {
    if (context.parentURL?.endsWith(".ts") && name.startsWith("./") && !name.endsWith(".ts")) {
      return next(name + ".ts", context);
    }
    return next(name, context);
  },
});
const { backtest } = await import("../src/lib/backtest.ts");
const [, , path, cost = "0.05", ...symbols] = process.argv;
const costPct = Number(cost);
if (!path || !symbols.length || !Number.isFinite(costPct) || costPct < 0) {
  throw Error("Usage: node scripts/replay.mjs daily.csv 0.05 AAPL MSFT");
}

const groups = new Map(symbols.map((symbol) => [symbol, []]));
for (const line of readFileSync(path, "utf8").trim().split(/\r?\n/)) {
  const [date, o, h, l, c, v, symbol] = line.split(",");
  if (!groups.has(symbol)) continue;
  const time = Date.parse(date + "T00:00:00Z") / 1000;
  const [open, high, low, close, volume] = [o, h, l, c, v].map(Number);
  if (
    ![time, open, high, low, close, volume].every(Number.isFinite) ||
    low <= 0 ||
    high < Math.max(open, close) ||
    low > Math.min(open, close)
  )
    continue;
  const bars = groups.get(symbol);
  if (bars.length && bars.at(-1).time >= time)
    throw Error("Unordered or duplicate date for " + symbol);
  bars.push({ time, open, high, low, close, volume });
}

let count = 0,
  wins = 0,
  netR = 0,
  sumDrawdown = 0;
const results = [];
for (const [symbol, bars] of groups) {
  if (!bars.length) throw Error("No rows for " + symbol);
  const higher = [];
  for (const bar of bars) {
    const time = bar.time - ((new Date(bar.time * 1000).getUTCDay() + 6) % 7) * 86400;
    const last = higher.at(-1);
    if (last?.time === time) {
      last.high = Math.max(last.high, bar.high);
      last.low = Math.min(last.low, bar.low);
      last.close = bar.close;
      last.volume += bar.volume;
    } else higher.push({ ...bar, time });
  }
  const r = backtest(bars, { higher, costPct });
  const won = r.trades.filter((t) => t.r > t.costR).length;
  count += r.trades.length;
  wins += won;
  netR += r.totalNetR;
  sumDrawdown += r.maxDrawdownR;
  results.push({
    symbol,
    bars: bars.length,
    trades: r.trades.length,
    wins: won,
    netR: r.totalNetR,
    maxDrawdownR: r.maxDrawdownR,
  });
}
console.log(
  JSON.stringify(
    {
      costPct,
      count,
      wins,
      winRate: count ? wins / count : null,
      netR,
      meanNetR: count ? netR / count : null,
      meanDrawdownR: sumDrawdown / results.length,
      results,
    },
    null,
    2,
  ),
);
