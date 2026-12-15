import { describe, expect, it } from "vitest";
import { auction, openPaper, performanceStats } from "@/lib/auction";
import { openingRange } from "@/lib/opening";
import type { FlowBar } from "@/lib/footprint";

const start = Date.parse("2026-04-06T13:30:00Z") / 1000;
const opts = { minutes: 5, tick: 0.25, costPct: 0.01, strategy: "opening", forming: false } as const;
const bar = (i: number, open = 100, high = 102, low = 98, close = 100): FlowBar => ({
  time: start + 3 * 86400 + i * 300,
  open, high, low, close, volume: 1500,
});
const prior = Array.from({ length: 3 }, (_, d) =>
  Array.from({ length: 78 }, (_, i) => ({
    ...bar(i), time: start + d * 86400 + i * 300, volume: 1000,
  })),
).flat();
const first = [bar(0), bar(1), bar(2)];
const breakUp = bar(3, 101, 103.25, 100.75, 103);
const confirm = bar(4, 103, 104.25, 102.75, 104);
const ready = [...prior, ...first, breakUp, confirm];
const entry = bar(5, 104, 105, 103, 104.5);

describe("Opening range", () => {
  it("requires three full prior sessions and computes an even median without today's volume", () => {
    expect(auction(ready.slice(1), opts).pending).toBeNull();
    expect(auction(ready, opts).r.opening?.ratio).toBe(1.5);
    expect(openingRange(first, [1000, 4000, 3000, 2000]).ratio).toBe(1.8);
  });

  it("rejects a quiet session and never uses later volume to revise the range", () => {
    const quiet = first.map((x) => ({ ...x, volume: 1000 }));
    const book = auction([...prior, ...quiet, breakUp, { ...confirm, volume: 999999 }], opts);
    expect(book.quietSessions).toBe(1);
    expect(book.pending).toBeNull();
    expect(book.r.opening?.ratio).toBe(1);
    expect(book.r.opening?.high).toBe(102);
  });

  it("keeps the 15 minute boundary on a one minute chart", () => {
    const minutes = prior.concat(first).flatMap((x) =>
      Array.from({ length: 5 }, (_, i) => ({ ...x, time: x.time + i * 60, volume: x.volume / 5 })),
    );
    expect(auction(minutes.slice(0, -1), { ...opts, minutes: 1 }).r.opening).toBeNull();
    expect(auction(minutes, { ...opts, minutes: 1 }).r.opening?.ratio).toBe(1.5);
  });

  it("excludes a forming confirmation and waits for the next open", () => {
    expect(auction(ready, { ...opts, forming: true }).pending).toBeNull();
    const book = auction(ready, opts);
    expect(book.pending?.stop).toBe(100.5);
    expect(book.pending?.target).toBe(111);
    expect(book.position).toBeNull();
    const p = auction([...ready, entry], opts).position!;
    expect(p.time - p.signal).toBe(300);
    expect(p.entry).toBe(104);
  });

  it("blocks weak follow-through, opposing signed prints and excessive costs", () => {
    const before = ready.slice(0, -1);
    expect(auction([...before, bar(4, 103, 104, 100, 101)], opts).pending).toBeNull();
    const sell = { ...confirm, levels: [{ price: 104, buy: 0, sell: 1500 }], sellValue: 156000 };
    expect(auction([...before, sell], opts).pending).toBeNull();
    expect(auction(ready, { ...opts, costPct: 1 }).pending).toBeNull();
  });

  it("rejects a return inside, a wider gap than the range and a second attempt", () => {
    const setup = auction(ready, opts).pending!;
    expect(openPaper(setup, bar(5, 101), 0)).toBeNull();
    expect(openPaper(setup, bar(5, 104.75), 0)).toBeNull();
    const retry = auction([
      ...ready, bar(5, 101), bar(6, 101, 103.25, 100.75, 103),
      bar(7, 103, 104.25, 102.75, 104),
    ], opts);
    expect(retry.skipped).toBe(1);
    expect(retry.pending).toBeNull();
  });

  it("exits a failed opening break at the subsequent open", () => {
    const fail = bar(6, 104, 105, 101, 101.25);
    const trades = auction([...ready, entry, fail, bar(7, 101.5)], opts).closed;
    expect(trades[0].reason).toContain("Opening break failed");
    expect(trades[0].exit).toBe(101.5);
  });

  it("mirrors short levels, charges costs and locks after two stopped trades", () => {
    const both = [
      ...ready, bar(5, 104, 105, 99, 100),
      bar(6, 99, 99.25, 96.75, 97), bar(7, 97, 97.25, 95.75, 96),
    ];
    const short = auction(both, opts).pending!;
    expect(short.dir).toBe(-1);
    expect(short.stop).toBe(99.5);
    expect(short.target).toBe(89);
    const book = auction([...both, bar(8, 96, 100, 95, 99)], opts);
    expect(book.r.sessionR).toBeLessThan(-2);
    expect(book.paused).toBe(true);
    expect(book.maxLossStreak).toBe(2);
  });

  it("keeps provisional touches out of the settled win rate", () => {
    const hit = bar(5, 104, 112, 103, 111);
    const feed = [...ready, hit];
    const live = auction(feed, { ...opts, forming: true });
    expect(live.preview?.exit).toBe(111);
    expect(live.winPct).toBeNull();
    expect(auction(feed, opts).wins).toBe(1);
    expect(auction([...feed, bar(6)], opts).closed).toEqual(auction(feed, opts).closed);
  });

  it("uses all settled trades in the denominator and reports drawdown from the peak", () => {
    const stats = performanceStats([2, -1, -2, 0, 1].map((net) => ({ net })));
    expect(stats.winPct).toBe(40);
    expect(stats.flat).toBe(1);
    expect(stats.profitFactor).toBe(1);
    expect(stats.dd).toBe(3);
    expect(stats.maxLossStreak).toBe(2);
    expect(performanceStats([]).meanR).toBeNull();
    expect(performanceStats([{ net: 1 }]).profitFactor).toBeNull();
  });
});
