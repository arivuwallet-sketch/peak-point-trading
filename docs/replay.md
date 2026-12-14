# Signal and exit replay

The new tracker makes signals and exits auditable. **The full test did not show a higher win rate or average return than the earlier entry logic.** Its mean drawdown was lower. The last group of 20 stocks showed a small improvement, which does not establish that the system will perform better on new markets.

## Results

One R equals the initial distance between the simulated fill and protective stop per unit. Net R subtracts an estimated round-trip percentage of the entry price, divided by that distance. A win requires positive net R. The drawdown column averages each symbol's maximum cumulative net R decline from a prior peak. Total R adds trades across symbols. It is not a return on an account. Trades on different instruments may overlap.

| Entries and sample | Round-trip cost | Completed | Wins | Net win rate | Sum net R | Mean net R | Mean drawdown in R |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Earlier entries, 60 stocks | 0.05% | 3,274 | 1,585 | 48.41% | 113.88 | 0.0348 | 6.29 |
| Final rules, 60 stocks | 0.05% | 3,091 | 1,492 | 48.27% | 93.60 | 0.0303 | 5.98 |
| Final rules, 60 stocks | 0.15% | 2,944 | 1,393 | 47.32% | 14.85 | 0.0050 | 6.16 |
| Earlier entries, final 20 | 0.05% | 1,055 | 525 | 49.76% | 60.45 | 0.0573 | 5.60 |
| Final rules, final 20 | 0.05% | 1,003 | 506 | 50.45% | 64.86 | 0.0647 | 5.16 |
| Final rules, final 20 | 0.15% | 951 | 470 | 49.42% | 28.09 | 0.0295 | 5.23 |

At 0.05% costs, 34 of 60 stocks finished positive. Cost changes alter eligibility as well as realized results. The higher-cost run retained only 0.005R per completed trade on average. No minimum future win rate follows from these numbers.

## What was tested

- Source data came from [Plotly's historical stock CSV](https://github.com/plotly/datasets/blob/master/all_stocks_5yr.csv), Git blob `2a1f02e3675ad8bb6f3a8e536e15f601cfe32fbf`. The 60 symbols below contributed 75,342 valid daily bars from February 2013 through February 2018. The sample uses alphabetically grouped historical US equities. The first 40 symbols informed development. The last 20 were reserved for a separate check after selecting the entry rules. They cover the same historical period, so this is a symbol holdout only.
- The earlier entry comparison uses the original analysis function at [9477469](https://github.com/arivuwallet-sketch/peak-point-trading/commit/947746975dafc30e2468d5b5b6bb643c4ffd4f47) with the new replay, costs, fill eligibility and exits. This isolates changes to the plan under comparable assumptions. The original app's displayed statistics used different fill and cost accounting.
- A stricter candidate required a fresh trigger and treated the closest obstacle as the first target. On the second 20 stocks it won 82 of 211 trades and lost 14.06R at 0.05% costs. The released rules keep the original weighted signal, require three supporting evidence groups, and show extra price-action checks and close obstacles as cautions. An early stop tightening experiment also raised the win rate at the expense of net return on the initial sample. It was excluded.
- Analysis uses up to 400 bars, a 120-bar minimum and the last completed higher timeframe, with 60 higher bars required. For daily tests the script aggregates Monday-based weeks. A new bar confirms the preceding bar. The final bar's prices are excluded. The chart and replay use the same signal and standard management functions.
- A market setup uses the next open. Pullback limits expire after eight bars. Orders are skipped if the opening fill crosses the stop or leaves less than 1.3R to the first target after modeled costs. One position or pending order is allowed per symbol. The paper monitor instead follows whichever eligible preview the user selects.
- The standard exit sells or covers 50%, 30% and 20% at successive targets. After 1R favorable movement, a Chandelier stop uses three ATR behind the best price in up to 22 bars since entry. The stop tightens on completed bars and protects at least the entry after TP1. An adverse close beyond EMA 20 with a MACD histogram flip, a close through the newly calculated trail, ten bars without TP1 or a sixty-bar holding limit queues a next-open exit.
- A gap through an existing stop exits at the open. Price at the open is evaluated before ambiguous intrabar highs and lows. Where both stop and target remain possible, the stop wins. A limit filled within a candle gets no credit for an earlier favorable extreme. Incomplete positions do not count. The model cannot reconstruct actual queue priority, latency, liquidity, individual ticks or broker fills.
- The historical runs do not measure current live-feed reliability or the performance of intraday, forex, crypto, futures or other instruments. Provider adjustments, selection bias, market regimes and correlated trades limit generalization.

## Reproduce the final rules

Download the source CSV above. From the repository root run the following commands with Node 22.18 or newer. The script emits per-symbol JSON. It accepts a different ticker list in the same CSV format.

```sh
node scripts/replay.mjs all_stocks_5yr.csv 0.05 AAP ABBV ABC ABT ACN ADBE ADI ADM ADP ADS ADSK AEE AEP AES AET AFL AGN AIG AIV AIZ ALB ALGN ALK ALL ALLE ALXN AMAT AMD AME AMG AMGN AMP AMT AMZN ANDV ANSS ANTM AON AOS APA A ARNC ATVI AVB AVGO AVY AWK AXP AYI AZO BA BAC BAX BBT BBY BDX BEN BIIB BK BLK
node scripts/replay.mjs all_stocks_5yr.csv 0.15 AAP ABBV ABC ABT ACN ADBE ADI ADM ADP ADS ADSK AEE AEP AES AET AFL AGN AIG AIV AIZ ALB ALGN ALK ALL ALLE ALXN AMAT AMD AME AMG AMGN AMP AMT AMZN ANDV ANSS ANTM AON AOS APA A ARNC ATVI AVB AVGO AVY AWK AXP AYI AZO BA BAC BAX BBT BBY BDX BEN BIIB BK BLK
```

## Verification

The app TypeScript check, production build and lint for changed TypeScript files passed using locally installed dependencies. Package downloads were blocked. The available TanStack Start and Lovable build plugin versions were 1.168.32 and 2.19.5, respectively. The manifest requests 1.168.60 and 2.26.5. The chart was built with Lightweight Charts 5.2.1. A local Node test harness transpiled the TypeScript suites and mapped their Vitest assertions to Node assertions. All 45 engine and quote checks passed. The normal Vitest and browser routing suite, a clean locked install, live Yahoo and Coinbase connections and real broker fills were not verified.

## Per-symbol evidence

The first five numeric columns reflect 0.05% cost. The last column reports a separate 0.15% cost replay. The final 20 symbols start at A.

| Symbol | Bars | Trades | Wins | Net R | Max drawdown in R | Net R at 0.15% |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| AAP | 1259 | 49 | 29 | 7.13 | 4.08 | 6.90 |
| ABBV | 1259 | 56 | 29 | 1.49 | 4.91 | 1.20 |
| ABC | 1259 | 48 | 24 | 3.92 | 4.45 | 1.72 |
| ABT | 1259 | 58 | 30 | 8.71 | 5.18 | 3.97 |
| ACN | 1259 | 54 | 24 | -10.21 | 13.16 | -10.08 |
| ADBE | 1259 | 52 | 23 | -2.59 | 4.27 | -3.86 |
| ADI | 1259 | 48 | 17 | 1.62 | 3.23 | 0.01 |
| ADM | 1259 | 48 | 19 | -9.99 | 12.75 | -9.40 |
| ADP | 1259 | 53 | 23 | -11.77 | 15.91 | -15.66 |
| ADS | 1259 | 53 | 23 | -4.24 | 6.09 | -3.37 |
| ADSK | 1259 | 57 | 30 | 5.62 | 2.38 | 3.24 |
| AEE | 1259 | 55 | 26 | 2.49 | 4.90 | 5.13 |
| AEP | 1259 | 58 | 30 | 5.38 | 5.69 | 3.91 |
| AES | 1259 | 58 | 25 | -5.82 | 8.16 | -9.08 |
| AET | 1259 | 49 | 29 | 7.67 | 5.72 | 6.77 |
| AFL | 1259 | 61 | 31 | 4.02 | 5.27 | 3.33 |
| AGN | 1259 | 54 | 25 | -0.30 | 6.85 | 1.31 |
| AIG | 1259 | 57 | 27 | -6.18 | 10.06 | -4.49 |
| AIV | 1259 | 60 | 28 | 1.15 | 7.38 | -0.34 |
| AIZ | 1259 | 49 | 24 | -1.65 | 4.67 | -1.90 |
| ALB | 1259 | 48 | 20 | 5.01 | 3.20 | 1.79 |
| ALGN | 1259 | 56 | 30 | 3.77 | 5.43 | 0.93 |
| ALK | 1259 | 46 | 20 | -1.12 | 5.77 | 0.37 |
| ALL | 1259 | 54 | 25 | -4.27 | 12.69 | -5.18 |
| ALLE | 1063 | 44 | 21 | -1.42 | 4.56 | -2.30 |
| ALXN | 1259 | 59 | 22 | -11.65 | 12.76 | -11.97 |
| AMAT | 1259 | 45 | 24 | 7.44 | 2.73 | 4.23 |
| AMD | 1259 | 47 | 17 | -1.71 | 4.37 | -2.45 |
| AME | 1259 | 56 | 20 | -5.72 | 11.75 | -7.42 |
| AMG | 1259 | 43 | 20 | 2.07 | 3.37 | -0.69 |
| AMGN | 1259 | 50 | 17 | -3.31 | 5.08 | -4.17 |
| AMP | 1259 | 43 | 23 | 13.46 | 3.36 | 9.68 |
| AMT | 1259 | 54 | 24 | -1.75 | 7.83 | 0.68 |
| AMZN | 1259 | 51 | 29 | 11.58 | 3.90 | 11.28 |
| ANDV | 1259 | 50 | 22 | 1.59 | 6.00 | -0.44 |
| ANSS | 1259 | 53 | 19 | -6.59 | 10.32 | -4.52 |
| ANTM | 1259 | 64 | 37 | 9.16 | 3.13 | 5.54 |
| AON | 1259 | 51 | 29 | 5.86 | 3.14 | 4.76 |
| AOS | 1258 | 46 | 29 | 12.58 | 1.92 | 9.79 |
| APA | 1259 | 51 | 22 | -2.72 | 9.44 | -2.48 |
| A | 1259 | 44 | 26 | 3.24 | 3.00 | 2.48 |
| ARNC | 1259 | 51 | 25 | -5.41 | 10.80 | -6.77 |
| ATVI | 1259 | 56 | 31 | 11.27 | 2.21 | 11.15 |
| AVB | 1259 | 50 | 24 | 1.92 | 8.82 | 2.03 |
| AVGO | 1259 | 57 | 33 | 9.31 | 3.27 | 9.87 |
| AVY | 1259 | 55 | 29 | 5.81 | 5.78 | 3.67 |
| AWK | 1259 | 58 | 32 | 5.85 | 3.00 | 5.16 |
| AXP | 1259 | 42 | 24 | 8.75 | 4.09 | 6.70 |
| AYI | 1259 | 52 | 27 | -0.64 | 7.05 | 2.47 |
| AZO | 1259 | 55 | 29 | 1.32 | 4.71 | -0.37 |
| BA | 1259 | 42 | 23 | 6.07 | 3.30 | 6.30 |
| BAC | 1259 | 39 | 15 | -2.01 | 6.32 | -4.79 |
| BAX | 1259 | 52 | 23 | -0.87 | 9.99 | -1.19 |
| BBT | 1259 | 48 | 18 | -0.31 | 6.99 | -2.25 |
| BBY | 1258 | 41 | 20 | 14.80 | 2.80 | 0.46 |
| BDX | 1259 | 55 | 28 | 2.42 | 3.04 | -1.00 |
| BEN | 1259 | 48 | 23 | 0.33 | 3.93 | 2.24 |
| BIIB | 1259 | 54 | 25 | -1.01 | 6.33 | -7.00 |
| BK | 1259 | 50 | 23 | -1.00 | 5.38 | -3.08 |
| BLK | 1259 | 54 | 28 | 5.02 | 2.34 | 2.02 |
