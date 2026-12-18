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
const { combinedReplay, performanceStats } = await import("../src/lib/auction.ts");
const { readMinutes, sessionClock } = await import("../src/lib/footprint.ts");

const { selectedRule } = await import("../src/lib/combined.ts");
const [mode, ...files] = process.argv.slice(2);
if (!["test", "ledger"].includes(mode) || files.length !== 3)
  throw Error("Pass test or ledger and NQ, ES and EURUSD minute files, in that order.");
const datasets = files.map((path, i) => {
  const fx = i === 2;
  const csv = readFileSync(path, "utf8")
    .split(/\r?\n/, fx ? 60001 : undefined)
    .join("\n");
  const split = fx ? "2026-05-01" : "2026-07-15";
  return { csv, split, fx, market: ["NQ", "ES", "EURUSD"][i] };
});
const round = (x) => (x == null ? "" : Number(x.toFixed(5)));

const { exitPlans, profitComparison } = await import("../src/lib/fiveR.ts");
const iso = (t) => new Date(t * 1000).toISOString();
console.log(
  mode === "test"
    ? "sample,market,minutes,costPct,plan,trades,wins,winPct,targetHits,netR,meanR,profitFactor,maxDrawdownR,baselineR,fiveTimesR,reached,interrupted"
    : "sample,market,minutes,plan,source,signalUTC,entryUTC,exitUTC,side,fill,initialStop,finalStop,target,exit,reason,netR",
);
for (const minutes of mode === "ledger" ? [5] : [5, 1]) {
  for (const costPct of mode === "ledger" ? [0.01] : [0.01, 0.005, 0.02]) {
    const pool = new Map();
    for (const { market, fx, split, csv } of datasets) {
      const { bars } = readMinutes(csv, minutes, !fx);
      const run = combinedReplay(bars, {
        minutes,
        costPct,
        tick: fx ? 0.00001 : 0.25,
        forming: false,
      });
      for (const plan of Object.keys(exitPlans)) {
        const r = run({ ...selectedRule, plan });
        for (const t of r.closed) {
          const phase = sessionClock(t.time).day < split ? "early" : "later";
          if (mode === "ledger")
            console.log(
              [
                phase,
                market,
                minutes,
                plan,
                t.blend.source,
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
          if (
            plan !== "standard" &&
            (t.dir * (t.target - t.entry) - (t.entry * costPct) / 100) / t.risk < 5 - 1e-7
          )
            throw Error("Target does not cover cost");
          if (t.time <= t.signal || t.dir * (t.stop - t.initialStop) < 0)
            throw Error("Entry or stop timing failed");
          for (const m of [market, "pooled"])
            for (const sample of [phase, "all"]) {
              const key = [m, sample, plan].join("/");
              if (!pool.has(key)) pool.set(key, []);
              pool.get(key).push(t);
            }
        }
        pool.set(market + "/incomplete/" + plan, r.incomplete);
      }
    }
    if (mode === "ledger") continue;
    for (const sample of ["early", "later", "all"])
      for (const market of ["pooled", "NQ", "ES", "EURUSD"]) {
        const list = (plan) => pool.get([market, sample, plan].join("/")) ?? [];
        const base = performanceStats(list("standard")).net;
        for (const plan of Object.keys(exitPlans)) {
          const closed = list(plan);
          const stats = performanceStats(closed);
          const hits = closed.filter(
            (t) =>
              t.exit === t.target && (t.reason === t.targetBasis || t.reason === "Target at open"),
          ).length;
          const check = profitComparison(base, stats.net);
          const incomplete =
            market === "pooled"
              ? datasets.reduce((n, d) => n + pool.get(d.market + "/incomplete/" + plan), 0)
              : pool.get(market + "/incomplete/" + plan);
          console.log(
            [
              sample,
              market,
              minutes,
              costPct,
              plan,
              stats.count,
              stats.wins,
              round(stats.winPct),
              hits,
              round(stats.net),
              round(stats.meanR),
              round(stats.profitFactor),
              market === "pooled" ? "" : round(stats.dd),
              round(base),
              round(check?.goal),
              check?.reached ?? "",
              sample === "all" ? incomplete : "",
            ].join(","),
          );
        }
      }
  }
}
