import { ExitWatch } from "./ExitWatch";
import { streamedPairs } from "@/lib/quotes";
import type { Paper } from "@/hooks/use-paper";
import { fmtPrice } from "@/lib/analysis";
import { Button } from "@/components/ui/button";

export function PaperMonitor({ paper, symbol }: { paper: Paper; symbol: string }) {
  const { result, plan, pinned, issue, signal } = paper;
  if (!plan) return null;
  const closed = result?.state === "closed";
  const title = !result
    ? "History unavailable"
    : closed
      ? "Exit detected"
      : result.state === "cancelled"
        ? "Entry skipped"
        : result.state === "pending"
          ? "Waiting for entry"
          : "Position open";
  const active = result?.state === "open" || result?.state === "pending";
  const rows =
    result && active
      ? [
          [result.entry === null ? "Limit" : "Model fill", fmtPrice(result.entry ?? plan.entry)],
          ["Exit stop", fmtPrice(result.stop)],
          ["Next target", fmtPrice(result.nextTarget ?? NaN)],
        ]
      : [];
  return (
    <section aria-label="Paper trade monitor" className="panel space-y-3 border-primary/40 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="eyebrow">
          {pinned ? "Tracked" : "Preview"} · Paper {plan.direction}
        </span>
        <span className="font-mono text-[10px] text-muted-foreground">
          {signal && new Date(signal * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC
        </span>
      </div>
      <div role="status">
        <h2 className="serif text-3xl">{title}</h2>
        <p className="mt-1 text-sm">
          {result?.reason ??
            "The original signal is outside the available history. Tracking paused."}
        </p>
        {issue && <p className="mt-1 text-xs text-bear">Last available prices only. {issue}</p>}
      </div>
      {rows.length > 0 && (
        <dl className="grid grid-cols-3 gap-2 border-y border-border py-3">
          {rows.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd
                className={
                  "break-all font-mono text-sm font-medium " +
                  (label === "Exit stop" ? "text-bear" : label === "Next target" ? "text-bull" : "")
                }
              >
                {value}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {result?.state === "open" && result.nextTarget != null && streamedPairs.has(symbol) && (
        <ExitWatch
          key={[symbol, signal, plan.direction, result.stop, result.nextTarget].join(":")}
          symbol={symbol}
          side={plan.direction}
          stop={result.stop}
          target={result.nextTarget}
        />
      )}
      {result && result.entry !== null && (
        <p className="font-mono text-xs text-muted-foreground">
          {Math.round(result.remaining * 100)}% remaining · {result.bars} bars ·{" "}
          {result.provisional ? "Forming bar" : "Closed bar"}
        </p>
      )}
      {result && result.fills.length > 0 && (
        <ol className="space-y-2 text-xs">
          {result.fills.map((f, i) => (
            <li key={i} className="border-l-2 border-primary pl-2">
              <strong className="font-mono">
                {fmtPrice(f.price)} · {Math.round(f.fraction * 100)}%
              </strong>{" "}
              {f.reason}
            </li>
          ))}
        </ol>
      )}
      {(active || pinned) && (
        <Button className="w-full" variant={pinned ? "outline" : "default"} onClick={paper.toggle}>
          {pinned ? "Clear tracked setup" : "Track this setup"}
        </Button>
      )}
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        {pinned
          ? "The original levels stay fixed for this market and interval."
          : "Tracking preserves these levels across new signals."}{" "}
        Simulation starts at the bar after the signal. Refreshes while open. Forming-bar events can
        change. No broker orders.
      </p>
      {paper.warning && (
        <p role="alert" className="text-xs text-bear">
          {paper.warning}
        </p>
      )}
    </section>
  );
}
