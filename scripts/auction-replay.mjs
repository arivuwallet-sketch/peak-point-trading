// Node 22.18+ with native TypeScript support.
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
registerHooks({
  resolve(name, context, next) {
    if (context.parentURL?.endsWith(".ts") && name.startsWith("./") && !name.endsWith(".ts"))
      return next(name + ".ts", context);
    return next(name, context);
  },
});
const { auction, performanceStats } = await import("../src/lib/auction.ts");
const { parsePrints, minuteBars, sessionClock } = await import("../src/lib/footprint.ts");
const [, , path, step = "5", fees = "0.05", increment = "0.25", strategy = "auction", split] = process.argv;
const minutes = Number(step),
  costPct = Number(fees),
  tick = Number(increment);
if (
  !path ||
  !["auction", "opening", "rejection"].includes(strategy) ||
  (split && (!/^\d{4}-\d{2}-\d{2}$/.test(split) || !Number.isFinite(Date.parse(split)) ||
    new Date(split).toISOString().slice(0, 10) !== split)) ||
  ![1, 5].includes(minutes) ||
  !(costPct >= 0 && costPct < 100 && tick >= 0 && Number.isFinite(tick))
)
  throw Error("Usage: node scripts/auction-replay.mjs NQ_1m.csv 5 0.05 0.25 [auction|opening|rejection] [YYYY-MM-DD]");
const csv = readFileSync(path, "utf8").trim();
const prints = csv.startsWith("time,price,size,aggressor");
const bars = prints ? parsePrints(csv, minutes) : minuteBars(csv, minutes);
const r = auction(bars, { minutes, costPct, tick, strategy, forming: false });
function stats(trades) {
  const { net, dd, ...rest } = performanceStats(trades);
  return { ...rest, netR: net, drawdownR: dd };
}
console.log(
  JSON.stringify(
    {
      strategy,
      minutes,
      costPct,
      tick,
      prints,
      bars: bars.length,
      all: stats(r.closed),
      // Stress the same decisions and fills without changing entry eligibility or daily locks.
      sameFillsDoubleCost: stats(
        r.closed.map((t) => ({ net: t.net - (t.entry * costPct) / 100 / t.risk })),
      ),
      ...(split && {
        splitET: split,
        earlier: stats(r.closed.filter((t) => sessionClock(t.time).day < split)),
        later: stats(r.closed.filter((t) => sessionClock(t.time).day >= split)),
      }),
      opening: stats(r.closed.filter((t) => t.model === "Opening range")),
      rejection: stats(r.closed.filter((t) => t.model === "Range rejection")),
      quietSessions: r.quietSessions,
      continuation: stats(r.closed.filter((t) => t.model === "Continuation")),
      reversion: stats(r.closed.filter((t) => t.model === "Return to value")),
      drawdownR: r.dd,
      incomplete: r.incomplete,
      skipped: r.skipped,
    },
    null,
    2,
  ),
);
