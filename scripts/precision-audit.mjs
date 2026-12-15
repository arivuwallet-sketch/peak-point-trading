// Node 22.18+. Supply one or more SYMBOL_1m.csv files. Output is CSV on stdout.
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { createHash } from "node:crypto";

registerHooks({
  resolve(name, context, next) {
    if (context.parentURL?.endsWith(".ts") && name.startsWith("./") && !name.endsWith(".ts"))
      return next(name + ".ts", context);
    return next(name, context);
  },
});
const { auction, performanceStats } = await import("../src/lib/auction.ts");
const { readMinutes, sessionClock } = await import("../src/lib/footprint.ts");
const files = process.argv.slice(2);
if (!files.length) throw Error("Supply SYMBOL_1m.csv minute files.");
const split = "2026-07-15";
const modes = [
  ["base", false, false],
  ["selective", true, false],
  ["protect", false, true],
  ["both", true, true],
];

const write = (values) =>
  console.log(
    values
      .map((value) =>
        typeof value === "number" && !Number.isInteger(value) ? value.toFixed(6) : value,
      )
      .join(","),
  );

write([
  "symbol",
  "minutes",
  "strategy",
  "costPct",
  "mode",
  "trades",
  "wins",
  "losses",
  "flat",
  "winPct",
  "netR",
  "meanR",
  "drawdownR",
  "profitFactor",
  "maxLossStreak",
  "profitStops",
  "filteredSignals",
  "filteredOpens",
  "allSkippedOpens",
  "incomplete",
  "doubleCostSameFillsR",
  "earlyTrades",
  "earlyWins",
  "earlyNetR",
  "laterTrades",
  "laterWins",
  "laterNetR",
  "laterDrawdownR",
  "quarantinedMinutes",
]);

for (const file of files) {
  const symbol = /^([A-Z][A-Z0-9]*)_1m\.csv$/.exec(basename(file))?.[1];
  if (!symbol) throw Error("Expected uppercase SYMBOL_1m.csv");
  const bytes = readFileSync(file);
  const sha = createHash("sha1")
    .update("blob " + bytes.length + "\0")
    .update(bytes)
    .digest("hex");
  console.error(symbol, sha);
  const tick = symbol === "NQ" || symbol === "ES" ? 0.25 : 0;
  for (const minutes of [5, 1]) {
    const { bars, quarantined } = readMinutes(bytes.toString("utf8"), minutes, true);
    for (const strategy of ["auction", "opening", "rejection"]) {
      for (const costPct of [0.01, 0.02]) {
        for (const [mode, selective, protect] of modes) {
          const book = auction(bars, {
            minutes,
            strategy,
            costPct,
            tick,
            selective,
            protect,
            forming: false,
          });
          const early = [],
            later = [];
          let stressed = 0,
            stops = 0;
          for (const t of book.closed) {
            (sessionClock(t.time).day < split ? early : later).push(t);
            stressed += t.net - (t.entry * costPct) / 100 / t.risk;
            if (t.reason === "Profit stop") stops++;
          }
          const a = performanceStats(early),
            b = performanceStats(later);
          write([
            symbol,
            minutes,
            strategy,
            costPct,
            mode,
            book.count,
            book.wins,
            book.losses,
            book.flat,
            book.winPct,
            book.net,
            book.meanR,
            book.dd,
            book.profitFactor,
            book.maxLossStreak,
            stops,
            book.filteredSignals,
            book.filteredOpens,
            book.skipped,
            book.incomplete,
            stressed,
            a.count,
            a.wins,
            a.net,
            b.count,
            b.wins,
            b.net,
            b.dd,
            quarantined,
          ]);
        }
      }
    }
  }
}
