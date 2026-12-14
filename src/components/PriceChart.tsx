import type { Paper } from "@/hooks/use-paper";
import { useEffect, useRef } from "react";
import type { Time } from "lightweight-charts";
import type { Candle } from "@/lib/market.functions";
import type { Analysis } from "@/lib/analysis";
import { decimals } from "@/lib/analysis";
import { chartTheme as T } from "@/lib/chart-theme";

export function PriceChart({
  candles,
  analysis,
  paper,
}: {
  candles: Candle[];
  analysis: Analysis;
  paper: Paper;
}) {
  const p = paper.plan;
  const result = paper.result;
  const tracking = !!p && !!result && (result.state === "pending" || result.state === "open");
  const ref = useRef<HTMLDivElement>(null);
  const visibleRange = useRef<{ from: number; to: number } | null>(null);

  useEffect(() => {
    let disposed = false;
    let cleanup = () => {};
    (async () => {
      const LW = await import("lightweight-charts");
      if (disposed || !ref.current) return;
      const el = ref.current;
      const chart = LW.createChart(el, {
        width: el.clientWidth,
        height: el.clientHeight,
        localization: { locale: "en-US" },
        layout: {
          background: { color: T.bg },
          textColor: T.text,
          fontFamily: "IBM Plex Mono, monospace",
          fontSize: 11,
        },
        grid: { vertLines: { color: T.grid }, horzLines: { color: T.grid } },
        crosshair: { mode: LW.CrosshairMode.Normal },
        rightPriceScale: { borderColor: T.grid },
        timeScale: { borderColor: T.grid, timeVisible: true, secondsVisible: false },
      });
      const prec = decimals(analysis.price);
      const pf = { type: "price" as const, precision: prec, minMove: 1 / 10 ** prec };
      const s = chart.addSeries(LW.CandlestickSeries, {
        upColor: T.up,
        downColor: T.down,
        wickUpColor: T.up,
        wickDownColor: T.down,
        borderVisible: false,
        priceFormat: pf,
      });
      s.setData(
        candles.map((c) => ({
          time: c.time as Time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        })),
      );
      const line = (vals: number[], color: string, from: number) => {
        const l = chart.addSeries(LW.LineSeries, {
          color,
          lineWidth: 1,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        });
        const offset = candles.length - 1 - vals.length;
        l.setData(
          vals
            .slice(from)
            .map((value, i) => ({
              time: candles[offset + from + i].time as Time,
              value,
            }))
            .filter((point) => Number.isFinite(point.value)),
        );
      };
      line(analysis.series.ema20, T.ema20, 20);
      line(analysis.series.ema50, T.ema50, 50);
      if (candles.length > 200) line(analysis.series.ema200, T.ema200, 200);
      if (analysis.indicators.vwap != null) line(analysis.series.vwap, "#f97316", 20);
      line(analysis.series.supertrend, "#14b8a6", 11);

      for (const p of analysis.pools)
        s.createPriceLine({
          price: p.price,
          color: "#c084fc",
          lineWidth: 1,
          lineStyle: LW.LineStyle.Dashed,
          axisLabelVisible: false,
          title: p.kind === "equal-highs" ? "BSL" : "SSL",
        });
      if (analysis.profile) {
        s.createPriceLine({
          price: analysis.profile.poc,
          color: "#eab308",
          lineWidth: 1,
          lineStyle: LW.LineStyle.Solid,
          axisLabelVisible: false,
          title: "POC",
        });
        s.createPriceLine({
          price: analysis.profile.vah,
          color: "#eab308",
          lineWidth: 1,
          lineStyle: LW.LineStyle.SparseDotted,
          axisLabelVisible: false,
          title: "VAH",
        });
        s.createPriceLine({
          price: analysis.profile.val,
          color: "#eab308",
          lineWidth: 1,
          lineStyle: LW.LineStyle.SparseDotted,
          axisLabelVisible: false,
          title: "VAL",
        });
      }

      for (const lv of analysis.levels)
        s.createPriceLine({
          price: lv.price,
          color: T.level,
          lineWidth: 1,
          lineStyle: LW.LineStyle.Dotted,
          axisLabelVisible: false,
          title: lv.kind === "support" ? "S" : "R",
        });
      for (const z of analysis.zones) {
        const col = z.bias === "bull" ? T.up : T.down;
        const t =
          z.kind === "BREAKER"
            ? "BB"
            : z.kind === "DEMAND"
              ? "DZ"
              : z.kind === "SUPPLY"
                ? "SZ"
                : z.kind;
        s.createPriceLine({
          price: z.top,
          color: col,
          lineWidth: 1,
          lineStyle: LW.LineStyle.LargeDashed,
          axisLabelVisible: false,
          title: t,
        });
        s.createPriceLine({
          price: z.bottom,
          color: col,
          lineWidth: 1,
          lineStyle: LW.LineStyle.LargeDashed,
          axisLabelVisible: false,
          title: "",
        });
      }
      const pl = (price: number, color: string, title: string, style = LW.LineStyle.Solid) =>
        s.createPriceLine({
          price,
          color,
          lineWidth: 2,
          lineStyle: style,
          axisLabelVisible: true,
          title,
        });
      if (tracking) {
        pl(result.entry ?? p.entry, T.entry, result.entry == null ? "LIMIT" : "FILL");
        const tightened = result.stop !== p.stop;
        pl(result.stop, tightened ? T.trail : T.stop, tightened ? "TRAIL" : "SL");
        [p.tp1, p.tp2, p.tp3].forEach((value, i) => {
          if (i >= result.fills.length) pl(value, T.tp, "TP" + (i + 1), LW.LineStyle.Dashed);
        });
      }

      const times = new Set(candles.map((c) => c.time));
      LW.createSeriesMarkers(
        s,
        analysis.markers
          .filter((m) => times.has(m.time))
          .sort((a, b) => a.time - b.time)
          .map((m) => ({
            time: m.time as Time,
            position: m.position,
            color: m.bias === "bull" ? T.up : m.bias === "bear" ? T.down : T.text,
            shape: m.bias === "bull" ? "arrowUp" : m.bias === "bear" ? "arrowDown" : "circle",
            text: m.text,
            size: m.bias === "neutral" ? 0.4 : 1,
          })),
      );
      chart.timeScale().setVisibleLogicalRange(
        visibleRange.current ?? {
          from: Math.max(0, candles.length - 150),
          to: candles.length + 8,
        },
      );
      const ro = new ResizeObserver(() =>
        chart.applyOptions({ width: el.clientWidth, height: el.clientHeight }),
      );
      ro.observe(el);
      cleanup = () => {
        const view = chart.timeScale().getVisibleLogicalRange();
        // Stay on the latest candle if following price, retain manual pans.
        visibleRange.current =
          view && view.to >= candles.length - 1
            ? { from: candles.length + 8 - (view.to - view.from), to: candles.length + 8 }
            : view;
        ro.disconnect();
        chart.remove();
      };
    })();
    return () => {
      disposed = true;
      cleanup();
    };
  }, [candles, analysis, p, result, tracking]);

  return (
    <div
      ref={ref}
      role="img"
      aria-label={
        tracking
          ? `Price chart, paper entry ${result.entry ?? p.entry}, stop ${result.stop}, next target ${result.nextTarget}`
          : `Chart of ${candles.length} candles. No open paper setup.`
      }
      className="h-full w-full"
    />
  );
}
