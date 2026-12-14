import { backtest } from "./backtest";
import type { Candle } from "./market.functions";

self.onmessage = (
  e: MessageEvent<{ id: number; candles: Candle[]; higher?: Candle[]; costPct: number }>,
) => {
  const { id, candles } = e.data;
  try {
    const result = backtest(candles, { higher: e.data.higher, costPct: e.data.costPct });
    (self as unknown as Worker).postMessage({ id, result });
  } catch (err) {
    (self as unknown as Worker).postMessage({
      id,
      error: err instanceof Error ? err.message : "Test failed",
    });
  }
};
