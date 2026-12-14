import { ticker, quoteTouch } from "@/lib/quotes";
import { describe, it, expect } from "vitest";
import type { Candle } from "@/lib/market.functions";
import { analyze, type TradePlan } from "@/lib/analysis";
import { backtest, summarise, type BtTrade } from "@/lib/backtest";
import { execute } from "@/lib/execution";
import { closedHigher, feedIssue, readAt } from "@/lib/reading";
import { confirmation, objectives, weighEvidence } from "@/lib/setup";

function bar(time: number, open = 100, high = 101, low = 99, close = 100): Candle {
  return { time, open, high, low, close, volume: 1000 };
}
const seed = Array.from({ length: 150 }, (_, i) => bar(i));
function plan(fields: Partial<TradePlan> = {}): TradePlan {
  return {
    ...analyze(seed, null).plan,
    status: "ACTIVE SETUP",
    direction: "LONG",
    entryType: "Market",
    entry: 100,
    stop: 95,
    tp1: 108,
    tp2: 113,
    tp3: 120,
    costPct: 0.05,
    ...fields,
  };
}
const short = plan({ direction: "SHORT", stop: 105, tp1: 92, tp2: 87, tp3: 80 });

describe("closed signals", () => {
  it("does not let a forming price, volume or higher bar change the signal", () => {
    const current = [...seed, bar(150)];
    const future = [...seed, { ...bar(150, 100, 300, 1, 230), volume: 1e9 }];
    expect(readAt(current, 149, current)).toEqual(readAt(future, 149, future));
    expect(closedHigher(current, 149).at(-1)?.time).toBe(148);
    expect(closedHigher(current, 149.9).at(-1)?.time).toBe(148);
    expect(closedHigher(current, 150).at(-1)?.time).toBe(149);
    expect(readAt(current, 149, [])!.plan.status).toBe("NO TRADE");
    expect(readAt(current, 150)).toBeNull();
  });
  it("does not mislabel delayed prices or future timestamps as current", () => {
    expect(feedIssue(bar(1000), 1010, "1m", 1030)).toBeNull();
    expect(feedIssue(bar(1000), 500, "1m", 1030)).not.toBeNull();
    expect(feedIssue(bar(1000), null, "1d", 1030)).not.toBeNull();
    expect(feedIssue(bar(2000), 2000, "1m", 1000)).not.toBeNull();
  });
  it("does not mistake a stack of averages for independent votes", () => {
    const factors = Array.from({ length: 20 }, () => ({
      group: "Trend",
      bias: "bull" as const,
      weight: 2,
      label: "EMA",
      detail: "",
    }));
    expect(weighEvidence(factors).breadth).toBe(1);
    // Retain the historical raw score, gate breadth separately.
    expect(weighEvidence(factors).score).toBe(40);
  });
  it("rejects a weak-volume breakout and handles missing volume without fabricating confirmation", () => {
    const bars = [...seed, { ...bar(150, 100, 103, 99, 102), volume: 100 }];
    expect(confirmation(bars, 1, 2, 100, true, false, String).checks.join(" ")).toContain("volume");
    const noVolume = bars.map((b) => ({ ...b, volume: 0 }));
    expect(confirmation(noVolume, 1, 2, 100, true, false, String).detail).toContain("unavailable");
    expect(analyze(noVolume, null).profile).toBeNull();
  });
  it("keeps the closest obstacle, correctly labels a nearer pool and orders distant targets", () => {
    const near = objectives(
      100,
      95,
      1,
      [{ price: 103, touches: 2, kind: "resistance" }],
      102,
      130,
      String,
    );
    expect(near.tp1).toBe(107.5);
    expect(near.warning).toContain("102");
    expect(near.tpReason[0]).toContain("equal highs");
    const far = objectives(
      100,
      105,
      -1,
      [{ price: 70, touches: 1, kind: "support" }],
      undefined,
      160,
      String,
    );
    expect(far.tp2).toBeLessThan(far.tp1);
    expect(far.tp3).toBeLessThan(far.tp2);
  });
  it("blocks a flat tape and never activates an invalid or reversed price ladder", () => {
    expect(analyze(seed, null).plan.status).not.toBe("ACTIVE SETUP");
    for (const dir of [1, -1]) {
      const data = seed.map((b, i) =>
        bar(
          i,
          100 + i * 0.2 * dir,
          102 + i * 0.2 * dir,
          98 + i * 0.2 * dir,
          100 + (i + 1) * 0.2 * dir,
        ),
      );
      const p = analyze(data, dir === 1 ? "bear" : "bull").plan;
      expect(p.status).toBe("NO TRADE");
      expect(p.blockers.join(" ")).toContain("higher-timeframe");
      expect(p.rr[1]).toBeGreaterThan(p.rr[0]);
      expect(p.rr[2]).toBeGreaterThan(p.rr[1]);
    }
  });
});

describe("shared paper execution", () => {
  it("skips opens that cross the original stop or erase net reward", () => {
    expect(execute(plan(), seed, [bar(150, 94, 95, 93, 94)]).state).toBe("cancelled");
    expect(execute(plan(), seed, [bar(150, 104, 105, 102, 103)]).state).toBe("cancelled");
    expect(execute(short, seed, [bar(150, 107, 108, 106, 107)]).state).toBe("cancelled");
  });
  it("uses the stop first on ambiguous bars and charges gaps through it", () => {
    expect(execute(plan(), seed, [bar(150, 100, 125, 94, 103)]).r).toBe(-1);
    expect(execute(short, seed, [bar(150, 100, 106, 79, 94)]).r).toBe(-1);
    expect(execute(plan(), seed, [bar(150), bar(151, 90, 93, 89, 92)]).r).toBe(-2);
    expect(execute(short, seed, [bar(150), bar(151, 110, 113, 109, 112)]).r).toBe(-2);
  });
  it("recognizes targets at the open before a later stop touch", () => {
    const x = execute(plan(), seed, [bar(150), bar(151, 110, 112, 94, 96)]);
    expect(x.fills.map((f) => f.price)).toEqual([108, 95]);
    expect(x.r).toBeCloseTo(0.3);
  });
  it("does not award the pre-fill high on an intrabar limit or expire it prematurely", () => {
    const p = plan({ entryType: "Limit (pullback)" });
    const x = execute(p, seed, [bar(150, 105, 110, 99, 101)]);
    expect(x.fills).toHaveLength(0);
    const bars = Array.from({ length: 8 }, (_, i) => bar(150 + i, 105, 106, 104, 105));
    expect(execute(p, seed, bars, { forming: true }).state).toBe("pending");
    expect(execute(p, seed, bars).state).toBe("cancelled");
  });
  it("splits 50/30/20 for both directions and closes the runner", () => {
    const x = execute(plan(), seed, [bar(150, 100, 121, 98, 120)]);
    const y = execute(short, seed, [bar(150, 100, 102, 79, 80)]);
    for (const t of [x, y]) {
      expect(t.fills.map((f) => f.fraction)).toEqual([0.5, 0.3, 0.2]);
      expect(t.remaining).toBe(0);
      expect(t.r).toBeCloseTo(2.38);
      expect(t.outcome).toBe("target");
    }
  });
  it("never loosens protection or ratchets on an unfinished bar", () => {
    for (const [p, dir] of [
      [plan(), 1],
      [short, -1],
    ] as const) {
      const one = dir > 0 ? bar(150, 100, 109, 99, 108) : bar(150, 100, 101, 91, 92);
      const two = dir > 0 ? bar(151, 108, 109, 107, 108) : bar(151, 92, 93, 91, 92);
      const preliminary = execute(p, seed, [one], { forming: true });
      expect(preliminary.stop).toBe(p.stop);
      expect(preliminary.remaining).toBe(0.5);
      const first = execute(p, seed, [one]);
      expect(dir * (first.stop - 100)).toBeGreaterThanOrEqual(0);
      expect(dir * (execute(p, seed, [one, two]).stop - first.stop)).toBeGreaterThanOrEqual(0);
    }
  });
  it("honors the ten-bar time exit only at the following open", () => {
    const bars = Array.from({ length: 10 }, (_, i) => bar(150 + i));
    expect(execute(plan(), seed, bars).state).toBe("open");
    const x = execute(plan(), seed, [...bars, bar(160, 103, 105, 102, 103)]);
    expect(x.outcome).toBe("time");
    expect(x.r).toBeCloseTo(0.6);
  });
  it("counts net outcomes consistently in win rate, profit factor and drawdown", () => {
    const trades = [
      { time: 1, r: 0.1, costR: 0.2 },
      { time: 2, r: 0.6, costR: 0.1 },
    ] as BtTrade[];
    const r = summarise(trades, 2, 0, 10, 0.05, 2);
    expect(r.winRate).toBe(0.5);
    expect(r.totalNetR).toBeCloseTo(0.4);
    expect(r.profitFactor).toBeCloseTo(5);
    expect(r.maxDrawdownR).toBeCloseTo(0.1);
    expect(r.recent.count).toBe(1);
  });
  it("ignores the provisional final candle in every replay statistic", () => {
    expect(backtest([...seed, bar(150)])).toEqual(backtest([...seed, bar(150, 100, 400, 4, 330)]));
  });
});

describe("streamed exit thresholds", () => {
  const now = Date.parse("2026-01-02T13:00:00Z");
  const message = {
    product_id: "BTC-USD",
    type: "ticker",
    best_bid: "99",
    best_ask: "101",
    time: new Date(now).toISOString(),
    sequence: 42,
  };
  const raw = JSON.stringify(message);
  const q = ticker(raw, "BTC-USD", null, now)!;
  it("ignores crossed books, mixed markets, stale prices, duplicates and malformed messages", () => {
    expect(ticker(JSON.stringify({ ...message, best_ask: "97" }), "BTC-USD", null, now)).toBeNull();
    expect(ticker(raw, "ETH-USD", null, now)).toBeNull();
    expect(ticker(raw, "BTC-USD", null, now + 16000)).toBeNull();
    expect(ticker(raw, "BTC-USD", q, now)).toBeNull();
    expect(ticker("{", "BTC-USD", null, now)).toBeNull();
  });
  it("compares the bid for longs and ask for shorts", () => {
    expect(quoteTouch(q, "LONG", 99, 110)).toBe("Stop");
    expect(quoteTouch(q, "SHORT", 101, 90)).toBe("Stop");
    expect(quoteTouch(q, "LONG", 95, 100)).toBeNull();
    expect(quoteTouch(q, "SHORT", 105, 100)).toBeNull();
    expect(quoteTouch(q, "LONG", 90, 99)).toBe("Take profit");
    expect(quoteTouch(q, "SHORT", 110, 101)).toBe("Take profit");
  });
});
