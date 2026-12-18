import { it, describe, expect } from "vitest";
import { auction } from "../lib/auction";
import { fivePrice, profitComparison } from "../lib/fiveR";
const time = Date.parse("2026-04-01T13:30:00Z") / 1000;
const bar = (i: number, o = 100, h = 101, l = 99, c = 100) => ({
  time: time + i * 60,
  open: o,
  high: h,
  low: l,
  close: c,
  volume: 100,
});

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

const five = { ...options, exitPlan: "five" } as const;
const flat = (i: number) => bar(i, 99.75, 100, 99.25, 99.5);
describe("5R exits", () => {
  it("rounds outward on both sides after cost and rejects invalid prices", () => {
    expect(fivePrice(100, 98, 1, 0.01, 0.25)).toBe(110.25);
    expect(fivePrice(100, 102, -1, 0.01, 0.25)).toBe(89.75);
    expect(fivePrice(100, 98, 1, 0, 0.25)).toBe(110);
    expect(fivePrice(100, 98, -1, 0, 0.25)).toBeNull();
    expect(fivePrice(100, 121, -1, 0, 0.25)).toBeNull();
  });
  it("retains the original fill and risk while changing only the objective", () => {
    const a = [...data, flat(21)];
    const orig = auction(a, options).position!;
    const p = auction(a, five).position!;
    expect(p.entry).toBe(orig.entry);
    expect(p.initialStop).toBe(orig.initialStop);
    expect(orig.target).toBe(102.75);
    expect(p.target).toBe(110);
    const almost = auction([...a, bar(22, 100, 109.75, 99, 105)], five);
    expect(almost.closed).toHaveLength(0);
    const hit = auction([...a, bar(22, 100, 110, 99, 105)], five);
    expect(hit.closed[0].exit).toBe(110);
    expect(hit.closed[0].net > 5).toBe(true);
  });
  it("keeps stop priority and skips unconfirmed outcomes", () => {
    const a = [...data, bar(21, 99.75, 111, 97, 100)];
    expect(auction(a, five).closed[0].exit).toBe(97.75);
    expect(auction(a, { ...five, forming: true }).closed).toHaveLength(0);
  });
  it("distinguishes time limits", () => {
    const a = [...data, ...Array.from({ length: 31 }, (_, i) => flat(i + 21))];
    expect(auction(a, five).closed).toHaveLength(1);
    expect(auction(a, { ...five, exitPlan: "extended" }).closed).toHaveLength(0);
  });
  it("applies trailing protection only after the decisive close", () => {
    const opt = { ...five, exitPlan: "staircase" } as const;
    const a = [...data, bar(21, 99.75, 104, 99.25, 103.75)];
    const p = auction(a, opt).position!;
    expect(p.stop).toBe(101.75);
    expect(p.initialStop).toBe(97.75);
    expect(auction([...a, bar(22, 103.75, 104, 101, 102)], opt).closed[0].exit).toBe(101.75);
  });
  it("only compares against positive net profit", () => {
    expect(profitComparison(0, 4)).toBeNull();
    expect(profitComparison(-1, -6)).toBeNull();
    expect(profitComparison(2, 10)?.reached).toBe(true);
    expect(profitComparison(2, 9.99)?.reached).toBe(false);
  });
});
