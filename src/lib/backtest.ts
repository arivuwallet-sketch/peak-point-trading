import type { Candle } from "./market.functions";
import type { Grade, TradePlan } from "./analysis";
import { execute, type ExitStyle, type Outcome } from "./execution";
import { readAt } from "./reading";
import { DEFAULT_COST, SIGNAL_WINDOW, WARMUP } from "./setup";
export type { ExitStyle } from "./execution";

// Input includes a provisional final candle. Its timestamp can confirm the
// previous close, but its OHLC and volume must never enter historical stats.
export type BtTrade = {
  time: number;
  direction: "LONG" | "SHORT";
  entry: number;
  stop: number;
  r: number;
  /** Round-trip cost of this trade expressed in R. */
  costR: number;
  outcome: Outcome;
  exitPrice: number;
  reason: string;
  bars: number;
};

export type BtResult = {
  trades: BtTrade[];
  signals: number;
  unfilled: number;
  winRate: number;
  avgR: number;
  totalR: number;
  avgNetR: number;
  totalNetR: number;
  profitFactor: number | null;
  maxDrawdownR: number;
  testedBars: number;
  costPct: number;
  recent: { count: number; netR: number; winRate: number };
};

export type SetupFilter = "all" | "gradeA" | "rr2";

export const EXIT_STYLES: { id: ExitStyle; label: string; short: string }[] = [
  { id: "split", label: "50% / 30% / 20% with trailing and time exits", short: "Standard" },
  { id: "target1", label: "Everything at target 1", short: "Target 1" },
  { id: "r1", label: "Everything at 1× the risk", short: "1R" },
  { id: "r05", label: "Everything at ½× the risk", short: "½R" },
  { id: "r03", label: "Everything at ⅓× the risk", short: "⅓R" },
];

export const SETUP_FILTERS: { id: SetupFilter; label: string; hint: string }[] = [
  { id: "all", label: "All setups", hint: "Every active setup the engine flags." },
  { id: "gradeA", label: "A-grade only", hint: "Only setups graded A or A+." },
  {
    id: "rr2",
    label: "Big target only",
    hint: "Only setups whose first target is at least 2× the risk.",
  },
];

export type BtOptions = {
  higher?: Candle[] | undefined;
  window?: number;
  warmup?: number;
  step?: number;
  fillBars?: number;
  maxHold?: number;
  exit?: ExitStyle;
  filter?: SetupFilter;
  /** Round-trip trading cost as % of price (fees + spread). Default 0.05%. */
  costPct?: number;
};

type Sig = { plan: TradePlan; grade: Grade } | null;
type PlanAt = (i: number) => Sig;

function makePlanAt(cs: Candle[], opts: BtOptions): PlanAt {
  const cache = new Map<number, Sig>();
  return (i) => {
    if (cache.has(i)) return cache.get(i)!;
    const a = readAt(cs, i, opts.higher, opts.costPct, opts.window ?? SIGNAL_WINDOW);
    const signal = a ? { plan: a.plan, grade: a.grade } : null;
    cache.set(i, signal);
    return signal;
  };
}

export function passesFilter(s: { plan: TradePlan; grade: Grade }, f: SetupFilter): boolean {
  if (f === "gradeA") return s.grade === "A" || s.grade === "A+";
  if (f === "rr2") return s.plan.rr[0] >= 2;
  return true;
}

function run(cs: Candle[], planAt: PlanAt, opts: BtOptions): BtResult {
  const warmup = Math.max(59, (opts.warmup ?? WARMUP) - 1);
  const step = Math.max(1, Math.floor(opts.step ?? 1));
  const filter = opts.filter ?? "all";
  const costPct = opts.costPct ?? DEFAULT_COST;
  const trades: BtTrade[] = [];
  let signals = 0,
    unfilled = 0,
    testedBars = 0;
  const closedEnd = cs.length - 1;
  let i = warmup;
  while (i + 1 < closedEnd) {
    testedBars++;
    const s = planAt(i);
    if (!s || s.plan.status !== "ACTIVE SETUP" || !passesFilter(s, filter)) {
      i += step;
      continue;
    }
    signals++;
    const p = s.plan;
    const end = Math.min(closedEnd, i + 2 + (opts.fillBars ?? 8) + (opts.maxHold ?? 60));
    const result = execute(p, cs.slice(Math.max(0, i - 119), i + 1), cs.slice(i + 1, end), opts);
    if (result.state === "cancelled") {
      unfilled++;
    } else if (result.state === "closed" && result.entry != null && result.outcome) {
      const entry = result.entry;
      const costR = (entry * costPct) / 100 / Math.abs(entry - p.stop);
      trades.push({
        time: cs[i].time,
        direction: p.direction,
        entry,
        stop: p.stop,
        r: result.r,
        costR,
        outcome: result.outcome,
        bars: result.bars,
        exitPrice: result.fills.at(-1)!.price,
        reason: result.reason,
      });
    } else break;
    // The exit/cancellation bar can generate a new signal only at its close.
    i += Math.max(1, result.consumed);
  }
  const split = warmup + Math.floor(Math.max(0, closedEnd - warmup) * 0.7);
  return summarise(trades, signals, unfilled, testedBars, costPct, cs[split]?.time ?? Infinity);
}

export function summarise(
  trades: BtTrade[],
  signals: number,
  unfilled: number,
  testedBars: number,
  costPct: number,
  recentFrom: number,
): BtResult {
  const net = (t: BtTrade) => t.r - t.costR;
  const wins = trades.filter((t) => net(t) > 0);
  const gross = trades.reduce((s, t) => s + Math.max(0, net(t)), 0);
  const loss = trades.reduce((s, t) => s + Math.max(0, -net(t)), 0);
  let eq = 0,
    peak = 0,
    dd = 0;
  for (const t of trades) {
    eq += net(t);
    peak = Math.max(peak, eq);
    dd = Math.max(dd, peak - eq);
  }
  const totalNetR = eq;
  const totalR = trades.reduce((s, t) => s + t.r, 0);
  const recent = trades.filter((t) => t.time >= recentFrom);
  const n = trades.length;
  return {
    trades,
    signals,
    unfilled,
    winRate: n ? wins.length / n : 0,
    avgR: n ? totalR / n : 0,
    totalR,
    costPct,
    recent: {
      count: recent.length,
      netR: recent.reduce((s, t) => s + net(t), 0),
      winRate: recent.length ? recent.filter((t) => net(t) > 0).length / recent.length : 0,
    },
    avgNetR: n ? totalNetR / n : 0,
    totalNetR,
    profitFactor: loss > 0 ? gross / loss : gross > 0 ? null : 0,
    maxDrawdownR: dd,
    testedBars,
  };
}

export function backtest(cs: Candle[], opts: BtOptions = {}): BtResult {
  return run(cs, makePlanAt(cs, opts), opts);
}

export type BtCell = Omit<BtResult, "trades"> & { n: number };
export type BtMatrix = Record<SetupFilter, Record<ExitStyle, BtCell>>;

/**
 * Every setup filter × exit style on the same history. The engine is run once
 * per bar and shared across all combinations, so this costs about the same as
 * a single backtest.
 */
export function backtestMatrix(
  cs: Candle[],
  opts: BtOptions = {},
): { standard: BtResult; matrix: BtMatrix } {
  const planAt = makePlanAt(cs, opts);
  const matrix = {} as BtMatrix;
  let standard: BtResult | null = null;
  for (const f of SETUP_FILTERS) {
    matrix[f.id] = {} as Record<ExitStyle, BtCell>;
    for (const e of EXIT_STYLES) {
      const res = run(cs, planAt, { ...opts, filter: f.id, exit: e.id });
      if (f.id === "all" && e.id === "split") standard = res;
      const { trades, ...rest } = res;
      matrix[f.id][e.id] = { ...rest, n: trades.length };
    }
  }
  return { standard: standard!, matrix };
}

/**
 * Win rate needed just to break even for a given reward:risk, before costs.
 * A ⅓R target needs 75% wins merely to break even — high win rates are mostly
 * a function of where profit is taken, not of skill.
 */
export function breakEvenWinRate(rewardR: number, riskR = 1): number {
  return riskR / (riskR + rewardR);
}

/** Estimated position size for a stop fill risking `riskPct`% of `account`. */
export function positionSize(account: number, riskPct: number, entry: number, stop: number) {
  const perUnit = Math.abs(entry - stop);
  if (
    ![account, riskPct, entry, stop].every((n) => Number.isFinite(n) && n > 0) ||
    riskPct > 100 ||
    !(perUnit > 0)
  )
    return null;
  const riskAmount = (account * riskPct) / 100;
  const units = riskAmount / perUnit;
  return { riskAmount, units, notional: units * entry, leverage: (units * entry) / account };
}
