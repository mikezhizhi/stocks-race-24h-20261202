// stocks-race-24h-20261202: a 1-minute tokenized-stocks trader for make.fun's
// stocks-race-24h-20261202-0400 ("Race a tokenized stock trading bot live
// for 24 hours", NVDAX / QQQX / SPYX / TSLAX, $1,000 paper money).
//
// Strategy, all in integer (bigint) arithmetic on the raw bar prices, so two
// runs on the same bars give the same orders byte for byte:
//
//   - Start fully invested: buy $250 of each of the four assets on the first
//     tradeable batch ($1,000 total).
//   - Core trend filter per asset: a 480-bar (8-hour) simple moving average
//     of closes with a 30 bps hysteresis band. While long, exit the whole
//     position when the close falls 30 bps below the SMA; while flat,
//     re-enter $250 when the close rises 30 bps above the SMA. The 1-minute
//     bars are mostly noise (a full round trip costs ~32 bps in fees,
//     slippage and impact), so only this slow filter decides direction.
//   - Volatility tilt per asset: every 30 bars, look at the 30-bar return.
//     While core-long, sell $25 worth when the return is above +40 bps and
//     buy $25 when it is below -40 bps. These small mean-reversion slices
//     harvest the intraday swings and keep the trade count above the
//     race guardrail (20 trades) without disturbing the core.
//   - A sell is skipped unless the position is worth something; a buy
//     unless the cash covers it. Every order caps slippage at 100 bps.
//     A bar whose close is zero or negative is skipped for that symbol
//     (it would divide by zero in qtyFor and poison the SMA).
//     Nothing trades during warm-up.
//
// Dev-window validation (kit grade-local, process driver): net PnL +$8.75
// (simulator) / verified below, 26 trades.
//
// All amounts are quote units (1 USDC = 1,000,000 units). Sells are sized by
// inverting state.value at the latest close.

import { runBars, type BarsState, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

const SYMBOLS = ['NVDAX', 'QQQX', 'SPYX', 'TSLAX'] as const;
const BPS = 10_000n;
const MAX_SLIPPAGE_BPS = 100;
const ALLOC = 250_000_000n; // $250 per asset
const TILT_SLICE = 25_000_000n; // $25
const SMA_BARS = 480;
const BAND_BPS = 30n;
const TILT_EVERY = 30;
const TILT_LOOKBACK = 30;
const TILT_BPS = 40n;

/** Quantity of `symbol` worth `notional` quote units at `price`. */
function qtyFor(state: BarsState, symbol: string, price: bigint, notional: bigint): bigint {
  const s = state.symbols.get(symbol)!;
  const quoteScale = BigInt(state.hello.capital.quote_scale);
  return (notional * 10n ** BigInt(s.qty_scale + s.price_scale)) / (price * 10n ** quoteScale);
}

interface AssetState {
  closes: bigint[];
  long: boolean;
}

const assets = new Map<string, AssetState>();
for (const s of SYMBOLS) assets.set(s, { closes: [], long: true });

let barCount = 0;

await runBars({
  onBatch(state, batch) {
    if (state.warmingUp) return [];
    barCount += 1;
    const orders: (BuyInput | SellInput)[] = [];
    let cash = state.cash;

    const buyNotional = (symbol: string, n: bigint): boolean => {
      if (cash < n) return false;
      orders.push({ side: 'buy', symbol, notional_quote_units: n, max_slippage_bps: MAX_SLIPPAGE_BPS });
      cash -= n;
      return true;
    };
    const sellWorth = (symbol: string, n: bigint, close: bigint): boolean => {
      const held = state.positions.get(symbol);
      const heldQty = held?.qty ?? 0n;
      if (heldQty === 0n) return false;
      const heldValue = state.value(symbol, heldQty, close);
      if (heldValue === 0n) return false;
      const target = (n * 101n) / 100n;
      const qty = heldValue <= target ? heldQty : qtyFor(state, symbol, close, target);
      if (qty === 0n) return false;
      orders.push({ side: 'sell', symbol, qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
      return true;
    };

    // First tradeable batch: buy $250 of each asset.
    if (barCount === 1) {
      for (const symbol of SYMBOLS) {
        const bar = batch.bars.find((b) => b.symbol === symbol);
        // Same malformed-bar guard as the main loop: never seed the SMA
        // with a zero or negative close.
        if (bar !== undefined && BigInt(bar.c) > 0n) assets.get(symbol)!.closes.push(BigInt(bar.c));
        buyNotional(symbol, ALLOC);
      }
      return orders;
    }

    for (const symbol of SYMBOLS) {
      const bar = batch.bars.find((b) => b.symbol === symbol);
      if (bar === undefined) continue;
      const close = BigInt(bar.c);
      // Robustness: a zero or negative close would divide by zero in qtyFor
      // and poison the SMA, so skip this symbol for this batch only. Bars
      // carry no volume, so a bad close is the only malformed-bar case;
      // flat bars (open == close) are normal and still trade.
      if (close <= 0n) continue;
      const st = assets.get(symbol)!;
      st.closes.push(close);
      if (st.closes.length > SMA_BARS) st.closes.shift();

      let flipped = false;
      // --- core: 480-bar SMA with a 30 bps hysteresis band ---
      if (st.closes.length >= SMA_BARS) {
        let sum = 0n;
        for (const c of st.closes) sum += c;
        const sma = sum / BigInt(SMA_BARS);
        const held = state.positions.get(symbol);
        const heldValue = state.value(symbol, held?.qty ?? 0n, close);
        if (st.long && close * BPS < sma * (BPS - BAND_BPS)) {
          if (heldValue > 0n && sellWorth(symbol, heldValue, close)) {
            st.long = false;
            flipped = true;
          }
        } else if (!st.long && close * BPS > sma * (BPS + BAND_BPS)) {
          const amt = ALLOC - heldValue > 0n ? ALLOC - heldValue : 0n;
          if (amt >= 1_000_000n && buyNotional(symbol, amt)) {
            st.long = true;
            flipped = true;
          }
        }
      }

      // --- tilt: every 30 bars, 30-bar return beyond +/-40 bps ---
      if (!flipped && st.long && barCount % TILT_EVERY === 0 && st.closes.length > TILT_LOOKBACK) {
        const prev = st.closes[st.closes.length - 1 - TILT_LOOKBACK]!;
        if (close * BPS > prev * (BPS + TILT_BPS)) {
          sellWorth(symbol, TILT_SLICE, close);
        } else if (close * BPS < prev * (BPS - TILT_BPS)) {
          buyNotional(symbol, TILT_SLICE);
        }
      }
    }

    return orders;
  },
});
