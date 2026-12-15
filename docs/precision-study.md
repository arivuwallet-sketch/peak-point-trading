# Win rate and profit-stop study

**The two optional rules raised the share of winning trades but did not produce a positive average return.** Keep both off by default. The test provides no evidence for a near-100% win rate. No live orders were placed.

## How to use the new controls

Open **Auction scalper**. Choose a setup and cost. Use **Compare strategies** to see three simulations with the current settings. Enable either option to add a fourth row with the selected strategy's original rules on the same data. Changing options reconstructs the simulation, including earlier trades. The default model and original trade targets remain available.

- **Selective entries** requires the completed signal candle to close in the top third for longs or the bottom third for shorts. Volume must reach the upper median of up to 20 earlier bars from the same session. At the next open, cancel if price has lost the setup level or moved more than 10% of the signal's stop distance in the trade direction. This leaves the opening-volume comparison used by the breakout model intact.
- **Earlier profit stop** requires a confirmed favorable close at least 0.75R from the fill and at least 25% aligned pressure. The stop moves to 0.25R on the favorable side of entry starting with the next bar. It rounds toward entry for tick markets and never loosens. If no rounded gain covers modeled cost, the original 1R protection rule remains available. A gap through a stop can still lose money.
- The dashboard shows average winner and loser, mean R, the number of exits at the tightened stop, interruption sensitivity, and a [95% Wilson interval](https://www.itl.nist.gov/div898/handbook/prc/section2/prc241.htm) for the observed win proportion. Ten wins from ten trades still give a lower endpoint of about 72%. The formula assumes independent trials. Shared market conditions and repeated observations may make it too narrow. It does not forecast the next trade.

## Results

[Complete 480-row CSV](precision-results.csv). Ten instruments × two bar intervals × three strategies × four rule combinations × two costs. Each comparison below uses 60 simulations at 0.01% modeled round-trip cost. Net wins are strictly positive after costs. The denominator includes all settled trades, including flat trades. One R equals the initial entry-to-stop distance. Rates weight each completed trade equally, so frequently triggered models count more.

| Rules | Wins / trades | Win rate | Mean R | Later wins / trades | Later win rate | Largest single-run drawdown | Interrupted |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | 611 / 2,036 | 30.01% | −0.073 | 286 / 968 | 29.55% | 22.02R | 68 |
| Selective only | 384 / 1,271 | 30.21% | −0.053 | 165 / 571 | 28.90% | 28.88R | 35 |
| Earlier stop only | 943 / 2,124 | 44.40% | −0.075 | 455 / 1,014 | 44.87% | 22.11R | 67 |
| Both | 586 / 1,303 | 44.97% | −0.039 | 268 / 587 | 45.66% | 25.88R | 33 |

Most of the win-rate change came from the stop. On its own, the earlier stop slightly worsened average return. With both controls there were 733 fewer settlements and 25 fewer profitable trades. Only 23 of 60 simulations were net positive, 35 lost money and two had no trades. Amazon's one-minute auction drawdown rose from 21.94R to 25.88R. An earlier stop sometimes closes a potential larger winner and can free the simulator to take another entry.

- **Later period.** Entry dates from July 15, 2026 in New York. The cutoff was retained from earlier work. Both rules combined averaged about −0.053R per trade in that slice. The earlier dates were used for warm-up. Previous studies have already examined some of these dates.
- **Four additional symbols.** AMD, AMZN, GOOG and META were absent from the previous six-symbol study. Win rate went from 220/787 (27.95%) to 216/507 (42.60%). Mean R went from −0.105 to −0.077. This is a cross-instrument check using overlapping dates and a shared vendor.
- **Higher cost.** Recalculating eligibility at 0.02% produced 282/886 wins (31.83%) originally and 240/538 (44.61%) with both options. Both averages remained negative. The UI's double-cost column instead charges twice the cost against the exact same decisions and fills.
- **Interrupted positions.** These have no observable exit and remain excluded. Counting every interruption as a loss for win-rate sensitivity gives 29.04% originally and 43.86% with both rules. There is no assumed exit price or R for those positions.
- **Limits.** Different strategies and intervals may trade the same movement. Pooled returns are descriptive, not portfolio returns. The samples lack actual execution costs, depth and latency. Candle pressure estimates depend on close location. [Investor.gov's performance bulletin](https://www.investor.gov/introduction-investing/general-resources/news-alerts/alerts-bulletins/investor-bulletins-47) explains why historical tests cannot establish future returns.

## Data quality and reproducibility

Two stock files contained 204 non-positive low prices. The audit applies a conservative whole-unit screen to all ten files before aggregation. It quarantines invalid OHLC, negative or fractional volume, and minutes whose high exceeds 104% of their low. This is a study-specific sensitivity check introduced after spotting bad rows. A large range or fractional volume can be legitimate. The filter may bias the result. Keep it off for assets that trade in fractions. It does not apply to signed prints or the Yahoo feed.

The audit excludes 1,062 minutes across the ten files. Counts by symbol are AAPL 97, AMD 138, AMZN 103, ES 0, GOOG 106, META 112, MSFT 302, NQ 0, NVDA 98 and TSLA 106. No replacement prices are invented. Only complete intervals are aggregated. A missing regular interval pauses trading at the next observed gap. A full preceding session is required before trading resumes. This also reduces eligibility on following days. Earlier observations are never removed just because a later minute is flagged. The original model in this comparison uses the same screened data, so raw stock results in older reports may differ. The listed hashes confirm file identity only.

Use the pinned [NQ and ES](auction.md#reproduce), [AAPL and NVDA](opening-range.md#reproduce), and [MSFT and TSLA](range-rejection.md#evidence-and-reproduction) files. Futures run April 1 through September 2, 2026. Stock samples run March 26 through September 25, 2026. Additional files follow.

- [AMD_1m.csv](https://raw.githubusercontent.com/getdata-finance/amd-1m-ohlcv-stocks-historical-data/6e7f89ab4927165282a8a00df23ab6e19f3e0a5d/AMD_1m.csv) · Git blob `7f08cf6bb67a2ad4447b937d2af2371ef8e681aa`
- [META_1m.csv](https://raw.githubusercontent.com/getdata-finance/meta-1m-ohlcv-stocks-historical-data/375a8de88305a753ff7fed0511acf7677815b7d3/META_1m.csv) · Git blob `c4e4f2804ba44a61d10c666ba118fb54c762b9c7`
- [AMZN_1m.csv](https://raw.githubusercontent.com/getdata-finance/amzn-1m-ohlcv-stocks-historical-data/1152b5e456d660b2891349c19ea1ad075376aed1/AMZN_1m.csv) · Git blob `62d01156ab1656c4882da57e87548ac58a732080`
- [GOOG_1m.csv](https://raw.githubusercontent.com/getdata-finance/goog-1m-ohlcv-stocks-historical-data/eb15c244e6883d4fede6b463d7183668428bf964/GOOG_1m.csv) · Git blob `2c7d84d55d9c14411972d81f68b100f2dab21432`

With Node 22.18 or later, place the ten minute CSV files in the project root and run the following. The audit sends the hashes to standard error. The standalone example uses quarter-point ticks for NQ. Use zero for the equities to reproduce the width-based buffer.

```sh
node scripts/precision-audit.mjs NQ_1m.csv ES_1m.csv AAPL_1m.csv NVDA_1m.csv MSFT_1m.csv TSLA_1m.csv AMD_1m.csv AMZN_1m.csv GOOG_1m.csv META_1m.csv > precision-results.csv
node scripts/auction-replay.mjs NQ_1m.csv 5 0.01 0.25 auction 2026-07-15 --selective --protect --whole-units
```

## Verification

Node 24.24.0, TypeScript 5.9.3, Vitest 4.1.12 and Vite 8.1.5. All 87 tests passed. The production build, TypeScript check and lint of edited code passed. Replaying through the signal and exit of the first, middle and last trades where available across the combined 0.01% simulations reproduced 162 signal and exit pairs. Chromium checks covered NQ and AMZN CSV replay, controls, comparison and mobile width. The live market feed, live trading and broker fills were not verified.
