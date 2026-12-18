import { exitPlans, type ExitPlan, profitComparison, holdingMinutes } from "@/lib/fiveR";
import { selectedRule } from "@/lib/combined";
import { flatLimit } from "@/lib/vwapStudy";
import { useMemo, useState, useRef } from "react";
import { auction, combinedReplay, type Strategy, type Setup } from "@/lib/auction";
import { fmtPrice } from "@/lib/analysis";
import { readMinutes, parsePrints, type Interval, type FlowBar } from "@/lib/footprint";
import { BookPanel, PaperBudget } from "./BookPanel";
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
const strategies = [
  "auction",
  "combined",
  "opening",
  "rejection",
  "books",
  "sweep",
  "body",
  "flip",
  "bands",
  "pullback",
] as const;
const labels = {
  auction: "Auction retest",
  combined: "Combined · Nine strategies",
  body: "Body zone · Retest",
  bands: "VWAP · Failed break",
  pullback: "VWAP · Trend pullback",
  flip: "Flip · Double sweep",
  sweep: "09:30 · Sweep and shift",
  books: "Wave · book study",
  opening: "Opening range · 15m",
  rejection: "Range rejection · 30m",
};

function entryReason(s: Setup) {
  const details = s.blend;
  return (
    (details
      ? labels[details.source] +
        " · " +
        details.checks.length +
        "/5 checks · " +
        details.checks.join(", ") +
        ". "
      : "") + sourceReason(s)
  );
}
function sourceReason(s: Setup) {
  if (s.vwapSignal) {
    const { frame, reference, trail } = s.vwapSignal;
    return (
      s.thesis +
      " " +
      reference +
      " " +
      fmtPrice(s.edge) +
      ". VWAP " +
      fmtPrice(frame.mean) +
      ", outer bands " +
      fmtPrice(frame.lower) +
      "–" +
      fmtPrice(frame.upper) +
      ", drift " +
      frame.drift?.toFixed(3) +
      " ATR. Volume " +
      s.relative.toFixed(2) +
      "× median." +
      (trail ? " Trailing enabled after a 1R close." : "")
    );
  }
  if (s.evidence?.breakout)
    return (
      s.thesis +
      " Break at " +
      at(s.evidence.breakout) +
      " UTC. Zone " +
      fmtPrice(s.evidence.low) +
      "–" +
      fmtPrice(s.evidence.high) +
      "."
    );
  if (s.order)
    return (
      s.thesis +
      (s.evidence?.firstTime
        ? " First sweep at " + at(s.evidence.firstTime) + " UTC. Second sweep through "
        : " Swept ") +
      fmtPrice(s.order.swept) +
      " at " +
      at(s.order.sweepTime) +
      " UTC. Shift through " +
      fmtPrice(s.order.shift) +
      " at " +
      at(s.order.shiftTime) +
      (s.evidence ? " UTC. Flip zone " : " UTC. Gap ") +
      fmtPrice(s.order.low) +
      "–" +
      fmtPrice(s.order.high) +
      "."
    );
  if (s.thesis) return s.thesis + " Trigger " + fmtPrice(s.edge) + ".";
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
  const sweep = strategy === "sweep";
  const [gapMode, setGapMode] = useState<"first" | "extreme">("first");
  const [reward, setReward] = useState<3 | 4 | 5>(3);
  const [aligned, setAligned] = useState(false);
  const course = strategy === "body" || strategy === "flip";
  const flip = strategy === "flip";
  const isVwap = strategy === "bands" || strategy === "pullback";
  const [trail, setTrail] = useState(false);
  const atrTrail = isVwap && trail;
  const [exitPlan, setExitPlan] = useState<ExitPlan>("standard");
  const combined = strategy === "combined";
  const study = combined || isVwap || course || sweep || strategy === "books";
  const books = strategy === "books";
  const [event, setEvent] = useState("");
  const eventTime =
    event && Number.isFinite(Date.parse(event + "Z")) ? Date.parse(event + "Z") / 1000 : undefined;
  const [fileTick, setFileTick] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const request = useRef(0);
  const bars = file?.bars ?? candles ?? empty;
  const tick =
    (!file && ["NQ=F", "ES=F"].includes(symbol)) || file?.source === "sample"
      ? 0.25
      : file
        ? fileTick
        : study && symbol === "EURUSD=X"
          ? 0.00001
          : 0;
  const exitRuns = useMemo(() => {
    if (!combined) return null;
    const run = combinedReplay(bars, {
      minutes,
      costPct: cost,
      tick,
      forming: !file,
      selective,
      protect,
      eventTime,
    });
    return (Object.keys(exitPlans) as ExitPlan[]).map((plan) => ({
      plan,
      stats: run({ ...selectedRule, plan }),
    }));
  }, [combined, bars, minutes, cost, tick, file, selective, protect, eventTime]);
  const book = useMemo(
    () =>
      exitRuns?.find((x) => x.plan === exitPlan)?.stats ??
      auction(bars, {
        minutes,
        costPct: cost,
        tick,
        forming: !file,
        strategy,
        selective,
        protect,
        eventTime,
        atrTrail,
        gapMode,
        reward,
        aligned,
      }),
    [
      exitRuns,
      exitPlan,
      bars,
      minutes,
      cost,
      tick,
      file,
      strategy,
      selective,
      protect,
      eventTime,
      atrTrail,
      gapMode,
      reward,
      aligned,
    ],
  );
  const { r, position: p, preview, closed } = book;
  const sweepStress = useMemo(
    () =>
      (isVwap || course || sweep) && cost > 0
        ? auction(bars, {
            minutes,
            costPct: 2 * cost,
            tick,
            forming: !file,
            strategy,
            selective,
            protect,
            eventTime,
            atrTrail,
            gapMode,
            reward,
            aligned,
          })
        : null,
    [
      sweep,
      course,
      isVwap,
      strategy,
      cost,
      bars,
      minutes,
      tick,
      file,
      selective,
      protect,
      eventTime,
      atrTrail,
      gapMode,
      reward,
      aligned,
    ],
  );
  const comparison = useMemo(() => {
    if (!compare) return [];
    const variants = strategies.map((id) => ({ id, original: false }));
    if (selective || protect || atrTrail || (combined && exitPlan !== "standard"))
      variants.push({ id: strategy, original: true });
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
              eventTime,
              atrTrail: !original && atrTrail,
              gapMode,
              reward,
              aligned,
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
  }, [
    combined,
    exitPlan,
    compare,
    strategy,
    book,
    bars,
    minutes,
    cost,
    tick,
    file,
    selective,
    protect,
    eventTime,
    atrTrail,
    gapMode,
    reward,
    aligned,
  ]);
  const last = bars.at(-1);
  const paused = file
    ? "Historical replay"
    : (issue ?? (!book.regular ? "Outside the New York window" : null));
  const tone = book.net > 0 ? "text-bull" : book.net < 0 ? "text-bear" : "";
  const order = p?.order ?? book.pending?.order;
  const zone = p?.evidence ?? book.pending?.evidence ?? r.course?.evidence;
  const trend = (v?: number) => (v === 1 ? "rising" : v === -1 ? "falling" : "mixed or waiting");
  const live = p ?? book.pending;
  const values = combined
    ? ([
        ["VWAP", r.vwap],
        ["Trigger", live?.edge],
        ["Limit", order?.limit],
        ["Stop", live?.stop],
        ["Target", p?.target],
      ] as const)
    : isVwap
      ? ([
          ["Upper 2σ", r.band?.upper],
          ["VWAP", r.band?.mean],
          ["Lower 2σ", r.band?.lower],
          ["ATR 14", r.band?.atr],
          ["Setup level", p?.edge ?? book.pending?.edge],
        ] as const)
      : course
        ? ([
            ["Zone low", zone?.low],
            ["Zone high", zone?.high],
            ...(flip
              ? ([
                  ["Reaction", zone?.reaction],
                  ["Shift", zone?.shift],
                  ["Limit", order?.limit],
                ] as const)
              : ([
                  ["Touches", zone?.touches],
                  [
                    "Break level",
                    p?.edge ?? book.pending?.edge ?? (zone?.dir === 1 ? zone.high : zone?.low),
                  ],
                ] as const)),
          ] as const)
        : sweep
          ? ([
              ["Swept", order?.swept ?? r.liquidity?.active?.swept],
              ["Shift", order?.shift ?? r.liquidity?.active?.shift],
              ["Gap low", order?.low],
              ["Gap high", order?.high],
              ["Limit", order?.limit],
            ] as const)
          : books
            ? ([
                ["Wave high", r.frame?.high],
                ["Wave mid", r.frame?.mid],
                ["Wave low", r.frame?.low],
                ["Prior ATR", r.frame?.atr],
                ["Trigger", p?.edge ?? book.pending?.edge ?? r.node],
              ] as const)
            : ([
                [
                  range ? "Opening high" : "Value area high",
                  range ? r.opening?.high : r.balance?.high,
                ],
                ["Control price", r.balance?.poc],
                [range ? "Opening low" : "Value area low", range ? r.opening?.low : r.balance?.low],
                ["VWAP", r.vwap],
                [range ? "Range edge" : "Retest node", p?.node ?? book.pending?.node ?? r.node],
              ] as const);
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
      setFileTick(
        f && /^(NQ|ES)(_|\.|-)/i.test(f.name)
          ? 0.25
          : f && /^EURUSD(_|\.|-)/i.test(f.name)
            ? 0.00001
            : 0,
      );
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
              Tick
              <select
                className="rounded border border-border bg-card p-2"
                value={fileTick}
                onChange={(e) => setFileTick(Number(e.target.value))}
              >
                {[0, 0.00001, 0.0001, 0.001, 0.01, 0.05, 0.25].map((t) => (
                  <option key={t} value={t}>
                    {t || "Unrounded"}
                  </option>
                ))}
              </select>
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
      {study && (
        <section className="panel space-y-4 p-5">
          <div className="eyebrow">Experimental · Paper only</div>
          {combined ? (
            <>
              <h2 className="serif text-2xl">Combined · Nine strategies</h2>
              <p className="text-sm leading-relaxed">
                One position at a time. Opposing signals cancel. Require three of five checks. Two
                consecutive failed closes trigger an exit at the next open. Stops stay active.
              </p>
              <label className="block space-y-2 text-sm">
                <span className="eyebrow block">Paper exit plan</span>
                <select
                  className="w-full rounded-md border border-border bg-background px-3 py-2"
                  value={exitPlan}
                  onChange={(e) => setExitPlan(e.target.value as ExitPlan)}
                >
                  {Object.entries(exitPlans).map(([key, name]) => (
                    <option key={key} value={key}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <p className="text-xs leading-relaxed">
                {exitPlan === "standard"
                  ? "Cap the source target at 1.5R from the fill."
                  : "Replace the source target at fill with 5× initial stop distance plus modeled costs, rounded outward to the tick. This can exceed the source objective."}{" "}
                {exitPlan === "staircase" &&
                  "Closes at +2R, +3R and +4R raise protection to +1R, +2R and +3R before costs on subsequent bars. "}
                Time limit {holdingMinutes(exitPlan)} minutes. Session rules can exit earlier.
              </p>
              {exitRuns && (
                <div className="space-y-2">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-right tabular-nums">
                      <caption className="text-left pb-2">
                        Loaded history · Closed trades after costs
                      </caption>
                      <thead>
                        <tr>
                          {["Plan", "Wins", "Win %", "Target hits", "Net R", "Drawdown R"].map(
                            (h) => (
                              <th key={h} className="first:text-left p-2">
                                {h}
                              </th>
                            ),
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {exitRuns.map(({ plan, stats }) => (
                          <tr
                            key={plan}
                            className={exitPlan === plan ? "bg-muted font-semibold" : ""}
                          >
                            <th scope="row" className="text-left p-2">
                              {exitPlans[plan]}
                            </th>
                            <td className="p-2">
                              {stats.wins}/{stats.count}
                            </td>
                            <td className="p-2">
                              {stats.winPct !== null ? stats.winPct.toFixed(1) : "—"}
                            </td>
                            <td className="p-2">
                              {
                                stats.closed.filter(
                                  (t) =>
                                    t.exit === t.target &&
                                    (t.reason === t.targetBasis || t.reason === "Target at open"),
                                ).length
                              }
                            </td>
                            <td className="p-2">{stats.net.toFixed(2)}</td>
                            <td className="p-2">{stats.dd.toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {exitRuns.some((x) => x.stats.incomplete > 0) && (
                    <p className="text-xs">
                      Interrupted trades are excluded. Data gaps can distort comparisons.
                    </p>
                  )}
                  {exitPlan !== "standard" && (
                    <p className="text-sm">
                      {(() => {
                        const c = profitComparison(exitRuns[0].stats.net, book.net);
                        return !c
                          ? "A 5× comparison needs a profitable original run."
                          : !book.count
                            ? "No completed trades for this plan."
                            : `Five times original net R is ${c.goal.toFixed(3)}R. Selected plan earned ${book.net.toFixed(3)}R. Goal ${c.reached ? "met" : "missed"} on loaded history.`;
                      })()}{" "}
                      A 5R target does not imply 5× account growth.
                    </p>
                  )}
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                Historical study · 5m, 0.01% round trip, both optional switches off. The original
                earned +0.86R overall and −0.93R on later dates. The 90-minute 5R plan without
                trailing earned +18.03R overall and −0.80R on later dates. All four plans lost on
                the later dates.
              </p>
              <div className="grid grid-cols-2 gap-3 border-y border-border py-3 sm:grid-cols-4">
                {(
                  [
                    ["Source signals", book.screen.offered],
                    ["Conflicting bars", book.screen.conflicts],
                    ["Below threshold", book.screen.weak],
                    ["Queued", book.queued],
                  ] as const
                ).map(([key, value]) => (
                  <div key={key}>
                    <div className="eyebrow">{key}</div>
                    <div className="font-mono text-lg">{value}</div>
                  </div>
                ))}
              </div>
              <p className="text-sm">
                {live?.blend
                  ? labels[live.blend.source] + " · " + live.blend.checks.join(", ")
                  : book.screen.last}
              </p>
              <p className="text-xs text-muted-foreground">
                Checks include candle close, volume, position relative to VWAP, six-bar momentum and
                another strategy pointing the same way within 15 minutes. The count is not a win
                probability.
              </p>
              <details className="text-sm">
                <summary className="cursor-pointer">Wins and net return by source</summary>
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr>
                        <th>Source</th>
                        <th>Wins / closed</th>
                        <th>Net R</th>
                      </tr>
                    </thead>
                    <tbody>
                      {strategies
                        .filter((id) => id !== "combined")
                        .map((id) => {
                          const trades = closed.filter((t) => t.blend?.source === id);
                          return (
                            <tr className="border-t border-border" key={id}>
                              <td className="py-2">{labels[id]}</td>
                              <td>
                                {trades.filter((t) => t.net > 0).length} / {trades.length}
                              </td>
                              <td>
                                {trades.length
                                  ? trades.reduce((s, t) => s + t.net, 0).toFixed(2)
                                  : "—"}
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              </details>
            </>
          ) : isVwap ? (
            <>
              <h2 className="serif text-2xl">
                {strategy === "bands" ? "VWAP failed breakout" : "VWAP trend pullback"}
              </h2>
              <p className="text-sm leading-relaxed">
                {strategy === "bands"
                  ? "In a flat session, wait for an outer band test and a failed break of a 20-bar extreme or prior value boundary. The candle must close back inside the band and reclaim the level."
                  : "In a trend, wait for a pullback to VWAP. The next candle must close beyond the pullback, in the outer third of its range, with at least the prior 20-bar median volume."}{" "}
                Entry is simulated at the next qualifying open. The 2R target is recalculated from
                that fill.
              </p>
              <div className="flex flex-wrap items-center gap-3 border-y border-border py-3 text-xs">
                <span className="font-semibold">
                  {r.band?.drift == null
                    ? "Waiting for volume and range"
                    : Math.abs(r.band.drift) <= flatLimit
                      ? "Flat VWAP"
                      : r.band.drift > 0
                        ? "Rising VWAP"
                        : "Falling VWAP"}
                </span>
                <span>
                  5-bar change · {r.band?.drift == null ? "—" : r.band.drift.toFixed(3) + " ATR"}
                </span>
                <span>Flat within ±{flatLimit} ATR</span>
                <span>
                  {r.bar?.levels ? "Trade prices" : "Candle price estimate"} · New York reset
                </span>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={trail}
                  onChange={(e) => setTrail(e.target.checked)}
                />
                Trail by 2 ATR after a 1R close
              </label>
              <p className="text-xs text-muted-foreground">
                The trail can only tighten after a completed candle. Changes start on the following
                bar. Sessions with missing prices or volume pause until the next clean open.
              </p>
              <div className="grid gap-2 text-xs sm:grid-cols-2">
                {[book, sweepStress].map(
                  (run, i) =>
                    run && (
                      <div key={i} className="rounded border border-border p-3">
                        <p className="font-semibold">
                          {Number((cost * (i + 1)).toFixed(3))}% round trip · {run.count} closed
                        </p>
                        <p className="my-1 font-mono">
                          {run.meanR == null
                            ? "No settled trades"
                            : run.net.toFixed(2) +
                              "R net · " +
                              run.meanR.toFixed(3) +
                              "R per trade"}
                        </p>
                        <p>
                          {run.queued} queued · {run.zoneRejected} rejected for cost or risk ·{" "}
                          {run.skipped} opens skipped
                        </p>
                      </div>
                    ),
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                At 0.01% cost, the one-minute failed-break replay lost money on both NQ and ES. The
                trend setup had just three closed trades across these markets.{" "}
                <a
                  className="underline underline-offset-4"
                  target="_blank"
                  rel="noopener noreferrer"
                  href={
                    strategy === "bands"
                      ? "https://www.youtube.com/watch?v=52UMotdu4Mk&t=4054"
                      : "https://www.youtube.com/watch?v=sh7xjZXeFHw&t=348"
                  }
                >
                  View the Mind Math Money lesson
                </a>
              </p>
            </>
          ) : course ? (
            <>
              <h2 className="serif text-2xl">
                {flip ? "Flip and double sweep" : "Three-touch zone retest"}
              </h2>
              <p className="text-sm leading-relaxed">
                {flip
                  ? "Brad Goh adaptation · Watch for a sweep in a 15m pullback, a failed reaction and another sweep. A closing shift arms a limit at the second sweep body. Stop beyond the wick and target 3R."
                  : "fxalexg adaptation · Two trends must agree. Wait for a break of a zone with at least three body pivots, a retest and an engulfing close. Next-open entry with a stop beyond the zone and retest. Target 2R from the signal close."}
              </p>
              <div className="flex flex-wrap gap-3 border-y border-border py-3 text-sm">
                <span>
                  {flip ? "15m" : minutes === 1 ? "5m" : "15m"} · {trend(r.course?.bias)}
                </span>
                {!flip && (
                  <span>
                    {minutes === 1 ? "15m" : "30m"} · {trend(r.course?.slow)}
                  </span>
                )}
                {zone && (
                  <span>
                    {zone.dir === 1 ? "Long" : "Short"} setup · {fmtPrice(zone.low)}–
                    {fmtPrice(zone.high)}
                  </span>
                )}
                {zone?.firstTime && <span>First sweep {at(zone.firstTime)} UTC</span>}
                {zone?.breakout && <span>Break {at(zone.breakout)} UTC</span>}
                {order && !p && <span>Expires {at(order.expires)} UTC or 15:45 ET if earlier</span>}
              </div>
              <p className="text-sm">
                {r.state} · {r.why}
              </p>
              <p className="text-xs leading-relaxed">
                Loaded sample · {book.zoneRejected} rejected for cost or risk · {book.queued} queued
                · {book.count} closed ·{" "}
                {book.count ? book.net.toFixed(2) + "R net" : "No settled result"}
                {sweepStress && (
                  <span className="block">
                    Rechecked at {Number((cost * 2).toFixed(3))}% costs · {sweepStress.count} closed
                    ·{" "}
                    {sweepStress.count ? sweepStress.net.toFixed(2) + "R net" : "No settled result"}
                  </span>
                )}
              </p>
              <p className="text-xs text-muted-foreground">
                {flip
                  ? "Only two completed trades across NQ and ES at 0.01% costs in the course study. Both lost."
                  : "The one-minute NQ and ES tests lost a combined 10.00R at 0.01% costs. The five-minute NQ result came from just four trades."}{" "}
                These are intraday approximations. Higher timeframe candles must be complete.
              </p>
              <a
                className="text-xs underline underline-offset-4"
                target="_blank"
                rel="noopener noreferrer"
                href={
                  flip
                    ? "https://www.youtube.com/watch?v=1F7rFzRSsqY&t=28111s"
                    : "https://www.youtube.com/watch?v=grw58BIzotU&t=18928s"
                }
              >
                {flip
                  ? "Watch the original scalping lesson at 7:48:31"
                  : "Watch the original zone lesson at 5:15:28"}
              </a>
            </>
          ) : sweep ? (
            <>
              <h2 className="serif text-2xl">Sweep, shift and gap retracement</h2>
              <p className="text-sm leading-relaxed">
                09:30–12:00 New York. Wait for a swing sweep and a later close through the opposite
                swing. Place a simulated limit at the near edge of a fresh three-candle gap. Risk
                extends beyond the sweep extreme. No fill after 30 minutes or from noon.
              </p>
              <div className="flex flex-wrap gap-4 text-sm">
                <label>
                  Gap on retracement{" "}
                  <select
                    className="rounded border border-border bg-card p-2"
                    value={gapMode}
                    onChange={(e) => setGapMode(e.target.value as "first" | "extreme")}
                  >
                    <option value="first">Nearest</option>
                    <option value="extreme">Deepest</option>
                  </select>
                </label>
                <label>
                  Target{" "}
                  <select
                    className="rounded border border-border bg-card p-2"
                    value={reward}
                    onChange={(e) => setReward(Number(e.target.value) as 3 | 4 | 5)}
                  >
                    {[3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n}R
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={aligned}
                    onChange={(e) => setAligned(e.target.checked)}
                  />
                  Require trend and price zone
                </label>
              </div>
              {aligned && (
                <p className="text-xs">
                  Compare the two 15-minute blocks before the sweep. Buy below their midpoint in a
                  rising market or sell above it in a falling one.
                </p>
              )}
              <div className="space-y-1 border-y border-border py-3 text-sm">
                <p>
                  Loaded history · {book.queued} limits placed · {book.skipped} cancelled ·{" "}
                  {book.count} closed ·{" "}
                  {book.count ? book.net.toFixed(2) + "R net" : "No settled result"}
                </p>
                {sweepStress && (
                  <p>
                    Replay at {Number((2 * cost).toFixed(3))}% cost · {sweepStress.queued} limits
                    placed · {sweepStress.count} closed ·{" "}
                    {sweepStress.count ? sweepStress.net.toFixed(2) + "R net" : "No settled result"}
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  This replay checks eligibility again at higher costs. The comparison table keeps
                  the same fills.
                </p>
              </div>
              {order && (
                <p className="text-sm">
                  Sweep at {at(order.sweepTime)} · Extreme {fmtPrice(order.extreme)} · Shift at{" "}
                  {at(order.shiftTime)}
                  {!p && " · 30-minute expiry " + at(order.expires)} UTC.{" "}
                  {order.midpoint != null
                    ? "Prior midpoint " +
                      fmtPrice(order.midpoint) +
                      " · " +
                      (order.bias === 1 ? "rising" : order.bias === -1 ? "falling" : "mixed") +
                      "."
                    : "Under 30 minutes of prior data."}
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                The one-minute study had 10 wins in 35 NQ trades and 5 in 24 ES trades with the
                nearest gap, 3R and 0.01% costs. At 0.02%, NQ lost 1.53R. The trend and zone filter
                produced no closed trades. Touches assume fills. A stop takes priority if the price
                path is unclear.
              </p>
            </>
          ) : (
            <>
              <h2 className="serif text-2xl">Wave pullbacks and buildup breaks</h2>
              <BookPanel frame={r.frame} />
              <p className="text-xs leading-relaxed">
                A Wave reclaim or tight range break needs momentum and room to the next swing. The
                base strategy lost money on both NQ and ES at 1m and 5m with 0.01% costs. Use the
                comparison below to check the loaded sample.
              </p>
            </>
          )}
          <label className="flex flex-wrap items-center gap-2 text-sm">
            Scheduled release (UTC)
            <input
              type="datetime-local"
              className="rounded border border-border bg-card p-2"
              value={event}
              onChange={(e) => setEvent(e.target.value)}
            />
            {event && (
              <Button size="sm" variant="outline" onClick={() => setEvent("")}>
                Clear
              </Button>
            )}
          </label>
          <p className="text-xs text-muted-foreground">
            Manual event only. This strategy skips new entries within 15 minutes either side of the
            marked time. Open trades keep their stops. The time applies to this session of the app
            across symbols and replays.
          </p>
          {!combined && !isVwap && r.bar && !r.bar.volume && (
            <p className="text-sm">
              Price only. Volume confirmation and profit-stop adjustments are unavailable. Turn off
              Selective entries to simulate without volume.
            </p>
          )}
        </section>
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
              Require a close in the directional outer third and at least median volume.{" "}
              {combined
                ? "Orders at the next open also reject moves beyond 0.10R. Resting limits wait for a later touch."
                : sweep || flip
                  ? "Entry waits for a limit touch."
                  : "Skip entries that lose the level or chase price by more than 0.10R."}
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
      {!study && (protect || selective) && (
        <p className="text-xs text-muted-foreground">
          These rules raised the share of winning trades in a ten-market study, but the average
          trade still lost money at 0.01% cost. Compare strategies to check this history.
        </p>
      )}
      {!study &&
        !selective &&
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
              {range || study ? r.sessionR.toFixed(2) + "R settled" : r.losses + "/3 losses"}
            </div>
            <h2 className="serif text-3xl">
              {preview
                ? "Exit touched"
                : p
                  ? (p.dir === 1 ? "Long" : "Short") + " · " + p.model
                  : book.paused
                    ? "Session locked"
                    : book.pending
                      ? order
                        ? "Limit waiting"
                        : "Awaiting next open"
                      : "Flat"}
            </h2>
            {book.pending && (
              <p className="text-sm">
                {book.pending.dir > 0 ? "Long" : "Short"} · {book.pending.model} · Proposed stop{" "}
                {fmtPrice(book.pending.stop)} · {combined ? "Source objective" : "Target"}{" "}
                {fmtPrice(book.pending.target)}.{" "}
                {combined &&
                  (exitPlan === "standard"
                    ? "Final target capped at 1.5R from fill. "
                    : "5R target calculated at fill after costs. ")}{" "}
                {isVwap
                  ? "Provisional target. Recheck price, cost and risk at the next open."
                  : order
                    ? "Limit " + fmtPrice(order.limit) + " on a later return."
                    : combined
                      ? "The source must still offer 1.3R after costs at entry."
                      : "The next open must still offer 1.3R after costs."}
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
                  {p.order && !file && p.time === bars.at(-1)?.time
                    ? "Provisional limit touch"
                    : "Entered"}{" "}
                  at {at(p.time)} UTC. {entryReason(p)}
                  {!p.thesis && (
                    <>
                      {p.relative.toFixed(2)}× the median and {(100 * p.pressure).toFixed(0)}%
                      directional pressure.
                    </>
                  )}
                  {!study && !range && " The reference boundary was " + fmtPrice(p.edge) + "."}
                  {p.screen &&
                    " Signal volume was " +
                      p.screen.relative.toFixed(2) +
                      "× the recent median. " +
                      (sweep || flip
                        ? "The signal close qualified."
                        : "The directional close and opening price both qualified.")}
                </p>
                <p className="text-xs leading-relaxed">
                  {p.stepStop === p.stop
                    ? "5R trailing stop active. "
                    : p.atrStop === p.stop
                      ? "ATR stop active. Last confirmed adjustment applies from the next candle."
                      : p.dir * (p.stop - p.entry) > 0
                        ? "Profit stop active after a confirmed 0.75R move with aligned pressure."
                        : p.stop === p.entry
                          ? "Stop tightened to entry after a strong 1R close."
                          : study
                            ? "Initial stop active."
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
                {!file && !paused && !preview && streamedPairs.has(symbol) && (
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
          <PaperBudget key={file?.name ?? symbol} trade={p ?? closed.at(-1)} cost={cost} />
          <section className="panel space-y-3 p-5">
            <h2 className="eyebrow">
              {file?.source === "prints"
                ? "Reported aggressor flow"
                : "Estimated pressure from candle closes"}
            </h2>
            <dl className="flex flex-wrap justify-between gap-4 font-mono text-sm">
              {[
                ["Delta", study && !r.bar?.volume ? "—" : num(r.delta)],
                ["Session CVD", study && !r.bar?.volume ? "—" : num(r.cvd)],
                opening
                  ? [
                      "Open vs median",
                      r.opening?.ratio == null ? "—" : r.opening.ratio.toFixed(2) + "×",
                    ]
                  : ["Volume", study && !r.bar?.volume ? "—" : r.relative.toFixed(2) + "×"],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="eyebrow">{k}</dt>
                  <dd>{r.bar ? v : "—"}</dd>
                </div>
              ))}
            </dl>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {sweep
                ? "One position at a time. Entries stop at noon ET or a 2R realized loss. Gaps can exceed this limit."
                : combined || books || course || isVwap
                  ? "One position at a time. Lock at a 2R realized loss. No entries from 15:45 ET. Gaps can exceed the loss limit."
                  : rejection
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
              {(selective || protect || atrTrail || (combined && exitPlan !== "standard")) &&
                " The original row switches off optional entry and stop rules."}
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
              ...(isVwap
                ? [
                    [
                      "ATR stop exits",
                      closed.filter((t) => t.reason === "ATR trailing stop").length,
                    ],
                  ]
                : []),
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
          {book.skipped} {sweep || flip || combined ? "orders" : "opens"} skipped ·{" "}
          {book.incomplete} positions excluded after data gaps.{" "}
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
                            {!t.thesis && (
                              <>
                                {t.relative.toFixed(2)}× the median and{" "}
                                {(100 * t.pressure).toFixed(0)}% directional pressure.
                              </>
                            )}{" "}
                            Target based on {t.targetBasis}.{" "}
                            {(t.vwapSignal || t.blend) && "Final stop " + fmtPrice(t.stop) + "."}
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
