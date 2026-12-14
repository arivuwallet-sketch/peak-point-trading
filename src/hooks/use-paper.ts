import { useEffect, useMemo, useState } from "react";
import type { TradePlan } from "@/lib/analysis";
import type { Candle } from "@/lib/market.functions";
import { execute } from "@/lib/execution";

type Watch = { key: string; plan: TradePlan; history: Candle[] };

export function usePaper(
  market: string,
  candles: Candle[] | undefined,
  candidate: TradePlan | undefined,
  issue: string | null,
) {
  const key = "chartsage:paper:v1:" + market;
  const [saved, setSaved] = useState<Watch | null>(null);
  const [warning, setWarning] = useState("");
  useEffect(() => {
    setWarning("");
    try {
      const value: Watch | null = JSON.parse(localStorage.getItem(key) ?? "null");
      setSaved(
        value?.key === key &&
          value.plan?.status === "ACTIVE SETUP" &&
          Array.isArray(value.history) &&
          value.history.length &&
          Array.isArray(value.plan.entryReason)
          ? value
          : null,
      );
    } catch {
      setSaved(null);
    }
  }, [key]);

  const pinned = saved?.key === key ? saved : null;
  const watch = useMemo(() => {
    if (pinned) return pinned;
    if (!candles || candidate?.status !== "ACTIVE SETUP" || issue) return null;
    return { key, plan: candidate, history: candles.slice(-121, -1) };
  }, [pinned, candles, candidate, issue, key]);
  const signal = watch?.history.at(-1)?.time;
  const result = useMemo(() => {
    if (!candles || !watch || signal == null) return null;
    const i = candles.findIndex((c) => c.time === signal);
    if (i < 0) return null;
    return execute(watch.plan, watch.history, candles.slice(i + 1), { forming: true });
  }, [watch, signal, candles]);

  function toggle() {
    const next = pinned ? null : watch;
    setSaved(next);
    setWarning("");
    try {
      if (next) localStorage.setItem(key, JSON.stringify(next));
      else localStorage.removeItem(key);
    } catch {
      setWarning("Browser storage unavailable. Changes only apply in this tab.");
    }
  }
  return { pinned: !!pinned, result, signal, plan: watch?.plan, issue, warning, toggle };
}

export type Paper = ReturnType<typeof usePaper>;
