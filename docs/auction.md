# Intraday auction scalper

This experimental paper simulator adapts two public concepts from [Fabio Valentini's auction strategy](https://www.chartfanatics.com/strategies/auction-market-strategy) and [his order-flow class](https://www.chartacademy.com/masterclass/complete-order-flow-trading-system). It applies original deterministic rules. It cannot reproduce a discretionary trader's decisions, record or execution. No broker orders are sent.

## Use the desk

Choose **Nasdaq futures · 5m** or select a symbol and **Auction scalper**. Use a market with regular New York trading hours and reported volume. Yahoo data refreshes approximately every ten seconds while active. Delayed or missing quotes are labeled historical. The model reconstructs trades from loaded bars, so changes to history, cost or interval can change simulated trades. It does not maintain a brokerage position. The earlier Chart analysis mode and its pinned tickets remain separate.

**Replay NQ sample** loads an archived one-minute file from GitHub and groups complete bars at the selected interval. The price chart shows prior value area high and low, the point of control, session volume-weighted average price, a low-volume node when identified, and the paper position's current levels. The L and S markers locate simulated entries. Exit markers give net R.

Use **Replay a CSV** for a local file. Select the interval before loading it. Use a single instrument, chronological rows, a time zone in each timestamp, complete sessions and a completed final bar. The browser checks row structure, not provenance. A missing trade inside a candle cannot be detected. For contracts with a quarter-point increment check **0.25 tick**. The live NQ and ES symbols and the built-in historical sample use that increment automatically. Other prices use a volatility buffer without exchange rounding.

- Signed prints use the header `time,price,size,aggressor` and values like `2026-04-02T13:30:01Z,24500,2,buy`. The side must be the initiating buyer or seller. Trade volume is accumulated by price and side for the footprint, profile, VWAP and cumulative delta. The last completed bar shows the footprint.
- Minute bars use `datetime,open,high,low,close,volume`. The Yahoo and historical bar models distribute each candle's volume uniformly across its range and approximate pressure from the close's location. They cannot measure actual bid/ask aggression, order book imbalance or individual large trades. VWAP uses typical candle prices.

## Trading rules

The desk uses the weekday 09:30–16:00 New York window with daylight saving adjustment. It needs a complete previous session with positive volume. Missing regular intervals or volume pause the simulation and any interrupted position is counted separately. There is no exchange holiday calendar. Early closes, partial history or a rolling data window can affect results. A 48-bin profile expands from the highest-volume bin until it covers 70% of prior volume.

1. **Continuation** requires two closes outside the prior area, displacement, directional efficiency and aligned session VWAP and cumulative delta. **Return to value** requires a breach followed by an already completed reclaim. Both require a separate retest of a low-volume node in a 12-bin profile of the six preceding candles.
2. A directional body must close at least 60% of the way through its range. Signed pressure must be at least 20% of volume in the desired direction with positive directional flow across two bars and at least 0.8× recent median volume. The current candle never defines the node being tested.
3. Enter on the next open only if at least 1.3R of estimated net reward remains and estimated round-trip cost is at most 10% of initial risk. The protective stop goes beyond the retest extreme by two ticks or 0.12 ATR. Continuations target the nearest prior control price within 3R, falling back to a 2R projection. Reversions target the preceding control price, skipping distances above 4R.
4. A favorable close of at least 1R with at least 25% directional pressure tightens the stop to entry. Trading costs still apply. Adverse flow through the node or a 30-minute time limit queues a next-open exit. The entry interval counts toward elapsed time. The session cutoff exits any remainder. No entries from 15:45 onward. Three net losses lock the session.
5. Intrabar stop and profit events are provisional until confirmation. A gap through the stop uses the worse open. Ambiguous bars prioritize the protective stop after evaluating the open. Even uploaded prints are grouped into bars for this simulation, so exact trade-by-trade execution is not reconstructed.

## Replay evidence

Each GetData sample contained 55,440 one-minute bars dated April 1 through September 2, 2026 UTC. The files were verified by Git blob hash. The NQ sample informed development. ES was a second instrument check over the same dates. These short, correlated samples cannot establish future profitability. Neither file contained signed prints.

| Market | Interval | Round-trip cost | Trades | Wins | Win rate | Net R | Maximum drawdown in R |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| NQ | 5m | 0.005% | 74 | 31 | 41.89% | −2.10 | 11.22 |
| NQ | 5m | 0.010% | 42 | 19 | 45.24% | +1.31 | 7.25 |
| NQ | 5m | 0.020% | 14 | 5 | 35.71% | −3.63 | 6.30 |
| NQ | 1m | 0.010% | 72 | 19 | 26.39% | −7.52 | 13.93 |
| ES | 5m | 0.005% | 70 | 24 | 34.29% | −10.03 | 12.40 |
| ES | 5m | 0.010% | 26 | 11 | 42.31% | −2.90 | 5.31 |
| ES | 5m | 0.020% | 5 | 2 | 40.00% | +0.97 | 1.64 |
| ES | 1m | 0.010% | 22 | 4 | 18.18% | −9.93 | 9.93 |

One R is the distance from simulated entry to original stop. Win rate counts profitable trades after modeled costs. The fee input changes eligibility, so different cost runs can take different trades. At 0.05% neither market produced a qualifying trade on either interval. Simulated fills omit queue position, depth and latency. Costs are assumptions rather than broker quotes. The one-minute results were negative at the default 0.01% on both markets. The five-minute results were inconsistent.

### Reproduce

Download [NQ_1m.csv](https://raw.githubusercontent.com/getdata-finance/nq-1m-ohlcv-stocks-historical-data/41366a5861230b7b923e0985f28e093325946dc8/NQ_1m.csv) and [ES_1m.csv](https://raw.githubusercontent.com/getdata-finance/es-1m-ohlcv-stocks-historical-data/0908875a9f414e56c1d5117166965b21175774ed/ES_1m.csv). Their Git blob hashes are `c9d95cc1dbc20dc8aa23d253b8adef24f0cd7b7e` and `db82f65ebe7707a0bc9587b56c15c3e2fcca1a3f`. Run with Node 22.18 or newer. Arguments are input file, minutes, round-trip percent and tick size. Set tick size to zero for a volatility buffer.

```sh
node scripts/auction-replay.mjs NQ_1m.csv 5 0.01 0.25
node scripts/auction-replay.mjs ES_1m.csv 5 0.01 0.25
node scripts/auction-replay.mjs NQ_1m.csv 1 0.01 0.25
node scripts/auction-replay.mjs ES_1m.csv 1 0.01 0.25
```

The production build and application type check used the available local dependencies described in [the earlier report](replay.md). The Node assertion harness passed 57 engine checks. React server rendering was checked for empty, open-position and completed-trade states. Five historical prefixes reproduced the corresponding settled trades. No live network or browser interaction test was completed.
