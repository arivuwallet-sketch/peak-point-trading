import { it, describe, expect } from "vitest";
import { auction, combinedReplay, type Reading, type Setup, type Position } from "../lib/auction";
import { choose, capTarget, newScreen, selectedRule, type Proposal } from "../lib/combined";
const time = Date.parse("2026-04-01T13:30:00Z") / 1000;
const bar = (i: number, o = 100, h = 101, l = 99, c = 100) => ({
  time: time + i * 60,
  open: o,
  high: h,
  low: l,
  close: c,
  volume: 100,
});
const setup: Setup = {
  model: "Continuation",
  signal: time + 6 * 60,
  dir: 1,
  stop: 98,
  target: 106,
  node: 99,
  edge: 99,
  targetBasis: "reference",
  relative: 1,
  pressure: 0,
};
const first: Proposal = { source: "auction", setup };
const second: Proposal = { source: "opening", setup: { ...setup, model: "Opening range" } };
const reading = { vwap: 100, relative: 1 } as Reading;
const sequence = Array.from({ length: 7 }, (_, i) => bar(i));
sequence[6] = bar(6, 100, 102, 100, 102);
const options = {
  strategy: "combined",
  minutes: 1,
  tick: 0.25,
  costPct: 0.01,
  forming: false,
} as const;
const data = [
  ...Array.from({ length: 20 }, (_, i) => bar(i, 100, 101, 99, i % 2 ? 100.5 : 99.5)),
  bar(20, 99, 99.95, 98, 99.75),
];
describe("Combined paper replay", () => {
  it("refuses simultaneous opposing setups", () => {
    const stats = newScreen();
    expect(
      choose(
        [first, { ...second, setup: { ...second.setup, dir: -1 } }],
        [],
        sequence,
        reading,
        selectedRule,
        0.25,
        stats,
      ),
    ).toBeNull();
    expect(stats.conflicts).toBe(1);
  });
  it("counts distinct sources and resolves ties independently of input order", () => {
    const a = choose([second, first], [first], sequence, reading, selectedRule, 0.25, newScreen());
    expect(a?.blend?.source).toBe("auction");
    expect(a?.blend?.checks).toHaveLength(5);
    expect(
      choose([first], [first], sequence, reading, selectedRule, 0.25, newScreen())?.blend?.checks,
    ).toHaveLength(4);
    expect(setup.blend).toBe(undefined);
  });
  it("rejects a weak trade and respects reversal direction", () => {
    const stats = newScreen();
    expect(choose([first], [], sequence.slice(0, 5), reading, selectedRule, 0, stats)).toBeNull();
    expect(stats.weak).toBe(1);
    const reverse: Proposal = { source: "bands", setup: { ...setup, model: "VWAP failure test" } };
    expect(
      choose([reverse], [], sequence, { ...reading, vwap: 104 }, selectedRule, 0.25, stats)?.blend
        ?.checks,
    ).toContain("room to VWAP");
  });
  it("caps from the actual fill without stretching a nearer target", () => {
    const p: Position = {
      ...choose([first], [], sequence, reading, selectedRule, 0.25, newScreen())!,
      time: time + 420,
      entry: 100.25,
      risk: 2.25,
      initialStop: 98,
      exitNext: null,
    };
    capTarget(p);
    expect(p.target).toBe(103.5);
    expect(p.stop).toBe(98);
    p.target = 102;
    capTarget(p);
    expect(p.target).toBe(102);
    p.dir = -1;
    p.entry = 100;
    p.target = 94;
    capTarget(p);
    expect(p.target).toBe(96.75);
  });
  it("queues only a settled signal and then fills on the next open", () => {
    const a = auction(data, options);
    expect(a.pending?.blend?.source).toBe("bands");
    expect(a.position).toBeNull();
    expect(auction(data, { ...options, forming: true }).pending).toBeNull();
    const fill = auction([...data, bar(21, 99.75, 100, 99.25, 99.5)], options);
    expect(fill.position?.target).toBe(102.75);
    expect(fill.position?.time).toBe(time + 21 * 60);
  });
  it("clears a single warning on recovery, but exits after two consecutive failures", () => {
    const a = [...data, bar(21, 99.75, 100, 98.25, 98.5)];
    expect(auction(a, options).position?.warning).toBe("VWAP setup level lost");
    expect(auction([...a, bar(22, 98.5, 100, 98.25, 99.5)], options).position?.warning).toBe(
      undefined,
    );
    const b = [...a, bar(22, 98.5, 99, 98, 98.5)];
    expect(auction(b, options).position?.exitNext).toBe("VWAP setup level lost");
    expect(auction([...b, bar(23, 98.25, 99, 98, 99)], options).closed[0].exit).toBe(98.25);
  });
  it("does not delay a protective stop or count provisional results", () => {
    const a = [...data, bar(21, 99.75, 105, 97, 100)];
    const done = auction(a, options);
    expect(done.closed[0].reason).toBe("Protective stop");
    expect(done.closed[0].exit).toBe(97.75);
    const live = auction(a, { ...options, forming: true });
    expect(live.closed).toHaveLength(0);
    expect(live.preview?.exit).toBe(97.75);
  });
  it("respects events, gaps and reusing a proposal pool", () => {
    expect(auction(data, { ...options, eventTime: time + 21 * 60 }).pending).toBeNull();
    expect(auction([...data, bar(22)], options).r.state).toBe("Data gap");
    const run = combinedReplay([...data, bar(21, 99.75, 103, 99, 102)], options);
    const before = run(selectedRule);
    run({ ...selectedRule, cap: 0.75 });
    expect(run(selectedRule).closed).toEqual(before.closed);
  });
});
