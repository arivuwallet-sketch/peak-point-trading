import { useEffect, useRef, useState } from "react";
import type { BtResult } from "@/lib/backtest";
import type { Candle } from "@/lib/market.functions";

type State = {
  key: string;
  status: "idle" | "running" | "done" | "error";
  result: BtResult | null;
  error?: string | undefined;
};

function stamp(bars?: Candle[]) {
  const c = bars?.at(-2);
  return c && bars
    ? [
        bars.length,
        bars[0].time,
        c.time,
        c.open,
        c.high,
        c.low,
        c.close,
        c.volume,
        bars.at(-1)!.time,
      ].join("/")
    : "";
}

// Recompute only on confirmed changes. Terminating the worker cancels stale
// runs on fast symbol, timeframe or cost changes, including queued replies.
export function useTrackRecord(
  candles: Candle[] | undefined,
  market: string,
  higher: Candle[] | undefined,
  costPct: number,
) {
  const key =
    candles && candles.length > 2 && higher?.length !== 0
      ? [market, costPct, stamp(candles), stamp(higher)].join(":")
      : "";
  const [state, setState] = useState<State>({ key: "", status: "idle", result: null });
  const input = useRef({ candles, higher, costPct });
  input.current = { candles, higher, costPct };
  useEffect(() => {
    if (!key) return;
    const w = new Worker(new URL("../lib/backtest.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<{ result?: BtResult; error?: string }>) => {
      setState(
        e.data.error
          ? { key, status: "error", result: null, error: e.data.error }
          : { key, status: "done", result: e.data.result ?? null },
      );
    };
    w.onerror = () =>
      setState({
        key,
        status: "error",
        result: null,
        error: "Replay unavailable in this browser.",
      });
    w.postMessage({ id: 1, ...input.current });
    return () => w.terminate();
  }, [key]);
  return state.key === key
    ? state
    : { key, status: key ? ("running" as const) : ("idle" as const), result: null };
}
