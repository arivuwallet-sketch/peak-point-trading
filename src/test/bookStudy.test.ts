import { describe, expect, it } from "vitest";
import { auction, openPaper } from "@/lib/auction";
import { bookDecision, bookExit, bookFrames, paperSize } from "@/lib/bookStudy";

const opts = { minutes: 1 as const, forming: false, costPct: 0, strategy: "books" as const };
const start = Date.parse("2026-04-01T13:30:00Z") / 1000;
let price = 100;
const bars = Array.from({ length: 360 }, (_, i) => {
  const open = price;
  price += 0.08 + 0.4 * Math.sin(i * 1.83);
  return {
    time: start + 60 * i,
    open,
    close: price,
    high: Math.max(open, price) + 0.11,
    low: Math.min(open, price) - 0.14,
    volume: 0,
  };
});
const first = bars.slice(0, 40);
const frame = bookFrames(first).at(-1)!;
const signal = auction(first, opts).pending!;

describe("Wave book study", () => {
  it("caps modeled risk at whole increments including round-trip costs", () => {
    expect(paperSize(100, 99, 0.1, 100, 10)?.count).toBe(9);
    expect(paperSize(100, 101, 0.1, 100, 10)?.atRisk).toBeCloseTo(99);
    expect(paperSize(100, 99, 0.1, 10, 10)?.count).toBe(0);
    expect(paperSize(100, 99, 0.1, 10, 0)).toBeNull();
    expect(paperSize(100, 100, 0.1, 10, 1)).toBeNull();
  });
  it("handles flat markets and insufficient history", () => {
    expect(bookFrames(first.slice(1)).at(-1)).toBeNull();
    expect(
      bookFrames(first.map((b) => ({ ...b, high: 100, low: 100, close: 100, open: 100 }))).at(-1),
    ).toBeNull();
    expect(auction(first, { ...opts, forming: true }).pending).toBeNull();
  });
  it("uses only closed indices, including during a later volatility spike", () => {
    const future = { ...bars[40], high: 500, close: 499 };
    expect(bookFrames([...first, future])[39]).toEqual(frame);
    expect(auction([...first, future], { ...opts, forming: true }).r.frame).toEqual(frame);
    expect(auction(bars, opts).closed.slice(0, 2)).toEqual(
      auction(bars.slice(0, 90), opts).closed.slice(0, 2),
    );
  });
  it("requires direction, momentum, a close inside the outer band and acceptable costs", () => {
    expect(signal.model).toBe("Buildup break");
    expect(signal.dir).toBe(1);
    for (const change of [
      { direction: 0 as const },
      { histogram: -1 },
      { z: 2.1 },
      { z: 0.5, strength: 20 },
    ])
      expect(bookDecision(first, { ...frame, ...change }, 0, 0).setup).toBeNull();
    expect(bookDecision(first, frame, 1, 0).setup).toBeNull();
    expect(bookDecision(first, frame, 0, 0.01).setup!.stop).toBeLessThanOrEqual(signal.stop);
  });
  it("mirrors long and short and allows a Wave rejection without a MACD breakout", () => {
    const shorts = first.map((b) => ({
      ...b,
      high: 200 - b.low,
      low: 200 - b.high,
      open: 200 - b.open,
      close: 200 - b.close,
    }));
    const s = auction(shorts, opts).pending!;
    expect(s.dir).toBe(-1);
    expect(s.stop).toBeCloseTo(200 - signal.stop);
    const b = first.at(-1)!;
    const pullback = bookDecision(
      first,
      { ...frame, high: b.low + 0.05, low: b.low - 0.1, histogram: -1 },
      0,
      0,
    );
    expect(pullback.setup?.model).toBe("Wave pullback");
  });
  it("requires the next open to hold and refuses a chase", () => {
    expect(openPaper(signal, { ...bars[40], open: signal.edge }, 0)).toBeNull();
    expect(
      openPaper(signal, { ...bars[40], open: signal.stop + signal.maxRisk! + 0.1 }, 0),
    ).toBeNull();
    expect(auction(bars.slice(0, 41), opts).position?.time).toBe(bars[40].time);
  });
  it("marks the event window at the next open including the boundary", () => {
    expect(auction(first, { ...opts, eventTime: bars[40].time + 900 }).pending).toBeNull();
    expect(auction(first, { ...opts, eventTime: bars[40].time - 901 }).pending).toEqual(signal);
    expect(
      auction(bars.slice(0, 41), { ...opts, eventTime: bars[40].time + 901 }).position?.entry,
    ).toBe(bars[40].open);
  });
  it("keeps provisional stop touches out of results and prioritizes the stop", () => {
    const hit = { ...bars[40], low: signal.stop - 1, high: signal.target + 1 };
    const live = auction([...first, hit], { ...opts, forming: true });
    expect(live.preview?.exit).toBe(signal.stop);
    expect(live.count).toBe(0);
    expect(auction([...first, hit], opts).closed[0].net).toBeCloseTo(-1);
  });
  it("queues soft exits and stops on missing data without inventing fills", () => {
    expect(bookExit(signal, signal.edge + 1, { ...frame, z: -1, histogram: -1 })).toContain("mean");
    expect(auction(bars.slice(0, 41), opts).position?.exitNext).toContain("Setup level");
    expect(auction(bars, opts).closed[0].exit).toBe(bars[41].open);
    expect(auction([...first, bars[40], bars[42]], opts).incomplete).toBe(1);
    expect(auction(bars, opts).paused).toBe(true);
  });
  it("permits price-only simulation but never invents relative volume", () => {
    expect(auction(first, opts).r.vwap).toBeNull();
    expect(auction(first, { ...opts, selective: true }).pending).toBeNull();
    expect(auction(first, { ...opts, strategy: "auction" }).r.state).toBe("Data gap");
  });
});
