import { describe, it, expect } from "vitest";
import { auction, openPaper, managePaper } from "../lib/auction";
import { addBar, newBands, tightenVwap, vwapDecision, type BandFrame } from "../lib/vwapStudy";
import type { FlowBar } from "../lib/footprint";

const start = Date.parse("2026-04-01T13:30:00Z") / 1000;
const bar = (i: number, open = 100, high = 101, low = 99, close = 100, volume = 100): FlowBar => ({
  time: start + i * 60,
  open,
  high,
  low,
  close,
  volume,
});
const opts = { minutes: 1, tick: 0.25, costPct: 0.01, strategy: "bands", forming: false } as const;
const base = Array.from({ length: 20 }, (_, i) => bar(i, 100, 101, 99, i % 2 ? 100.5 : 99.5));
const signal = [...base, bar(20, 99, 100, 98, 99.75)];
const mirror = (b: FlowBar) => ({
  ...b,
  open: 200 - b.open,
  high: 200 - b.low,
  low: 200 - b.high,
  close: 200 - b.close,
});
const setup = () => auction(signal, { ...opts, atrTrail: true }).pending!;
const fill = () => openPaper(setup(), bar(21, 99.75), 0.01)!;
describe("VWAP studies", () => {
  it("uses print prices and sizes for weighted population dispersion", () => {
    const a = newBands();
    const f = addBar(a, {
      ...bar(0, 100, 103, 99, 103, 4),
      levels: [
        { price: 99, buy: 1, sell: 0 },
        { price: 103, buy: 2, sell: 1 },
      ],
    });
    expect(f.mean).toBe(102);
    expect(f.upper).toBeCloseTo(102 + 2 * Math.sqrt(3), 8);
    expect(f.lower).toBeCloseTo(102 - 2 * Math.sqrt(3), 8);
  });
  it("uses a 14-bar true range seed and includes the gap on the next bar", () => {
    const a = newBands();
    for (let i = 0; i < 13; i++) expect(addBar(a, bar(i)).atr).toBeNull();
    expect(addBar(a, bar(13)).atr).toBe(2);
    expect(addBar(a, bar(14, 105, 106, 104, 105)).atr).toBeCloseTo(32 / 14, 8);
  });
  it("separates a settled signal from a forming bar and never fills at signal close", () => {
    const incomplete = auction(signal, { ...opts, forming: true });
    expect(incomplete.queued).toBe(0);
    expect(incomplete.bandLine).toHaveLength(20);
    expect(auction(signal, opts).position).toBeNull();
    expect(setup().edge).toBe(99);
    expect(setup().stop).toBe(97.75);
    expect(auction(signal.map(mirror), opts).pending?.dir).toBe(-1);
  });
  it("checks the opening gap and resets 2R from actual fill", () => {
    expect(openPaper(setup(), bar(21, 98.75), 0.01)).toBeNull();
    expect(openPaper(setup(), bar(21, 100.5), 0.01)).toBeNull();
    const fillPrice = openPaper(setup(), bar(21, 99.5), 0.01)!;
    expect(fillPrice.target).toBe(103);
    expect(openPaper(setup(), bar(21, 99.5), 0.2)).toBeNull();
  });
  it("rejects a touch without a failed break and ambiguous double-band tests", () => {
    expect(auction([...base, bar(20, 99, 100, 99, 99.75)], opts).queued).toBe(0);
    expect(auction([...base, bar(20, 99, 102, 98, 99.75)], opts).r.state).toBe("Ambiguous range");
  });
  it("uses prior value boundary when the full previous range remains intact", () => {
    const f: BandFrame = {
      time: start + 1200,
      mean: 100,
      lower: 99.5,
      upper: 100.5,
      drift: 0,
      atr: 2,
    };
    const a = [...base, bar(20, 99.25, 100, 99, 99.75)];
    const decision = vwapDecision(
      a,
      f,
      f,
      { low: 99.25, high: 101 },
      "bands",
      0.25,
      0.01,
      1,
      false,
    );
    expect(decision.setup?.vwapSignal?.reference).toBe("prior value low");
  });
  it("requires a strong trend-side break and volume on the VWAP pullback", () => {
    const f: BandFrame = {
      time: start + 1200,
      mean: 100,
      upper: 102,
      lower: 98,
      atr: 1,
      drift: 0.25,
    };
    const a = [
      ...base.slice(0, 18),
      bar(18, 101, 102, 100, 101),
      bar(19, 101, 102, 99.5, 100.5),
      bar(20, 100.5, 104, 100, 103.5),
    ];
    const check = (volume: number, drift: number) =>
      vwapDecision(a, f, { ...f, drift }, null, "pullback", 0.25, 0.01, volume, false);
    expect(check(1, 0.25).setup?.stop).toBe(99.25);
    expect(check(1, 0.25).setup?.edge).toBe(102);
    expect(check(0.9, 0.25).setup).toBeNull();
    expect(check(1, -0.25).setup).toBeNull();
  });
  it("arms after a 1R close, rounds to a tick and never widens the stop", () => {
    const p = fill();
    tightenVwap(p, bar(21, 100, 102, 99, 101.5), 0.3);
    expect(p.stop).toBe(97.75);
    tightenVwap(p, bar(22, 101, 102, 100, 101.75), 0.55);
    expect(p.stop).toBe(100.5);
    tightenVwap(p, bar(23, 102, 103, 101, 102), 2);
    expect(p.stop).toBe(100.5);
    expect(managePaper(p, bar(24, 101, 102, 100, 101), 0.01, true, false)?.reason).toBe(
      "ATR trailing stop",
    );
  });
  it("does not apply a tightened stop retroactively or use a forming high", () => {
    const a = [...signal, bar(21, 99.75, 103, 98, 102.75)];
    const live = auction(a, { ...opts, atrTrail: true, forming: true });
    expect(live.position?.trailArmed).toBe(undefined);
    const done = auction(a, { ...opts, atrTrail: true });
    expect(done.position?.trailArmed).toBe(true);
    expect(done.count).toBe(0);
    expect(auction(a, opts).position?.stop).toBe(97.75);
  });
  it("gives the stop priority, and schedules invalidation at the next open", () => {
    const p = fill();
    expect(managePaper(p, bar(21, 100, 105, 97, 104), 0.01, true, false)?.exit).toBe(97.75);
    expect(managePaper(p, bar(21, 100, 100, 98, 98.5), 0.01, true, false)).toBeNull();
    expect(managePaper(p, bar(22, 98.25, 100, 97, 99), 0.01, true, false)?.reason).toBe(
      "VWAP setup level lost",
    );
  });
  it("resets on a new session, blocks news and suspends after missing volume", () => {
    expect(auction(signal, { ...opts, eventTime: start + 21 * 60 }).pending).toBeNull();
    const gap = auction([...signal, bar(21, 100, 101, 99, 100, 0)], opts);
    expect(gap.r.state).toBe("Data gap");
    expect(gap.r.band).toBe(undefined);
    const next = auction([...signal, { ...bar(0, 130, 131, 129, 130), time: start + 86400 }], opts);
    expect(next.r.band?.mean).toBe(130);
    expect(next.r.band?.atr).toBeNull();
    expect(next.pending).toBeNull();
  });
});
