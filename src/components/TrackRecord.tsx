import type { BtResult } from "@/lib/backtest";
import { fmtPrice } from "@/lib/analysis";
import { cn } from "@/lib/utils";

type Props = {
  status: "idle" | "running" | "done" | "error";
  result: BtResult | null;
  error?: string | undefined;
  tf: string;
};

export function TrackRecord({ status, result, error, tf }: Props) {
  if (status === "error") {
    return (
      <p role="alert" className="text-sm text-bear">
        {error ?? "The test could not run."}
      </p>
    );
  }
  if (status === "idle")
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Waiting for price history and higher-timeframe confirmation.
      </p>
    );
  if (!result) {
    return (
      <p role="status" className="serif text-xl italic text-muted-foreground">
        Replaying this chart candle by candle…
      </p>
    );
  }
  const r = result;
  const n = r.trades.length;
  const verdict =
    n < 30
      ? {
          t: "Small sample",
          d: `Only ${n} completed trades. The results may vary sharply as more trades close.`,
          c: "text-muted-foreground",
        }
      : r.avgNetR > 0
        ? {
            t: "Positive after modeled costs",
            d: "Net results were positive in this historical sample. Future results can differ.",
            c: "text-bull",
          }
        : {
            t: "No positive return after costs",
            d: "This replay did not cover the modeled risk and costs. Check the losses before relying on the signal.",
            c: "text-bear",
          };

  const stats: [string, string, string?][] = [
    ["Trades", String(n)],
    ["Net win rate", n ? `${(r.winRate * 100).toFixed(0)}%` : "—"],
    [
      "Avg net",
      n ? `${r.avgNetR >= 0 ? "+" : ""}${r.avgNetR.toFixed(2)}R` : "—",
      r.avgNetR >= 0 ? "text-bull" : "text-bear",
    ],
    [
      "Net total",
      n ? `${r.totalNetR >= 0 ? "+" : ""}${r.totalNetR.toFixed(1)}R` : "—",
      r.totalNetR >= 0 ? "text-bull" : "text-bear",
    ],
    ["Profit factor", r.profitFactor == null ? "∞" : n ? r.profitFactor.toFixed(2) : "—"],
    ["Drawdown", n ? `−${r.maxDrawdownR.toFixed(1)}R` : "—", "text-bear"],
  ];

  // Equity curve
  let eq = 0;
  const pts = [0, ...r.trades.map((t) => (eq += t.r - t.costR))];
  const lo = Math.min(0, ...pts);
  const hi = Math.max(0, ...pts);
  const span = hi - lo || 1;
  const W = 600;
  const H = 90;
  const path = pts
    .map(
      (v, i) =>
        `${i ? "L" : "M"}${((i / Math.max(1, pts.length - 1)) * W).toFixed(1)},${(H - ((v - lo) / span) * H).toFixed(1)}`,
    )
    .join(" ");
  const zeroY = H - ((0 - lo) / span) * H;

  return (
    <div className="flex flex-col gap-5" aria-busy={status === "running"}>
      <div className="border-l-2 border-primary pl-4">
        <div className={cn("serif text-2xl", verdict.c)}>{verdict.t}</div>
        <p className="mt-1 text-sm text-muted-foreground">{verdict.d}</p>
      </div>

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-border bg-border sm:grid-cols-3 lg:grid-cols-6">
        {stats.map(([k, v, c]) => (
          <div key={k} className="bg-card px-3 py-2.5">
            <dt className="eyebrow">{k}</dt>
            <dd className={cn("mt-1 font-mono text-lg tabular-nums", c)}>{v}</dd>
          </div>
        ))}
      </dl>

      <div className="border-l-2 border-border pl-4 text-sm">
        <div className="eyebrow">Last 30% of the test period</div>
        <p className="mt-1 font-mono">
          {r.recent.count} closed trades
          {r.recent.count > 0 &&
            ` · ${(r.recent.winRate * 100).toFixed(1)}% wins · ${r.recent.netR.toFixed(2)}R net`}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Grouped by signal date. This portion is included in the totals above.
        </p>
      </div>
      {n > 1 && (
        <figure>
          <svg
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="none"
            className="h-24 w-full"
            role="img"
            aria-label={`Running total of R across ${n} trades, ending at ${r.totalNetR.toFixed(1)}R`}
          >
            <line
              x1="0"
              x2={W}
              y1={zeroY}
              y2={zeroY}
              className="stroke-border"
              strokeDasharray="4 4"
            />
            <path
              d={path}
              fill="none"
              className={r.totalNetR >= 0 ? "stroke-bull" : "stroke-bear"}
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <figcaption className="mt-1 font-mono text-[10px] text-muted-foreground">
            After costs, in R (1R = the amount risked per trade)
          </figcaption>
        </figure>
      )}

      {n > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left font-mono text-xs">
            <caption className="sr-only">Most recent simulated trades</caption>
            <thead className="text-muted-foreground">
              <tr className="border-b border-border">
                <th className="py-2 font-normal">Signal (UTC)</th>
                <th className="font-normal">Side</th>
                <th className="font-normal">Entry</th>
                <th className="font-normal">Stop</th>
                <th className="font-normal">Last exit</th>
                <th className="font-normal">Exit reason</th>
                <th className="text-right font-normal">Result</th>
              </tr>
            </thead>
            <tbody>
              {r.trades
                .slice(-8)
                .reverse()
                .map((t) => (
                  <tr key={t.time} className="border-b border-border/60">
                    <td className="py-2">
                      {new Date(t.time * 1000).toISOString().slice(0, 16).replace("T", " ")}
                    </td>
                    <td className={t.direction === "LONG" ? "text-bull" : "text-bear"}>
                      {t.direction}
                    </td>
                    <td className="tabular-nums">{fmtPrice(t.entry)}</td>
                    <td className="tabular-nums">{fmtPrice(t.stop)}</td>
                    <td className="tabular-nums">{fmtPrice(t.exitPrice)}</td>
                    <td className="max-w-[180px] py-2 text-muted-foreground">{t.reason}</td>
                    <td
                      className={cn(
                        "text-right tabular-nums",
                        t.r - t.costR > 0 ? "text-bull" : "text-bear",
                      )}
                    >
                      {t.r - t.costR > 0 ? "+" : ""}
                      {(t.r - t.costR).toFixed(2)}R
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-xs leading-relaxed text-muted-foreground">
        The {tf} replay checks completed candles and uses the higher timeframe when configured. It
        models one setup at a time, next-open market entries, eight-bar limits, 50/30/20 exits, a
        tightening stop, reversal and time exits. Gaps can lose more than 1R. On ambiguous bars the
        stop comes first after accounting for the open. Intrabar limit fills get no credit for
        favorable extremes before a confirmed close. Round-trip costs of {r.costPct}% are estimates.
        Actual fills may differ. Of {r.signals} signals, {r.unfilled} were skipped or expired.
        Unresolved trades are excluded.
      </p>
    </div>
  );
}
