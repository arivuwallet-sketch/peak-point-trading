# Opening range scalping research

**Status · experimental paper simulation.** Select **Nasdaq futures · 5m**, choose **Opening range · 15m** and click **Replay NQ sample**. Expand a trade in the history to see its setup and target basis. Switch back to **Auction retest** to compare the same history. Changing models, interval, fees or available history reconstructs the paper book. No orders are placed.

The 15-minute label describes the range. The 1m or 5m setting determines the bars used for confirmation and exits. A history with fewer than three complete earlier sessions cannot produce a signal. Yahoo's five-day intraday window can leave very few eligible days. A missing session cannot always be distinguished from an exchange holiday.

## What informed the rules

- [Al Brooks, Trading Price Action Trading Ranges](https://books.google.com/books/about/Trading_Price_Action_Trading_Ranges.html?id=VO18tAEACAAJ) discusses transitions from ranges into trends. His [webinar slides on distinguishing strong legs in ranges and trends, PDF](https://www.brookstradingcourse.com/wp-content/uploads/2016/05/Al-Brooks-Webinar-Distinguishing-Strong-Legs-TR-vs-Trends-May-3-2016.pdf) discuss follow-through. The new model requires a second advancing close and rejects a return inside the range at entry.
- [Zarattini, Barbon and Aziz, A Profitable Day Trading Strategy for the U.S. Equity Market, PDF](https://www.alexandria.unisg.ch/server/api/core/bitstreams/3c2989c4-688d-4d78-8a71-f02690990d51/content#page=14) compares the first five minutes of stock volume with 14 preceding openings and ranks stocks. Peak Point compares one instrument's first 15 minutes with the median of its last three to five full sessions. This shorter history fits the existing feed. The paper's published performance does not transfer to these settings or to futures.
- [Fabio Valentini's public auction strategy](https://www.chartfanatics.com/strategies/auction-market-strategy) informs the existing [auction retest](auction.md). The new model uses VWAP and directional pressure as checks. Candles estimate pressure from close location. Only signed prints supply actual initiating volume. No claim is made about reproducing a trader's execution.
- [CME trade plan guidance](https://www.cmegroup.com/education/courses/building-a-trade-plan/risk-management-and-your-trade-plan) motivates explicit risk boundaries. The lock and threshold values here are original engineering choices. [Bob Volman's Forex Price Action Scalping](https://books.google.com/books/about/Forex_Price_Action_Scalping.html?id=1xObtgAACAAJ) is additional reading on entry and exit decisions. Book references use publicly available descriptions and excerpts. They do not imply access to the complete books.

## From signal to exit

1. Freeze the New York high, low and volume over 09:30–09:45 ET. Skip the session if opening volume is at or below the historical median. A prior complete, usable session and continuous current data are required.
2. Wait for a close from inside the range to outside. The breakout and following candle must have bodies in the breakout direction. The second close must advance farther and agree with session VWAP. The first candle must have aligned pressure and the second at least 20% aligned pressure. A failed sequence must reset inside the range.
3. Place the proposed stop beyond the broken edge and both candles' extremes by one tick, or 2% of range width if tick size is unknown. Reject risk larger than the range. Project a target at twice the distance between confirmation close and stop, rounded toward entry for a configured tick. At confirmation and again at next open require costs at most 10% of stop distance and reward after cost divided by risk including cost of at least 1.3.
4. Simulate the next open only if it remains beyond the broken level and within the risk limit. Each queued signal uses one directional attempt even if the open is rejected. No new entries from 11:00 ET. Lock after a realized session loss of 2R. Gaps and fees can push losses beyond that level.
5. Apply stop and target to the entry bar too. A gap through a stop fills at the open. If an otherwise ambiguous bar hits both levels, charge the stop. Tighten to entry after a confirmed close at least 1R favorable with 25% aligned pressure. Costs still apply. A close back through the edge with adverse pressure or a 30-minute timeout schedules an exit at next open. A forming bar may show a provisional touch. Settled results wait for confirmation.

## Examples from the five-minute NQ replay

- **14 April 2026, 14:15 UTC** · Long at 26,056.00 after a break above 26,035.75. Opening volume was 1.21× its median and estimated directional pressure was 88%. Stop 25,999.75 and target 26,168.50. The 30-minute limit closed the position at 26,067.50 for **+0.16R** after costs.
- **28 April 2026, 14:55 UTC** · Short at 27,309.00 below 27,349.25 on 1.40× opening volume and 38% estimated directional pressure. Stop 27,394.75 and target 27,137.50. Price reclaimed the boundary with opposing pressure. The next open at 27,372.25 produced **−0.77R**.

## Results at 0.01% round-trip cost

One R is the distance from entry to original stop. Each result deducts the modeled round-trip cost once. Wins require positive net R. Flat trades count in the denominator. Drawdown measures the peak-to-trough drop in cumulative closed R, excluding unrealized exposure. Profit factor divides gross winning R by absolute losing R. No trades means an undefined win rate.

| Market | Model | Wins / trades | Win rate | Net R | Drawdown R | Longest losing streak | Double cost, same fills R |
|---|---|---:|---:|---:|---:|---:|---:|
| NQ 5m | Auction | 19 / 42 | 45.2% | +1.31 | 7.25 | 5 | -1.33 |
| NQ 5m | Opening | 12 / 24 | 50.0% | +2.76 | 2.30 | 3 | +1.95 |
| ES 5m | Auction | 11 / 26 | 42.3% | -2.90 | 5.31 | 4 | -4.82 |
| ES 5m | Opening | 5 / 14 | 35.7% | -0.86 | 3.22 | 5 | -1.59 |
| NQ 1m | Auction | 19 / 72 | 26.4% | -7.52 | 13.93 | 12 | -13.19 |
| NQ 1m | Opening | 11 / 34 | 32.4% | -2.41 | 6.12 | 6 | -4.28 |
| ES 1m | Auction | 4 / 22 | 18.2% | -9.93 | 9.93 | 8 | -11.78 |
| ES 1m | Opening | 4 / 14 | 28.6% | -1.53 | 4.80 | 5 | -2.54 |
| AAPL 5m | Auction | 27 / 86 | 31.4% | -19.73 | 22.98 | 9 | -24.05 |
| AAPL 5m | Opening | 4 / 13 | 30.8% | +0.95 | 4.50 | 8 | +0.66 |
| NVDA 5m | Auction | 44 / 101 | 43.6% | +10.91 | 10.34 | 7 | +6.69 |
| NVDA 5m | Opening | 5 / 17 | 29.4% | -0.93 | 2.88 | 4 | -1.15 |

The last column charges twice the original cost against exactly the same fills. The following date split uses July 15, 2026 ET as the start of the later period. These are historical slices of the same files. Interrupted positions are excluded from settled metrics.

| Market | Model | Earlier net R | Later wins / trades | Later net R | Opening volume skips | Rejected opens | Interrupted positions |
|---|---|---:|---:|---:|---:|---:|---:|
| NQ 5m | Auction | -1.42 | 6 / 12 | +2.73 | — | 1 | 0 |
| NQ 5m | Opening | +1.64 | 5 / 10 | +1.12 | 54 | 0 | 0 |
| ES 5m | Auction | +0.20 | 3 / 9 | -3.10 | — | 1 | 0 |
| ES 5m | Opening | -2.14 | 1 / 2 | +1.28 | 50 | 0 | 0 |
| NQ 1m | Auction | -5.61 | 4 / 17 | -1.91 | — | 2 | 0 |
| NQ 1m | Opening | -4.68 | 4 / 11 | +2.27 | 54 | 0 | 0 |
| ES 1m | Auction | -6.68 | 0 / 3 | -3.26 | — | 1 | 0 |
| ES 1m | Opening | -2.40 | 2 / 4 | +0.86 | 50 | 1 | 0 |
| AAPL 5m | Auction | -10.09 | 7 / 31 | -9.64 | — | 0 | 1 |
| AAPL 5m | Opening | -2.64 | 3 / 5 | +3.60 | 67 | 0 | 0 |
| NVDA 5m | Auction | +3.34 | 16 / 33 | +7.57 | — | 0 | 0 |
| NVDA 5m | Opening | -0.28 | 1 / 4 | -0.65 | 66 | 0 | 0 |

### Entry filters recalculated at each cost

Higher costs can disqualify trades. The changing trade count explains why these results differ from the fixed-fill comparison.

| Market | 0.005% trades | 0.005% net R | 0.01% trades | 0.01% net R | 0.02% trades | 0.02% net R |
|---|---:|---:|---:|---:|---:|---:|
| NQ 5m Auction | 74 | -2.10 | 42 | +1.31 | 14 | -3.63 |
| NQ 5m Opening | 24 | +3.16 | 24 | +2.76 | 22 | +1.29 |
| ES 5m Auction | 70 | -10.03 | 26 | -2.90 | 5 | +0.97 |
| ES 5m Opening | 15 | -1.56 | 14 | -0.86 | 7 | -2.65 |
| NQ 1m Auction | 205 | -18.27 | 72 | -7.52 | 8 | +4.20 |
| NQ 1m Opening | 38 | -3.13 | 34 | -2.41 | 11 | -0.21 |
| ES 1m Auction | 109 | -26.88 | 22 | -9.93 | 1 | -1.09 |
| ES 1m Opening | 34 | -0.37 | 14 | -1.53 | 2 | +1.24 |

Only NQ 5m improved both win rate and net R while finishing profitable in this comparison. Even there the later slice earned less than the original strategy. Apple had eight successive losses despite positive total R. The extra stock checks used the same rules without tuning. These small, overlapping samples cannot establish reliable profitability or a guaranteed win rate. The default remains Auction retest.

## Reproduce

Use the pinned [NQ and ES source files and hashes](auction.md#reproduce) covering April 1 through September 2, 2026. The additional files each contain 49,525 rows from March 26 through September 25, 2026.

- [AAPL_1m.csv](https://raw.githubusercontent.com/getdata-finance/aapl-1m-ohlcv-stocks-historical-data/86b8131e5558dd59f3b4be1277c177da2be1555c/AAPL_1m.csv) · Git blob `fc231e8ba8ab6fd0baf22318b80c95d1df5f6851`
- [NVDA_1m.csv](https://raw.githubusercontent.com/getdata-finance/nvda-1m-ohlcv-stocks-historical-data/b37b17aec8295d57ea80720d6b381d184710fb72/NVDA_1m.csv) · Git blob `df74de0d1047c3182dbd8b5a0cc1eec965905ee2`

All four GetData file hashes matched. The samples are third-party OHLCV. Their underlying venue coverage, volume units and adjustments are unverified. They do not provide spreads, depth, fill probabilities, latency or actual brokerage costs. No live trades were tested.

Use Node 22.18 or later. Replace `opening` with `auction` for the baseline. Use interval 1 or 5 and round-trip percent 0.005, 0.01 or 0.02. The optional final argument partitions results by entry day in New York without restarting the simulation.

```sh
node scripts/auction-replay.mjs NQ_1m.csv 5 0.01 0.25 opening 2026-07-15
node scripts/auction-replay.mjs ES_1m.csv 5 0.01 0.25 opening 2026-07-15
node scripts/auction-replay.mjs AAPL_1m.csv 5 0.01 0 opening 2026-07-15
node scripts/auction-replay.mjs NVDA_1m.csv 5 0.01 0 opening 2026-07-15
```

Verification used Node 24.24.0. A local assertion harness ran 67 TypeScript engine checks, including ten new tests. For all 86 opening-range NQ and ES trades at 0.01%, replay ending at each signal reproduced the stop and target. Replay ending at each exit reproduced all settled trades to that point. Both changed TSX components transpiled and five desk states passed mocked rendering checks. Registry access was unavailable, so a full dependency install, Vitest, production build, type check and live browser test remain unverified for this revision.
