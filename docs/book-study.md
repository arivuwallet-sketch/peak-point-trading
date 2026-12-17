# Wave study for Peak Point Trading

**The new strategy lost money overall.** At a modeled 0.01% round-trip cost, 189 of 781 completed paper trades won (24.20%). Average return was −0.0394R. This does not support a near-perfect win rate or using the model for live execution. Peak Point keeps its existing default strategy.

## Using the upgrade

1. On the main chart, read **Trend and momentum** for the last closed bar. Check the direction on the higher timeframe. A disagreement is displayed for review. It does not modify the existing score or paper orders. This panel uses the loaded history and omits the forming bar.
2. Open **Auction scalper** and select **Wave · book study**. Select 1m or 5m before loading a file. Check the estimated round-trip cost and the tick increment. This replay uses only the 09:30–16:00 New York window, including for currencies. It starts its indicators over each session, so the reading may differ from the main chart.
3. For one known announcement enter the scheduled time in UTC. The model blocks entries at opens within 15 minutes of the event, including both endpoints. Changing the time recomputes history. Clear it when changing instruments. No announcement feed, consensus estimate, spread monitor or automatic news trade is provided.
4. Review the three Wave lines, trigger, stop, target and decision explanation. An unfilled signal has no entry price yet. Live feeds can be delayed. Intrabar touches are provisional until the candle closes. Feed failures and market closures must be treated as historical views.
5. Expand **Paper risk budget** for the open trade or most recent close. Supply a cash limit and the account-currency value of a 1.0 price change for one tradable increment. The calculator divides the budget by the initial stop distance plus estimated fees, converted to cash, and rounds down. For example, a 100 entry, 99 stop, 0.1% cost and 10 cash per point imply 11 per increment. A 100 budget accommodates 9 increments. The calculation excludes margin, dynamic currency conversion, gaps and slippage. It never transmits a trade.
6. Use **Compare strategies** and inspect the individual closed trades. The optional filters require volume. On a price-only feed leave them off. Check the number of interrupted trades, cost sensitivity and drawdown as well as win rate.

## How the books informed the rules

| Provided book | Applied methods | What still needs judgment or external data |
| --- | --- | --- |
| Rayner Teo, *Price Action Trading Secrets*, MAEE and MBEE sections | Existing market stages, trend quality and exhaustion in the main playbook. The new replay looks for rejection at an area of value or a tight buildup that breaks. It anchors the stop beyond invalidation and checks room to a swing. | A mechanical Wave touch cannot identify every discretionary support zone, chart pattern or buildup. |
| Raghee Horner, *Thirty Days of FOREX Trading*, Wave discussion and trade journals | High, close and low 34-period EMAs, slope classification, trend pullbacks, breakout MACD filter, timeframe comparison, event windows and a reviewable journal. | Visual clock angles depend on zoom. The implementation measures slope in ATR. Review psychological levels, overlapping markets and correlated exposures manually. |
| Kathy Lien, *The Little Book of Currency Trading*, chapters 7–11 | ADX direction, double Bollinger bands, trend versus range, avoiding extended entries, event awareness and cash risk controls. | Check release importance, consensus, surprises, revisions and spreads separately. There is no verified macro feed for a surprise or post-release strategy. Carry, interest-rate differentials, longer-horizon positions and broker selection are outside this intraday simulation. |

These are original adaptations. The thresholds, timing, stop combinations and fallback target below are engineering assumptions. The books do not establish profitability for this combination. No book pages, images or full text are included.

## Reproducible decision process

- Wait for 40 uninterrupted completed bars. Normalize each Wave line's five-bar change by the prior 14-bar ATR. All three must move at least 0.18 ATR in the same direction. A missing in-session interval pauses the day. A flat series cannot qualify.
- A pullback tests the near edge, pierces the far edge by at most 0.25 ATR and closes back beyond the near edge, with a preceding close on that side. Alternatively, a break must clear the previous six bars' range, no wider than 2.5 ATR, with matching MACD (12, 26, 9) histogram sign. A concurrent pullback takes priority. Require a directional body and close in the outer 35% of the candle.
- Use a 20-close mean and population standard deviation. The close must be on the trend side, within two standard deviations. Between one and two qualifies. Closer to the mean requires rising 14-period ADX above 25.
- Put the stop one prior ATR beyond the Wave and rejection extreme or the far side of the buildup. Round outward. Reject a stop beyond four ATR or modeled cost above 10% of risk. Aim for the nearest opposing five-bar pivot in the preceding 34 bars inside the 2R projection, otherwise 2R. Round the target toward the entry.
- Require at least 1.3 units of net reward per unit of cost-inclusive risk at the signal and next open. Reject an open through the trigger or with risk over 110% of the signal distance or four ATR. No new positions at or after 15:45 ET. Only one position at a time. Stop entering after a realized session result at or below −2R.
- Stops and targets take precedence over new close signals. An opening gap through a stop fills at the open. If both levels are touched intrabar, count the stop first. A confirmed close back through the trigger, or loss of the 20-bar mean with opposing MACD, queues an exit for the next open. The same applies at the 30-minute limit. Close at session end. With sufficient aligned pressure the shared engine tightens the stop after 1R, or after 0.75R with earlier protection enabled. Indicator exits never delay the hard stop.
- Price-only simulation accepts zero volume. Pressure-based tightening needs volume and optional selective entries require at least median volume. Estimated pressure from OHLCV is not observed aggressor flow. R in the ledger uses the absolute initial fill-to-stop distance before costs. Subtract costs from realized returns.

## Historical results

Both optional switches were off and the cost was 0.01% of the fill. One trade may overlap another test on the same market. Pooled figures count completed simulations. They do not represent independent observations or a combined account.

| Market | Interval | Wins / closed | Win rate | Net R | Maximum drawdown R | Original auction net R |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| NQ | 1m | 100 / 414 | 24.15% | −7.41 | 13.57 | −7.52 |
| NQ | 5m | 14 / 57 | 24.56% | −6.87 | 8.62 | +1.31 |
| ES | 1m | 58 / 252 | 23.02% | −11.46 | 13.51 | −9.93 |
| ES | 5m | 12 / 45 | 26.67% | −5.43 | 7.28 | −2.90 |
| EUR/USD | 1m | 1 / 3 | 33.33% | −0.21 | 0.84 | No fills |
| EUR/USD | 5m | 4 / 10 | 40.00% | +0.62 | 0.86 | No fills |

The original auction strategy had 53 wins in 162 trades (32.72%) and averaged −0.1175R. The Wave rules traded much more often, lost less per trade on average and lost more in total (−30.76R versus −19.04R). Adding both optional controls to Wave produced 143 wins in 580 trades (24.66%) and −0.0499R per trade. Doubling the cost and rerunning Wave with both controls off yielded 80 wins in 356 trades and −0.0715R per trade. The EUR/USD sample is too small to establish an advantage.

An exploratory variant waited for two consecutive closes through the trigger while keeping the other exits. At 0.01% its win rates rose to 29.70%, 26.79%, 28.10% and 39.02% in the four futures rows above. Net results were −11.31R, −6.43R, −12.47R and −4.04R. The larger one-minute losses led us to retain one-close invalidation. Futures data was examined during development. The later date slices are descriptive. The EUR/USD run came after this decision.

## Repeat the audit

Use Node 22.18+ with native TypeScript support. Download the pinned [NQ_1m.csv](https://raw.githubusercontent.com/getdata-finance/nq-1m-ohlcv-stocks-historical-data/41366a5861230b7b923e0985f28e093325946dc8/NQ_1m.csv), [ES_1m.csv](https://raw.githubusercontent.com/getdata-finance/es-1m-ohlcv-stocks-historical-data/0908875a9f414e56c1d5117166965b21175774ed/ES_1m.csv) and [EURUSD_1m.csv](https://raw.githubusercontent.com/getdata-finance/eurusd-1m-ohlcv-forex-historical-data/ce8660a4af27161b4669b411a36029d68b2a4cd0/EURUSD_1m.csv). Keep those filenames.

```sh
node scripts/book-audit.mjs NQ_1m.csv ES_1m.csv EURUSD_1m.csv
node scripts/auction-replay.mjs NQ_1m.csv 5 0.01 0.25 books 2026-07-15 --whole-units
```

[All 48 rows](book-results.csv) include both strategies, intervals, cost levels and switch combinations (both off or both on). The audit reads 55,440 minute bars for each futures series and the first 60,000 EUR/USD bars. It applies the whole-unit screen to futures, assumes ticks of 0.25 and 0.00001 respectively, uses no marked events and treats the last file bar as complete. Split dates are July 15, 2026 for futures and May 1, 2026 for EUR/USD, by New York entry date. Results depend on the source files, fill assumptions and available history. No live orders or broker fills were tested.
