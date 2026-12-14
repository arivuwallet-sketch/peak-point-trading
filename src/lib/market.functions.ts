import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export type Candle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export const TIMEFRAMES = ["1m", "5m", "15m", "1h", "4h", "1d", "1wk"] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];

const YAHOO: Record<Timeframe, { interval: string; range: string; group?: number }> = {
  "1m": { interval: "1m", range: "2d" },
  "5m": { interval: "5m", range: "5d" },
  "15m": { interval: "15m", range: "1mo" },
  "1h": { interval: "60m", range: "3mo" },
  "4h": { interval: "60m", range: "6mo", group: 4 * 3600 },
  "1d": { interval: "1d", range: "2y" },
  "1wk": { interval: "1wk", range: "10y" },
};

function aggregate(candles: Candle[], seconds: number): Candle[] {
  const out: Candle[] = [];
  for (const c of candles) {
    const bucket = Math.floor(c.time / seconds) * seconds;
    const last = out[out.length - 1];
    if (last && last.time === bucket) {
      last.high = Math.max(last.high, c.high);
      last.low = Math.min(last.low, c.low);
      last.close = c.close;
      last.volume += c.volume;
    } else {
      out.push({ ...c, time: bucket });
    }
  }
  return out;
}

export const getCandles = createServerFn({ method: "GET" })
  .validator((d) =>
    z
      .object({
        symbol: z.string().regex(/^[A-Za-z0-9.=^-]{1,24}$/),
        tf: z.enum(TIMEFRAMES),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const cfg = YAHOO[data.tf];
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      data.symbol.toUpperCase(),
    )}?interval=${cfg.interval}&range=${cfg.range}&includePrePost=false`;
    const res = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    if (!res.ok) throw new Error(`Market data unavailable for ${data.symbol} (${res.status})`);
    const json = (await res.json()) as {
      chart?: {
        result?: {
          meta: {
            regularMarketTime?: number;
            symbol: string;
            longName?: string;
            shortName?: string;
            currency?: string;
            instrumentType?: string;
          };
          timestamp: number[];
          indicators: {
            quote: {
              open: number[];
              high: number[];
              low: number[];
              close: number[];
              volume?: number[];
            }[];
          };
        }[];
      };
    };
    const r = json?.chart?.result?.[0];
    if (!r?.timestamp || !r.indicators?.quote?.[0] || !r.meta?.symbol)
      throw new Error(`No data found for ${data.symbol}`);
    const q = r.indicators.quote[0];
    let candles: Candle[] = [];
    for (let i = 0; i < r.timestamp.length; i++) {
      const o = q.open[i],
        h = q.high[i],
        l = q.low[i],
        c = q.close[i];
      const time = r.timestamp[i];
      if (
        ![o, h, l, c, time].every(Number.isFinite) ||
        time <= 0 ||
        l <= 0 ||
        h < Math.max(o, c) ||
        l > Math.min(o, c)
      )
        continue;
      const vol = q.volume?.[i] ?? 0;
      candles.push({
        time,
        open: o,
        high: h,
        low: l,
        close: c,
        volume: Number.isFinite(vol) && vol > 0 ? vol : 0,
      });
    }
    // Remove duplicates before aggregation to avoid counting volume twice.
    const map = new Map<number, Candle>();
    for (const c of candles) map.set(c.time, c);
    candles = [...map.values()].sort((a, b) => a.time - b.time);
    if (!candles.length) throw new Error("No valid candles returned.");
    // Yahoo can append a single timestamped quote inside an intraday bar.
    // Merge it into that bar instead of treating it as a new closed interval.
    const widths: Record<string, number> = { "1m": 60, "5m": 300, "15m": 900, "60m": 3600 };
    const width = widths[cfg.interval];
    const last = candles.at(-1)!;
    const prior = candles.at(-2);
    if (prior && width && last.time - prior.time < width) {
      prior.high = Math.max(prior.high, last.high);
      prior.low = Math.min(prior.low, last.low);
      prior.close = last.close;
      candles.pop();
    }
    if (cfg.group) candles = aggregate(candles, cfg.group);
    return {
      quoteTime: Number.isFinite(r.meta.regularMarketTime)
        ? Number(r.meta.regularMarketTime)
        : null,
      symbol: r.meta.symbol as string,
      name: (r.meta.longName || r.meta.shortName || r.meta.symbol) as string,
      currency: (r.meta.currency ?? "") as string,
      type: (r.meta.instrumentType ?? "") as string,
      candles,
    };
  });
