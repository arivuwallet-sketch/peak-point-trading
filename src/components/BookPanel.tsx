import { useMemo, useState } from "react";
import { fmtPrice } from "@/lib/analysis";
import { bookFrames, paperSize, type BookFrame } from "@/lib/bookStudy";
import type { Position, Closed } from "@/lib/auction";
import type { Candle } from "@/lib/market.functions";

export function PaperBudget({
  trade,
  cost,
}: {
  trade: Position | Closed | undefined;
  cost: number;
}) {
  const [cash, setCash] = useState("");
  const [value, setValue] = useState("");
  const size =
    trade && paperSize(trade.entry, trade.initialStop, cost, Number(cash), Number(value));
  return (
    <details className="panel space-y-3 p-5 text-sm">
      <summary className="cursor-pointer font-medium">Paper risk budget</summary>
      <p>
        {trade
          ? ("end" in trade ? "Last closed trade" : "Current paper trade") +
            " · Entry " +
            fmtPrice(trade.entry) +
            " · Initial stop " +
            fmtPrice(trade.initialStop)
          : "Waiting for a paper fill."}
      </p>
      <label className="block">
        Cash risk limit
        <input
          type="number"
          min="0"
          step="any"
          value={cash}
          onChange={(e) => setCash(e.target.value)}
          className="mt-1 block w-full rounded border border-border bg-card p-2"
        />
      </label>
      <label className="block">
        Cash per 1.0 price move for one size increment
        <input
          type="number"
          min="0"
          step="any"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="mt-1 block w-full rounded border border-border bg-card p-2"
        />
      </label>
      {size && (
        <p role="status" className="font-mono">
          {size.count.toLocaleString("en-US")} increments · {size.atRisk.toFixed(2)} modeled cash
          risk
        </p>
      )}
      <p className="text-xs leading-relaxed text-muted-foreground">
        Use the same account currency for both fields. An increment can be a contract, share or
        minimum lot. Uses the initial stop and {cost}% costs. Gaps and slippage can increase losses.
        Margin limits are excluded. This calculation does not change the replay.
      </p>
    </details>
  );
}

const trend = (f: BookFrame) =>
  f.direction > 0 ? "Rising" : f.direction < 0 ? "Falling" : "Mixed or flat";

export function BookPanel({
  frame,
  higher,
  label,
}: {
  frame?: BookFrame | null | undefined;
  higher?: BookFrame | null | undefined;
  label?: string | undefined;
}) {
  if (!frame)
    return (
      <p className="text-xs text-muted-foreground">
        Waiting for 40 completed bars and measurable volatility.
      </p>
    );
  const rows = [
    ["34 EMA Wave", trend(frame), frame.slope.toFixed(2) + " ATR over five bars"],
    ["20-bar bands", frame.zone, frame.z.toFixed(2) + " standard deviations"],
    ["ADX · 14", frame.strength.toFixed(1), frame.rising ? "Rising" : "Flat or falling"],
    [
      "MACD histogram",
      frame.histogram === 0 ? "Neutral" : frame.histogram > 0 ? "Positive" : "Negative",
      "Breakout check",
    ],
  ];
  return (
    <>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {rows.map(([k, v, detail]) => (
          <div key={k}>
            <dt className="eyebrow">{k}</dt>
            <dd className="mt-1 font-medium">
              {v}
              <span className="block text-xs text-muted-foreground">{detail}</span>
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-xs leading-relaxed text-muted-foreground">
        Wave {fmtPrice(frame.low)} to {fmtPrice(frame.high)} · Mean {fmtPrice(frame.mean)} · Inner
        bands {fmtPrice(frame.mean - frame.inner)} to {fmtPrice(frame.mean + frame.inner)} · Outer
        bands {fmtPrice(frame.mean - 2 * frame.inner)} to {fmtPrice(frame.mean + 2 * frame.inner)}
      </p>
      {label && (
        <p className="text-sm">
          {label} Wave ·{" "}
          {higher
            ? trend(higher) +
              " · " +
              (!frame.direction || !higher.direction
                ? "No shared trend"
                : higher.direction === frame.direction
                  ? "Directions agree"
                  : "Directions conflict")
            : "Unavailable"}
        </p>
      )}
    </>
  );
}

// Only compare bars known to be closed by the selected chart's cutoff.
export function BookContext({
  bars,
  higher,
  label,
  issue,
}: {
  bars: Candle[];
  higher?: Candle[] | undefined;
  label?: string | undefined;
  issue: string | null;
}) {
  const [frame, other] = useMemo(() => {
    const cutoff = bars.at(-1)?.time;
    const closedHigher =
      cutoff == null ? [] : (higher?.filter((b) => b.time <= cutoff).slice(0, -1) ?? []);
    return [bookFrames(bars.slice(0, -1)).at(-1), bookFrames(closedHigher).at(-1)];
  }, [bars, higher]);
  return (
    <section className="panel mb-4 space-y-3 p-5">
      <div className="eyebrow">Book study · {issue ? "Historical context" : "Closed bars"}</div>
      <h2 className="serif text-2xl">Trend and momentum</h2>
      <BookPanel frame={frame} higher={other} label={label} />
      <p className="text-xs text-muted-foreground">
        This reading uses the loaded chart history. The separate Wave strategy in Auction scalper
        restarts at the New York open.
      </p>
    </section>
  );
}
