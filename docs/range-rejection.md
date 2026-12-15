# Range rejection and comparison guide

Choose **Auction scalper** and **Range rejection · 30m**. Select **Replay NQ sample** or import a file. **Compare strategies** uses the same loaded bars and costs for all three simulations. Each model starts flat and requires its own warm-up. The table never picks a model based on knowledge of later returns.

**Decision.** Keep the original default. At 0.01% modeled round-trip cost, range rejection lost money in nine of twelve market and interval combinations. When entry eligibility was recalculated at 0.02%, nine lost and three had no trades. This is an experimental paper study. It does not place orders or estimate the probability of the next trade winning.

## Rules fixed before the comparison

1. Require a full previous New York session with volume and continuity in the current session. Freeze the first 30 minutes of the 09:30 ET session at 10:00. Never include the signal in the reference range.
2. A probe starts from a preceding close inside or on the boundary. A trade below the low must close back inside for a long. Reverse the test for a high and a short. The return must occur within one or two candles. Skip a touch, a close on the edge, a two-sided breach or a prolonged break.
3. Require an inward candle body, at least 20% directional pressure and 0.8× recent volume. The reference is the upper median of up to 20 preceding session bars. Candles estimate pressure from the location of the close. Only signed prints measure initiating volume. These signals cannot identify trader intent.
4. Put the stop beyond the probe's extreme by one configured tick, or 2% of range width if no tick is set. Fix the target at confirmation-time session VWAP, rounded toward entry for tick markets. The target must lie ahead of price and inside the range. The chart's evolving VWAP can move away from that fixed target.
5. At confirmation and at next open require cost no greater than 10% of initial stop distance and a net reward/risk ratio of at least 1.3, including cost in the risk denominator. Reject an open back across or on the edge. Each queued signal uses that side's attempt, including a rejected open.
6. No entries from 14:30 ET. Stop queuing after a realized session loss of 2R. Gaps and costs can exceed this threshold. Use the [shared paper exit rules](opening-range.md) with the reclaimed edge as the failure level. An adverse close back through that edge with opposing pressure schedules an exit at the next open. Stops take priority on ambiguous candles.

## Sources and limits

- [Adam Grimes, The Art and Science of Technical Analysis, chapter 6](https://onlinelibrary.wiley.com/doi/abs/10.1002/9781119202837.ch6) describes failure tests at range boundaries. [Al Brooks, Trading Price Action Reversals, chapter 19](https://onlinelibrary.wiley.com/doi/10.1002/9781119202622.ch19) discusses opening reversals. The publisher descriptions informed the setup. No full-book access is implied.
- [Pruden and von Lichtenstein, Wyckoff Schematics, PDF](https://www.wyckoffanalytics.com/wp-content/uploads/2019/09/WyckoffSchematics-VisualTemplatesForMarketTimingDecisions.pdf) illustrates springs and upthrusts. The simple price rule here does not establish a Wyckoff phase.
- [Carol Osler, Federal Reserve Bank of New York, PDF](https://www.newyorkfed.org/medialibrary/media/research/epr/00v06n2/0007osle.pdf) studies published foreign exchange levels and trend interruptions. This is a reason to test a level, not evidence for this model's profitability. [FINRA's risk disclosure](https://www.finra.org/rules-guidance/rulebooks/finra-rules/2270) describes execution risks and commissions. All numeric thresholds are original test settings.

## Evidence and reproduction

[Full comparison CSV](scalping-replays.csv) includes all 72 runs. Six instruments, two bar sizes, three models and two costs were replayed. The earlier/later split uses July 15, 2026 in New York without resetting the book. The historical samples overlap, so individual tests cannot be treated as independent. R is entry to initial stop distance. A win requires a positive result after cost. Drawdown uses cumulative closed R. Missing win rates and profit factors are blank when undefined. The same-fill stress deducts an additional equal cost from each completed trade without changing decisions. Changing the input cost instead can change the trades themselves.

Use the [NQ and ES files](auction.md#reproduce) and [AAPL and NVDA files](opening-range.md#reproduce) from the earlier studies. The new files are also GetData OHLCV samples, March 26 to September 25, 2026. All six Git blob hashes matched. Volume coverage and real fills remain unverified.

- [MSFT_1m.csv](https://raw.githubusercontent.com/getdata-finance/msft-1m-ohlcv-stocks-historical-data/853a47a3bf3873eb650e72e308c987adaf7b3961/MSFT_1m.csv) · Git blob `4bb0aa922956d8e278a28ec7b82ebf14a89640b8`
- [TSLA_1m.csv](https://raw.githubusercontent.com/getdata-finance/tsla-1m-ohlcv-stocks-historical-data/a267522f14a54bfb069247caf81d00baa401e214/TSLA_1m.csv) · Git blob `bd3687119d02cddd7af32f2f2152e1339c826eb4`

Run with Node 22.18 or later. The example uses five-minute bars, 0.01% modeled cost, a 0.25 tick and the reversal model. For equities set tick to 0 for the width-based buffer. Substitute `auction` or `opening` to compare. Use 1 or 5 for the minutes and 0.01 or 0.02 for the round-trip percentage.

```sh
node scripts/auction-replay.mjs NQ_1m.csv 5 0.01 0.25 rejection 2026-07-15
node scripts/auction-replay.mjs TSLA_1m.csv 1 0.02 0 rejection 2026-07-15
```

A Node assertion harness ran 75 engine checks. All 337 rejection trades at 0.01% matched when history was truncated at each signal and exit. Both updated components transpiled and the desk passed mocked rendering checks. A production build, full type check, Vitest and interactive browser test remain unverified. The workspace lacks the installed app dependencies and registry access.
