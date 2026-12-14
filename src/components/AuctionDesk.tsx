import { useMemo, useState, useRef } from "react";
import { auction } from "@/lib/auction";
import { fmtPrice } from "@/lib/analysis";
import { minuteBars, parsePrints, type Interval, type FlowBar } from "@/lib/footprint";
import { AuctionChart } from "./AuctionChart";
import { Button } from "./ui/button";
import { ExitWatch } from "./ExitWatch";
import { streamedPairs } from "@/lib/quotes";

type Props = {
  symbol: string;
  candles: FlowBar[] | undefined;
  minutes: Interval;
  issue: string | null;
  onInterval: (m: Interval) => void;
  refresh: () => void;
};
const empty: FlowBar[] = [];
const at = (t: number) => new Date(t * 1000).toISOString().slice(5, 16).replace("T", " ");
const num = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

export function AuctionDesk({ symbol, candles, minutes, issue, onInterval, refresh }: Props) {
  const [file, setFile] = useState<{
    bars: FlowBar[];
    name: string;
    source: "prints" | "sample" | "minute";
  } | null>(null);
  const [cost, setCost] = useState(0.01);
  const [quarterTick, setQuarterTick] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const request = useRef(0);
  const bars = file?.bars ?? candles ?? empty;
  const tick =
    (!file && ["NQ=F", "ES=F"].includes(symbol)) ||
    file?.source === "sample" ||
    (!!file && quarterTick)
      ? 0.25
      : 0;
  const book = useMemo(
    () => auction(bars, { minutes, costPct: cost, tick, forming: !file }),
    [bars, minutes, cost, tick, file],
  );
  const { r, position: p, preview, closed } = book;
  const last = bars.at(-1);
  const paused = file
    ? "Historical replay"
    : (issue ?? (!book.regular ? "Outside the New York window" : null));
  const tone = book.net > 0 ? "text-bull" : book.net < 0 ? "text-bear" : "";
  const values = [
    ["Value area high", r.balance?.high],
    ["Control price", r.balance?.poc],
    ["Value area low", r.balance?.low],
    ["VWAP", r.vwap],
    ["Retest node", p?.node ?? r.node],
  ] as const;
  const levels = [...(r.bar?.levels ?? [])].sort((x, y) => y.price - x.price);
  async function upload(f?: File) {
    const id = ++request.current;
    setError("");
    setLoading(true);
    try {
      if (f && f.size > 32 * 1024 * 1024) throw Error("Use a file smaller than 32 MB.");
      const data = f
        ? await f.text()
        : await fetch(
            "https://raw.githubusercontent.com/getdata-finance/nq-1m-ohlcv-stocks-historical-data/41366a5861230b7b923e0985f28e093325946dc8/NQ_1m.csv",
            { signal: AbortSignal.timeout(20000) },
          ).then((res) => {
            if (!res.ok) throw Error("Sample unavailable. Load a local trade file instead.");
            return res.text();
          });
      if (id !== request.current) return;
      const prints = data.trimStart().startsWith("time,price,size,aggressor");
      setQuarterTick(!!f && /^(NQ|ES)(_|\.|-)/i.test(f.name));
      setFile({
        bars: prints ? parsePrints(data, minutes) : minuteBars(data, minutes),
        name: f?.name ?? "NQ · GetData sample",
        source: !f ? "sample" : prints ? "prints" : "minute",
      });
    } catch (e) {
      if (id === request.current)
        setError(e instanceof Error ? e.message : "Could not read prices.");
    } finally {
      if (id === request.current) setLoading(false);
    }
  }
  return (
    <main className="mx-auto max-w-[1680px] space-y-4 px-5 py-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="eyebrow">New York · 09:30–16:00 ET · Paper replay</div>
          <h1 className="serif break-all text-3xl sm:text-4xl">
            {file?.name ?? symbol}{" "}
            {last && <span className="ml-2 font-mono text-xl">{fmtPrice(last.close)}</span>}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {([1, 5] as const).map((m) => (
            <Button
              key={m}
              size="sm"
              disabled={!!file}
              aria-pressed={m === minutes}
              variant={m === minutes ? "default" : "outline"}
              onClick={() => onInterval(m)}
            >
              {m}m
            </Button>
          ))}
          <label className="text-xs">
            Round-trip cost
            <select
              value={cost}
              onChange={(e) => setCost(Number(e.target.value))}
              className="ml-2 rounded-md border border-border bg-card p-2 font-mono"
            >
              {[0, 0.005, 0.01, 0.02, 0.05, 0.1, 0.25].map((c) => (
                <option key={c} value={c}>
                  {c}%
                </option>
              ))}
            </select>
          </label>
          {file && file.source !== "sample" && (
            <label className="text-xs flex items-center gap-2">
              <input
                type="checkbox"
                checked={quarterTick}
                onChange={(e) => setQuarterTick(e.target.checked)}
              />
              0.25 tick
            </label>
          )}
          {!file && (
            <Button size="sm" disabled={loading} onClick={() => void upload()}>
              {loading ? "Loading…" : "Replay NQ sample"}
            </Button>
          )}
          {file ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                request.current++;
                setLoading(false);
                setFile(null);
                setError("");
              }}
            >
              Return to chart feed
            </Button>
          ) : (
            <Button size="sm" variant="outline" onClick={refresh}>
              Refresh
            </Button>
          )}
        </div>
      </div>
      <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {file
            ? file.source === "prints"
              ? "Signed prints · local replay · final bar assumed complete"
              : "Historical OHLCV · estimated pressure · final bar assumed complete"
            : "Yahoo · estimated volume profile and delta · refreshed every 10s"}
        </span>
        <span>
          {last ? "Bar " + at(last.time) + " UTC · " : ""}
          {paused ?? "Automatic paper simulation"}
        </span>
      </div>
      {minutes === 1 && (
        <p className="rounded-md bg-secondary p-3 text-xs">
          Experimental one-minute model. It lost money on both NQ and ES at 0.01% modeled costs in
          the historical tests.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-bear">
          {error}
        </p>
      )}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <section className="panel min-w-0 overflow-hidden p-3">
          {bars.length ? (
            <AuctionChart bars={bars} book={book} key={file?.name ?? "feed"} />
          ) : (
            <div className="grid min-h-60 place-items-center text-sm">
              Waiting for market data. Try Refresh or load a trade file.
            </div>
          )}
          <dl className="grid grid-cols-2 gap-3 border-t border-border px-2 pt-3 sm:grid-cols-5">
            {values.map(([label, x]) => (
              <div key={label}>
                <dt className="eyebrow">{label}</dt>
                <dd className="font-mono text-sm">{x == null ? "—" : fmtPrice(x)}</dd>
              </div>
            ))}
          </dl>
        </section>
        <aside className="flex min-w-0 flex-col gap-4">
          <section className="panel space-y-3 p-5" role="status">
            <div className="eyebrow">
              {paused ? "Historical view" : "Paper position"} · {r.day} · {r.losses}/3 losses
            </div>
            <h2 className="serif text-3xl">
              {preview
                ? "Exit touched"
                : p
                  ? (p.dir === 1 ? "Long" : "Short") + " · " + p.model
                  : book.paused
                    ? "Session locked"
                    : book.pending
                      ? "Awaiting next open"
                      : "Flat"}
            </h2>
            {p && (
              <>
                <dl className="grid grid-cols-3 gap-2 border-y border-border py-3 text-xs">
                  {[
                    ["Entry", p.entry, "text-primary"],
                    ["Exit stop", p.stop, "text-bear"],
                    ["Take profit", p.target, "text-bull"],
                  ].map(([k, x, c]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd className={"break-all font-mono text-sm " + c}>{fmtPrice(Number(x))}</dd>
                    </div>
                  ))}
                </dl>
                <p className="text-xs leading-relaxed">
                  Entered at {at(p.time)} UTC after a retest of {fmtPrice(p.node)} with{" "}
                  {(100 * p.pressure).toFixed(0)}% directional pressure and {p.relative.toFixed(2)}×
                  relative volume. The reference boundary was {fmtPrice(p.edge)}.
                </p>
                <p className="text-xs leading-relaxed">
                  {p.stop === p.entry
                    ? "Stop tightened to entry after a strong 1R close."
                    : "Stop beyond the retest extreme with " +
                      (tick ? "two ticks" : "0.12 ATR") +
                      " of buffer."}{" "}
                  Full exit at {p.targetBasis}.
                </p>
                {preview && (
                  <p className="font-semibold text-sm text-primary">
                    {preview.reason} at {fmtPrice(preview.exit)}. Provisional until the bar closes.
                  </p>
                )}
                {!paused && !preview && streamedPairs.has(symbol) && (
                  <ExitWatch
                    key={[p.time, p.stop].join("-")}
                    symbol={symbol}
                    side={p.dir === 1 ? "LONG" : "SHORT"}
                    stop={p.stop}
                    target={p.target}
                  />
                )}
              </>
            )}
            {r.bar && (
              <p className="font-mono text-xs text-muted-foreground">
                {at(r.bar.time)} UTC · {r.state}
              </p>
            )}
            <p className="text-sm leading-relaxed">{r.why}</p>
          </section>
          <section className="panel space-y-3 p-5">
            <h2 className="eyebrow">
              {file?.source === "prints"
                ? "Reported aggressor flow"
                : "Estimated pressure from candle closes"}
            </h2>
            <dl className="flex flex-wrap justify-between gap-4 font-mono text-sm">
              {[
                ["Delta", num(r.delta)],
                ["Session CVD", num(r.cvd)],
                ["Volume", r.relative.toFixed(2) + "×"],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="eyebrow">{k}</dt>
                  <dd>{r.bar ? v : "—"}</dd>
                </div>
              ))}
            </dl>
            <p className="text-xs leading-relaxed text-muted-foreground">
              One position at a time. Stop after three net losses. No entries after 15:45 ET.
              Replays update with loaded history. No broker orders.
            </p>
          </section>
        </aside>
      </div>
      <section className="panel space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="serif text-2xl">Closed paper trades</h2>
          <span className={"font-mono text-sm " + tone}>
            {closed.length
              ? book.wins +
                " / " +
                closed.length +
                " wins · " +
                ((book.wins / closed.length) * 100).toFixed(1) +
                "% · " +
                book.net.toFixed(2) +
                "R net · " +
                book.dd.toFixed(2) +
                "R drawdown"
              : "No completed trades"}
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          One R is the initial stop distance. {book.skipped} opens skipped · {book.incomplete}{" "}
          positions excluded after data gaps. {closed.length < 30 ? "Small sample. " : ""}Modeled
          costs apply to every completed position.
        </p>
        {closed.length > 0 && (
          <div className="overflow-auto">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead>
                <tr>
                  {[
                    "Open UTC",
                    "Setup",
                    "Entry",
                    "Initial stop",
                    "Target",
                    "Exit UTC",
                    "Exit",
                    "Reason",
                    "Net R",
                  ].map((x) => (
                    <th className="py-2 font-medium" key={x}>
                      {x}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {closed
                  .slice(-15)
                  .reverse()
                  .map((t) => (
                    <tr className="border-t border-border" key={t.time}>
                      <td className="py-2">{at(t.time)}</td>
                      <td>
                        {t.dir > 0 ? "Long" : "Short"} · {t.model}
                      </td>
                      {[t.entry, t.initialStop, t.target].map((x, i) => (
                        <td key={i} className="font-mono">
                          {fmtPrice(x)}
                        </td>
                      ))}
                      <td>{at(t.end)}</td>
                      <td className="font-mono">{fmtPrice(t.exit)}</td>
                      <td>{t.reason}</td>
                      <td className={t.net > 0 ? "text-bull" : "text-bear"}>{t.net.toFixed(2)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <details open={file?.source === "prints"} className="panel p-5">
        <summary className="cursor-pointer font-semibold">
          Replay a CSV · volume at each price
        </summary>
        <p className="my-3 text-sm">
          Choose the interval first. Use a single instrument with two or more New York sessions and
          a complete final bar. CSV header <code>time,price,size,aggressor</code>. Example{" "}
          <code>2026-04-02T13:30:01Z,24500,2,buy</code>. Use buy or sell for the initiating side.
          Alternatively use one-minute OHLCV with header{" "}
          <code>datetime,open,high,low,close,volume</code> and ISO timestamps with time zones. Files
          stay in this browser.
        </p>
        <input
          type="file"
          aria-label="Trade prints CSV"
          accept=".csv,text/csv"
          className="max-w-full text-xs"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void upload(f);
            e.target.value = "";
          }}
        />

        {levels.length > 0 && (
          <div className="mt-3 max-h-64 overflow-auto">
            <table className="w-full text-right font-mono text-xs">
              <caption>Last completed bar · aggressor volume at each price</caption>
              <thead>
                <tr>
                  <th>Price</th>
                  <th>Sell</th>
                  <th>Buy</th>
                  <th>Delta</th>
                </tr>
              </thead>
              <tbody>
                {levels.map((l) => (
                  <tr key={l.price}>
                    <td>{fmtPrice(l.price)}</td>
                    <td className="text-bear">{num(l.sell)}</td>
                    <td className="text-bull">{num(l.buy)}</td>
                    <td>{num(l.buy - l.sell)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </details>
    </main>
  );
}
