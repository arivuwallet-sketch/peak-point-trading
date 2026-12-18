import { useEffect, useRef } from "react";
import type { Time } from "lightweight-charts";
import { chartTheme as T } from "@/lib/chart-theme";
import { decimals } from "@/lib/analysis";
import type { FlowBar } from "@/lib/footprint";
import type { Auction } from "@/lib/auction";

export function AuctionChart({ bars, book }: { bars: FlowBar[]; book: Auction }) {
  const el = useRef<HTMLDivElement>(null);
  const view = useRef<{ from: number; to: number } | null>(null);
  useEffect(() => {
    let done = false;
    let dispose = () => {};
    void import("lightweight-charts").then((LW) => {
      if (!el.current || done || !bars.length) return;
      const chart = LW.createChart(el.current, {
        autoSize: true,
        layout: { background: { color: T.bg }, textColor: T.text, fontSize: 11 },
        grid: { vertLines: { color: T.grid }, horzLines: { color: T.grid } },
        timeScale: { timeVisible: true, secondsVisible: false },
      });
      const precision = decimals(bars.at(-1)!.close);
      const series = chart.addSeries(LW.CandlestickSeries, {
        upColor: T.up,
        downColor: T.down,
        wickUpColor: T.up,
        wickDownColor: T.down,
        borderVisible: false,
        priceFormat: { type: "price", precision, minMove: 10 ** -precision },
      });
      series.setData(
        bars.map(({ time, open, high, low, close }) => ({
          time: time as Time,
          open,
          high,
          low,
          close,
        })),
      );
      const vw = chart.addSeries(LW.LineSeries, {
        color: T.ema50,
        lineWidth: 2,
        lastValueVisible: false,
        priceLineVisible: false,
      });
      const map = new Map(book.vwapLine.map((v) => [v.time, v.value]));
      vw.setData(
        bars.map((b) => {
          const value = map.get(b.time);
          return value == null ? { time: b.time as Time } : { time: b.time as Time, value };
        }),
      );
      const isVwap = book.strategy === "bands" || book.strategy === "pullback";
      if (isVwap) {
        for (const key of ["upper", "lower"] as const) {
          const line = chart.addSeries(LW.LineSeries, {
            color: T.trail,
            lineWidth: 1,
            lineStyle: LW.LineStyle.Dashed,
            lastValueVisible: false,
            priceLineVisible: false,
          });
          const frames = new Map(book.bandLine.map((x) => [x.time, x[key]]));
          line.setData(
            bars.map((b) => {
              const value = frames.get(b.time);
              return value == null ? { time: b.time as Time } : { time: b.time as Time, value };
            }),
          );
        }
      }
      if (book.strategy === "books") {
        for (const key of ["low", "mid", "high"] as const) {
          const line = chart.addSeries(LW.LineSeries, {
            color: key === "mid" ? T.trail : T.text,
            lineWidth: 1,
            lastValueVisible: false,
            priceLineVisible: false,
          });
          const points = new Map(book.waveLine.map((x) => [x.time, x[key]]));
          line.setData(
            bars.map((b) => {
              const v = points.get(b.time);
              return v == null ? { time: b.time as Time } : { time: b.time as Time, value: v };
            }),
          );
        }
      }
      const level = (price: number, title: string, color: string, solid = false) =>
        series.createPriceLine({
          price,
          title,
          color,
          lineWidth: solid ? 2 : 1,
          lineStyle: solid ? LW.LineStyle.Solid : LW.LineStyle.Dashed,
          axisLabelVisible: true,
        });
      const { balance, node, opening } = book.r;
      if (opening) {
        level(opening.high, "OR high", T.trail);
        level(opening.low, "OR low", T.trail);
      }
      if (isVwap) {
        const setup = book.position ?? book.pending;
        if (setup) {
          level(setup.edge, setup.vwapSignal?.reference ?? "Trigger", T.text);
          if (!book.position) {
            level(setup.stop, "STOP", T.stop);
            level(setup.target, "Est. 2R", T.tp);
          }
        }
      }
      const combined = book.strategy === "combined";
      const course = book.strategy === "flip" || book.strategy === "body";
      if (
        !combined &&
        !course &&
        !isVwap &&
        balance &&
        book.strategy !== "books" &&
        book.strategy !== "sweep"
      ) {
        if (book.strategy === "auction") {
          level(balance.high, "VAH", T.text);
          level(balance.low, "VAL", T.text);
        }
        level(balance.poc, "POC", "#eab308");
      }
      const p = book.position;
      if (p) {
        level(p.entry, "FILL", T.entry, true);
        level(p.stop, "STOP", T.stop, true);
        level(p.target, "TP", T.tp, true);
      }
      if (combined) {
        const s = p ?? book.pending;
        if (s && !s.order && !s.evidence) {
          level(s.edge, "Trigger", T.trail);
          if (!p) level(s.stop, "STOP", T.stop);
        }
      }
      const order = p?.order ?? book.pending?.order;
      const z = p?.evidence ?? book.pending?.evidence ?? book.r.course?.evidence;
      if (z && !order) {
        level(z.high, "Zone high", T.trail);
        level(z.low, "Zone low", T.trail);
        if (z.shift != null) level(z.shift, "Shift", T.text);
        if (book.pending) {
          level(book.pending.stop, "STOP", T.stop);
          if (!combined) level(book.pending.target, "TP", T.tp);
        }
      }
      if (order) {
        level(order.shift, "Shift", T.text);
        level(
          order.limit === order.high ? order.low : order.high,
          course || (p ?? book.pending)?.model === "Flip and sweep" ? "Flip edge" : "Gap edge",
          T.trail,
        );
        if (!p && book.pending) {
          level(order.limit, "LIMIT", T.entry);
          level(book.pending.stop, "STOP", T.stop);
          if (!combined) level(book.pending.target, "TP", T.tp);
        }
      }
      if (!course && !isVwap && book.strategy !== "sweep" && !opening && (p?.node ?? node) != null)
        level((p?.node ?? node)!, book.strategy === "books" ? "Trigger" : "LVN", T.trail);
      const markers = book.closed.flatMap((t) => [
        {
          time: t.time as Time,
          position: "belowBar" as const,
          color: T.entry,
          shape: "circle" as const,
          text: t.dir > 0 ? "L" : "S",
        },
        {
          time: t.end as Time,
          position: "aboveBar" as const,
          color: t.net > 0 ? T.up : T.down,
          shape: "circle" as const,
          text: t.net.toFixed(1) + "R",
        },
      ]);
      LW.createSeriesMarkers(series, markers);
      chart
        .timeScale()
        .setVisibleLogicalRange(
          view.current ?? { from: Math.max(0, bars.length - 105), to: bars.length + 7 },
        );
      dispose = () => {
        const range = chart.timeScale().getVisibleLogicalRange();
        view.current =
          range && range.to >= bars.length - 1
            ? { from: bars.length + 7 - (range.to - range.from), to: bars.length + 7 }
            : range;
        chart.remove();
      };
    });
    return () => {
      done = true;
      dispose();
    };
  }, [bars, book]);
  return (
    <div
      ref={el}
      className="h-[390px] w-full sm:h-[500px]"
      role="img"
      aria-label={
        book.strategy === "combined"
          ? "Combined paper replay with VWAP, source levels, entry, stop and target"
          : book.strategy === "bands" || book.strategy === "pullback"
            ? "Session VWAP, two deviation bands, simulated entry, stop and target"
            : book.strategy === "body" || book.strategy === "flip"
              ? "Course study with price zone, simulated entry, stop and target"
              : book.strategy === "sweep"
                ? "Liquidity sweep and structure shift with gap limit, stop and target"
                : book.strategy === "books"
                  ? "34-period Wave with simulated entries, stops and targets"
                  : book.strategy !== "auction"
                    ? "Opening range with session VWAP and simulated trades"
                    : "Auction chart with session VWAP, prior value area and simulated trades"
      }
    />
  );
}
