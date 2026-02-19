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

// ── PRISMA IA POWER ENGINE (Based on MQL Logic) ──────────────
export type PowerStats = {
  bullPercent: number;
  bearPercent: number;
  trend: 'UP' | 'DOWN' | 'NEUTRAL';
};

export function calculatePower(candles: CandleData[], smaPeriod = 20, emaPeriod = 5, lookback = 20): PowerStats {
  if (candles.length < Math.max(smaPeriod, emaPeriod, lookback) + 2) {
    return { bullPercent: 50, bearPercent: 50, trend: 'NEUTRAL' };
  }

  const sma = calculateSMA(candles, smaPeriod);
  const ema = calculateEMA(candles, emaPeriod);

  const i = candles.length - 1;
  const curr = candles[i];
  const prev = candles[i - 1];

  // Vision override if available
  const visionTrend = curr.indicatorTrend || 'NEUTRAL';

  let bull = 0, bear = 0;

  const range = curr.high - curr.low || 0.0001;
  const body = Math.abs(curr.close - curr.open);
  const bodyPercent = (body / range) * 100;

  if (curr.close > curr.open) bull += bodyPercent;
  else bear += bodyPercent;

  // EMA Trend (25 points)
  if (visionTrend === 'UP') bull += 25;
  else if (visionTrend === 'DOWN') bear += 25;
  else (ema[i] > ema[i - 1]) ? bull += 25 : bear += 25;

  // SMA Trend (25 points)
  if (visionTrend === 'UP') bull += 25;
  else if (visionTrend === 'DOWN') bear += 25;
  else (sma[i] > sma[i - 1]) ? bull += 25 : bear += 25;

  // High/Low Lookback (50 points)
  const lookbackSlice = candles.slice(-(lookback + 1), -1); // Exclude current candle
  const highest = Math.max(...lookbackSlice.map(c => c.high));
  const lowest = Math.min(...lookbackSlice.map(c => c.low));

  if (curr.close > highest) bull += 50;
  if (curr.close < lowest) bear += 50;

  const total = bull + bear || 1;
  return {
    bullPercent: (bull / total) * 100,
    bearPercent: (bear / total) * 100,
    trend: visionTrend
  };
}

// ── VOTING ENGINE: Power (63%+) + Vision Trend ──────────────
export function votingEngine(candles: CandleData[]): {
  signal: 'CALL' | 'PUT' | null;
  votes: number;
  details: string[];
  power: { bullPercent: number; bearPercent: number }
} {
  const stats = calculatePower(candles);
  const power = { bullPercent: stats.bullPercent, bearPercent: stats.bearPercent };

  const details = [
    `BULL: ${stats.bullPercent.toFixed(1)}%`,
    `BEAR: ${stats.bearPercent.toFixed(1)}%`,
    `Trend: ${stats.trend}`
  ];

  // Logic: Power >= 63% AND Trend must match
  if (stats.bullPercent >= 63 && stats.trend === 'UP') {
    return { signal: 'CALL', votes: 1, details, power };
  }

  if (stats.bearPercent >= 63 && stats.trend === 'DOWN') {
    return { signal: 'PUT', votes: 1, details, power };
  }

  return { signal: null, votes: 0, details, power };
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
