# Two course strategies for paper replay

The intraday tests show no reliable improvement in profitability. On one-minute Nasdaq and S&P futures at 0.01% cost, the body-zone model won 11 of 40 trades and lost 10.00R in total. The flip model lost both of its two trades. The application keeps the original default.

## Try it

Open **Auction scalper**, select **1m** or **5m**, and choose **Body zone · Retest** or **Flip · Double sweep**. Use **Replay NQ sample** or load one instrument's data after selecting the interval. For the baseline use 0.01% round-trip costs, no manual news event, and leave selective entries and earlier protection off. The higher-timeframe readout shows the latest completed context used by the scan. The chart shows the zone, then the order levels. Expand a journal entry to see what triggered it and why it closed. The panel reruns at double cost. The comparison table separately deducts extra costs on the same fills.

## Video evidence and engineering choices

I used targeted passages from the timestamped YouTube transcript panels for both full-length courses. The panels reached 10:35:49 and 10:37:33 respectively. I did not watch every frame or verify the instructors' drawings. Captions can misrecognize trading terms. These are two testable intraday adaptations. The videos do not establish the performance of this code.

### Body zone · Retest

- In the [fxalexg course at 4:59:33](https://www.youtube.com/watch?v=grw58BIzotU&t=17973s), the instructor pairs adjacent timeframes. [At 5:15:28](https://www.youtube.com/watch?v=grw58BIzotU&t=18928s) he requires three touches, which may be support, resistance or both. [At 5:20:29](https://www.youtube.com/watch?v=grw58BIzotU&t=19229s) he uses body turning points to define the area. [At 7:35:00](https://www.youtube.com/watch?v=grw58BIzotU&t=27300s) the example combines a break, retest, rejection and engulfing confirmation. [At 9:09:31](https://www.youtube.com/watch?v=grw58BIzotU&t=32971s) the stop is beyond the point where the thesis fails.
- The course includes swing trades. We compress the timeframes for this scalping experiment. On 1m use 5m and 15m. On 5m use 15m and 30m. For each pair, compare the last two fully completed candles before the current signal bar. Higher highs and higher lows mean up, lower highs and lower lows mean down. Both must agree. Session-aligned blocks start at 09:30 ET.
- Look back up to 90 bars. A body high or low needs one closed neighbor on both sides. Around each pivot use a half-width of 35% of the previous 20 bars' mean high-low range (or all available bars up to 20), at least one tick. Count a run of adjacent pivots inside the band once. Require three visits. When several zones break, prefer the largest touch count, then the earliest candidate. Freeze the zone at the closing break.
- Within 30 minutes, the engulfing bar or its predecessor must revisit the zone after the break. The engulfing candle must open at or beyond the previous close, cover the opposite body and close through the prior open and beyond the zone. Reject a lost trend or close through the far side. Recheck the next open against the zone, risk, costs and minimum reward. Stop beyond both retest candles and the zone. Target a projected 2R from signal close. A gap can change actual reward relative to fill risk. This target and the zone tolerance are simulator choices. The course's discretionary choice of targets, patterns and moving-average context is not replicated.

### Flip · Double sweep

- In [Brad Goh's lesson at 7:48:31](https://www.youtube.com/watch?v=1F7rFzRSsqY&t=28111s) the instructor separates higher-timeframe direction, pullback and liquidity from execution. [At 7:55:29](https://www.youtube.com/watch?v=1F7rFzRSsqY&t=28529s) he describes 15m context with lower-timeframe confirmation. [At 7:57:22](https://www.youtube.com/watch?v=1F7rFzRSsqY&t=28642s) he explains a failed reaction, another sweep and a market shift. [At 8:04:00](https://www.youtube.com/watch?v=1F7rFzRSsqY&t=29040s) the example waits for a return. [At 8:10:19](https://www.youtube.com/watch?v=1F7rFzRSsqY&t=29419s) he discusses a stop beyond the zone and 3R.
- Use the two preceding completed 15m candles for direction. A long starts with a bar intersecting the lower half of the last 15m range while sweeping and reclaiming the low of the prior five execution bars. Reverse the logic for shorts. This half-range is a mechanical approximation of the instructor's supply or demand area.
- After the first sweep, find a counter-move that forms an internal pivot confirmed by a bar on either side. Require a later wick through that pivot and a close back inside, while preserving the first extreme. Freeze the opposite extreme from the reaction pivot up to, but excluding, the second sweep. Require a later close through it. Cancel if the first extreme is retested, the second extreme breaks before the shift, 15m direction reverses or more than an hour elapses.
- The second sweep candle defines the entry area from its adverse wick to the opposite body edge. Use a later limit touch at the body edge with stop beyond the wick and a 3R target. Expire after 30 minutes. This study uses a single 1m or 5m execution interval throughout each replay.

## Shared controls

The simulation requires continuous New York session bars. The last live candle is provisional. CSV bars are assumed complete. Stop buffers are one tick where specified, otherwise 5% of the zone width. Skip setups with invalid levels, fees above 10% of initial risk or less than 1.3R estimated net reward. One R is the absolute distance from fill to original stop. Costs are a percentage of entry price per round trip. A stop gap fills at the open. When an intrabar limit fills, a favorable wick might predate entry, so only a confirming close can prove a same-bar profit target. Stops take precedence on ambiguous paths.

A confirmed close through the far edge triggers an exit at the next open. Existing pressure-based stop tightening, 30-minute time exit, session close, 2R realized session loss lock and optional manual news blackout apply. Entries stop at 15:45 ET. No order is sent. Queue priority, partial fills, changing spreads and latency are unmodeled.

## Historical checks

Both optional switches off, 0.01% round trip. Returns rounded to two decimals. Later periods start July 15, 2026 for futures, by New York entry date.

| Model | Market | Bars | Rejected for cost or risk | Queued | Wins / closed | Net R | Max drawdown R | Later closed | Later R |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Body | NQ | 1m | 74 | 28 | 9 / 27 | −4.26 | 6.87 | 10 | −1.09 |
| Body | ES | 1m | 83 | 13 | 2 / 13 | −5.74 | 6.97 | 3 | −2.41 |
| Body | NQ | 5m | 1 | 4 | 3 / 4 | +1.62 | 1.04 | 3 | +2.66 |
| Body | ES | 5m | 5 | 8 | 3 / 8 | −1.13 | 1.53 | 2 | −1.17 |
| Flip | NQ | 1m | 28 | 4 | 0 / 1 | −1.08 | 1.08 | 1 | −1.08 |
| Flip | ES | 1m | 25 | 1 | 0 / 1 | −1.07 | 1.07 | 0 | — |

Neither model filled on EUR/USD at this cost. Flip had no 5m fills. A queued order may expire or fail the next-open checks. Rejection counts apply before queueing. The only positive body result came from four trades, and at 0.02% it fell to −1.04R on two trades. At 0.005% the one-minute flip model won 1 of 7 NQ and 4 of 10 ES trades. The later ES slice lost 0.19R despite the full ES run gaining 2.37R. These overlapping runs are exploratory. Do not select a live setup based on the strongest row.

### Two traceable examples

The times below label bars in UTC. They are from the NQ replay, separate from the instructors' examples.

- **April 7, 2026**. Five body pivots, short break at 17:16, engulfing confirmation at 17:20. Filled 24,455.75 at 17:21. Target 24,389.25. Stop hit at 24,489.75 at 17:32. Net −1.072R.
- **July 30, 2026**. Long first sweep 14:10, second sweep through 28,083.50 at 14:18, shift above 28,140 at 14:21. Filled 28,117.50 at 14:51. Target 28,230.00. Stop hit at 28,080.00 at 14:54. Net −1.075R.

### Repeat the audit

Use Node 22.18+ and the [same pinned files as the book audit](book-study.md#repeat-the-audit). The first 60,000 EUR/USD rows use a 0.00001 tick and a May 1 split. Each futures file has 55,440 minute records with whole-unit screening and 0.25 tick. One-minute and five-minute replays use the same source records. Run from the project root with the files in that directory.

```sh
node scripts/course-audit.mjs NQ_1m.csv ES_1m.csv EURUSD_1m.csv
```

The [72 result rows](course-results.csv) cover three markets, two intervals, three costs and four models including the existing sweep and auction controls. Blank win rates indicate no settled trades. The queue field is unavailable for auction. The zone rejection count applies only to the two new models. The audit is deterministic on the stated files. The later samples were visible during development.
