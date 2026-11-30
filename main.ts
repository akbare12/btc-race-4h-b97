// Apex-Ultra V8 V93 — BTC race 4h bot (btc-race-4h-20261129-1500). 5-layer: L1 anti-chop (range30/ER30), L2 trend + pure-LP, L3 scale-in $400 chunks, L4 stop/trailing/staged exit, L5 quota engine (probe/trim/stale-exit). Deterministic: no clock, env or random.
// Probe lifecycle: idle -> sent (buy placed) -> open (fill seen, sold next bar) -> cool (12 bars) -> idle; a rejected probe buy also cools 12 bars so the probe can cycle again.
import { runBars } from "./vendor/makefun-bars.ts";
const CH = [400000000n, 400000000n, 200000000n], PROBE = 276500000n, TRIM = 282000000n, REBUY = 279000000n, EX100 = 100000000n, DUST = 1000000n;
let SYM = "", closes: number[] = [], highs: number[] = [], lows: number[] = [], pls: number[] = [], emaF = 0, emaS = 0, entryBar = -1, stage = 0, peakGain = 0, trades = 0, probe = "idle", probeId = "", probeCool = -1, probeFilled = false, trimDone = false, rebuyPend = false, exitStage = 0;
function roc(n: number): number { const L = closes.length; return L <= n ? 0 : (closes[L - 1] / closes[L - 1 - n] - 1) * 10000; }
function qtyFor(q: bigint, val: bigint, amt: bigint): bigint { return val > 0n ? (q * amt) / val : 0n; }
await runBars({
  onHello(s) { SYM = s.hello.symbols.find((x) => x.symbol.includes("BTC"))?.symbol ?? s.hello.symbols[0].symbol; },
  onBatch(s, b) {
    const i = s.seq - s.warmupBars;
    for (const f of b.fills) { if (f.status === "filled") { trades++; if (f.client_id === probeId) { probeFilled = true; probe = "open"; } if (f.client_id.startsWith("tm")) rebuyPend = true; } else if (f.client_id === probeId) { probe = "cool"; probeCool = i + 12; } }
    const bar = b.bars.find((x) => x.symbol === SYM); if (!bar) return [];
    const c = Number(bar.c) / 100000, h = Number(bar.h) / 100000, l = Number(bar.l) / 100000;
    if (!closes.length) { emaF = emaS = c; } else { emaF = c * (2 / 21) + emaF * (19 / 21); emaS = c * (2 / 49) + emaS * (47 / 49); }
    closes.push(c); highs.push(h); lows.push(l);
    const dep = s.depthAt(SYM); pls.push(dep ? Number(dep[0]) / 1000000 / Math.sqrt(c) : 0);
    if (s.warmingUp || i < 0) return [];
    const held = s.positions.get(SYM), qty = held?.qty ?? 0n, val = held ? s.value(SYM, qty) : 0n, cost = held?.cost ?? 0n;
    const gainBps = cost > 0n ? (Number(val - cost) * 10000) / Number(cost) : 0, gainUsd = Number(val - cost) / 1000000;
    if (held && qty > 0n && val < DUST) { entryBar = -1; stage = 0; peakGain = 0; trimDone = false; exitStage = 0; rebuyPend = false; probe = "idle"; return [{ side: "sell", symbol: SYM, qty, max_slippage_bps: 100, client_id: `d${i}` }]; }
    if (qty > 0n && gainBps > peakGain) peakGain = gainBps;
    const L = closes.length, win30 = closes.slice(-30);
    const range30 = L >= 30 ? ((Math.max(...highs.slice(-30)) - Math.min(...lows.slice(-30))) / c) * 10000 : 9999;
    let er30 = 999; if (L >= 31) { let sd = 0; for (let k = L - 30; k < L; k++) sd += Math.abs(closes[k] - closes[k - 1]); er30 = sd > 0 ? Math.abs(c - closes[L - 31]) / sd : 0; }
    const plChg = pls.length > 24 && pls[pls.length - 25] > 0 ? (pls[pls.length - 1] / pls[pls.length - 25] - 1) * 10000 : 0;
    const entryOk = L >= 50 && range30 >= 62 && er30 >= 0.38 && emaF > emaS && roc(35) >= 52 && plChg >= 10 && roc(10) < 78;
    const sellAll = (id: string) => { entryBar = -1; stage = 0; peakGain = 0; trimDone = false; exitStage = 0; rebuyPend = false; return [{ side: "sell", symbol: SYM, qty, max_slippage_bps: 100, client_id: id }]; };
    if (qty > 0n) {
      if (probeFilled) { probeFilled = false; probe = "cool"; probeCool = i + 12; return sellAll(`ps${i}`); }
      if (gainBps <= -80 || (peakGain >= 30 && gainBps <= peakGain - 118)) return sellAll(`x${i}`);
      if (entryBar >= 0 && entryBar < 220 && i - entryBar >= 60 && gainUsd < 100) { if (exitStage === 0) { exitStage = 1; const q = qtyFor(qty, val, EX100); return q > 0n && q < qty ? [{ side: "sell", symbol: SYM, qty: q, max_slippage_bps: 100, client_id: `x${i}` }] : sellAll(`x${i}`); } return sellAll(`x${i}`); }
      if (!trimDone && gainUsd >= 300) { trimDone = true; const q = qtyFor(qty, val, TRIM); return q > 0n && q < qty ? [{ side: "sell", symbol: SYM, qty: q, max_slippage_bps: 100, client_id: `tm${i}` }] : []; }
      if (rebuyPend) { rebuyPend = false; if (s.cash >= REBUY) return [{ side: "buy", symbol: SYM, notional_quote_units: REBUY, max_slippage_bps: 12, client_id: `rb${i}` }]; }
      if (stage < 3 && entryOk && s.cash >= CH[stage]) { const n = CH[stage]; stage++; return [{ side: "buy", symbol: SYM, notional_quote_units: n, max_slippage_bps: 12, client_id: `t${i}s${stage}` }]; }
      return [];
    }
    if (probe === "sent") return [];
    if (probe === "cool" && i >= probeCool) probe = "idle";
    if (entryOk && s.cash >= CH[0]) { entryBar = i; stage = 1; peakGain = 0; trimDone = false; return [{ side: "buy", symbol: SYM, notional_quote_units: CH[0], max_slippage_bps: 12, client_id: `t${i}s1` }]; }
    if (i >= 200 && trades < 20 && probe === "idle" && i >= probeCool && s.cash >= PROBE) { probe = "sent"; probeId = `pb${i}`; return [{ side: "buy", symbol: SYM, notional_quote_units: PROBE, max_slippage_bps: 12, client_id: probeId }]; }
    return [];
  },
});
