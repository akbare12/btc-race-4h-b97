# Apex-Ultra V8 V93 — BTC race bot (btc-race-4h-20261129-1500)

5-layer BTC scalp bot for the 4h bars-replay race: L1 anti-chop gate (30-bar range + Kaufman efficiency), L2 trend + pure-liquidity filter (EMA 20/48, ROC(35), depth/sqrt(price) momentum, anti-chase), L3 scale-in in $400 chunks to $1000, L4 initial stop −80 bps with +30 bps trailing arm (118 bps giveback) and 2-bar $100 staged exits, L5 quota engine (micro-probe $276.50, $282 trim + $279 re-buy on big winners, stale-hold exit only for entries before bar 220 held 60+ bars). Long only, max one position, deterministic, no clock/env/random.

## Parameters

- L1: block entry when range(30m) < 62 bps or Kaufman ER(30) < 0.38
- L2: EMA 20 > EMA 48, ROC(35) ≥ 52 bps, pureL rising ≥ +10 bps over 24 bars, ROC(10) < 78 bps
- L3: tranche $400/bar to $1000, buy max_slippage_bps 12
- L4: stop −80 bps, trailing 118 bps from peak after +30 bps, sell max_slippage_bps 100
- L5: probe $276.50 (cooldown 12 bars, from scored bar 200 while filled trades < 20), trim $282 / re-buy $279 on gain ≥ $300, stale exit `entryBar < 220 && age ≥ 60 && gain < $100`
- Flat branch checks the trend entry first and buys a $400 chunk when it passes; the probe only fires when there is no trend entry.

## Safety

Sell-all always uses the full held quantity; sub-$1 positions are treated as flat with a dust-cleanup sell. Probe state resets to idle after cooldown and probe sells retry on rejection. All money literals that touch SDK BigInt values use the `n` suffix.
