import { useEffect, useState } from "react";
import { fmtPrice } from "@/lib/analysis";
import { quoteTouch, ticker, type Quote } from "@/lib/quotes";

type Props = { symbol: string; side: "LONG" | "SHORT"; stop: number; target: number };

// Keep venue alerts separate from the chart model. A quote can signal
// an exit threshold but is never a confirmed fill on another venue.
export function ExitWatch({ symbol, side, stop, target }: Props) {
  const [quote, setQuote] = useState<Quote | null>(null);
  const [hit, setHit] = useState("");
  const [status, setStatus] = useState("Connecting");
  useEffect(() => {
    let socket: WebSocket | null = null;
    let retry = 0,
      delay = 1000,
      lastMessage = Date.now(),
      closed = false;
    let previous: Quote | null = null;
    const reconnect = () => {
      if (closed) return;
      setStatus("Offline, retrying");
      setQuote(null);
      retry = window.setTimeout(connect, delay);
      delay = Math.min(delay * 2, 30000);
    };
    function connect() {
      if (closed) return;
      lastMessage = Date.now();
      try {
        const ws = new WebSocket("wss://ws-feed.exchange.coinbase.com");
        socket = ws;
        ws.onopen = () => {
          if (closed) return;
          setStatus("Waiting for a fresh quote");
          ws.send(
            JSON.stringify({
              type: "subscribe",
              product_ids: [symbol],
              channels: ["ticker", "heartbeat"],
            }),
          );
        };
        ws.onmessage = (e) => {
          if (closed || typeof e.data !== "string") return;
          lastMessage = Date.now();
          const next = ticker(e.data, symbol, previous, lastMessage);
          if (!next) return;
          previous = next;
          delay = 1000;
          setQuote(next);
          const touch = quoteTouch(next, side, stop, target);
          if (touch) {
            const point = side === "LONG" ? next.bid : next.ask;
            const at = new Date(next.time).toISOString().slice(11, 19);
            setHit(
              (old) =>
                old || touch + " threshold crossed at " + fmtPrice(point) + " · " + at + " UTC",
            );
          }
        };
        ws.onerror = () => ws.close();
        ws.onclose = reconnect;
      } catch {
        reconnect();
      }
    }
    connect();
    const timer = window.setInterval(() => {
      if (previous && Date.now() - previous.time > 15000 && socket?.readyState === WebSocket.OPEN) {
        setQuote(null);
        setStatus("Quote stale");
      }
      if (Date.now() - lastMessage > 12000) socket?.close();
    }, 1000);
    return () => {
      closed = true;
      window.clearTimeout(retry);
      window.clearInterval(timer);
      socket?.close();
    };
  }, [symbol, side, stop, target]);
  return (
    <div className="space-y-1 rounded-md bg-secondary px-3 py-2 text-xs">
      <p className="font-mono">
        Coinbase ·{" "}
        {quote
          ? (side === "LONG" ? "Bid " + fmtPrice(quote.bid) : "Ask " + fmtPrice(quote.ask)) +
            " · " +
            new Date(quote.time).toISOString().slice(11, 19) +
            " UTC"
          : status}
      </p>
      {hit && (
        <div role="alert" className="font-semibold text-primary">
          {hit}
          <button type="button" onClick={() => setHit("")} className="ml-2 underline">
            Dismiss
          </button>
        </div>
      )}
      <p className="text-muted-foreground">Venue alert only. Paper fills use Yahoo chart prices.</p>
    </div>
  );
}
