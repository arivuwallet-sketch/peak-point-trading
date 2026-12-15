import type { Candle } from "./market.functions";

export type LevelFlow = { price: number; buy: number; sell: number };
export type FlowBar = Candle & { levels?: LevelFlow[]; buyValue?: number; sellValue?: number };
export type Interval = 1 | 5;

// One instrument, chronological prints. Side must mean initiating side.
// Reject invalid rows rather than quietly changing the signed volume.
export function parsePrints(csv: string, minutes: Interval): FlowBar[] {
  const lines = csv.trim().split(/\r?\n/);
  if (lines.shift()?.trim().toLowerCase() !== "time,price,size,aggressor")
    throw Error("Use the header time,price,size,aggressor and one instrument per file.");
  const bars: FlowBar[] = [];
  let levels = new Map<number, LevelFlow>();
  let last = -Infinity;
  for (const [i, line] of lines.entries()) {
    const fields = line.trim().split(",");
    const [stamp, p, q, side] = fields;
    const t = Date.parse(stamp),
      price = Number(p),
      size = Number(q);
    if (
      fields.length !== 4 ||
      !/^\d{4}-\d\d-\d\dT.*(Z|[+-]\d\d:\d\d)$/.test(stamp) ||
      !Number.isFinite(t) ||
      t < last ||
      !(price > 0 && size > 0 && Number.isFinite(price * size)) ||
      (side !== "buy" && side !== "sell")
    )
      throw Error("Check timestamp, order, price, size or aggressor at row " + (i + 2) + ".");
    last = t;
    const time = Math.floor(t / (60000 * minutes)) * 60 * minutes;
    let b = bars.at(-1);
    if (!b || b.time !== time) {
      b = {
        time,
        open: price,
        high: price,
        low: price,
        close: price,
        volume: 0,
        levels: [],
        buyValue: 0,
        sellValue: 0,
      };
      bars.push(b);
      levels = new Map();
    }
    b.high = Math.max(price, b.high);
    b.low = Math.min(price, b.low);
    b.close = price;
    b.volume += size;
    if (side === "buy") b.buyValue! += size * price;
    else b.sellValue! += size * price;
    let level = levels.get(price);
    if (!level) {
      level = { price, buy: 0, sell: 0 };
      levels.set(price, level);
      b.levels!.push(level);
    }
    level[side] += size;
  }
  if (!bars.length) throw Error("No trade prints in file.");
  return bars;
}

export function signedVolume(b: FlowBar) {
  if (b.levels) return b.levels.reduce((s, l) => s + l.buy - l.sell, 0);
  return b.high > b.low ? (b.volume * (2 * b.close - b.high - b.low)) / (b.high - b.low) : 0;
}

export function profile(bars: FlowBar[], bins = 48) {
  if (!bars.length) return null;
  const bottom = Math.min(...bars.map((b) => b.low)),
    top = Math.max(...bars.map((b) => b.high));
  if (!(top > bottom)) return null;
  const width = (top - bottom) / bins;
  const at = (p: number) => Math.min(bins - 1, Math.max(0, Math.floor((p - bottom) / width)));
  const v = Array<number>(bins).fill(0);
  for (const b of bars) {
    if (b.levels) {
      for (const l of b.levels) v[at(l.price)] += l.buy + l.sell;
    } else if (b.high === b.low) v[at(b.close)] += b.volume;
    else
      for (let i = at(b.low); i <= at(b.high); i++) {
        const edge = bottom + i * width;
        const overlap = Math.min(b.high, edge + width) - Math.max(b.low, edge);
        v[i] += (Math.max(0, overlap) * b.volume) / (b.high - b.low);
      }
  }
  const total = v.reduce((s, x) => s + x, 0);
  if (!(total > 0)) return null;
  const peak = v.indexOf(Math.max(...v));
  let l = peak,
    h = peak,
    mass = v[peak];
  while (mass < 0.7 * total && (l > 0 || h < bins - 1)) {
    if ((v[l - 1] ?? -1) > (v[h + 1] ?? -1)) mass += v[--l];
    else mass += v[++h];
  }
  const nodes: number[] = [];
  for (let i = 1; i < bins - 1; i++) {
    if (
      v[i] < total / bins &&
      v[i] <= v[i - 1] &&
      v[i] <= v[i + 1] &&
      v[i] < Math.max(v[i - 1], v[i + 1])
    )
      nodes.push(bottom + (i + 0.5) * width);
  }
  return {
    poc: bottom + (peak + 0.5) * width,
    low: bottom + l * width,
    high: bottom + (h + 1) * width,
    nodes,
    total,
  };
}

const ny = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hourCycle: "h23",
  hour: "2-digit",
  minute: "2-digit",
  month: "2-digit",
  day: "2-digit",
  year: "numeric",
  weekday: "short",
});
export function sessionClock(time: number) {
  const parts = Object.fromEntries(ny.formatToParts(time * 1000).map((x) => [x.type, x.value]));
  const minute = Number(parts["hour"]) * 60 + Number(parts["minute"]);
  return {
    day: [parts["year"], parts["month"], parts["day"]].join("-"),
    minute,
    regular: !["Sat", "Sun"].includes(parts["weekday"]) && minute >= 570 && minute < 960,
  };
}

export function minuteBars(csv: string, minutes: Interval) {
  return readMinutes(csv, minutes).bars;
}

// An explicit policy for whole-unit stock/futures samples, never applied to
// signed prints or to feeds where fractional volume may be normal.
export function readMinutes(csv: string, minutes: Interval, wholeUnits = false) {
  const lines = csv.trim().split(/\r?\n/);
  if (lines.shift() !== "datetime,open,high,low,close,volume")
    throw Error("Expected minute OHLCV or signed prints.");
  let quarantined = 0,
    last = 0,
    bucket: FlowBar | undefined,
    n = 0;
  const bars: FlowBar[] = [];
  for (const line of lines) {
    const [date, ...nums] = line.split(",");
    const time = Date.parse(date) / 1000;
    const [open, high, low, close, volume] = nums.map(Number);
    if (
      !/(Z|[+-]\d\d:\d\d)$/.test(date) ||
      time <= last ||
      !Number.isFinite(time) ||
      time % 60 ||
      nums.length !== 5 ||
      nums.some((v) => !v.trim() || !Number.isFinite(Number(v)))
    )
      throw Error("Invalid or unordered minute at " + date);
    last = time;
    const invalid =
      low <= 0 || high < Math.max(open, close) || low > Math.min(open, close) || volume < 0;
    if (wholeUnits && (invalid || !Number.isInteger(volume) || high > 1.04 * low)) {
      // Never replace a price or compress timestamps. An incomplete group is
      // omitted, so the regular-session gap check will suspend simulation.
      quarantined++;
      continue;
    }
    if (invalid) throw Error("Invalid or unordered minute at " + date);
    const start = Math.floor(time / (minutes * 60)) * minutes * 60;
    if (bucket?.time !== start) {
      bucket = { time: start, open, high, low, close, volume };
      n = 1;
    } else {
      bucket.high = Math.max(bucket.high, high);
      bucket.low = Math.min(bucket.low, low);
      bucket.close = close;
      bucket.volume += volume;
      n++;
    }
    if (n === minutes) bars.push(bucket);
  }
  if (!bars.length) throw Error("No complete intervals in file.");
  return { bars, quarantined };
}
