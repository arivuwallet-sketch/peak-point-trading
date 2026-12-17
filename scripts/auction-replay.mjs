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
const { parsePrints, readMinutes, sessionClock } = await import("../src/lib/footprint.ts");
const [path, step = "5", fees = "0.05", increment = "0.25", strategy = "auction", ...args] =
  process.argv.slice(2);
const split = args.find((arg) => !arg.startsWith("--"));
const selective = args.includes("--selective");
const protect = args.includes("--protect");
const wholeUnits = args.includes("--whole-units");
const minutes = Number(step),
  costPct = Number(fees),
  tick = Number(increment);
if (
  !path ||
  args.some(
    (arg) => arg !== split && !["--selective", "--protect", "--whole-units"].includes(arg),
  ) ||
  args.filter((arg) => arg === split).length > 1 ||
  !["auction", "opening", "rejection", "books"].includes(strategy) ||
  (split &&
    (!/^\d{4}-\d{2}-\d{2}$/.test(split) ||
      !Number.isFinite(Date.parse(split)) ||
      new Date(split).toISOString().slice(0, 10) !== split)) ||
  ![1, 5].includes(minutes) ||
  !(costPct >= 0 && costPct < 100 && tick >= 0 && Number.isFinite(tick))
)
  throw Error(
    "Usage: node scripts/auction-replay.mjs NQ_1m.csv 5 0.05 0.25 [auction|opening|rejection|books] [YYYY-MM-DD] [--selective] [--protect] [--whole-units]",
  );
const csv = readFileSync(path, "utf8").trim();
const prints = csv.startsWith("time,price,size,aggressor");
const { bars, quarantined } = prints
  ? { bars: parsePrints(csv, minutes), quarantined: 0 }
  : readMinutes(csv, minutes, wholeUnits);
const r = auction(bars, { minutes, costPct, tick, strategy, forming: false, selective, protect });
function stats(trades) {
  const { net, dd, ...rest } = performanceStats(trades);
  return { ...rest, netR: net, drawdownR: dd };
}
console.log(
  JSON.stringify(
    {
      strategy,
      selective,
      protect,
      filteredSignals: r.filteredSignals,
      filteredOpens: r.filteredOpens,
      profitStops: r.closed.filter((t) => t.reason === "Profit stop").length,
      minutes,
      costPct,
      tick,
      prints,
      wholeUnits: !prints && wholeUnits,
      quarantined,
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
      ...(strategy === "books" && {
        pullback: stats(r.closed.filter((t) => t.model === "Wave pullback")),
        buildup: stats(r.closed.filter((t) => t.model === "Buildup break")),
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
