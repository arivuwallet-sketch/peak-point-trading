# Session VWAP studies

The two new paper strategies use different market conditions. A failed breakout requires a nearly flat volume-weighted average price (VWAP). A trend pullback requires directional VWAP. The replay does not support a reliable high win rate. The existing default is unchanged.

## Use the studies

1. Open **Auction scalper**. Choose **1m** or **5m** and **VWAP · Failed break** or **VWAP · Trend pullback**. Use **Replay NQ sample** or import one instrument's data. For the published baseline, use the 0.25 futures tick or 0.00001 FX tick, 0.01% round-trip cost, no manual event and optional rules off.
2. Read the solid session VWAP and the two dashed deviation bands. The panel reports the change in VWAP over five completed bars in units of average true range (ATR). The trigger and proposed stop and target appear after confirmation. The simulator cannot fill on the signal candle. It recalculates the target from the next open if that open qualifies.
3. Turn on **Trail by 2 ATR after a 1R close** to test a ratcheting volatility stop. Compare the result against the original row in **Compare strategies**. That row disables optional filters and stop rules. The VWAP panel runs the full strategy again at double cost. The comparison table separately stresses costs on fixed fills.
4. Expand a closed trade to inspect the original level, VWAP, bands, drift, relative volume, entry, initial and final stop, target and reason for exit. The live feed can be delayed. A developing candle is provisional and cannot tighten a stop. The tool does not transmit orders.

## Course evidence

The [Mind Math Money playlist](https://www.youtube.com/playlist?list=PLqJjKuP8g79xgdI8SvWfe7LndcqKE_yUC) was indexed with 94 items at review. I inspected selected YouTube caption passages from eight lessons. This was a targeted text review. I did not watch every video or independently verify the instructors' chart drawings. Times are approximate. The thresholds below are testable adaptations.

| Lesson and timestamp | How it informed Peak Point |
| --- | --- |
| [VWAP course, 42:05](https://www.youtube.com/watch?v=52UMotdu4Mk&t=2525s) and [1:07:34](https://www.youtube.com/watch?v=52UMotdu4Mk&t=4054s) | Separate flat-market reversals from directional trades. Combine an outer band with a horizontal level and a failed break. The [stop and target example](https://www.youtube.com/watch?v=52UMotdu4Mk&t=4310s) motivates a stop beyond the extreme and 2R target. |
| [VWAP scalping, 5:48](https://www.youtube.com/watch?v=sh7xjZXeFHw&t=348s) and [10:16](https://www.youtube.com/watch?v=sh7xjZXeFHw&t=616s) | Look for trend-side returns to VWAP and a subsequent break. The replay uses a candle trigger in place of discretionary wedge drawing. |
| [False breakouts, 4:32](https://www.youtube.com/watch?v=dFKfKENTEmY&t=272s) | Require a strong closing break with volume for continuation. For a reversal, require a close back through a known level. |
| [Volume profile, 20:17](https://www.youtube.com/watch?v=8peJK-8BSQA&t=1217s) | Reuse the boundaries of the prior complete observed session's 70% value area as possible support or resistance. |
| [ATR, 2:37](https://www.youtube.com/watch?v=7S-Bse4fwk8&t=157s) and [5:10](https://www.youtube.com/watch?v=7S-Bse4fwk8&t=310s) | Measure volatility over 14 bars and express price movement in those units. |
| [Trailing stops, 3:31](https://www.youtube.com/watch?v=tbspsBEduQc&t=211s) and [14:20](https://www.youtube.com/watch?v=tbspsBEduQc&t=860s) | Move the stop in one direction and test an adaptive distance of two ATR. |
| [Taking profits, 6:03](https://www.youtube.com/watch?v=KBkbtsrKhhg&t=363s) | Compare a fixed 2R profit objective with the same objective plus a trailing stop. |
| [Risk management, 23:23](https://www.youtube.com/watch?v=KjCE5IR1hsc&t=1403s) | Display observed mean net R per trade alongside wins, losses and costs. This historical average is not a forecast. |

## Exact implementation

- Use continuous 09:30–16:00 New York sessions and 21 or more settled bars. A gap or missing volume suspends the session. ATR starts with the mean of 14 true ranges, then Wilder smoothing. The first bar uses its own high-low range. VWAP and ATR reset daily. Use actual print prices weighted by size when supplied. For candles use (high + low + close) / 3 weighted by bar volume. Use weighted population standard deviation from the same observations. Candle-based dispersion and volume profiles are estimates.
- **Failed break** requires absolute five-bar VWAP change of at most 0.15 ATR. For a long, test the lower two-deviation band and pierce the lowest low of the preceding 20 bars or the prior value low. The preceding close must be at or above the level. Require a bullish close back above both level and band while still below VWAP. Mirror for shorts. Reject bars touching both bands. Use the 20-bar reference first if both qualify.
- **Trend pullback** requires a change greater than 0.15 ATR in the same direction on the last two completed readings. For a long, price approaches from above and touches VWAP, then closes above it. The next candle must be bullish and close above the pullback high and VWAP in the upper third of its range. Require at least the previous 20-bar median volume. Reverse for shorts.
- Put the stop one tick past the failed break or beyond both pullback candles. With no tick use 0.05 ATR. Cancel an open back through the trigger, beyond the signal VWAP for a reversal, or more than 25% wider in risk. Estimated costs must stay within 10% of initial risk and estimated net reward must reach 1.3R. Recompute the 2R target from actual opening price and round inward to the tick.
- On an adverse close through the trigger or after 30 minutes, schedule an exit at the next open. A gap through a stop fills at the open. When stop and target both trade inside a bar with no known sequence, stop takes priority. A 2R realized session loss blocks further entries. No new entries from 15:45 ET. Positions close at session end. Fees and gaps can exceed planned loss.
- With the optional trail on, a settled close at least 1R in favor activates it. At each subsequent calculation use the closing price minus two current ATR for longs, plus two for shorts, rounded outward to the tick. Tighten only. Changes apply from the next bar. The stop may initially remain below the long entry or above the short entry. The separate earlier pressure-protection switch was off for every audited row.

## What happened

One R is the opening fill's distance to its original stop. The table pools completed simulations across NQ, ES and EUR/USD on one- and five-minute candles. Instruments and intervals overlap. The sum is not an account equity curve. The later slice is a time split on previously examined data, not an independent prospective test.

| Model | Round trip | Trail | Wins / trades | Net R | Later trades | Later R |
| --- | ---: | --- | ---: | ---: | ---: | ---: |
| Failed break | 0.005% | Off | 35 / 96 | 3.29 | 39 | -10.80 |
| Failed break | 0.005% | On | 37 / 96 | 7.96 | 39 | -8.35 |
| Pullback | 0.005% | Off | 2 / 8 | -0.99 | 1 | -0.35 |
| Pullback | 0.005% | On | 2 / 8 | -1.50 | 1 | -0.35 |
| Failed break | 0.01% | Off | 9 / 29 | -4.96 | 9 | -3.83 |
| Failed break | 0.01% | On | 10 / 29 | -2.36 | 9 | -2.62 |
| Pullback | 0.01% | Off | 2 / 6 | 0.10 | 1 | -0.37 |
| Pullback | 0.01% | On | 2 / 6 | -0.41 | 1 | -0.37 |
| Failed break | 0.02% | Off | 1 / 7 | -5.20 | 1 | 0.08 |
| Failed break | 0.02% | On | 1 / 7 | -4.48 | 1 | 0.08 |
| Pullback | 0.02% | Off | 0 / 1 | -0.41 | 1 | -0.41 |
| Pullback | 0.02% | On | 0 / 1 | -0.41 | 1 | -0.41 |

At 0.01% the one-minute NQ failed-break strategy won 3 of 11 and lost 2.22R without trailing. ES won 1 of 4 and lost 2.36R. The two five-minute results were −0.94R on NQ and +0.55R on ES. No FX reversal filled. Lowering costs to 0.005% changed eligibility. The resulting 96 reversals gained 3.29R overall with fixed stops but lost 10.80R in the later slice. Fees change which trades qualify, not just the profit on a fixed list of trades.

## Two NQ examples with the trail enabled

Times below are bar start times in UTC, from the 1m replay at 0.01% costs.

- **April 22, 2026**. The 14:07 pullback signal broke 27,163.50 with volume at 1.75 times median. The 14:08 fill was 27,183.75. Initial stop 27,132.75 and target 27,285.75. The trail exited at 27,238.75 on the 14:32 bar for +1.025R net.
- **June 17, 2026**. At 19:12 a failed break reclaimed the 20-bar low of 30,202.75. The 19:13 fill was 30,265.00. Initial stop 30,200.00 and target 30,395.00. The trail moved up to 30,247.00 and exited at 19:18 for −0.323R net. Arming the trail does not guarantee a winning trade.

## Reproduce

Use Node 22.18+ with the [three pinned minute files](book-study.md#repeat-the-audit). Each futures file has 55,440 minute bars with whole-unit volume screening and 0.25 tick. EUR/USD uses the first 60,000 rows with a 0.00001 tick. FX volume depends on the feed. No events are marked. The later period starts July 15, 2026 for futures and May 1 for EUR/USD by New York entry date.

```sh
node scripts/vwap-audit.mjs NQ_1m.csv ES_1m.csv EURUSD_1m.csv
```

The [108 CSV rows](vwap-results.csv) include 72 VWAP combinations and 36 existing auction and sweep controls. Blank rates mean no settled trades. The zone rejection field counts cost or invalid risk checks before queueing. The skipped field tracks later rejections or expired orders. Net R is rounded in each row before aggregation. The audit assumes a single percentage cost and full fills without separate latency, queue, spread or slippage models. No live execution was tested.
