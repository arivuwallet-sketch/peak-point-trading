import { describe, expect, it } from "vitest";
import { auction } from "../lib/auction";
import { contextBefore } from "../lib/sweep";
const options = {
  strategy: "sweep",
  minutes: 1,
  costPct: 0.01,
  tick: 0.25,
  forming: false,
} as const;
const start = Date.parse("2026-04-01T13:30:00Z") / 1000;
const pattern = [
  [100, 102, 99, 100],
  [100, 103, 98, 102],
  [102, 105, 99, 103],
  [103, 103, 97, 99],
  [99, 102, 96, 100],
  [100, 101, 94, 98],
  [98, 102, 96, 100],
  [100, 103, 97, 99],
  [99, 100, 93, 99],
  [99, 104, 98, 103],
  [103, 107, 102, 106],
];
function bars(rows = pattern) {
  return rows.map(([open, high, low, close], i) => ({
    time: start + i * 60,
    open,
    high,
    low,
    close,
    volume: 0,
  }));
}
const replay = (...extra: number[][]) => auction(bars([...pattern, ...extra]), options);
const hold = [106, 107, 105, 106];
const touch = [106, 108, 101, 103];
describe("Opening sweep and gap", () => {
  it("confirms pivots after two right bars and never enters on the signal", () => {
    expect(auction(bars().slice(0, 4), options).r.liquidity?.high).toBe(undefined);
    expect(auction(bars().slice(0, 5), options).r.liquidity?.high).toBe(105);
    expect(auction(bars().slice(0, 9), options).r.state).toBe("Liquidity swept");
    expect(auction(bars(), { ...options, forming: true }).pending).toBeNull();
    const r = replay();
    expect(r.position).toBeNull();
    expect(r.queued).toBe(1);
    expect(r.pending?.order?.limit).toBe(102);
    expect(r.pending?.stop).toBe(92.75);
    expect(r.pending?.target).toBe(129.75);
    expect(replay(hold, touch).position?.entry).toBe(102);
  });
  it("mirrors a short and honors an alternative target", () => {
    const data = bars([...pattern, touch]).map((b) => ({
      ...b,
      open: 300 - b.open,
      high: 300 - b.low,
      low: 300 - b.high,
      close: 300 - b.close,
    }));
    const p = auction(data, { ...options, reward: 5 }).position;
    expect(p?.dir).toBe(-1);
    expect(p?.entry).toBe(198);
    expect(p?.target).toBe(151.75);
  });
  it("chooses the near or deep gap with the same information", () => {
    const data = bars([...pattern.slice(0, 10), [103, 105, 102, 104], [104.5, 108, 104.5, 107]]);
    expect(auction(data, options).pending?.order?.limit).toBe(104.5);
    expect(auction(data, { ...options, gapMode: "extreme" }).pending?.order?.limit).toBe(102);
  });
  it("does not credit a target which might precede a fill", () => {
    expect(replay([106, 140, 101, 103]).count).toBe(0);
    expect(replay([106, 140, 101, 132]).closed[0].exit).toBe(129.75);
    expect(replay([106, 140, 90, 132]).closed[0].exit).toBe(92.75);
    expect(replay([89, 110, 88, 99]).closed[0].exit).toBe(89);
  });
  it("holds provisional touches outside the settled tally", () => {
    const r = auction(bars([...pattern, [106, 108, 90, 96]]), { ...options, forming: true });
    expect(r.count).toBe(0);
    expect(r.preview?.exit).toBe(92.75);
  });
  it("exits after a close through the far edge at next open", () => {
    const r = replay([106, 108, 98, 99], [98, 102, 97, 99]);
    expect(r.closed[0].exit).toBe(98);
    expect(r.closed[0].reason).toBe("Closed through the far gap edge");
  });
  it("cancels unfilled orders at expiry, news and noon", () => {
    const expired = replay(...Array(30).fill(hold), touch);
    expect(expired.skipped).toBe(1);
    expect(expired.position).toBeNull();
    const news = auction(bars([...pattern, hold, touch]), {
      ...options,
      eventTime: start + 27 * 60,
    });
    expect(news.skipped).toBe(1);
    expect(news.position).toBeNull();
    const late = auction(bars([...Array(138).fill(hold), ...pattern, hold, touch]), options);
    expect(late.queued).toBe(1);
    expect(late.skipped).toBe(1);
    expect(late.position).toBeNull();
  });
  it("suspends the session after a missing minute", () => {
    const data = bars([...pattern, hold, touch]);
    data.splice(11, 1);
    const r = auction(data, options);
    expect(r.r.state).toBe("Data gap");
    expect(r.position).toBeNull();
  });
  it("rejects costly orders and missing context", () => {
    expect(auction(bars(), { ...options, costPct: 1 }).r.state).toBe("Cost filter");
    expect(auction(bars(), { ...options, aligned: true }).r.state).toBe("Context rejected");
    const data = bars([
      ...Array(15).fill([100, 102, 98, 101]),
      ...Array(15).fill(hold),
      [90, 200, 80, 99],
    ]);
    expect(contextBefore(data, 30, 60)).toEqual({ bias: 1, midpoint: 102.5 });
  });
  it("skips both-sided sweeps and requires close confirmation", () => {
    expect(auction(bars([...pattern.slice(0, 8), [99, 106, 93, 99]]), options).r.state).toBe(
      "Ambiguous sweep",
    );
    expect(
      auction(bars([...pattern.slice(0, 10), [103, 107, 102, 105]]), options).pending,
    ).toBeNull();
  });
});
