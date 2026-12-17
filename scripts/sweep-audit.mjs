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
const { readMinutes, sessionClock } = await import("../src/lib/footprint.ts");

const files = process.argv.slice(2);
if (!files.length) throw Error("Pass one or more NQ, ES or EURUSD minute CSV paths.");

console.log(
  "file,minutes,strategy,mode,aligned,reward,queued,costPct,splitET,quarantined,bars,trades,wins,winPct,netR,meanR,maxDrawdownR,earlyN,earlyR,laterN,laterR,incomplete,skipped",
);
const round = (n) => (n == null ? "" : n.toFixed(4));
for (const path of files) {
  const fx = /EURUSD/i.test(path.split(/[\\/]/).at(-1));
  const split = fx ? "2026-05-01" : "2026-07-15";
  const input = readFileSync(path, "utf8")
    .split(/\r?\n/, fx ? 60001 : undefined)
    .join("\n");
  for (const minutes of [1, 5]) {
    const { bars, quarantined } = readMinutes(input, minutes, !fx);
    for (const strategy of ["sweep"]) {
      for (const gapMode of ["first", "extreme"])
        for (const aligned of [false, true])
          for (const reward of [3, 4, 5])
            for (const costPct of [0.01, 0.02]) {
              const r = auction(bars, {
                minutes,
                costPct,
                tick: fx ? 0.00001 : 0.25,
                gapMode,
                aligned,
                reward,
                strategy,
                forming: false,
              });
              const early = performanceStats(
                r.closed.filter((t) => sessionClock(t.time).day < split),
              );
              const later = performanceStats(
                r.closed.filter((t) => sessionClock(t.time).day >= split),
              );
              console.log(
                [
                  path.split(/[\\/]/).at(-1),
                  minutes,
                  strategy,
                  gapMode,
                  aligned,
                  reward,
                  r.queued,
                  costPct,
                  split,
                  quarantined,
                  bars.length,
                  r.count,
                  r.wins,
                  round(r.winPct),
                  round(r.net),
                  round(r.meanR),
                  round(r.dd),
                  early.count,
                  round(early.net),
                  later.count,
                  round(later.net),
                  r.incomplete,
                  r.skipped,
                ].join(","),
              );
            }
    }
  }
}
