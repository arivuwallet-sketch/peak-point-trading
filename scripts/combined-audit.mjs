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
const { auction, combinedReplay, performanceStats } = await import("../src/lib/auction.ts");
const { readMinutes, sessionClock } = await import("../src/lib/footprint.ts");

const { sources } = await import("../src/lib/combined.ts");
const [mode, ...files] = process.argv.slice(2);
if (!["train", "test", "ledger"].includes(mode) || files.length !== 3)
  throw Error("Pass train, test or ledger and NQ, ES and EURUSD minute files, in that order.");
const datasets = files.map((path, i) => {
  const fx = i === 2;
  const csv = readFileSync(path, "utf8")
    .split(/\r?\n/, fx ? 60001 : undefined)
    .join("\n");
  const split = fx ? "2026-05-01" : "2026-07-15";
  return { csv, split, fx, market: ["NQ", "ES", "EURUSD"][i] };
});
const round = (x) => (x == null ? "" : Number(x.toFixed(5)));
const train = [];
if (mode === "test")
  console.log(
    "sample,market,minutes,costPct,strategy,trades,wins,flat,winPct,netR,meanR,maxDrawdownR,profitFactor,lossStreak,low95,high95,incomplete",
  );
if (mode === "ledger")
  console.log(
    "sample,market,minutes,source,model,checks,signalUTC,entryUTC,exitUTC,direction,entry,initialStop,finalStop,target,exit,reason,netR",
  );
const iso = (t) => new Date(t * 1000).toISOString();
for (const minutes of [1, 5]) {
  const pool = [];
  for (const { csv, market, split, fx } of datasets) {
    const { bars } = readMinutes(csv, minutes, !fx);
    const opts = { minutes, forming: false, costPct: 0.01, tick: fx ? 0.00001 : 0.25 };
    const later = (t) => sessionClock(t.time).day >= split;
    if (mode === "train") {
      const past = bars.filter((b) => !later(b));
      pool.push(combinedReplay(past, opts));
      continue;
    }
    for (const costPct of mode === "test" ? [0.005, 0.01, 0.02] : [0.01]) {
      for (const strategy of mode === "test" ? [...sources, "combined"] : ["combined"]) {
        const result = auction(bars, { ...opts, costPct, strategy });
        if (mode === "ledger") {
          for (const t of result.closed)
            console.log(
              [
                later(t) ? "later" : "early",
                market,
                minutes,
                t.blend.source,
                t.model,
                t.blend.checks.length,
                iso(t.signal),
                iso(t.time),
                iso(t.end),
                t.dir,
                t.entry,
                t.initialStop,
                t.stop,
                t.target,
                t.exit,
                '"' + t.reason.replaceAll('"', '""') + '"',
                round(t.net),
              ].join(","),
            );
          continue;
        }
        for (const sample of ["early", "later", "all"]) {
          const stats = performanceStats(
            result.closed.filter((t) => sample === "all" || later(t) === (sample === "later")),
          );
          console.log(
            [
              sample,
              market,
              minutes,
              costPct,
              strategy,
              stats.count,
              stats.wins,
              stats.flat,
              round(stats.winPct),
              round(stats.net),
              round(stats.meanR),
              round(stats.dd),
              round(stats.profitFactor),
              stats.maxLossStreak,
              round(stats.winInterval?.low),
              round(stats.winInterval?.high),
              sample === "all" ? result.incomplete : "",
            ].join(","),
          );
        }
      }
    }
  }
  if (mode === "train") {
    for (const minimum of [2, 3, 4])
      for (const cap of [0, 0.75, 1, 1.5])
        for (const early of [false, true])
          for (const confirm of [false, true]) {
            const runs = pool.map((run) => run({ minimum, cap, early, confirm }));
            const stats = performanceStats(runs.flatMap((run) => run.closed));
            const eligible = stats.count >= 40 && runs[0].count >= 10 && runs[1].count >= 10;
            const positive = eligible && stats.net > 0;
            const score = eligible
              ? positive
                ? 100 + (stats.winInterval?.low ?? 0)
                : stats.meanR
              : -1000;
            train.push([
              minutes,
              minimum,
              cap,
              early,
              confirm,
              stats.count,
              stats.wins,
              round(stats.winPct),
              round(stats.net),
              round(stats.meanR),
              ...runs.map((r) => r.count),
              ...runs.map((r) => round(r.net)),
              round(score),
            ]);
          }
  }
}
if (mode === "train") {
  console.log(
    "minutes,minimum,cap,earlyProtection,confirm,trades,wins,winPct,netR,meanR,NQn,ESn,FXn,NQr,ESr,FXr,selectionScore",
  );
  for (const r of train.sort((a, b) => b.at(-1) - a.at(-1) || b[9] - a[9]))
    console.log(r.join(","));
}
