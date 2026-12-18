# ChartSage · Peak Point Trading

ChartSage analyzes price history and simulates entries and exits for stocks, commodities, forex and crypto. It does not execute orders. [Read the historical comparison and limitations](docs/replay.md) before using the signals.

## Compare 5R exits

Under **Auction scalper → Combined · Nine strategies**, choose a paper exit plan. The 90-minute 5R plan gained 18.03R on all five-minute data but lost 0.80R on later dates and 6.00R overall at doubled costs. Only five of 192 trades reached the full target. The original remains the default. See the [5R study](docs/five-r-study.md), [results](docs/five-r-results.csv) and [trade log](docs/five-r-trades.csv).

## Combined paper strategy

Choose **Auction scalper → Combined · Nine strategies** on 5m for a single-position simulation across the nine existing sources. The selected rule requires three checks, caps targets at 1.5R and waits for a second setup failure while keeping stops active. It won 26 of 67 later trades and lost 0.93R at 0.01% round-trip costs. See the [selection process and results](docs/combined-study.md), [all strategies](docs/combined-results.csv) and [trade log](docs/combined-trades.csv). The original default remains unchanged.

## Session VWAP strategies

In **Auction scalper**, choose **VWAP · Failed break** to test a reversal at the second deviation band or **VWAP · Trend pullback** to test a volume-confirmed continuation. Compare the fixed 2R target with or without the optional volatility trail. The [eight lesson references and guide](docs/vwap-study.md) and [108 replay results](docs/vwap-results.csv) show how the rules work and where they lost money. These studies are optional.

## Two video course studies

Under **Auction scalper**, choose **Body zone · Retest** to study fxalexg's three-touch zones and engulfing confirmation or **Flip · Double sweep** to study Brad Goh's 15-minute context, second sweep and pullback entry. Both are experimental intraday adaptations. The [timestamped lesson notes](docs/course-study.md) and [72 historical runs](docs/course-results.csv) cover the rules, cost sensitivity and observed losses. Neither strategy is enabled by default.

## New York sweep study

In **Auction scalper**, select **09:30 · Sweep and shift** for an optional one- or five-minute simulation based on the updated 9:30 course setup. Follow the sweep and structure shift, compare nearest and deepest gap entries, then inspect the stop and target. The [course notes and replay guide](docs/sweep-study.md) explain what was automated. The [144 runs](docs/sweep-results.csv) include higher costs and cases with no fills. Results vary by market and costs.

## Wave study

The main chart now compares the 34-period Wave with momentum and volatility bands. In **Auction scalper**, choose **Wave · book study** for a separate paper replay with annotated triggers, a manual event window and cash risk sizing. The [book guide and audit](docs/book-study.md) document all three sources and [48 historical runs](docs/book-results.csv). The new rules lost money overall and remain optional.

## Intraday auction scalper

Select **Nasdaq futures · 5m** to open the paper simulator, or choose **Auction scalper** to use the selected instrument. **Replay NQ sample** runs the pinned historical example in your browser. The separate [auction guide and test results](docs/auction.md) explain the differences between signed trade prints and estimates from candles. The tests showed mixed returns, especially on the one-minute interval. The original chart mode remains the default.

Choose **Opening range · 15m** in the strategy selector to test a confirmed opening breakout on one-minute or five-minute bars. The [research, trading rules and replay results](docs/opening-range.md) cover both gains and losses. The auction retest remains the initial selection.

**Range rejection · 30m** studies failed breaks of the first half hour. Use **Compare strategies** to see win rate, drawdown, and cost sensitivity on the same history. The [rules and full comparison](docs/range-rejection.md) include negative results and reproduction steps.

Use **Selective entries** and **Earlier profit stop** to test stricter confirmation and a faster stop adjustment independently. Both start off. The [ten-instrument study and full CSV](docs/precision-study.md) show a higher share of wins alongside negative average returns. **Compare strategies** includes the original settings for comparison.

## Reading a setup

1. Choose a symbol and timeframe. Set the estimated round-trip cost including fees and spread. The price strip shows the most recent observation. The signal uses the previous completed bar and confirmed higher-timeframe data.
2. Review the blockers, cautions and entry reasoning. A local obstacle can sit closer than TP1. The deeper reference is an alternative level only. The standard simulation uses one entry.
3. Select **Track this setup** on an eligible preview. This stores one paper ticket per symbol and timeframe in this browser. The simulated fill can predate the click because replay begins at the open after the signal. The levels, original cost assumption and direction stay pinned while the chart evaluates newer signals. **Clear tracked setup** returns to the current preview.
4. Check the current exit stop, next target, remaining size and fill reasons. The history is replayed from the saved signal whenever prices refresh. If the signal rolls out of available history the monitor pauses. A revision to price history can revise simulated fills.
5. Open **Track record** to see historical outcomes after estimated costs. Win rate, profit factor and drawdown use completed trades. The more recent slice overlaps the overall sample.

Yahoo chart refreshes run every 10 or 20 seconds while active. New setups pause if the quote is missing or more than two minutes old. The higher-timeframe feed has a four-minute allowance. A bar is confirmed by the next bar, which can leave a closed market one candle behind. The app cannot monitor an inactive browser reliably.

For open BTC-USD, ETH-USD, SOL-USD and XRP-USD simulations, the browser also subscribes to the [Coinbase Exchange ticker](https://docs.cdp.coinbase.com/exchange/websocket-feed/channels). Bid alerts apply to long exits and ask alerts to short exits. These venue-specific alerts do not change the Yahoo paper fills. A disconnected feed can miss crossings. No order is sent.

## Analysis engine

The confluence engine lives in `src/lib/` (`indicators.ts` · `analysis.ts` · `smc.ts`) and runs deterministically on the client:

- **Indicators** — EMA 20/50/200, RSI + StochRSI, MACD, ADX/DMI, CCI, ATR (with 200-bar percentile volatility regime), Bollinger + Keltner (TTM squeeze), Supertrend, Ichimoku cloud, rolling VWAP with ±1σ/±2σ bands, OBV, MFI, linear-regression slope/R², Kaufman efficiency ratio, volume profile (POC / VAH / VAL).
- **Structure** — swing pivots, HH/HL classification, BOS vs CHoCH, push-count exhaustion gauge, trendline projection, Fibonacci retracements/extensions, premium/discount location in the dealing range.
- **Smart money** — fair value gaps + inversions, order blocks + breakers, supply/demand zones (with freshness and impulse-ATR scoring), liquidity sweeps, equal-highs/lows liquidity pools (Wyckoff spring/upthrust recognition), estimated delta/CVD from candle location and volume.
- **Confluence engine** — regime-aware factor weighting (trend tactics discounted in ranges and vice versa), a rule-based strength score with a penalty for conflict, A+→D setup grading, higher-timeframe alignment gate.
- **Price-action playbook** (`playbook.ts`) — Wyckoff/Weinstein 4-stage market structure, strong/healthy/weak trend by pullback depth, overstretch from the 50 MA, candle reading by close location + relative size, classic reversal triggers, MAEE reversal and MBEE breakout checklists (power move, rejection, significance, buildup tightness, 20 MA catch-up, traffic), pre-breakout entry, S/R wear-out and triangle pressure, hidden strength/weakness, ATR exhaustion, trending vs mean-reverting test, HTF-based ride/hybrid/swing management, volatility cycle.
- **Trade plan** — market or pullback entries, stop and target explanations, at least 1.3R to TP1 after modeled costs, and warnings for nearby resistance or support. The stop uses a protective swing with a volatility buffer or an explicit volatility fallback. The paper monitor and worker share the same execution rules in `src/lib/execution.ts`.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://peak-point-trading.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/1efa220e-1445-4fd9-aa20-89e17ee6e887).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
