import { describe, it, expect } from "vitest";
import { auction } from "../lib/auction";
import { bodyBreak, engulfs, priorStructure } from "../lib/course";

const start = Date.parse("2026-04-01T13:30:00Z") / 1000;
const bars = (rows: number[][]) =>
  rows.map(([open, high, low, close], i) => ({
    open,
    high,
    low,
    close,
    volume: 0,
    time: start + 60 * i,
  }));
const repeat = (n: number, row: number[]): number[][] => Array.from({ length: n }, () => row);
const first = repeat(15, [90, 98, 80, 93]);
const opts = { minutes: 1, tick: 0.25, costPct: 0.01, forming: false } as const;
const body = [
  ...first,
  ...Array.from({ length: 15 }, (_, j) => [
    98,
    100 + Math.floor(j / 5),
    94 + Math.floor(j / 5),
    j % 2 ? 100 : 98,
  ]),
  [99, 105, 99, 104],
  [104, 105, 100, 101],
  [101, 106, 100, 105],
];
const flip = [
  ...first,
  ...repeat(10, [104, 112, 100, 108]),
  ...repeat(5, [106, 109, 104, 107]),
  [106, 107, 101, 105],
  [105, 109, 105, 108],
  [108, 109, 104, 106],
  [106, 111, 106, 109],
  [109, 110, 103, 108],
  [108, 114, 107, 113],
];
const mirror = (rows: number[][]) =>
  rows.map(([o, h, l, c]) => [300 - o, 300 - l, 300 - h, 300 - c]);
const run = (rows: number[][], strategy: "body" | "flip") =>
  auction(bars(rows), { ...opts, strategy });
describe("Two course replays", () => {
  it("uses only completed 15m blocks before a signal", () => {
    expect(priorStructure(bars(flip.slice(0, 30)), 15)).toBeNull();
    expect(priorStructure(bars(flip), 15)).toEqual({ high: 112, low: 100, bias: 1 });
    expect(priorStructure(bars([...flip, [110, 200, 20, 100]]), 15)).toEqual({
      high: 112,
      low: 100,
      bias: 1,
    });
  });
  it("recognizes body touches independently of repeated wick highs", () => {
    expect(bodyBreak(bars(body.slice(0, 31)), 1, 0.25)?.touches).toBeGreaterThanOrEqual(3);
    const noPivots = body
      .slice(0, 31)
      .map((r, i) => (i >= 15 && i < 30 ? [98, r[1], r[2], 99] : r));
    expect(bodyBreak(bars(noPivots), 1, 0.25)).toBeNull();
  });
  it("requires an engulfing body and a close beyond the boundary", () => {
    const [a, b, c] = bars([
      [104, 105, 100, 101],
      [101, 108, 99, 104],
      [101, 107, 100, 105],
    ]);
    expect(engulfs(a, b, 1)).toBe(false);
    expect(engulfs(a, c, 1)).toBe(true);
    expect(run(body.slice(0, -1), "body").pending).toBeNull();
    expect(run(body, "body").pending?.model).toBe("Body zone retest");
    expect(run(body, "body").position).toBeNull();
    expect(run([...body, [105, 106, 104, 105]], "body").position?.entry).toBe(105);
  });
  it("mirrors the retest and rejects a gap back inside at the open", () => {
    expect(run(mirror(body), "body").pending?.dir).toBe(-1);
    expect(run([...body, [100, 106, 98, 105]], "body").skipped).toBe(1);
  });
  it("waits for a reaction, second sweep, shift and later fill", () => {
    expect(run(flip.slice(0, 31), "flip").r.state).toBe("First sweep");
    expect(run(flip.slice(0, 34), "flip").r.state).toBe("Reaction confirmed");
    expect(run(flip.slice(0, 35), "flip").r.state).toBe("Second sweep");
    const plan = run(flip, "flip");
    expect(plan.position).toBeNull();
    expect(plan.pending?.order?.limit).toBe(109);
    expect(plan.pending?.stop).toBe(102.75);
    expect(plan.pending?.target).toBe(127.75);
    const hit = run([...flip, [113, 130, 108, 111]], "flip");
    expect(hit.count).toBe(0);
    expect(hit.position?.entry).toBe(109);
  });
  it("uses opposite wick and target for shorts", () => {
    const p = run(mirror(flip), "flip").pending;
    expect(p?.order?.limit).toBe(191);
    expect(p?.stop).toBe(197.25);
    expect(p?.target).toBe(172.25);
  });
  it("cancels on loss of the first extreme or missing bars", () => {
    expect(run([...flip.slice(0, 34), [109, 110, 100, 108]], "flip").r.state).toBe(
      "Flip cancelled",
    );
    const data = bars([...flip, [113, 114, 112, 113], [113, 114, 108, 110]]);
    data.splice(36, 1);
    const gap = auction(data, { ...opts, strategy: "flip" });
    expect(gap.r.state).toBe("Data gap");
    expect(gap.r.course?.evidence).toBeNull();
    expect(gap.position).toBeNull();
  });
  it("excludes forming shifts and respects costs, event windows and expiry", () => {
    expect(auction(bars(flip), { ...opts, strategy: "flip", forming: true }).queued).toBe(0);
    expect(auction(bars(flip), { ...opts, strategy: "flip", costPct: 1 }).zoneRejected).toBe(1);
    expect(
      auction(bars(flip), { ...opts, strategy: "flip", eventTime: start + 51 * 60 }).queued,
    ).toBe(0);
    const late = run([...flip, ...repeat(30, [113, 114, 112, 113]), [113, 114, 108, 111]], "flip");
    expect(late.position).toBeNull();
    expect(late.skipped).toBe(1);
  });
  it("does not settle a stop on a forming fill candle", () => {
    const data = bars([...flip, [113, 132, 101, 111]]);
    const live = auction(data, { ...opts, strategy: "flip", forming: true });
    expect(live.count).toBe(0);
    expect(live.preview?.exit).toBe(102.75);
    const done = auction(data, { ...opts, strategy: "flip" });
    expect(done.closed[0].reason).toBe("Protective stop");
  });
});
