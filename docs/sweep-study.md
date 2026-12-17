# The 09:30 sweep and shift study

**The one-minute results depend heavily on costs.** With the nearest gap and a 3R target, Nasdaq futures (NQ) gained 7.90R and S&P futures (ES) lost 3.50R at a 0.01% round-trip charge. At 0.02%, both lost money. The first run had 15 winners across 59 completed one-minute simulations (25.42%). Nothing here supports a near-100% win rate. This is an optional paper study with no broker connection.

## How to read the chart

1. Open **Auction scalper**, choose **1m** or **5m**, then **09:30 · Sweep and shift**. Use **Replay NQ sample** or import a timestamped file. For the published futures run, use a 0.25 tick, whole-unit screening, 0.01% costs and no optional filters or manual events.
2. Follow the reason beside the chart. A sweep identifies the level crossed and reclaimed. A shift requires a later bar close. With a qualifying gap, the chart marks the limit, far edge, shift, stop and take profit. An unfilled order can expire.
3. Choose **Nearest** or **Deepest** to test different gaps on the same move. Pick a gross target of 3, 4 or 5 times initial risk. The optional trend and price-zone check uses only pre-sweep bars. It produced no completed trades in this study.
4. Watch for a provisional touch on a forming candle. A price feed may be delayed. A bar timestamp refers to the start of its interval. The precise intrabar fill time is unknown. Open the journal row for the sweep and shift times in UTC, gap prices, entry, original stop, target, exit reason and return after cost.
5. Compare the two cost levels in the sweep panel. The higher-cost run recalculates which setups qualify. The general strategy comparison also offers a separate fixed-fill sensitivity measure that subtracts extra fees on the original trades.

## What came from the videos

I sampled the 39 Faiz SMC course videos and examined the updated New York model and examples in greater detail. This is a selective implementation of one lesson sequence. Timestamps are approximate, within each video. The source videos stay outside the repository.

| Section | Observation | Treatment |
| --- | --- | --- |
| SMC Basics 3, 5 and 7, around 04:05, 04:54 and 02:05 respectively | Swing structure, pools of liquidity and imbalance | Confirmed pivots and a three-bar gap provide objective proxies. |
| Trading Strategies 21, 00:00–00:42 and 01:16–02:20 | US indices, New York morning, sweep followed by a structure shift and a gap | Use New York local time with daylight saving. Track a single active setup. |
| Trading Strategies 21, 03:34–05:15 | First gap on the return or a deeper extreme, risk beyond the extreme and a 3R–5R objective | Expose gap and reward choices. Place the stop beyond the sweep. |
| Trading Strategies 22, 02:58–04:35 and 23, around 02:40 | Confirm a break on close. Examples vary entry depth, stops and targets. | Require a closing break and a subsequent return. Use fixed multiples for comparison. |
| Trading Strategies 24, 02:14–02:37 and Endgame, 01:10–01:53 and 03:20–03:47 | Trend, premium and discount | Optional two-block direction and midpoint test. The instructor's discretionary range selection and finer retracement levels are outside this test. |

Other examples cover Asian-session levels, London trades, the earlier New York model, order blocks, ABC/ABCD structures and reactionary blocks. They are separate setups. Their triggers, partial exits and discretionary targets are not automated here. The review was sampled, without a minute-by-minute transcript or a claim of exact replication.

## Mechanical choices for reproducibility

- Start each day at 09:30 New York time. A missing or misaligned bar suspends the rest of the session and interrupts any position. The system uses only current-session swing levels. A pivot needs two bars on each side. Ties on the right are allowed. Use the latest unbroken high and low. Require a wick beyond one and a close strictly between them. Ignore simultaneous breaches. This does not detect all equal highs or lows.
- Freeze the opposing swing. Cancel if the extreme fails or the setup exceeds 30 minutes. Require a later close beyond the opposing swing. Search for gaps formed from the sweep through the shift. Allow one further bar if a gap has yet to form. A bullish gap runs from the first high to the third low. A bearish gap runs from the third high to the first low. Drop gaps whose entry edge has already been touched on a later candle.
- Use the chosen gap's near edge, rounded inward to the tradable tick. For the optional filter compare two consecutive 15-minute blocks immediately before the sweep. Require higher highs and higher lows plus a limit below the combined midpoint for longs. Reverse for shorts. Fewer than 30 prior minutes cannot qualify.
- Place the stop one tick past the sweep extreme, or 5% of the sweep candle range farther out if no tick is set. Skip costs above 10% of initial risk or estimated net reward below 1.3R. Optional selective entries require an outer-third close and at least median volume. Price-only replay works with this switch off.
- Allow a touch only on a later bar. Keep the planned limit even if the open is better. Cancel at 30 minutes, noon or the manually marked event window (15 minutes either side, inclusive). The engine assumes a full fill on touch. There is no depth, queue, spread path or partial-fill model.
- On an intrabar fill, a favorable extreme might have happened before entry. Require a close at or beyond the target to credit that same-bar target. If both stop and target are possible, the stop takes priority. A gap through the stop exits at the open. A confirmed close through the far gap edge or 30 minutes in the trade schedules an exit at the next open. The shared pressure rule can tighten the stop after 1R or earlier with optional protection. Stop opening new positions after a realized session loss of 2R. A gap or fee can overshoot that threshold.

These choices quantify judgment calls in the examples. One R equals the original price distance between limit and stop. Net R subtracts the modeled round-trip cost from the directional price change before dividing by that distance.

## Results

Nearest gap, 3R target, optional switches off. A dash indicates no completed trade.

| Market | Bars | Cost | Limits | Wins / closed | Win rate | Net R | Max drawdown R | Later trades | Later R |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| NQ | 1m | 0.01% | 53 | 10 / 35 | 28.57% | +7.90 | 5.53 | 11 | +3.61 |
| ES | 1m | 0.01% | 39 | 5 / 24 | 20.83% | −3.50 | 4.80 | 5 | −0.68 |
| NQ | 1m | 0.02% | 28 | 3 / 17 | 17.65% | −1.53 | 6.37 | 7 | +2.98 |
| ES | 1m | 0.02% | 3 | 0 / 2 | 0% | −0.52 | 0.52 | 0 | — |
| NQ | 5m | 0.01% | 7 | 0 / 4 | 0% | −2.11 | 2.11 | 2 | −0.83 |
| ES | 5m | 0.01% | 5 | 0 / 0 | — | — | — | 0 | — |
| EUR/USD | 1m and 5m | 0.01% | 0 | 0 / 0 | — | — | — | 0 | — |

At 0.01% on 1m the deeper 3R version had 9 wins in 31 NQ trades (+6.04R) and 5 in 22 ES trades (−2.45R). Moving the nearest target to 5R raised NQ to +11.40R with the same 10 winners and left ES at −3.50R. The variants share data and often the same trades. Selecting the strongest row after reviewing all 144 runs can overstate performance. The later slice is small and visible during review. A separate unseen period and observed execution costs are needed to assess robustness.

## Reproduce

Use Node 22.18+ with native TypeScript support. Download the pinned [NQ_1m.csv](https://raw.githubusercontent.com/getdata-finance/nq-1m-ohlcv-stocks-historical-data/41366a5861230b7b923e0985f28e093325946dc8/NQ_1m.csv), [ES_1m.csv](https://raw.githubusercontent.com/getdata-finance/es-1m-ohlcv-stocks-historical-data/0908875a9f414e56c1d5117166965b21175774ed/ES_1m.csv) and [EURUSD_1m.csv](https://raw.githubusercontent.com/getdata-finance/eurusd-1m-ohlcv-forex-historical-data/ce8660a4af27161b4669b411a36029d68b2a4cd0/EURUSD_1m.csv). Keep those filenames.

```sh
node scripts/sweep-audit.mjs NQ_1m.csv ES_1m.csv EURUSD_1m.csv
```

The [results CSV](sweep-results.csv) covers three instruments, two intervals, two gap choices, two trend settings, three reward multiples and two costs. Each futures file has 55,440 minute records spanning April 1 to September 2, 2026 UTC, with gaps. The FX run uses the first 60,000 records, March 26 to May 22 UTC. These are third-party samples. The audit screens futures for whole-unit volume, sets ticks to 0.25 for futures and 0.00001 for FX, and uses no scheduled event or optional pressure filters. The final file bar is considered complete. The later slice starts on July 15 for futures and May 1 for FX by New York entry date. Empty win-rate and mean columns indicate zero closed trades. The integer counts represent simulations, with no assumption that the instruments or intervals are independent.
