import type { ExitPlan } from "./fiveR";
import type { Setup, Reading, Position } from "./auction";
import type { FlowBar } from "./footprint";

export const sources = [
  "auction",
  "opening",
  "rejection",
  "books",
  "sweep",
  "body",
  "flip",
  "bands",
  "pullback",
] as const;
export type Source = (typeof sources)[number];
export type BlendRule = {
  minimum: 2 | 3 | 4;
  cap: 0 | 0.75 | 1 | 1.5;
  early: boolean;
  confirm: boolean;
  plan?: ExitPlan;
};
export const selectedRule: BlendRule = { minimum: 3, cap: 1.5, early: false, confirm: true };
export type Proposal = { source: Source; setup: Setup };
export type BlendDetails = {
  source: Source;
  plan?: ExitPlan;
  checks: string[];
  support: Source[];
  cap: number;
  tick: number;
};
export type Screen = {
  offered: number;
  conflicts: number;
  weak: number;
  busy: number;
  blocked: number;
  last: string;
};
export function newScreen(): Screen {
  return {
    offered: 0,
    conflicts: 0,
    weak: 0,
    busy: 0,
    blocked: 0,
    last: "Waiting for a confirmed setup.",
  };
}

// Evaluate a close using contemporaneous information. No future fills or
// results are present in the map of proposals.
export function choose(
  now: Proposal[],
  recent: Proposal[],
  bars: FlowBar[],
  r: Reading,
  rule: BlendRule,
  tick: number,
  stats: Screen,
): Setup | null {
  if (!now.length) return null;
  if (now.some((x) => x.setup.dir !== now[0].setup.dir)) {
    stats.conflicts++;
    stats.last = "Opposite signals on this close. Stand aside.";
    return null;
  }
  const b = bars.at(-1)!,
    d = now[0].setup.dir;
  const confirmations = [
    ...new Set([...now, ...recent].filter((x) => x.setup.dir === d).map((x) => x.source)),
  ];
  const ranked = now
    .map(({ source, setup }) => {
      const checks: string[] = [];
      const reversal =
        !!setup.order ||
        ["Range rejection", "Return to value", "VWAP failure test"].includes(setup.model);
      const width = b.high - b.low;
      const move = d === 1 ? b.close - b.low : b.high - b.close;
      if (width > 0 && move * 3 >= width * 2) checks.push("strong close");
      if (r.relative >= 1) checks.push("volume at or above median");
      if (r.vwap != null && (reversal ? d * (r.vwap - b.close) > 0 : d * (b.close - r.vwap) > 0))
        checks.push(reversal ? "room to VWAP" : "VWAP alignment");
      if (bars.length >= 7 && d * (b.close - bars.at(-7)!.close) > 0)
        checks.push("six-bar momentum");
      if (confirmations.length >= 2) checks.push("second strategy");
      return { setup, checks, source };
    })
    .sort(
      (a, b) =>
        b.checks.length - a.checks.length || sources.indexOf(a.source) - sources.indexOf(b.source),
    );
  const { setup, checks, source } = ranked[0];
  stats.last =
    setup.model + " · " + checks.length + "/5 · " + (checks.join(", ") || "no confirmation");
  if (checks.length < rule.minimum) {
    stats.weak++;
    return null;
  }
  return {
    ...setup,
    blend: {
      source,
      checks,
      support: confirmations,
      cap: rule.cap,
      tick,
      plan: rule.plan ?? "standard",
    },
  };
}

// Apply the cap after the original setup passes its fill and reward checks.
// This never widens risk or moves an existing target farther away.
export function capTarget(p: Position) {
  const info = p.blend;
  if (!info?.cap) return;
  const raw = p.entry + p.dir * info.cap * p.risk;
  const price = info.tick ? p.dir * Math.floor((p.dir * raw) / info.tick + 1e-8) * info.tick : raw;
  if (p.dir * (price - p.entry) > 0 && p.dir * (price - p.target) < 0) {
    p.target = price;
    p.targetBasis = info.cap + "R cap from fill";
  }
}
