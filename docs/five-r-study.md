# Can a 5R target improve the combined scalper?

**All four exit plans lost money in the later five-minute replay.** At 0.01% modeled round-trip cost, the 90-minute 5R plan produced the highest full-sample net result. Five trades reached their full target and contributed 25.03R. The other 187 trades together lost 7.01R. The longer window changes which entries are available. This is an exploratory comparison using previously studied data, with no independent forward test.

## Five-minute results

| Exit plan | Wins / trades | Win rate | Target hits | Early net R | Later net R | Total net R | Profit factor |
|---|---:|---:|---:|---:|---:|---:|---:|
| Original, 1.5R cap, 30 min | 92 / 215 | 42.79% | 34 | +1.79 | −0.93 | +0.86 | 1.013 |
| 5R, 30 min | 84 / 209 | 40.19% | 1 | −1.97 | −5.13 | −7.10 | 0.895 |
| 5R, 90 min | 61 / 192 | 31.77% | 5 | +18.83 | −0.80 | +18.03 | 1.234 |
| 5R, 90 min with stepped stop | 64 / 192 | 33.33% | 3 | +13.02 | −1.81 | +11.21 | 1.148 |

A win is a closed trade with positive net R. Exits can earn less than 5R. Profit factor divides total net gains by absolute total net losses. For the 90-minute plan without the added stepped stop, the later sample had 17 wins in 61 trades (27.87%), one target hit and a profit factor of 0.964.

**Five times which quantity?** One R represents the initial entry-to-stop distance. A 5R target aims to make five of those units on one trade after the modeled charge. Five times the original full-sample net of +0.85579R is about +4.28R. Both longer plans exceeded this low threshold. The original lost money on later dates, so a multiplier there is undefined for this comparison. None of these figures measures account growth. The simulation does not assume leverage, compounding, a balance or a dollar amount per R.

## Where the 90-minute result came from

| Market | Wins / trades | Full net R | Max drawdown R | Later net R |
|---|---:|---:|---:|---:|
| NQ | 32 / 104 | +10.14 | 11.43 | +0.07 |
| ES | 27 / 79 | +8.70 | 6.58 | −1.60 |
| EUR/USD | 2 / 9 | −0.81 | 1.54 | +0.73 |

Each instrument runs independently. Pooled figures sum closed-trade R across markets that may overlap. Drawdown measures declines from a running high in closed-trade R within each market. The pooled rows omit portfolio drawdown. Only one later EUR/USD trade closed.

At 0.005%, 0.01% and 0.02% round-trip charges, full five-minute net R for this plan was +10.92, +18.03 and −6.00 respectively. Costs also affect entry eligibility and which setups can be taken next. The one-minute test at 0.01% lost 49.68R across 631 trades. The cost and interval sensitivity, concentration of gains and later losses argue for keeping this experimental.

## Use and interpretation

1. In **Auction scalper → Combined · Nine strategies**, select **5m**. Set round-trip cost to **0.01%**, clear manual events and leave both optional switches off. Choose **5R · 90 minutes** to inspect the highest full-sample result. The original remains selected by default.
2. The table replays all four plans over the loaded data. Use the journal for the actual simulated entry, initial protective stop, final target and exit reason. A single chart covers only its own history.
3. The [combined entry rules](combined-study.md#decision-rules), session rules, source eligibility and initial stop are unchanged. Each plan holds one position per instrument. The original caps its source objective at 1.5R. Other plans replace it at fill, potentially beyond nearby levels. For a long, add five times the initial risk plus the round-trip price charge to the fill. For a short, subtract that distance. Round outward to a tick where available.
4. Existing protective rules, setup invalidation and session exits can close a trade early. The time limit schedules an exit on the next open. The extra stepped stop uses confirmed closes at +2R, +3R and +4R to tighten subsequent protection to +1R, +2R and +3R before costs. It never widens a stop. Same-bar conflicts favor the stop. A gap can cause losses greater than 1R. Bar data cannot establish actual execution, liquidity or slippage.

## Reproduce

Use the [pinned data and checksums](book-study.md#repeat-the-audit) and Node 22.18+ from the repository root. NQ and ES each span April 1 to September 2, 2026 UTC (55,440 minute rows each). EUR/USD uses the first 60,000 rows from March 26 to May 22, 2026 UTC. Later samples start July 15 for futures and May 1 for FX by entry date in New York. Futures use whole-unit screening and 0.25 ticks. FX uses 0.00001 ticks without that screen.

```sh
node scripts/five-r-audit.mjs test NQ_1m.csv ES_1m.csv EURUSD_1m.csv
node scripts/five-r-audit.mjs ledger NQ_1m.csv ES_1m.csv EURUSD_1m.csv
```

- [five-r-results.csv](five-r-results.csv) contains 288 rows covering the three samples, markets plus totals, two intervals, three costs and four exit plans. Interruption counts apply to full runs only.
- [five-r-trades.csv](five-r-trades.csv) contains all 808 closed trades across the four five-minute plans at 0.01%. Times identify UTC bar starts. The plan keys in table order are standard, five, extended and staircase.
- Each run checks target coverage after cost, entry after signal and absence of stop widening relative to initial risk. The original combined log reproduced all 907 trades across both intervals. The local TypeScript logic harness passed 140 tests, excluding the separate TSX routing suite. Type checking, changed-file lint, server-render checks for the default and extended plans, and a production build passed.
