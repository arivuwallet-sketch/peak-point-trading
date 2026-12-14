import { describe, it, expect } from "vitest";
import { auction, openPaper, managePaper, type Position } from "@/lib/auction";
import {
  minuteBars,
  parsePrints,
  profile,
  sessionClock,
  signedVolume,
  type FlowBar,
} from "@/lib/footprint";
const start = Date.parse("2026-04-01T13:30:00Z") / 1000;
const bar = (i: number, open = 100, high = 101, low = 99, close = 100): FlowBar => ({
  time: start + i * 300,
  open,
  high,
  low,
  close,
  volume: 1000,
});
const opts = { minutes: 5 as const, costPct: 0.01, forming: false };
const sample = Array.from({ length: 78 }, (_, i) => bar(i));
const setup = {
  model: "Continuation" as const,
  dir: 1 as const,
  signal: start - 300,
  stop: 95,
  target: 110,
  edge: 97,
  node: 98,
  targetBasis: "2R",
  pressure: 0.6,
  relative: 1.2,
};
const long = (): Position => openPaper(setup, bar(0), 0.01)!;

describe("New York auction inputs", () => {
  it("aligns regular opens through daylight saving and excludes weekends", () => {
    for (const t of ["2026-01-05T14:30:00Z", "2026-04-01T13:30:00Z"])
      expect(sessionClock(Date.parse(t) / 1000).minute).toBe(570);
    expect(sessionClock(Date.parse("2026-04-04T13:30:00Z") / 1000).regular).toBe(false);
    expect(sessionClock(start + 390 * 60).regular).toBe(false);
  });
  it("aggregates only complete minute groups", () => {
    const csv = [
      "datetime,open,high,low,close,volume",
      ...Array.from(
        { length: 7 },
        (_, i) => new Date((start + 60 * i) * 1000).toISOString() + ",100,101,99,100,20",
      ),
    ].join("\n");
    expect(minuteBars(csv, 5)).toEqual([{ ...bar(0), volume: 100 }]);
  });
  it("uses initiating volume at each price even when the candle is red", () => {
    const csv = [
      "time,price,size,aggressor",
      "2026-04-01T13:30:02Z,100,10,buy",
      "2026-04-01T13:30:04Z,100,2,sell",
      "2026-04-01T13:30:05Z,99,1,sell",
    ].join("\n");
    const b = parsePrints(csv, 5)[0];
    expect(b.levels?.[0]).toEqual({ price: 100, buy: 10, sell: 2 });
    expect(signedVolume(b)).toBe(7);
    expect(profile([b])?.total).toBeCloseTo(13);
    const book = auction([b], opts);
    expect(book.r.vwap).toBeCloseTo(1299 / 13);
    expect(book.r.cvd).toBe(7);
  });
  it("rejects unknown aggressor sides and out-of-order prints", () => {
    for (const row of ["2026-04-01T13:30:06Z,98,1,maker", "2026-04-01T13:30:01Z,99,1,sell"]) {
      let rejected = false;
      try {
        parsePrints("time,price,size,aggressor\n2026-04-01T13:30:02Z,100,10,buy\n" + row, 5);
      } catch {
        rejected = true;
      }
      expect(rejected).toBe(true);
    }
  });
  it("freezes prior value and excludes the forming bar from delta and VWAP", () => {
    const a = auction([...sample, bar(288), bar(289)], { ...opts, forming: true });
    const b = auction([...sample, bar(288), bar(289, 100, 300, 5, 290)], {
      ...opts,
      forming: true,
    });
    expect(a.r).toEqual(b.r);
    expect(a.r.balance?.total).toBeCloseTo(78000);
    expect(a.r.bar?.time).toBe(start + 86400);
  });
  it("rejects missing volume and partial sessions", () => {
    expect(auction([...sample.slice(1), bar(288)], opts).r.balance).toBeNull();
    expect(auction([...sample, bar(288), bar(290)], opts).r.state).toBe("Data gap");
    expect(auction([...sample, { ...bar(288), volume: 0 }], opts).r.state).toBe("Data gap");
  });
});
describe("scalping execution", () => {
  it("rejects an opening gap that consumes reward or crosses the stop", () => {
    expect(openPaper(setup, bar(0, 106), 0.01)).toBeNull();
    expect(openPaper(setup, bar(0, 94), 0.01)).toBeNull();
    expect(openPaper(setup, bar(0), 1)).toBeNull();
  });
  it("charges adverse gaps and prioritizes protection on ambiguous bars", () => {
    expect(managePaper(long(), bar(1, 90, 92, 88, 91), 0.01, true, false)?.net).toBeCloseTo(-2.002);
    expect(managePaper(long(), bar(1, 100, 111, 94), 0, true, false)?.net).toBe(-1);
    const short = openPaper({ ...setup, dir: -1, stop: 105, target: 90 }, bar(0), 0.01)!;
    expect(managePaper(short, bar(1, 100, 106, 89), 0, true, false)?.net).toBe(-1);
  });
  it("only ratchets a protective stop on a confirmed favorable close with flow", () => {
    const p = long(),
      b = bar(0, 100, 107, 99, 106);
    managePaper(p, b, 0.01, false, false);
    expect(p.stop).toBe(95);
    managePaper(p, b, 0.01, true, false);
    expect(p.stop).toBe(100);
    expect(managePaper(p, bar(1, 106, 107, 99, 100), 0.01, true, false)?.net).toBeCloseTo(-0.002);
  });
  it("queues failed nodes for the next open and cuts off at the session end", () => {
    const p = long();
    expect(managePaper(p, bar(0, 100, 101, 96, 97), 0, true, false)).toBeNull();
    expect(managePaper(p, bar(1, 98, 99, 96, 98), 0, true, false)?.exit).toBe(98);
    expect(managePaper(long(), bar(0), 0, true, true)?.reason).toBe("Session cutoff");
  });
  it("closes at 30 elapsed minutes including the entry interval", () => {
    const p = long();
    managePaper(p, bar(5), 0, true, false, 300);
    expect(p.exitNext).toBe("30-minute time limit");
    expect(managePaper(p, bar(6, 101), 0, true, false, 300)?.exit).toBe(101);
  });
});

function volatileDay(seed: number) {
  let px = 103;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: 78 }, (_, i) => {
    const open = px;
    px += (rand() - 0.47) * 3;
    return bar(288 + i, open, Math.max(px, open) + rand(), Math.min(px, open) - rand(), px);
  });
}

describe("automatic paper trading", () => {
  it("enters on the next bar, locks on three net losses and resets on a new session", () => {
    const day = [...sample, ...volatileDay(10)];
    const r = auction(day, opts);
    expect(r.paused).toBe(true);
    expect(r.closed).toHaveLength(3);
    expect(r.r.losses).toBe(3);
    for (const t of r.closed) {
      expect(t.time - t.signal).toBe(300);
      expect(t.net).toBeLessThan(0);
      const before = auction(
        day.filter((b) => b.time < t.time),
        opts,
      );
      expect(before.pending?.signal).toBe(t.signal);
      const settled = auction(
        day.filter((b) => b.time <= t.end),
        opts,
      );
      expect(settled.closed.at(-1)).toEqual(t);
    }
    const next = auction([...day, bar(576)], opts);
    expect(next.r.losses).toBe(0);
    expect(next.paused).toBe(false);
  });
});
