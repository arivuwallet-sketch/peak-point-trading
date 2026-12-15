import { describe, it, expect } from "vitest";
import { auction, openPaper } from "@/lib/auction";
import type { FlowBar } from "@/lib/footprint";

const start = Date.parse("2026-04-07T13:30:00Z") / 1000;
const options = {
  minutes: 5, strategy: "rejection", tick: 0.25, costPct: 0.01, forming: false,
} as const;
const bar = (i: number, open = 100, high = 105, low = 95, close = 100): FlowBar => ({
  time: start + 300 * i, open, high, low, close, volume: 1000,
});
const prior = Array.from({ length: 78 }, (_, i) => bar(i - 288));
const windowBars = Array.from({ length: 6 }, (_, i) => bar(i));
const history = prior.concat(windowBars);
const low = bar(6, 95, 96, 94.5, 95.75);
const high = bar(6, 105, 105.5, 104, 104.25);
const outside = bar(6, 96, 96.25, 94, 94.5);
const reclaim = bar(7, 94.5, 96, 94.25, 95.5);
const run = (...rest: FlowBar[]) => auction([...history, ...rest], options);

describe("Failed opening range breaks", () => {
  it("builds exactly 30 minutes and ignores a forming rejection", () => {
    expect(auction(history.slice(0, -1), options).r.opening).toBeNull();
    const live = auction([...history, low], { ...options, forming: true });
    expect(live.r.opening?.low).toBe(95);
    expect(live.pending).toBeNull();
    expect(run(low).pending?.probe?.bars).toBe(1);
    const one = history.flatMap((b) =>
      Array.from({ length: 5 }, (_, j) => ({ ...b, time: b.time + 60 * j })),
    );
    expect(auction(one.slice(0, -1), { ...options, minutes: 1 }).r.opening).toBeNull();
    expect(auction(one, { ...options, minutes: 1 }).r.opening?.high).toBe(105);
  });
  it("protects both extremes and rounds VWAP toward entry", () => {
    const long = run(low).pending!;
    const short = run(high).pending!;
    expect(long.stop).toBe(94.25);
    expect(long.target).toBe(99.25);
    expect(short.stop).toBe(105.75);
    expect(short.target).toBe(100.75);
    expect(short.dir).toBe(-1);
  });
  it("allows one outside close and uses the full probe extreme", () => {
    const book = run(outside, reclaim);
    expect(book.pending?.probe).toEqual({ extreme: 94, bars: 2 });
    expect(book.pending?.stop).toBe(93.75);
    expect(run(outside, { ...outside, time: bar(7).time },
      { ...reclaim, time: bar(8).time }).pending).toBeNull();
  });
  it("rejects touches, two-edge bars, low volume and adverse signed pressure", () => {
    expect(run({ ...low, low: 95 }).pending).toBeNull();
    expect(run({ ...low, high: 106 }).pending).toBeNull();
    expect(run({ ...low, volume: 100 }).pending).toBeNull();
    expect(run({ ...low, levels: [{ price: 95.5, buy: 100, sell: 900 }],
      buyValue: 9550, sellValue: 85950 }).pending).toBeNull();
  });
  it("rechecks gaps, reward and costs before entry", () => {
    const s = run(low).pending!;
    expect(openPaper(s, bar(7, 95), 0)).toBeNull();
    expect(openPaper(s, bar(7, 98), 0)).toBeNull();
    expect(openPaper(s, bar(7, 96), 0.25)).toBeNull();
    expect(run(low, bar(7, 94)).skipped).toBe(1);
    expect(run(low, bar(7, 94), { ...low, time: bar(8).time }).pending).toBeNull();
  });
  it("keeps the original target and exits on a failed reclaim at next open", () => {
    const fail = bar(7, 96, 96.25, 94.5, 94.75);
    const p = run(low, fail).position!;
    expect(p.time - p.signal).toBe(300);
    expect(p.target).toBe(run(low).pending?.target);
    expect(run(low, fail, bar(8, 94.75)).closed[0].reason).toContain("Reclaimed edge");
  });
  it("prioritizes a stop in an ambiguous bar and separates provisional fills", () => {
    const both = bar(7, 96, 102, 93, 99);
    const live = auction([...history, low, both], { ...options, forming: true });
    expect(live.preview?.exit).toBe(94.25);
    expect(live.closed).toHaveLength(0);
    expect(run(low, both).closed[0].net).toBeLessThan(-1);
  });
  it("blocks a missing bar and stops queuing at 14:30 ET", () => {
    expect(run(low, bar(8)).r.state).toBe("Data gap");
    const middle = Array.from({ length: 53 }, (_, i) => bar(i + 6));
    const end = run(...middle, { ...low, time: bar(59).time });
    expect(end.pending).toBeNull();
    expect(end.r.state).toBe("Entry window closed");
  });
});
