import { describe, expect, it } from "vitest";
import { auction, openPaper, managePaper, performanceStats, type Setup } from "@/lib/auction";
import { readMinutes, minuteBars, type FlowBar } from "@/lib/footprint";
import { screenEntry, screenOpen, protectionPrice, winInterval } from "@/lib/precision";

const start = Date.parse("2026-04-07T13:30:00Z") / 1000;
const bar = (index: number, open = 100, high = 101, low = 99, close = 100): FlowBar => ({
  time: start + index * 300,
  open,
  high,
  low,
  close,
  volume: 1000,
});
const setup: Setup = {
  model: "Continuation",
  dir: 1,
  edge: 97,
  node: 99,
  stop: 96,
  target: 108,
  targetBasis: "2R",
  signal: start - 300,
  pressure: 0.6,
  relative: 1.2,
};
const long = () => openPaper(setup, bar(0), 0.01)!;
const short = () =>
  openPaper({ ...setup, dir: -1, stop: 104, target: 92, node: 101 }, bar(0), 0.01)!;
const options = {
  minutes: 5,
  tick: 0.25,
  costPct: 0.01,
  strategy: "rejection",
  selective: true,
  protect: true,
  forming: false,
} as const;
const history = [
  ...Array.from({ length: 78 }, (_, i) => bar(i - 288)),
  ...Array.from({ length: 6 }, (_, i) => bar(i, 100, 105, 95)),
];
const signal = bar(6, 95, 96, 94.5, 95.75);
const run = (...rest: FlowBar[]) => auction([...history, ...rest], options);

describe("Selective entries", () => {
  it("requires both a directional outer-third close and median volume", () => {
    const up = bar(0, 99, 102, 99, 101);
    expect(screenEntry(setup, up, 1)).toBeNull();
    expect(screenEntry(setup, { ...up, close: 100.99 }, 2)).toContain("third");
    expect(screenEntry(setup, up, 0.99)).toContain("volume");
    expect(screenEntry({ ...setup, dir: -1 }, { ...up, close: 100 }, 1)).toBeNull();
  });
  it("filters adverse gaps before entry in both directions", () => {
    const s = { ...setup, screen: { close: 100, relative: 1 } };
    expect(screenOpen(s, 99)).toContain("level");
    expect(openPaper(s, bar(0, 100.5), 0.01)).toBeNull();
    expect(screenOpen({ ...s, dir: -1, stop: 104, node: 101 }, 99.5)).toContain("0.10R");
    expect(openPaper(setup, bar(0, 100.5), 0.01)?.entry).toBe(100.5);
  });
  it("does not spend an attempt on a filtered signal", () => {
    const weak = { ...signal, volume: 900 };
    const book = run(weak, { ...signal, time: bar(7).time });
    expect(book.filteredSignals).toBe(1);
    expect(book.pending?.screen?.close).toBe(95.75);
    expect(run(signal, bar(7, 96)).filteredOpens).toBe(1);
  });
  it("is invariant to later bars and excludes a forming signal", () => {
    const pending = run(signal);
    const entry = bar(7, 95.75, 97.5, 95.5, 97.25);
    const exit = bar(8, 97.25, 98, 95.75, 96);
    const live = auction([...history, signal], { ...options, forming: true });
    expect(live.pending).toBeNull();
    const closed = run(signal, entry, exit).closed;
    expect(closed[0].initialStop).toBe(pending.pending?.stop);
    expect(closed[0].reason).toBe("Profit stop");
    expect(run(signal, entry, exit, bar(9)).closed).toEqual(closed);
  });
});

describe("Confirmed profit stop", () => {
  it("only becomes effective after a qualifying close, never inside its trigger bar", () => {
    const p = long(),
      b = bar(0, 100, 104, 97, 103);
    expect(managePaper(p, b, 0.01, false, false, 300, true, 0.25)).toBeNull();
    expect(p.stop).toBe(96);
    expect(managePaper(p, b, 0.01, true, false, 300, true, 0.25)).toBeNull();
    expect(p.stop).toBe(101);
    expect(p.initialStop).toBe(96);
    expect(
      managePaper(p, bar(1, 103, 104, 100, 102), 0.01, true, false, 300, true, 0.25)?.net,
    ).toBeCloseTo(0.2475);
  });
  it("requires pressure, never loosens, and charges gaps even after protection", () => {
    const p = short();
    managePaper(p, bar(0, 100, 101, 93, 97), 0.01, true, false, 300, true, 0.25);
    expect(p.stop).toBe(104);
    managePaper(p, bar(1, 97, 99, 96, 96.5), 0.01, true, false, 300, true, 0.25);
    expect(p.stop).toBe(99);
    managePaper(p, bar(2, 97, 98, 95, 95), 0.01, true, false, 300, true, 0.25);
    expect(p.stop).toBe(99);
    const out = managePaper(p, bar(3, 102, 103, 98, 99), 0.01, true, false, 300, true, 0.25)!;
    expect(out.reason).toBe("Opened through stop");
    expect(out.net).toBeCloseTo(-0.5025);
  });
  it("rounds toward entry and avoids a fake gain on coarse ticks", () => {
    expect(protectionPrice(1, 100, 2.5, 0.25, 0.01)).toBe(100.5);
    expect(protectionPrice(-1, 100, 2.5, 0.25, 0.01)).toBe(99.5);
    expect(protectionPrice(1, 100, 0.5, 0.25, 0.01)).toBeNull();
    expect(protectionPrice(1, 100, 1, 0, 0.25)).toBeNull();
  });
  it("keeps the original management rules when disabled", () => {
    const p = long();
    managePaper(p, bar(0, 100, 103, 99, 103), 0.01, true, false);
    expect(p.stop).toBe(96);
    managePaper(p, bar(1, 103, 105, 100, 104), 0.01, true, false);
    expect(p.stop).toBe(100);
  });
});

describe("Replay evidence", () => {
  it("reports uncertainty even for a perfect streak and preserves flats", () => {
    expect(winInterval(0, 0)).toBeNull();
    expect(winInterval(1, 1)?.low).toBeCloseTo(20.6549, 3);
    expect(winInterval(10, 10)?.low).toBeCloseTo(72.2467, 3);
    expect(winInterval(10, 10)?.high).toBe(100);
    const s = performanceStats([1, 0, -2, 3].map((net) => ({ net })));
    expect(s.winPct).toBe(50);
    expect(s.meanWinR).toBe(2);
    expect(s.meanLossR).toBe(-2);
  });
  it("quarantines suspect minutes before aggregation and preserves valid fractional feeds", () => {
    const csv = (row: string) =>
      [
        "datetime,open,high,low,close,volume",
        ...Array.from(
          { length: 10 },
          (_, i) =>
            new Date((start + 60 * i) * 1000).toISOString() +
            "," +
            (i === 3 ? row : "100,101,99,100,20"),
        ),
      ].join("\n");
    for (const row of ["100,101,99,100,1.5", "-3,-1,-4,-2,5", "100,110,99,105,20"]) {
      const { bars, quarantined } = readMinutes(csv(row), 5, true);
      expect(quarantined).toBe(1);
      expect(bars).toEqual([{ ...bar(1), volume: 100 }]);
      expect(auction(bars, options).r.state).toBe("Data gap");
    }
    expect(minuteBars(csv("100,101,99,100,1.5"), 5)).toHaveLength(2);
    expect(() => minuteBars(csv("-3,-1,-4,-2,5"), 5)).toThrow();
    expect(() => readMinutes(csv("100,101,99,,5"), 5, true)).toThrow();
  });
  it("refreshes the calendar cache if a bar changes timestamp", () => {
    const b = bar(0);
    expect(auction([b], options).regular).toBe(true);
    b.time -= 300;
    expect(auction([b], options).regular).toBe(false);
  });
});
