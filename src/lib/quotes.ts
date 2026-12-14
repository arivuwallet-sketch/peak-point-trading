export const streamedPairs = new Set(["BTC-USD", "ETH-USD", "SOL-USD", "XRP-USD"]);
export type Quote = { bid: number; ask: number; time: number; sequence: number };
export function ticker(
  data: string,
  symbol: string,
  previous: Quote | null,
  now: number,
): Quote | null {
  try {
    const msg = JSON.parse(data);
    if (msg?.type !== "ticker" || msg.product_id !== symbol) return null;
    const bid = Number(msg.best_bid),
      ask = Number(msg.best_ask),
      time = Date.parse(msg.time);
    const sequence = msg.sequence;
    if (
      !Number.isSafeInteger(sequence) ||
      sequence <= 0 ||
      !Number.isFinite(time) ||
      !(bid > 0 && ask >= bid && Number.isFinite(ask)) ||
      time < now - 15000 ||
      time > now + 3000 ||
      (previous && (sequence <= previous.sequence || time < previous.time))
    )
      return null;
    return { bid, ask, time, sequence };
  } catch {
    return null;
  }
}

export function quoteTouch(q: Quote, side: "LONG" | "SHORT", stop: number, target: number) {
  const long = side === "LONG";
  const price = long ? q.bid : q.ask;
  if (long ? price <= stop : price >= stop) return "Stop";
  if (long ? price >= target : price <= target) return "Take profit";
  return null;
}
