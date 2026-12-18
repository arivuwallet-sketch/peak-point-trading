import { fiveOrder, holdingMinutes, tightenSteps, type ExitPlan } from "./fiveR";
import {
  sources,
  choose,
  newScreen,
  selectedRule,
  capTarget,
  type BlendDetails,
  type BlendRule,
  type Proposal,
  type Source,
} from "./combined";
import {
  newBands,
  addBar,
  tightenVwap,
  vwapDecision,
  vwapTarget,
  type BandFrame,
  type VwapSignal,
} from "./vwapStudy";
import { stepCourse, courseState, type Evidence } from "./course";
import { profile, sessionClock, signedVolume, type FlowBar, type Interval } from "./footprint";
import { netReward } from "./setup";
import { openingCandidate, openingRange, type OpeningRange } from "./opening";
import { rejectionCandidate } from "./rejection";
import { protectionPrice, screenEntry, screenOpen, winInterval } from "./precision";

import { bookDecision, bookExit, bookFrames, type BookFrame } from "./bookStudy";

import { gapFill, stepSweep, sweepState, type GapMode, type GapOrder } from "./sweep";

type Balance = NonNullable<ReturnType<typeof profile>>;
type Model =
  | "Continuation"
  | "Return to value"
  | "Opening range"
  | "Range rejection"
  | "Wave pullback"
  | "Buildup break"
  | "Body zone retest"
  | "VWAP failure test"
  | "VWAP pullback"
  | "Flip and sweep"
  | "Sweep and shift";
export type Strategy = Source | "combined";
export type Setup = {
  blend?: BlendDetails;
  model: Model;
  thesis?: string;
  vwapSignal?: VwapSignal;
  order?: GapOrder;
  evidence?: Evidence;
  probe?: { extreme: number; bars: 1 | 2 };
  screen?: { close: number; relative: number };
  maxRisk?: number;
  dir: 1 | -1;
  edge: number;
  node: number;
  stop: number;
  target: number;
  targetBasis: string;
  signal: number;
  pressure: number;
  relative: number;
};
export type Position = Setup & {
  stepStop?: number;
  warning?: string | undefined;
  trailArmed?: boolean;
  atrStop?: number;
  time: number;
  entry: number;
  risk: number;
  initialStop: number;
  exitNext: string | null;
};
export type Closed = Position & { exit: number; end: number; reason: string; net: number };
export type Reading = {
  band?: BandFrame;
  course?: ReturnType<typeof courseState>;
  liquidity?: ReturnType<typeof sweepState>;
  frame?: BookFrame | null | undefined;
  opening: OpeningRange | null;
  sessionR: number;
  balance: Balance | null;
  vwap: number | null;
  delta: number;
  cvd: number;
  relative: number;
  state: string;
  why: string;
  node: number | null;
  losses: number;
  day: string;
  bar: FlowBar | null;
};
type Options = {
  minutes: Interval;
  costPct: number;
  tick?: number;
  forming?: boolean;
  strategy?: Strategy;
  selective?: boolean;
  protect?: boolean;
  exitPlan?: ExitPlan;
  atrTrail?: boolean;
  eventTime?: number | undefined;
  gapMode?: GapMode;
  reward?: 3 | 4 | 5;
  aligned?: boolean;
};
const efficiency = (bars: FlowBar[]) => {
  const start = bars[0].open;
  const distance = bars.reduce(
    (s, b, i) => s + Math.abs(b.close - (bars[i - 1]?.close ?? start)),
    0,
  );
  return distance ? Math.abs(bars.at(-1)!.close - start) / distance : 0;
};

function candidate(
  history: FlowBar[],
  r: Reading,
  prior: Balance[],
  tick: number,
  cost: number,
): Setup | null {
  const ref = r.balance!;
  const b = history.at(-1)!;
  const prev = history.slice(-13, -1);
  const atr =
    prev.reduce(
      (s, c, i) =>
        s +
        Math.max(
          c.high - c.low,
          Math.abs(c.high - (prev[i - 1]?.close ?? c.open)),
          Math.abs(c.low - (prev[i - 1]?.close ?? c.open)),
        ),
      0,
    ) / prev.length;
  if (!(atr > 0 && b.volume > 0 && b.high > b.low && r.vwap)) {
    r.why = "No usable range or volume.";
    return null;
  }
  const outside = b.close > ref.high ? 1 : b.close < ref.low ? -1 : 0;
  r.state = outside ? (outside > 0 ? "Above value" : "Below value") : "Inside value";
  // The last bar is the retest. It cannot define the leg being tested.
  let model: Model, dir: 1 | -1, edge: number;
  const recent = prev.slice(-6);
  if (outside) {
    model = "Continuation";
    dir = outside;
    edge = dir > 0 ? ref.high : ref.low;
    if (
      dir * r.cvd <= 0 ||
      !recent.slice(-2).every((c) => dir * (c.close - edge) > 0) ||
      dir * (b.close - r.vwap) <= 0 ||
      dir * (prev.at(-1)!.close - recent[0].open) < 0.75 * atr ||
      efficiency(recent) < 0.25
    ) {
      r.why =
        "Wait for two closes beyond value, an impulse and agreement with VWAP and session delta.";
      return null;
    }
  } else {
    model = "Return to value";
    let breach = recent.length - 1;
    while (breach >= 0 && recent[breach].close >= ref.low && recent[breach].close <= ref.high)
      breach--;
    if (breach < 0 || breach === recent.length - 1) {
      r.why =
        "Wait for a failed excursion, a completed close back inside value and a separate retest.";
      return null;
    }
    dir = recent[breach].close < ref.low ? 1 : -1;
    edge = dir > 0 ? ref.low : ref.high;
    if (
      dir * (ref.poc - b.close) <= 0 ||
      !recent.slice(breach + 1).every((c) => dir * (c.close - edge) > 0)
    ) {
      r.why = "The reclaim did not hold or price has already reached the point of control.";
      return null;
    }
  }
  r.state = model + " · " + (dir > 0 ? "Long" : "Short");
  const leg = profile(recent, 12);
  const nodes =
    leg?.nodes.filter((p) => dir * (b.close - p) > 0 && dir * (p - edge) >= -0.5 * atr) ?? [];
  // Prefer the closest node to the retesting extreme, not a post-signal level.
  const extreme = dir > 0 ? b.low : b.high;
  const node = nodes.sort((x, y) => Math.abs(x - extreme) - Math.abs(y - extreme))[0];
  if (node == null) {
    r.why = "No qualifying low-volume node on the preceding six bars.";
    return null;
  }
  r.node = node;
  if (Math.abs(node - extreme) > 0.45 * atr || dir * (prev.at(-1)!.close - node) <= 0) {
    r.why = "Waiting for a pullback to the marked low-volume node from the setup side.";
    return null;
  }
  const pressure = (dir * r.delta) / b.volume;
  const closeStrength = (dir * (b.close - extreme)) / (b.high - b.low);
  if (
    pressure < 0.2 ||
    r.relative < 0.8 ||
    closeStrength < 0.6 ||
    dir * (b.close - b.open) <= 0 ||
    dir * (r.delta + signedVolume(prev.at(-1)!)) <= 0
  ) {
    r.why =
      "Retest found. Need a directional close, 20% signed pressure, positive two-bar flow in that direction and 0.8× median volume.";
    return null;
  }
  const buffer = tick > 0 ? 2 * tick : 0.12 * atr;
  const stop = extreme - dir * buffer;
  const risk = dir * (b.close - stop);
  if (risk < 0.35 * atr || risk > 2.5 * atr || stop <= 0) {
    r.why = "Stop distance falls outside the 0.35–2.5 ATR range.";
    return null;
  }
  if ((b.close * cost) / 100 > 0.1 * risk) {
    r.why = "Estimated trading cost exceeds 10% of initial risk.";
    return null;
  }
  const dest = prior
    .map((x) => x.poc)
    .filter((p) => dir * (p - b.close) > 0 && dir * (p - b.close) <= 3 * risk)
    .sort((x, y) => dir * (x - y))[0];
  const raw = model === "Return to value" ? ref.poc : (dest ?? b.close + dir * 2 * risk);
  const target =
    tick > 0 ? (dir === 1 ? Math.floor(raw / tick) : Math.ceil(raw / tick)) * tick : raw;
  const targetBasis =
    model === "Return to value"
      ? "prior session POC"
      : dest != null
        ? "next prior POC"
        : "2R projection, no prior POC within 3R";
  if (model === "Return to value" && Math.abs(target - b.close) > 4 * risk) {
    r.why = "Prior point of control is more than 4R away.";
    return null;
  }
  if (target <= 0 || netReward(b.close, stop, target, cost) < 1.3) {
    r.why = "The " + targetBasis + " offers less than 1.3R after modeled costs.";
    return null;
  }
  r.why = "Retest confirmed. Recheck stop distance and net reward at the next open.";
  return {
    model,
    dir,
    edge,
    node,
    stop,
    target,
    targetBasis,
    signal: b.time,
    pressure,
    relative: r.relative,
  };
}

const isBook = (s: Setup) => s.model === "Wave pullback" || s.model === "Buildup break";

export function openPaper(s: Setup, b: FlowBar, costPct: number): Position | null {
  if (s.order) return null;
  const risk = s.dir * (b.open - s.stop);
  if (s.vwapSignal) {
    const target = vwapTarget(b.open, s.stop, s.dir, s.vwapSignal.ticks);
    if (
      !(target > 0) ||
      s.dir * (b.open - s.edge) <= 0 ||
      risk > (s.maxRisk ?? 0) ||
      (s.model === "VWAP failure test" && s.dir * (s.vwapSignal.frame.mean - b.open) <= 0)
    )
      return null;
    s = { ...s, target };
  }
  if (
    risk <= 0 ||
    (isBook(s) && (s.dir * (b.open - s.edge) <= 0 || risk > (s.maxRisk ?? 0))) ||
    screenOpen(s, b.open) !== null ||
    ((s.model === "Range rejection" || s.model === "Body zone retest") &&
      s.dir * (b.open - s.edge) <= 0) ||
    (s.model === "Opening range" && (s.dir * (b.open - s.edge) <= 0 || risk > (s.maxRisk ?? 0))) ||
    (b.open * costPct) / 100 > 0.1 * risk ||
    netReward(b.open, s.stop, s.target, costPct) < 1.3
  )
    return null;
  return { ...s, time: b.time, entry: b.open, risk, initialStop: s.stop, exitNext: null };
}

export function managePaper(
  p: Position,
  b: FlowBar,
  costPct: number,
  confirmed: boolean,
  lastBar: boolean,
  barSeconds = 60,
  protect = false,
  tick = 0,
): Closed | null {
  const d = p.dir;
  const finish = (exit: number, reason: string): Closed => ({
    ...p,
    end: b.time,
    exit,
    reason,
    net: (d * (exit - p.entry) - (p.entry * costPct) / 100) / p.risk,
  });
  // When a resting limit fills intrabar, the bar's favorable extreme
  // might predate the fill. Credit a same-bar target only if proven by close.
  const intrabar = !!p.order && p.time === b.time && d * (b.open - p.entry) > 0;
  if (d * (b.open - p.stop) <= 0) return finish(b.open, "Opened through stop");
  if (p.exitNext) return finish(b.open, p.exitNext);
  if (!intrabar && d * (b.open - p.target) >= 0) return finish(p.target, "Target at open");
  if (d * ((d > 0 ? b.low : b.high) - p.stop) <= 0)
    return finish(
      p.stop,
      p.stepStop === p.stop
        ? "5R trailing stop"
        : p.atrStop === p.stop
          ? "ATR trailing stop"
          : d * (p.stop - p.entry) > 0
            ? "Profit stop"
            : p.stop === p.entry
              ? "Entry protection"
              : "Protective stop",
    );
  if (d * ((intrabar ? b.close : d > 0 ? b.high : b.low) - p.target) >= 0)
    return finish(p.target, p.targetBasis);
  if (!confirmed) return null;
  if (lastBar) return finish(b.close, "Session cutoff");
  const pressure = d * signedVolume(b);
  if ((!p.vwapSignal || protect) && pressure >= 0.25 * b.volume && b.volume > 0) {
    const progress = d * (b.close - p.entry);
    const improved =
      protect && progress >= 0.75 * p.risk
        ? protectionPrice(d, p.entry, p.risk, tick, costPct)
        : null;
    const next = improved ?? (progress >= p.risk ? p.entry : p.stop);
    if (d * (next - p.stop) > 0) p.stop = next;
  }
  tightenSteps(p, b.close);
  if (p.order && d * (b.close - (d > 0 ? p.order.low : p.order.high)) < 0)
    p.exitNext =
      p.model === "Flip and sweep"
        ? "Closed through the flip zone"
        : "Closed through the far gap edge";
  else if (
    p.model === "Body zone retest" &&
    p.evidence &&
    d * (b.close - (d === 1 ? p.evidence.low : p.evidence.high)) < 0
  )
    p.exitNext = "Body zone failed";
  else if (p.vwapSignal && d * (b.close - p.edge) < 0) p.exitNext = "VWAP setup level lost";
  else if (
    !p.vwapSignal &&
    !p.order &&
    !p.evidence &&
    !isBook(p) &&
    d * (b.close - p.node) < 0 &&
    pressure < 0
  )
    p.exitNext =
      p.model === "Opening range"
        ? "Opening break failed with opposing pressure"
        : p.model === "Range rejection"
          ? "Reclaimed edge lost with opposing pressure"
          : "Node failed with opposing pressure";
  else if (b.time - p.time + barSeconds >= holdingMinutes(p.blend?.plan) * 60)
    p.exitNext = holdingMinutes(p.blend?.plan) + "-minute time limit";
  return null;
}

function blank(day: string): Reading {
  return {
    day,
    opening: null,
    sessionR: 0,
    balance: null,
    vwap: null,
    delta: 0,
    cvd: 0,
    relative: 0,
    state: "Waiting",
    why: "Need a complete prior New York session with volume.",
    node: null,
    losses: 0,
    bar: null,
  };
}

// Comparisons replay the same bars several times. Reuse only the calendar
// conversion, never the input prices, signals or trade decisions.
const barClocks = new WeakMap<FlowBar, { time: number; clock: ReturnType<typeof sessionClock> }>();
function clockFor(bar: FlowBar) {
  const cached = barClocks.get(bar);
  if (cached && cached.time === bar.time) return cached.clock;
  const clock = sessionClock(bar.time);
  barClocks.set(bar, { time: bar.time, clock });
  return clock;
}

// Reconstruct from the visible feed. Never execute a signal in its own bar.
// Provisional touches are visible separately and excluded from settled stats.
export function auction(bars: FlowBar[], options: Options) {
  if (options.strategy !== "combined") return replay(bars, options);
  return combinedReplay(bars, options)({ ...selectedRule, plan: options.exitPlan ?? "standard" });
}

// Build each independent source once. Signal snapshots are captured at the
// close before any entry, rejection or exit can be observed.
export function combinedReplay(bars: FlowBar[], options: Options) {
  const signals = new Map<number, Proposal[]>();
  for (const source of sources) {
    replay(
      bars,
      {
        ...options,
        strategy: source,
        protect: false,
        selective: false,
        atrTrail: false,
        gapMode: "first",
        reward: 3,
        aligned: false,
      },
      (setup) => {
        const list = signals.get(setup.signal) ?? [];
        list.push({ source, setup: { ...setup } });
        signals.set(setup.signal, list);
      },
    );
  }
  return (rule: BlendRule) =>
    replay(
      bars,
      { ...options, strategy: "combined", protect: rule.early || !!options.protect },
      undefined,
      { signals, rule },
    );
}

function replay(
  bars: FlowBar[],
  {
    minutes,
    costPct,
    tick = 0,
    forming = true,
    strategy = "auction",
    selective = false,
    protect = false,
    atrTrail = false,
    eventTime,
    gapMode = "first",
    reward = 3,
    aligned = false,
  }: Options,
  capture?: (setup: Setup) => void,
  mix?: { signals: Map<number, Proposal[]>; rule: BlendRule },
) {
  const combined = !!mix;
  const screen = newScreen();
  let recent: Proposal[] = [];
  const seconds = minutes * 60;
  const isVwap = strategy === "bands" || strategy === "pullback";
  let bandState = newBands();
  const bandLine: BandFrame[] = [];
  const course = strategy === "body" || strategy === "flip";
  let stages = courseState();
  const sweep = strategy === "sweep";
  const books = strategy === "books";
  if (sweep && (![3, 4, 5].includes(reward) || !["first", "extreme"].includes(gapMode)))
    throw Error("Invalid gap settings.");
  let liquidity = sweepState();
  let queued = 0;
  let zoneRejected = 0;
  let frames: (BookFrame | null)[] = [];
  const waveLine: { time: number; low: number; mid: number; high: number }[] = [];
  const opening = strategy === "opening";
  const rejection = strategy === "rejection";
  const rangeBars = (rejection ? 30 : 15) / minutes;
  const openings: number[] = [];
  const used = new Set<number>();
  let quietSessions = 0;
  let filteredSignals = 0;
  let filteredOpens = 0;
  const closed: Closed[] = [];
  if (eventTime != null && !Number.isFinite(eventTime)) throw Error("Invalid event time.");
  if (!(
    Number.isFinite(costPct) &&
    costPct >= 0 &&
    costPct < 100 &&
    Number.isFinite(tick) &&
    tick >= 0
  ))
    throw Error("Invalid cost or tick.");
  const balances: Balance[] = [];
  let history: FlowBar[] = [],
    r = blank(""),
    pv = 0,
    volume = 0;
  let pending: Setup | null = null,
    position: Position | null = null,
    preview: Closed | null = null;
  let incomplete = 0,
    skipped = 0,
    paused = false,
    regular = false;
  const vwapLine: { time: number; value: number }[] = [];
  let block = false;
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i],
      clock = clockFor(b);
    regular = clock.regular;
    if (!regular) continue;
    if (r.day !== clock.day) {
      const full = history.length === 390 / minutes && history.every((x) => x.volume > 0) && !block;
      const ref = full ? profile(history) : null;
      if (opening && full && r.opening) {
        openings.unshift(r.opening.volume);
        openings.length = Math.min(5, openings.length);
      }
      used.clear();
      if (ref) {
        balances.unshift(ref);
        balances.length = Math.min(5, balances.length);
      }
      if (position) incomplete++;
      r = blank(clock.day);
      recent = [];
      screen.last = "Waiting for a confirmed setup.";
      if (isVwap) bandState = newBands();
      if (course) {
        stages = courseState();
        r.course = stages;
      }
      if (sweep) {
        liquidity = sweepState();
        r.liquidity = liquidity;
      }
      if (books || combined) {
        // Aligned rolling arrays. Only read a frame after its bar closes.
        frames = bookFrames(
          bars
            .slice(i, i + 390 / minutes)
            .filter((x) => x.time < b.time + (960 - clock.minute) * 60),
        );
      }
      r.balance = ref;
      position = null;
      pending = null;
      history = [];
      pv = 0;
      volume = 0;
      block = false;
      paused = false;
    }
    const confirmed = !forming || i < bars.length - 1;
    if (
      clock.minute !== 570 + history.length * minutes ||
      b.time % seconds !== 0 ||
      (confirmed && !books && !sweep && !course && !(b.volume > 0))
    )
      block = true;
    if (block) {
      if (position) incomplete++;
      position = null;
      pending = null;
      r.why =
        books || sweep || course
          ? "Incomplete session. Waiting for a clean New York open."
          : "Incomplete session or missing volume. Simulation paused until a clean session.";
      r.state = "Data gap";
      if (combined) screen.last = "Session interrupted. Wait for a complete new session.";
      if (isVwap) delete r.band;
      if (course) r.course = courseState();
      continue;
    }
    if (confirmed && (books || combined)) {
      r.frame = frames[history.length] ?? null;
      if (r.frame) {
        const { low, mid, high } = r.frame;
        waveLine.push({ time: b.time, low, mid, high });
      }
    }
    if (pending?.order) {
      const inEvent = eventTime != null && Math.abs(b.time - eventTime) <= 900;
      if (
        clock.minute >= (pending.model === "Flip and sweep" ? 945 : 720) ||
        b.time >= pending.order.expires ||
        inEvent
      ) {
        pending = null;
        skipped++;
        r.state = "Order cancelled";
        r.why = inEvent ? "Marked news window." : "Unfilled limit expired.";
      } else {
        position = gapFill(pending, b);
        if (position) pending = null;
      }
    } else if (pending) {
      position = openPaper(pending, b, costPct);
      if (!position) {
        skipped++;
        const reason = screenOpen(pending, b.open);
        if (reason) filteredOpens++;
        r.state = "Open rejected";
        r.why = reason ?? "Boundary, stop, cost limit or minimum reward no longer qualifies.";
      }
      pending = null;
    }
    if (position && position.time === b.time) {
      if (position.blend?.plan && position.blend.plan !== "standard") {
        if (!fiveOrder(position, costPct)) {
          position = null;
          skipped++;
          r.state = "Invalid 5R price";
          r.why = "A positive target at five times the initial risk is unavailable.";
        }
      } else capTarget(position);
    }
    if (position) {
      const exit = managePaper(
        position,
        b,
        costPct,
        confirmed,
        clock.minute + minutes >= 960,
        seconds,
        protect,
        tick,
      );
      if ((books || (combined && isBook(position))) && confirmed && !exit && !position.exitNext)
        position.exitNext = bookExit(position, b.close, r.frame ?? null);
      if (mix?.rule.confirm && confirmed && !exit) {
        const reason = position.exitNext;
        const hold = holdingMinutes(position.blend?.plan);
        if (b.time - position.time + seconds >= hold * 60)
          position.exitNext = hold + "-minute time limit";
        else if (reason && !position.warning) {
          position.warning = reason;
          position.exitNext = null;
        } else position.warning = undefined;
      }
      if (exit && !confirmed) preview = exit;
      if (exit && confirmed) {
        closed.push(exit);
        r.sessionR += exit.net;
        if (exit.net < 0) r.losses++;
        position = null;
      }
    }
    if (!confirmed) {
      if (position)
        r.why = preview
          ? "Waiting for the bar to close."
          : position.exitNext
            ? position.exitNext + ". Exit at next open."
            : books || sweep || course || isVwap
              ? "Watching stop and target. A confirmed failure exits at the next open."
              : "Watching for a stop, target or opposing pressure through the setup level.";
      break;
    }
    r.bar = b;
    r.node = null;
    r.delta = signedVolume(b);
    r.cvd += r.delta;
    const vols = history
      .slice(-20)
      .map((c) => c.volume)
      .sort((x, y) => x - y);
    r.relative =
      vols.length && vols[Math.floor(vols.length / 2)] > 0
        ? b.volume / vols[Math.floor(vols.length / 2)]
        : 0;
    pv += b.levels
      ? (b.buyValue ?? 0) + (b.sellValue ?? 0)
      : (b.volume * (b.high + b.low + b.close)) / 3;
    volume += b.volume;
    r.vwap = volume > 0 ? pv / volume : null;
    if (r.vwap !== null) vwapLine.push({ time: b.time, value: r.vwap });
    const previousBand = r.band;
    if (isVwap) {
      r.band = addBar(bandState, b);
      bandLine.push(r.band);
      if (position && !position.exitNext) tightenVwap(position, b, r.band.atr);
    }
    history.push(b);
    if ((opening || rejection) && history.length === rangeBars) {
      r.opening = openingRange(history, openings);
      if (r.balance && r.opening.ratio != null && r.opening.ratio <= 1) quietSessions++;
    }
    paused =
      combined || opening || rejection || books || sweep || course || isVwap
        ? r.sessionR <= -2
        : r.losses >= 3;
    const next = b.time + seconds;
    const nearEvent = eventTime != null && Math.abs(next - eventTime) <= 900;
    const windowClosed = clock.minute + minutes >= (combined || course || isVwap ? 945 : 720);
    if (
      pending?.order &&
      (next >= pending.order.expires ||
        windowClosed ||
        (pending.model === "Sweep and shift" && clock.minute + minutes >= 720) ||
        nearEvent)
    ) {
      pending = null;
      skipped++;
    }
    const offers = mix?.signals.get(b.time) ?? [];
    if (mix) {
      screen.offered += offers.length;
      recent = recent.filter((x) => b.time - x.setup.signal <= 900);
      if (offers.length && (position || pending)) screen.busy++;
      else if (offers.length && (nearEvent || windowClosed || paused)) screen.blocked++;
    }
    const scan: ReturnType<typeof stepSweep> | null =
      isVwap && r.band
        ? vwapDecision(
            history,
            r.band,
            previousBand,
            r.balance,
            strategy,
            tick,
            costPct,
            r.relative,
            atrTrail,
          )
        : sweep
          ? stepSweep(
              liquidity,
              history,
              seconds,
              tick,
              costPct,
              gapMode,
              reward,
              !paused && !position && !pending && !windowClosed && !nearEvent,
              aligned,
            )
          : course
            ? stepCourse(
                stages,
                history,
                minutes,
                tick,
                costPct,
                strategy,
                !paused && !position && !pending && !windowClosed && !nearEvent,
              )
            : null;
    if (paused) {
      r.state = "Session locked";
      r.why =
        combined || opening || rejection || books || sweep || course || isVwap
          ? "Realized session loss reached 2R. No more entries this session."
          : "Three net losses. No more entries this session.";
    } else if (position) {
      r.state = "Managing position";
      r.why = position.exitNext
        ? position.exitNext + ". Exit at next open."
        : combined
          ? position.warning
            ? position.warning +
              ". A second failure on the next close schedules an exit. The stop stays active."
            : "Stop and target active. Two consecutive failures or the " +
              holdingMinutes(position.blend?.plan) +
              "-minute limit schedule a next-open exit."
          : isVwap
            ? "A close through the setup level exits next open. The protective stop remains active."
            : course
              ? "Monitor stop and target. A confirmed close through the far zone edge exits at the next open."
              : sweep
                ? "Monitor stop and target. A close through the far gap edge exits at the next open."
                : books
                  ? "Exit next open on a close through the trigger or loss of the 20-bar mean with opposing MACD."
                  : "Monitor the next close for opposing pressure through the setup level.";
    } else if (mix) {
      if (nearEvent || windowClosed) {
        r.state = nearEvent ? "Event window" : "Entry window closed";
        r.why = nearEvent ? "Near the marked announcement." : "Entries stop at 15:45 ET.";
      } else if (pending?.order) {
        r.state = "Limit waiting";
        r.node = pending.node;
        r.why =
          "Waiting for a return to the " +
          (pending.model === "Flip and sweep" ? "flip zone." : "gap before noon ET.");
      } else {
        pending = choose(offers, recent, history, r, mix.rule, tick, screen);
        r.state = pending
          ? "Combined setup"
          : offers.length
            ? "Passed over"
            : "Scanning nine strategies";
        r.why = offers.length
          ? screen.last
          : "Wait for a closed-bar setup with enough confirmation and no opposing signal.";
        if (pending) r.node = pending.node;
      }
    } else if (scan) {
      if (windowClosed || nearEvent) {
        r.state = windowClosed ? "Entry window closed" : "Event window";
        r.why = windowClosed
          ? course || isVwap
            ? "No new fills from 15:45 New York time."
            : "No new fills from noon New York time."
          : "New entries paused around the marked release.";
      } else if (pending?.order) {
        r.state = "Limit waiting";
        r.why = course
          ? "Waiting for the first return to the flip zone. Cancel at expiry, 15:45 ET or the news window."
          : "The gap has not traded yet. Cancel at expiry, noon or the marked news window.";
        r.node = pending.node;
      } else {
        r.state = scan.state;
        if ((course || isVwap) && scan.state === "Cost or risk rejected") zoneRejected++;
        r.why = scan.why;
        pending = scan.setup;
        if (pending) {
          pending.relative = r.relative;
          pending.pressure = b.volume > 0 ? (pending.dir * r.delta) / b.volume : 0;
          r.node = pending.node;
        }
      }
    } else if (books) {
      r.state = "Waiting";
      if (clock.minute + minutes >= 945) {
        r.state = "Closing window";
        r.why = "No entries from 15:45 New York time.";
      } else if (eventTime != null && Math.abs(b.time + seconds - eventTime) <= 15 * 60) {
        r.state = "Event window";
        r.why = "Next open is within 15 minutes of the marked release. No new positions.";
      } else {
        const decision = bookDecision(history, r.frame ?? null, costPct, tick);
        r.node = decision.level;
        r.why = decision.why;
        pending = decision.setup;
        if (pending) {
          r.state = pending.model;
          pending.relative = r.relative;
          pending.pressure = b.volume > 0 ? (pending.dir * r.delta) / b.volume : 0;
        }
      }
    } else if (!r.balance) r.why = "Need one complete prior session with volume.";
    else if (rejection) {
      if (clock.minute + minutes >= 870) {
        r.state = "Entry window closed";
        r.why = "No new range rejections from 14:30 ET.";
      } else pending = rejectionCandidate(history, r, rangeBars, used, tick, costPct);
    } else if (opening) {
      if (clock.minute + minutes >= 660) {
        r.state = "Entry window closed";
        r.why = "No new opening-range trades from 11:00 ET.";
      } else pending = openingCandidate(history, r, rangeBars, used, tick, costPct);
    } else if (clock.minute + minutes >= 945) {
      r.state = "Closing window";
      r.why = "No entries from 15:45 New York time.";
    } else if (history.length < 13 || clock.minute + minutes < 585)
      r.why = "Building the opening range and volume baseline.";
    else pending = candidate(history, r, balances, tick, costPct);
    if (mix && !nearEvent && !windowClosed && !paused) recent.push(...offers);
    if (selective && pending && pending.signal === b.time) {
      const reason = screenEntry(pending, b, r.relative);
      if (reason) {
        // Range models spend an attempt only once the signal is queued.
        used.delete(pending.dir);
        filteredSignals++;
        pending = null;
        r.state = "Entry filtered";
        r.why = reason;
      } else {
        if (!pending.order) pending.screen = { close: b.close, relative: r.relative };
        if (!pending.order)
          r.why += " Volume and close passed. Reject a gap beyond 0.10R in the trade direction.";
      }
    }
    if (pending && pending.signal === b.time) capture?.(pending);
    if (pending && (combined || pending.order || course || isVwap) && pending.signal === b.time)
      queued++;
  }
  return {
    r,
    queued,
    zoneRejected,
    screen,
    strategy,
    selective,
    protect,
    filteredSignals,
    filteredOpens,
    quietSessions,
    position,
    closed,
    preview,
    pending,
    regular,
    paused,
    waveLine,
    vwapLine,
    bandLine,
    skipped,
    incomplete,
    ...performanceStats(closed),
  };
}

export type Auction = ReturnType<typeof auction>;

export function performanceStats(trades: Pick<Closed, "net">[]) {
  let wins = 0,
    losses = 0,
    net = 0,
    peak = 0,
    dd = 0;
  let grossProfit = 0,
    grossLoss = 0,
    streak = 0,
    maxLossStreak = 0;
  for (const { net: result } of trades) {
    if (result > 0) {
      wins++;
      grossProfit += result;
    }
    if (result < 0) {
      losses++;
      grossLoss -= result;
    }
    streak = result < 0 ? streak + 1 : 0;
    maxLossStreak = Math.max(maxLossStreak, streak);
    net += result;
    peak = Math.max(peak, net);
    dd = Math.max(dd, peak - net);
  }
  const count = trades.length;
  return {
    count,
    wins,
    losses,
    flat: count - wins - losses,
    net,
    dd,
    maxLossStreak,
    winPct: count ? (100 * wins) / count : null,
    meanR: count ? net / count : null,
    meanWinR: wins ? grossProfit / wins : null,
    meanLossR: losses ? -grossLoss / losses : null,
    winInterval: winInterval(wins, count),
    profitFactor: grossLoss ? grossProfit / grossLoss : null,
  };
}
