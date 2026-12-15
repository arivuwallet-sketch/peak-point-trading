import { useMemo, useState, useRef } from "react";
import { auction, type Strategy, type Setup } from "@/lib/auction";
import { fmtPrice } from "@/lib/analysis";
import { readMinutes, parsePrints, type Interval, type FlowBar } from "@/lib/footprint";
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
const strategies = ["auction", "opening", "rejection"] as const;
const labels = {
  auction: "Auction retest",
  opening: "Opening range · 15m",
  rejection: "Range rejection · 30m",
};

function entryReason(s: Setup) {
  if (s.probe) {
    const action = s.dir > 0 ? "Low reclaimed" : "High rejected";
    const duration = s.probe.bars === 1 ? "one bar" : "two bars";
    return (
      action +
      " at " +
      fmtPrice(s.edge) +
      " after reaching " +
      fmtPrice(s.probe.extreme) +
      " over " +
      duration +
      " with volume at "
    );
  }
  return s.model === "Opening range"
    ? "Two directional closes beyond " +
        fmtPrice(s.edge) +
        " with VWAP agreement and opening volume at "
    : "Retest of " + fmtPrice(s.node) + " with volume at ";
}

export function AuctionDesk({ symbol, candles, minutes, issue, onInterval, refresh }: Props) {
  const [file, setFile] = useState<{
    bars: FlowBar[];
    name: string;
    source: "prints" | "sample" | "minute";
    quarantined: number;
    screened: boolean;
  } | null>(null);
  const [cost, setCost] = useState(0.01);
  const [showAll, setShowAll] = useState(false);
  const [strategy, setStrategy] = useState<Strategy>("auction");
  const [compare, setCompare] = useState(false);
  const [selective, setSelective] = useState(false);
  const [protect, setProtect] = useState(false);
  const [wholeUnits, setWholeUnits] = useState(false);
  const opening = strategy === "opening";
  const rejection = strategy === "rejection";
  const range = opening || rejection;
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
    () =>
      auction(bars, { minutes, costPct: cost, tick, forming: !file, strategy, selective, protect }),
    [bars, minutes, cost, tick, file, strategy, selective, protect],
  );
  const { r, position: p, preview, closed } = book;
  const comparison = useMemo(() => {
    if (!compare) return [];
    const variants = strategies.map((id) => ({ id, original: false }));
    if (selective || protect) variants.push({ id: strategy, original: true });
    return variants.map(({ id, original }) => {
      const result =
        id === strategy && !original
          ? book
          : auction(bars, {
              minutes,
              costPct: cost,
              tick,
              forming: !file,
              strategy: id,
              selective: !original && selective,
              protect: !original && protect,
            });
      const stressed = result.closed.reduce(
        (sum, t) => sum + t.net - (t.entry * cost) / 100 / t.risk,
        0,
      );
      return {
        id,
        original,
        wins: result.wins,
        n: result.count,
        rate: result.winPct,
        net: result.net,
        dd: result.dd,
        incomplete: result.incomplete,
        stressed,
      };
    });
  }, [compare, strategy, book, bars, minutes, cost, tick, file, selective, protect]);
  const last = bars.at(-1);
  const paused = file
    ? "Historical replay"
    : (issue ?? (!book.regular ? "Outside the New York window" : null));
  const tone = book.net > 0 ? "text-bull" : book.net < 0 ? "text-bear" : "";
  const values = [
    [range ? "Opening high" : "Value area high", range ? r.opening?.high : r.balance?.high],
    ["Control price", r.balance?.poc],
    [range ? "Opening low" : "Value area low", range ? r.opening?.low : r.balance?.low],
    ["VWAP", r.vwap],
    [range ? "Range edge" : "Retest node", p?.node ?? book.pending?.node ?? r.node],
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
      const screened = !prints && (wholeUnits || !f);
      const input = prints
        ? { bars: parsePrints(data, minutes), quarantined: 0 }
        : readMinutes(data, minutes, screened);
      setQuarterTick(!!f && /^(NQ|ES)(_|\.|-)/i.test(f.name));
      setFile({
        ...input,
        screened,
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
          <label className="text-xs">
            Strategy
            <select
              value={strategy}
              onChange={(e) => setStrategy(e.target.value as Strategy)}
              className="ml-2 rounded-md border border-border bg-card p-2"
            >
              {strategies.map((id) => (
                <option key={id} value={id}>
                  {labels[id]}
                </option>
              ))}
            </select>
          </label>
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
      {file?.screened && (
        <p role="status" className="text-xs text-muted-foreground">
          Whole-unit volume checks applied · {file.quarantined} flagged minutes excluded. Missing
          intervals pause the paper simulation. Review interrupted trades below.
        </p>
      )}
      <fieldset className="panel grid gap-3 px-4 pb-4 pt-2 sm:grid-cols-2">
        <legend className="eyebrow px-1">Optional paper rules</legend>
        <label className="flex cursor-pointer items-start gap-2">
          <input
            type="checkbox"
            checked={selective}
            className="mt-1"
            onChange={(e) => setSelective(e.target.checked)}
          />
          <span className="text-sm">
            Selective entries
            <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
              Require a close in the directional outer third and at least median volume. Skip
              entries that lose the level or chase price by more than 0.10R.
            </span>
          </span>
        </label>
        <label className="flex cursor-pointer items-start gap-2">
          <input
            type="checkbox"
            checked={protect}
            className="mt-1"
            onChange={(e) => setProtect(e.target.checked)}
          />
          <span className="text-sm">
            Earlier profit stop
            <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
              After a 0.75R close with at least 25% aligned pressure, move the next bar’s stop
              toward +0.25R before costs. Gaps can still cause losses.
            </span>
          </span>
        </label>
      </fieldset>
      {(protect || selective) && (
        <p className="text-xs text-muted-foreground">
          These rules raised the share of winning trades in a ten-market study, but the average
          trade still lost money at 0.01% cost. Compare strategies to check this history.
        </p>
      )}
      {!selective &&
        !protect &&
        (rejection ? (
          <p className="rounded-md bg-secondary p-3 text-xs leading-relaxed">
            Experimental · After 10:00 ET, look for a failed break of the first 30 minutes. Price
            must close back inside within two bars. At 0.01% cost this model lost money in 9 of 12
            archived market and interval tests. The target uses VWAP at confirmation and stays
            fixed. Use Compare strategies to review losses and costs.
          </p>
        ) : opening ? (
          <p className="rounded-md bg-secondary p-3 text-xs leading-relaxed">
            Experimental · Break of the first 15 minutes with above-median opening volume, VWAP
            agreement and a second directional close. The archived 5m test at 0.01% cost earned
            2.76R on NQ and lost 0.86R on ES. Both 1m tests lost money. Results depend on the market
            and sample.
          </p>
        ) : (
          minutes === 1 && (
            <p className="rounded-md bg-secondary p-3 text-xs">
              Experimental one-minute model. It lost money on both NQ and ES at 0.01% modeled costs
              in the historical tests.
            </p>
          )
        ))}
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
              {paused ? "Historical view" : "Paper position"} · {r.day} ·{" "}
              {range ? r.sessionR.toFixed(2) + "R settled" : r.losses + "/3 losses"}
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
            {book.pending && (
              <p className="text-sm">
                {book.pending.dir > 0 ? "Long" : "Short"} · {book.pending.model} · Proposed stop{" "}
                {fmtPrice(book.pending.stop)} · Target {fmtPrice(book.pending.target)}. The next
                open must still offer 1.3R after costs.
              </p>
            )}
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
                  Entered at {at(p.time)} UTC. {entryReason(p)}
                  {p.relative.toFixed(2)}× the median and {(100 * p.pressure).toFixed(0)}%
                  directional pressure.
                  {!range && " The reference boundary was " + fmtPrice(p.edge) + "."}
                  {p.screen &&
                    " Signal volume was " +
                      p.screen.relative.toFixed(2) +
                      "× the recent median. The directional close and opening price both qualified."}
                </p>
                <p className="text-xs leading-relaxed">
                  {p.dir * (p.stop - p.entry) > 0
                    ? "Profit stop active after a confirmed 0.75R move with aligned pressure."
                    : p.stop === p.entry
                      ? "Stop tightened to entry after a strong 1R close."
                      : rejection
                        ? "Stop beyond the failed break by " +
                          (tick ? "one tick." : "2% of the range.")
                        : opening
                          ? "Stop beyond the range edge and both breakout bars by " +
                            (tick ? "one tick." : "2% of the opening range.")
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
                opening
                  ? [
                      "Open vs median",
                      r.opening?.ratio == null ? "—" : r.opening.ratio.toFixed(2) + "×",
                    ]
                  : ["Volume", r.relative.toFixed(2) + "×"],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="eyebrow">{k}</dt>
                  <dd>{r.bar ? v : "—"}</dd>
                </div>
              ))}
            </dl>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {rejection
                ? "One attempt per side before 14:30 ET. Lock after a 2R realized loss. " +
                  "Gaps and fees can exceed this limit."
                : opening
                  ? "Opening volume uses " +
                    (r.opening?.sessions ?? 0) +
                    " prior sessions (3–5 required). One attempt per side before 11:00 ET. " +
                    "Lock after a 2R realized loss. Gaps and costs can exceed this limit."
                  : "One position at a time. Stop after three net losses. No entries from 15:45 ET."}{" "}
              Replays update with loaded history. No broker orders.
            </p>
          </section>
        </aside>
      </div>
      <section className="panel space-y-3 p-5">
        <Button
          size="sm"
          variant="outline"
          aria-expanded={compare}
          disabled={!bars.length}
          onClick={() => setCompare(!compare)}
        >
          {compare ? "Hide comparison" : "Compare strategies"}
        </Button>
        {compare && (
          <>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Same loaded history and {cost}% cost per round trip. Double cost deducts another{" "}
              {cost}% from each original fill. The models have different warm-up periods. Small
              samples and interrupted positions can distort results.
              {(selective || protect) && " The original row switches both optional rules off."}
            </p>
            <div className="overflow-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead>
                  <tr>
                    {[
                      "Strategy",
                      "Wins / trades",
                      "Win rate",
                      "Net R",
                      "Drawdown R",
                      "Double cost R",
                      "Interrupted",
                    ].map((label) => (
                      <th key={label} className="py-2 font-medium">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {comparison.map((row) => (
                    <tr
                      key={row.id + String(row.original)}
                      className="border-t border-border font-mono"
                    >
                      <th scope="row" className="py-2 text-left font-sans font-medium">
                        {labels[row.id]}
                        {row.original ? " · original" : row.id === strategy ? " · selected" : ""}
                      </th>
                      <td>
                        {row.wins} / {row.n}
                      </td>
                      <td>{row.rate == null ? "—" : row.rate.toFixed(1) + "%"}</td>
                      <td>{row.n ? row.net.toFixed(2) : "—"}</td>
                      <td>{row.n ? row.dd.toFixed(2) : "—"}</td>
                      <td>{row.n ? row.stressed.toFixed(2) : "—"}</td>
                      <td>{row.incomplete}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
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
        {closed.length > 0 && (
          <dl className="grid grid-cols-2 gap-3 border-y border-border py-3 sm:grid-cols-4">
            {[
              ["Losses / flat", book.losses + " / " + book.flat],
              ["Mean per trade", book.meanR?.toFixed(3) + "R"],
              ["Profit factor", book.profitFactor?.toFixed(2) ?? "—"],
              ["Longest loss streak", book.maxLossStreak],
              ["Average win", book.meanWinR == null ? "—" : book.meanWinR.toFixed(2) + "R"],
              ["Average loss", book.meanLossR == null ? "—" : book.meanLossR.toFixed(2) + "R"],
              [
                "95% Wilson interval",
                book.winInterval
                  ? book.winInterval.low.toFixed(1) + "–" + book.winInterval.high.toFixed(1) + "%"
                  : "—",
              ],
              ["Profit stop exits", closed.filter((t) => t.reason === "Profit stop").length],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="eyebrow">{label}</dt>
                <dd className="font-mono">{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {closed.length > 0 && (book.net <= 0 || book.incomplete > 0) && (
          <p className="rounded-md bg-secondary px-3 py-2 text-xs leading-relaxed">
            {book.net <= 0 && "This replay has no positive return after costs. "}
            {book.incomplete > 0 &&
              "If every interrupted position lost, the win rate would be " +
                ((100 * book.wins) / (closed.length + book.incomplete)).toFixed(1) +
                "%."}
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          One R is the initial stop distance.{" "}
          {selective &&
            book.filteredSignals +
              " signals filtered · " +
              book.filteredOpens +
              " of the skipped opens failed the extra checks · "}
          {opening && book.quietSessions + " sessions skipped for opening volume · "}
          {book.skipped} opens skipped · {book.incomplete} positions excluded after data gaps.{" "}
          {closed.length < 30 ? "Small sample. " : ""}Modeled costs apply to every completed
          position. Historical win rates cannot predict the next trade.
          {closed.length > 0 &&
            " The interval assumes independent trades. Clustered losses can make it too narrow."}
        </p>
        {closed.length > 15 && (
          <Button size="sm" variant="outline" onClick={() => setShowAll(!showAll)}>
            {showAll ? "Show latest 15" : "Show all " + closed.length + " trades"}
          </Button>
        )}
        {closed.length > 0 && (
          <div className="overflow-auto">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead>
                <tr>
                  {[
                    "Open UTC",
                    "Setup and entry reason",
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
                  .slice(showAll ? 0 : -15)
                  .reverse()
                  .map((t) => (
                    <tr className="border-t border-border" key={t.time}>
                      <td className="py-2">{at(t.time)}</td>
                      <td>
                        <details className="max-w-56 py-2 pr-3">
                          <summary className="cursor-pointer">
                            {t.dir > 0 ? "Long" : "Short"} · {t.model}
                          </summary>
                          <p className="pt-2 leading-relaxed text-muted-foreground">
                            {at(t.signal)} UTC · {entryReason(t)}
                            {t.relative.toFixed(2)}× the median and {(100 * t.pressure).toFixed(0)}%
                            directional pressure. Target based on {t.targetBasis}.
                          </p>
                        </details>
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
          Choose the interval first. Use a single instrument with {opening ? "four" : "two"} or more
          New York sessions and a complete final bar. CSV header{" "}
          <code>time,price,size,aggressor</code>. Example{" "}
          <code>2026-04-02T13:30:01Z,24500,2,buy</code>. Use buy or sell for the initiating side.
          Alternatively use one-minute OHLCV with header{" "}
          <code>datetime,open,high,low,close,volume</code> and ISO timestamps with time zones. Files
          stay in this browser.
        </p>
        <label className="mb-3 flex items-start gap-2 text-xs leading-relaxed">
          <input
            type="checkbox"
            checked={wholeUnits}
            onChange={(e) => setWholeUnits(e.target.checked)}
          />
          Screen the next minute CSV for whole-unit volume. Exclude fractional volume, invalid
          prices, negative volume and minute ranges above 4% of the low. Leave off for fractional
          markets. Signed prints are unaffected.
        </label>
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
