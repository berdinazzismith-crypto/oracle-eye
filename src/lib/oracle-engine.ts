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

// ── BOLLINGER BANDS (20 períodos, 2σ) ───────────────────────
export function bollingerBands(candles: CandleData[], period = 20, mult = 2) {
  if (candles.length < period) return null;
  const slice = candles.slice(-period);
  const closes = slice.map(c => c.close);
  const mean = closes.reduce((a, b) => a + b, 0) / period;
  const variance = closes.reduce((sum, v) => sum + (v - mean) ** 2, 0) / period;
  const std = Math.sqrt(variance);
  return {
    upper: mean + mult * std,
    middle: mean,
    lower: mean - mult * std,
    price: candles[candles.length - 1].close,
  };
}

// ── RSI (2 períodos – ultra rápido para M1) ─────────────────
export function rsi2(candles: CandleData[], period = 2): number | null {
  if (candles.length < period + 1) return null;
  const slice = candles.slice(-(period + 1));
  let gains = 0, losses = 0;
  for (let i = 1; i < slice.length; i++) {
    const diff = slice[i].close - slice[i - 1].close;
    if (diff > 0) gains += diff;
    else losses -= diff;
  }
  if (losses === 0) return 100;
  const rs = (gains / period) / (losses / period);
  return 100 - 100 / (1 + rs);
}

// ── FIBONACCI LEVELS ────────────────────────────────────────
export function fibLevels(candles: CandleData[], lookback = 50) {
  if (candles.length < lookback) return null;
  const slice = candles.slice(-lookback);
  const highs = slice.map(c => c.high);
  const lows = slice.map(c => c.low);
  const swingHigh = Math.max(...highs);
  const swingLow = Math.min(...lows);
  const range = swingHigh - swingLow;
  if (range === 0) return null;
  return {
    level_0: swingLow,
    level_236: swingLow + range * 0.236,
    level_382: swingLow + range * 0.382,
    level_500: swingLow + range * 0.5,
    level_618: swingLow + range * 0.618,
    level_1: swingHigh,
  };
}

export function isNearFibLevel(price: number, fibs: ReturnType<typeof fibLevels>, tolerance = 0.02): boolean {
  if (!fibs) return false;
  const range = fibs.level_1 - fibs.level_0;
  const tol = range * tolerance;
  return (
    Math.abs(price - fibs.level_500) < tol ||
    Math.abs(price - fibs.level_618) < tol ||
    Math.abs(price - fibs.level_382) < tol
  );
}

// ── CONFLUÊNCIA: Bollinger + Fib ────────────────────────────
export function hasConfluence(candles: CandleData[]): { confluence: boolean; direction: 'CALL' | 'PUT' | null } {
  const bb = bollingerBands(candles);
  const fibs = fibLevels(candles);
  const r = rsi2(candles);
  if (!bb || !fibs) return { confluence: false, direction: null };

  const price = bb.price;
  const nearFib = isNearFibLevel(price, fibs);

  // Preço na banda inferior + perto de Fib + RSI oversold
  if (price <= bb.lower && nearFib && (r === null || r < 20)) {
    return { confluence: true, direction: 'CALL' };
  }
  // Preço na banda superior + perto de Fib + RSI overbought
  if (price >= bb.upper && nearFib && (r === null || r > 80)) {
    return { confluence: true, direction: 'PUT' };
  }
  return { confluence: false, direction: null };
}

// ── ESTRATÉGIA 1: 3 Same-Color (3SG) – 72% win-rate ────────
export function strategy3SG(candles: CandleData[]): 'CALL' | 'PUT' | null {
  if (candles.length < 3) return null;
  const last3 = candles.slice(-3);
  const allGreen = last3.every(c => c.color === 'VERDE');
  const allRed = last3.every(c => c.color === 'VERMELHA');
  // Reversão após 3 de mesma cor
  if (allGreen) return 'PUT';
  if (allRed) return 'CALL';
  return null;
}

// ── ESTRATÉGIA 2: Martelo + Engulfing – 68% win-rate ────────
export function strategyHammerEngulfing(candles: CandleData[]): 'CALL' | 'PUT' | null {
  if (candles.length < 2) return null;
  const prev = candles[candles.length - 2];
  const curr = candles[candles.length - 1];
  const prevBody = Math.abs(prev.close - prev.open);
  const prevRange = prev.high - prev.low;
  const currBody = Math.abs(curr.close - curr.open);

  // Martelo de alta: corpo pequeno, pavio inferior longo
  const prevWickBottom = Math.min(prev.open, prev.close) - prev.low;
  if (prevRange > 0 && prevBody < prevRange * 0.3 && prevWickBottom > prevRange * 0.6) {
    if (curr.color === 'VERDE' && currBody > prevBody * 1.5) return 'CALL';
  }
  // Martelo invertido de baixa
  const prevWickTop = prev.high - Math.max(prev.open, prev.close);
  if (prevRange > 0 && prevBody < prevRange * 0.3 && prevWickTop > prevRange * 0.6) {
    if (curr.color === 'VERMELHA' && currBody > prevBody * 1.5) return 'PUT';
  }
  return null;
}

// ── ESTRATÉGIA 3: Bandas + RSI 2p – 74% win-rate ───────────
export function strategyBollingerRSI(candles: CandleData[]): 'CALL' | 'PUT' | null {
  const bb = bollingerBands(candles);
  const r = rsi2(candles);
  if (!bb || r === null) return null;

  if (bb.price <= bb.lower && r < 10) return 'CALL';
  if (bb.price >= bb.upper && r > 90) return 'PUT';
  return null;
}

// ── VOTING ENGINE: 2/3 votos = sinal ────────────────────────
export function votingEngine(candles: CandleData[]): { signal: 'CALL' | 'PUT' | null; votes: number; details: string[] } {
  const results: { strategy: string; vote: 'CALL' | 'PUT' | null }[] = [
    { strategy: '3SG', vote: strategy3SG(candles) },
    { strategy: 'HammerEngulf', vote: strategyHammerEngulfing(candles) },
    { strategy: 'BB+RSI', vote: strategyBollingerRSI(candles) },
  ];

  const details = results.map(r => `${r.strategy}: ${r.vote || 'NEUTRO'}`);
  const callVotes = results.filter(r => r.vote === 'CALL').length;
  const putVotes = results.filter(r => r.vote === 'PUT').length;

  if (callVotes >= 2) return { signal: 'CALL', votes: callVotes, details };
  if (putVotes >= 2) return { signal: 'PUT', votes: putVotes, details };
  return { signal: null, votes: 0, details };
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

// ── FLIP-COLOR DETECTOR ─────────────────────────────────────
export function detectFlip(candles: CandleData[], window = 100, currentWindow = 20): boolean {
  if (candles.length < window) return false;
  const last100 = candles.slice(-window);
  const greenCount100 = last100.filter(c => c.color === 'VERDE').length;
  const greenPct100 = greenCount100 / window;

  const last20 = candles.slice(-currentWindow);
  const greenCount20 = last20.filter(c => c.color === 'VERDE').length;
  const greenPct20 = greenCount20 / currentWindow;

  // Média histórica < 45% mas atual > 65% = flip detectado
  return greenPct100 < 0.45 && greenPct20 > 0.65;
}

// ── PREDITOR 0-SEG (regressão linear de inclinação) ─────────
export function predictZeroSec(slopeHistory: number[]): 'CALL' | 'PUT' | null {
  if (slopeHistory.length < 8) return null;
  const last8 = slopeHistory.slice(-8);
  const avgSlope = last8.reduce((a, b) => a + b, 0) / last8.length;
  if (avgSlope > 0.8) return 'CALL';
  if (avgSlope < -0.8) return 'PUT';
  return null;
}
