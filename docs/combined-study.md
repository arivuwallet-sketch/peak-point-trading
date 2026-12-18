# Nine-strategy paper replay

**The selected five-minute combination won 26 of 67 later trades (38.81%) and lost 0.93R after costs.** Over the whole sample it won 92 of 215 (42.79%) and gained 0.86R. Its full-sample profit factor was about 1.01. The small gain depended on the earlier dates used for selection. The later results do not establish a profitable edge. The original default remains in place.

## How to use it

Open **Auction scalper → Combined · Nine strategies**, choose **5m** and use a 0.01% round-trip charge. Leave the optional entry and stop switches off and clear manual events for the published configuration. Load the NQ sample or one instrument's minute file. For the audit use 0.25 ticks and whole-unit screening on futures, and a 0.00001 tick without whole-unit screening on EUR/USD. The displayed rate applies to the current file or feed. The dashboard shows which setup passed, what confirmed it, how many signals were rejected, and which sources generated completed trades. Expand the journal to see each setup, protective stop, target and exit reason.

## Results at 0.01% round trip

Each market has its own simulated position and loss limit. The totals add trades and risk units across those independent replays. One R is the fill-to-initial-stop price distance. Net R includes the modeled cost. Returns are not account percentages and positions on different instruments can overlap. Maximum drawdown is the peak-to-trough decline in cumulative closed-trade R within the named market and period.

| Later 5m test | Wins / closed | Win rate | Net R | Max drawdown R |
| --- | ---: | ---: | ---: | ---: |
| Nasdaq futures (NQ) | 17 / 39 | 43.59% | +2.52 | 2.73 |
| S&P futures (ES) | 7 / 26 | 26.92% | −3.93 | 5.43 |
| EUR/USD | 2 / 2 | 100% | +0.48 | 0.00 |
| Pooled | 26 / 67 | 38.81% | −0.93 | — |

The FX result consists of just two wins. Across all 67 later trades the approximate 95% Wilson interval is 28.05% to 50.78%. The interval is descriptive. Signals can be correlated. Later mean return was −0.0139R per trade and profit factor was approximately 0.95. The largest full-period market drawdown for the combined five-minute setup was 9.07R on ES. No positions were excluded for interrupted data in the baseline five-minute combined runs.

### Same data, individual strategies

| Strategy | Later wins / closed | Later win rate | Later R | All wins / closed | All win rate | All R |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Auction retest | 9 / 21 | 42.86% | -0.36 | 30 / 68 | 44.12% | -1.59 |
| Opening range | 6 / 12 | 50.00% | 2.39 | 17 / 38 | 44.74% | 1.89 |
| Range rejection | 2 / 6 | 33.33% | 0.34 | 5 / 11 | 45.45% | 0.36 |
| Wave study | 9 / 41 | 21.95% | -5.34 | 30 / 112 | 26.79% | -11.68 |
| Sweep and shift | 0 / 2 | 0.00% | -0.83 | 0 / 4 | 0.00% | -2.11 |
| Body zone | 3 / 5 | 60.00% | 1.49 | 6 / 12 | 50.00% | 0.49 |
| Double sweep | 0 / 0 | — | — | 0 / 0 | — | — |
| VWAP failed break | 0 / 4 | 0.00% | -2.88 | 5 / 14 | 35.71% | -0.39 |
| VWAP pullback | 0 / 0 | — | — | 1 / 3 | 33.33% | -0.50 |
| Combined | 26 / 67 | 38.81% | -0.93 | 92 / 215 | 42.79% | 0.86 |

The opening-range model earned the highest later aggregate return. Its sample comprises only 12 trades. The individual rows use their original rules. Combined trades use the shared entry checks, one position per market, and changed exit rules, so the counts do not add up. Seven sources supplied filled entries at the selected interval and cost. Sweep and double sweep were scanned but supplied no fills.

### Cost sensitivity

| Interval | Round trip | Later wins / closed | Later R | All wins / closed | All R |
| --- | ---: | ---: | ---: | ---: | ---: |
| 5m | 0.005% | 41 / 98 | +0.39 | 134 / 303 | +3.60 |
| 5m | 0.010% | 26 / 67 | −0.93 | 92 / 215 | +0.86 |
| 5m | 0.020% | 12 / 40 | −3.95 | 42 / 127 | −17.17 |
| 1m | 0.010% | 60 / 219 | −15.58 | 209 / 692 | −48.25 |

Each row reruns entry eligibility and loss locks at that cost. The comparison table in the app also offers a separate fixed-fill cost stress. Neither simulates a broker's queue, partial fills, real-time spread, latency or full slippage.

## Selection process

The same [pinned data](book-study.md#repeat-the-audit) were used in earlier studies, so the later dates were already known. This is a historical check of a new combination. No untouched live sample is available. NQ and ES each have 55,440 minute rows spanning April 1 to September 2, 2026 UTC. The EUR/USD slice contains 60,000 rows from March 26 to May 22 UTC. Later entries start July 15 for futures and May 1 for FX, by New York date. Training removes later bars before generating any proposals. The evaluation keeps earlier history for indicator warmup and splits results by entry date.

We first compared 48 configurations on earlier data. All lost money after costs. After observing frequent exits at the first failed close, we tested 48 additional configurations with a second close required. This adds selection bias. The combined 96 rows cover 1m and 5m, two to four required checks, original targets or caps of 0.75R, 1R and 1.5R, early pressure protection on or off, and one or two closing failures. The controls and selection table are in [combined-training.csv](combined-training.csv).

A candidate needed at least 40 closed trades overall and at least ten each in NQ and ES. Among positive-net candidates the ranking favors the largest lower bound of the 95% Wilson win-rate interval, then mean R. The CSV adds 100 to that lower percentage for sorting. Other eligible rows rank by mean R and ineligible rows receive −1000. Two candidates met the trade and profitability tests. The top five-minute rule had three required checks, a 1.5R cap, normal protection and two-close confirmation. It won 66 of 148 early trades (44.59%), earning 1.79R. We froze those choices before running the combined strategy on later dates. The result was too weak to justify making the model the default.

## Decision rules

1. Run all nine sources separately at their baseline settings on the same bars. Collect a proposal at the confirmed signal close, before any entry or exit is known. A source may be managing its own position and therefore produce no new proposal. The combined engine has its own order and position state. It ignores new setups when busy. Opposite signals on the same free bar veto that bar.
2. Award one check each for a directional outer-third close, volume at least the preceding 20-bar median (shorter during warmup), the setup-appropriate VWAP side, favorable six-bar close change and a second distinct source in the same direction within 15 minutes. For reversals, require room back toward VWAP for that check. For continuation, compare the close with VWAP in the trade direction. Checks can be correlated. They are not a win probability.
3. Require three checks. Prefer the higher count, with ties resolved in the order of the strategy table. Enter only on the next acceptable open or a later touch of a qualifying gap or flip limit. The original setup's cost and reward checks run first. Retain the initial protective stop. Cap the original objective at 1.5 times actual fill risk, rounding inward to the tick where available. A nearer original target remains unchanged. The cap can reduce reward after costs.
4. A source invalidation is a warning. Two successive closed bars with invalidations schedule an exit at the next open. A recovery clears the warning. Stops, targets, the 30-minute time limit and session cutoff bypass this delay. Hard stops take priority on ambiguous bars. The existing source-specific stop tightening rules continue to apply. Unconfirmed candle touches stay outside the settled tally.
5. Use complete New York sessions with volume. No new entries from 15:45 ET. Earlier source cutoffs still apply, including noon for the sweep limit. Stop queuing after a realized 2R session loss. An open through a stop can lose more. Each symbol is independent. There is no portfolio-level loss cap or live order routing.

## Reproduction and checks

Use Node 22.18+ and run these commands from the project root with the three pinned files in the order shown.

```sh
node scripts/combined-audit.mjs train NQ_1m.csv ES_1m.csv EURUSD_1m.csv
node scripts/combined-audit.mjs test NQ_1m.csv ES_1m.csv EURUSD_1m.csv
node scripts/combined-audit.mjs ledger NQ_1m.csv ES_1m.csv EURUSD_1m.csv
```

- [combined-results.csv](combined-results.csv) has 540 rows for 180 replays split into early, later and full results. A blank rate means no completed trades. Interruption counts apply to full runs only.
- [combined-trades.csv](combined-trades.csv) contains all 907 baseline trades across both intervals. Filter minutes to 5 and sample to later for the selected test. Times are UTC bar starts. Prices and fills are simulated.
- All 215 selected-interval trades passed entry timing, minimum confirmation, target cap and non-overlap checks. For 31 trades the signal and final result were checked by truncating the input at the respective bars. All matched.
- The local Node test harness passed 134 TypeScript logic tests, including eight combined-strategy tests. Type checking, changed-file lint, server-render checks and a production build passed. The harness excludes the separate TSX routing test. Previous study CSVs reproduced all 372 rows.
