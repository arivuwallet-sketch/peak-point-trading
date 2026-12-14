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
const { auction } = await import("../src/lib/auction.ts");
const { parsePrints, minuteBars } = await import("../src/lib/footprint.ts");
const [, , path, step = "5", fees = "0.05", increment = "0.25"] = process.argv;
const minutes = Number(step),
  costPct = Number(fees),
  tick = Number(increment);
if (
  !path ||
  ![1, 5].includes(minutes) ||
  !(costPct >= 0 && costPct < 100 && tick >= 0 && Number.isFinite(tick))
)
  throw Error("Usage: node scripts/auction-replay.mjs NQ_1m.csv 5 0.05 0.25");
const csv = readFileSync(path, "utf8").trim();
const prints = csv.startsWith("time,price,size,aggressor");
const bars = prints ? parsePrints(csv, minutes) : minuteBars(csv, minutes);
const r = auction(bars, { minutes, costPct, tick, forming: false });
function stats(trades) {
  const count = trades.length,
    wins = trades.filter((x) => x.net > 0).length,
    net = trades.reduce((s, t) => s + t.net, 0);
  return {
    count,
    wins,
    winPct: count ? (100 * wins) / count : null,
    netR: net,
    meanR: count ? net / count : null,
  };
}
console.log(
  JSON.stringify(
    {
      minutes,
      costPct,
      tick,
      prints,
      bars: bars.length,
      all: stats(r.closed),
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
