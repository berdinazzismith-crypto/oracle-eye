// ============================================================
// PRISMA ORACLE ENGINE – Módulos de estratégia independentes
// Trap detection, Bollinger, RSI, Fibonacci, 3SG, Martelo+Engulfing
// ============================================================

export type CandleData = {
  open: number;
  close: number;
  high: number;
  low: number;
  color: 'VERDE' | 'VERMELHA';
  power: number;
  timestamp: number;
  pixelDelta: number; // volume sintético
  indicatorTrend?: 'UP' | 'DOWN' | 'NEUTRAL';
};

// ── TRAP DETECTION ──────────────────────────────────────────
export function isTrap(prev: CandleData | null, curr: CandleData): boolean {
  if (!prev) return false;
  const bodyPrev = Math.abs(prev.close - prev.open);
  const bodyCurr = Math.abs(curr.close - curr.open);
  const wickTop = curr.high - Math.max(curr.open, curr.close);
  const wickBottom = Math.min(curr.open, curr.close) - curr.low;
  const range = curr.high - curr.low;
  if (range === 0) return false;
  return (
    bodyCurr < range * 0.3 &&
    (wickTop > range * 0.6 || wickBottom > range * 0.6) &&
    bodyPrev > bodyCurr * 2
  );
}

// ── MOVING AVERAGES ──────────────────────────────────────────
export function calculateSMA(candles: CandleData[], period: number): number[] {
  const values: number[] = [];
  for (let i = 0; i < candles.length; i++) {
    if (i < period - 1) {
      values.push(0);
      continue;
    }
    const slice = candles.slice(i - period + 1, i + 1);
    const sum = slice.reduce((a, b) => a + b.close, 0);
    values.push(sum / period);
  }
  return values;
}

export function calculateEMA(candles: CandleData[], period: number): number[] {
  const values: number[] = [];
  const k = 2 / (period + 1);
  let ema = 0;
  for (let i = 0; i < candles.length; i++) {
    if (i === 0) {
      ema = candles[i].close;
    } else {
      ema = candles[i].close * k + ema * (1 - k);
    }
    values.push(ema);
  }
  return values;
}

export function calculateTMA(candles: CandleData[], period: number): number[] {
  const halfPeriod = Math.floor(period / 2) + 1;
  const sma1 = calculateSMA(candles, halfPeriod);

  // Create a temporary CandleData-like array for the second SMA
  const tempCandles = sma1.map((val, idx) => ({
    ...candles[idx],
    close: val
  }));

  return calculateSMA(tempCandles, halfPeriod);
}

// ── PRISMA IA ULTRA POWER ENGINE ─────────────────────────────
export type PowerStats = {
  bullPercent: number;
  bearPercent: number;
  trend: 'UP' | 'DOWN' | 'NEUTRAL';
  noTradeZone: boolean;
};

export function getUltraLogic(candles: CandleData[]) {
  const smaPeriod = 20;
  const emaPeriod = 5;
  const tmaPeriod = 18;
  const lookback = 20;

  if (candles.length < Math.max(smaPeriod, emaPeriod, tmaPeriod, lookback) + 2) return null;

  const sma = calculateSMA(candles, smaPeriod);
  const ema = calculateEMA(candles, emaPeriod);
  const tma = calculateTMA(candles, tmaPeriod);

  const i = candles.length - 1;
  const curr = candles[i];
  const prev = candles[i - 1];

  // Vision override if available
  const visionTrend = curr.indicatorTrend;

  // TMA, SMA, EMA directions
  const tmaUp = visionTrend ? visionTrend === 'UP' : tma[i] > tma[i - 1];
  const smaUp = visionTrend ? visionTrend === 'UP' : sma[i] > sma[i - 1];
  const emaUp = visionTrend ? visionTrend === 'UP' : ema[i] > ema[i - 1];

  const trendUp = visionTrend === 'UP' || (tmaUp && smaUp && emaUp);
  const trendDown = visionTrend === 'DOWN' || (!tmaUp && !smaUp && !emaUp);

  // Candle data
  const range = curr.high - curr.low || 0.0001;
  const body = Math.abs(curr.close - curr.open);
  const bodyPercent = (body / range) * 100;
  const upperWick = curr.high - Math.max(curr.open, curr.close);
  const lowerWick = Math.min(curr.open, curr.close) - curr.low;

  // Pullback Logic
  const pullbackUp = trendUp && curr.close < curr.open && lowerWick > upperWick && bodyPercent < 60;
  const pullbackDown = trendDown && curr.close > curr.open && upperWick > lowerWick && bodyPercent < 60;

  // Exhaustion Logic (No Trade Zone)
  const distEma = Math.abs(curr.close - ema[i]);
  const farFromMa = distEma > (range * 1.2);
  const exhaustBuy = trendUp && upperWick > (range * 0.55) && bodyPercent < 40 && farFromMa;
  const exhaustSell = trendDown && lowerWick > (range * 0.55) && bodyPercent < 40 && farFromMa;
  const noTradeZone = exhaustBuy || exhaustSell;

  // Power Calculation
  let bull = 0, bear = 0;
  if (curr.close > curr.open) bull += bodyPercent;
  else bear += bodyPercent;

  if (emaUp) bull += 25; else bear += 25;
  if (smaUp) bull += 25; else bear += 25;

  const lookbackSlice = candles.slice(-(lookback + 1), -1);
  const highest = Math.max(...lookbackSlice.map(c => c.high));
  const lowest = Math.min(...lookbackSlice.map(c => c.low));

  if (curr.close > highest) bull += 50;
  if (curr.close < lowest) bear += 50;

  const total = bull + bear || 1;
  const bullPercent = (bull / total) * 100;
  const bearPercent = (bear / total) * 100;

  // Smart Release
  const allowBuy = trendUp && !noTradeZone && (pullbackUp || bullPercent > 80);
  const allowSell = trendDown && !noTradeZone && (pullbackDown || bearPercent > 80);

  // Prisma Signal
  const prismaBuy = bullPercent >= 100 && allowBuy;
  const prismaSell = bearPercent >= 100 && allowSell;

  // Foda Signal (Engulfing / Harami) - using prev and prevPrev to avoid repainting
  const prevPrev = candles[candles.length - 3];

  const engBuy = prev.close > prev.open && prevPrev.close < prevPrev.open && prev.close > prevPrev.open && prev.close > prevPrev.close;
  const engSell = prev.close < prev.open && prevPrev.close > prevPrev.open && prev.close < prevPrev.open && prev.close < prevPrev.close;

  const haramiBuy = prev.high < prevPrev.high && prev.low > prevPrev.low && prevPrev.close < prevPrev.open;
  const haramiSell = prev.high < prevPrev.high && prev.low > prevPrev.low && prevPrev.close > prevPrev.open;

  const fodaBuy = engBuy || haramiBuy;
  const fodaSell = engSell || haramiSell;

  // Confluence
  const confluenciaBuy = prismaBuy && fodaBuy;
  const confluenciaSell = prismaSell && fodaSell;

  return {
    trend: trendUp ? 'UP' : (trendDown ? 'DOWN' : 'NEUTRAL'),
    noTradeZone,
    bullPercent,
    bearPercent,
    confluenciaBuy,
    confluenciaSell,
    prismaBuy,
    prismaSell,
    fodaBuy,
    fodaSell,
    details: [
      `Trend: ${trendUp ? 'UP' : (trendDown ? 'DOWN' : 'NEUTRAL')}`,
      `NTZ: ${noTradeZone ? 'YES' : 'NO'}`,
      `Prisma: ${prismaBuy ? 'BUY' : (prismaSell ? 'SELL' : 'NO')}`,
      `Foda: ${fodaBuy ? 'BUY' : (fodaSell ? 'SELL' : 'NO')}`
    ]
  };
}

export function votingEngine(candles: CandleData[]): {
  signal: 'CALL' | 'PUT' | null;
  votes: number;
  details: string[];
  power: { bullPercent: number; bearPercent: number }
} {
  const logic = getUltraLogic(candles);
  if (!logic) return { signal: null, votes: 0, details: [], power: { bullPercent: 50, bearPercent: 50 } };

  const power = { bullPercent: logic.bullPercent, bearPercent: logic.bearPercent };

  if (logic.confluenciaBuy) return { signal: 'CALL', votes: 2, details: logic.details, power };
  if (logic.confluenciaSell) return { signal: 'PUT', votes: 2, details: logic.details, power };

  return { signal: null, votes: 0, details: logic.details, power };
}

// ── FORCE CANDLE DETECTION ──────────────────────────────────
export function detectForceCandle(candle: CandleData | null): 'BULL' | 'BEAR' | null {
  if (!candle) return null;
  const body = Math.abs(candle.close - candle.open);
  const range = candle.high - candle.low;
  if (range === 0) return null;

  const bodyPercent = (body / range) * 100;

  // Se o corpo for > 70% do range total, é uma vela de força
  if (bodyPercent > 70) {
    return candle.color === 'VERDE' ? 'BULL' : 'BEAR';
  }
  return null;
}

// ── BLOCK SESSIONS (UTC-3) ──────────────────────────────────
const BLOCK_SESSIONS: [number, number][] = [
  [0, 2],   // 00:00 - 02:00
  [9, 11],  // 09:00 - 11:00
  [15, 17], // 15:00 - 17:00
];

export function isBlockedSession(now: Date): boolean {
  const h = now.getHours(); // assumindo timezone local = UTC-3
  return BLOCK_SESSIONS.some(([start, end]) => h >= start && h < end);
}

// ── NEUTRAL ZONE (s=55 até s=05) ────────────────────────────
export function isNeutralZone(seconds: number): boolean {
  return seconds >= 55 || seconds <= 5;
}
