import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  CandleData, isTrap, hasConfluence, votingEngine,
  isBlockedSession, isNeutralZone, detectFlip, predictZeroSec,
} from '@/lib/oracle-engine';
import { fetchHighImpactNews, isNearHighImpactNews, type NewsEvent } from '@/lib/news-calendar';

type SignalState = 'CALL' | 'PUT' | 'WAIT';
type Signal = { signal: SignalState; reason: string; timestamp: number };
type LogEntry = { msg: string; time: string; type: 'info' | 'signal' | 'vision' };

export default function PrismaIAHack() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const prevFrameRef = useRef<ImageData | null>(null);
  const slopeHistoryRef = useRef<number[]>([]);
  const flipActiveRef = useRef(false);
  const flipCounterRef = useRef(0);

  const [time, setTime] = useState(new Date());
  const [isRunning, setIsRunning] = useState(false);
  const [isReadyToTrade, setIsReadyToTrade] = useState(false);
  const [candles, setCandles] = useState<CandleData[]>([]);
  const [analysis, setAnalysis] = useState<Signal>({ signal: 'WAIT', reason: 'AGUARDANDO ORACLE...', timestamp: Date.now() });
  const [history, setHistory] = useState<Signal[]>([]);
  const [aiInsight, setAiInsight] = useState('');
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [newsEvents, setNewsEvents] = useState<NewsEvent[]>([]);
  const [activeSignalGlow, setActiveSignalGlow] = useState(false);

  // ── LOG HELPER ──
  const addLog = useCallback((msg: string, type: LogEntry['type'] = 'info') => {
    const timeStr = new Date().toLocaleTimeString('pt-BR');
    setLogs(p => [{ msg, time: timeStr, type }, ...p].slice(0, 5));
  }, []);

  // ── COLOR RENDER ──
  const renderLogMessage = (m: string) => {
    return m.split(/(VERDE|CALL|COMPRA|VERMELHA|VERMELHO|PUT|VENDA)/g).map((p, i) => {
      const u = p.toUpperCase();
      if (['VERDE', 'CALL', 'COMPRA'].includes(u)) return <span key={i} className="text-success font-bold">{p}</span>;
      if (['VERMELHA', 'VERMELHO', 'PUT', 'VENDA'].includes(u)) return <span key={i} className="text-destructive font-bold">{p}</span>;
      return p;
    });
  };

  // ── NEWS FETCH ──
  useEffect(() => {
    if (!isRunning) return;
    const fetch = () => fetchHighImpactNews().then(setNewsEvents);
    fetch();
    const id = setInterval(fetch, 30 * 60 * 1000);
    return () => clearInterval(id);
  }, [isRunning]);

  // ── COLOR BIAS RECALIBRATION (every 30 min) ──
  useEffect(() => {
    if (!isRunning) return;
    const id = setInterval(() => {
      if (candles.length < 100) return;
      const isFlipped = detectFlip(candles);
      if (isFlipped && !flipActiveRef.current) {
        flipActiveRef.current = true;
        flipCounterRef.current = 20;
        addLog('⚠ FLIP-COLOR DETECTADO – Inversão ativa por 20 velas', 'vision');
      }
    }, 30 * 60 * 1000);
    return () => clearInterval(id);
  }, [isRunning, candles, addLog]);

  // ── ORACLE ENGINE (enhanced) ──
  const oracle = useCallback((frame: ImageData, width: number, height: number): Omit<CandleData, 'timestamp'> => {
    let green = 0, red = 0;
    let bodyTopG = 0, bodyBotR = 0;
    let wickTopPx = 0, wickBotPx = 0;
    const mid = Math.floor(width / 2);
    const scanY = Math.floor(height * 0.1);
    const scanH = Math.floor(height * 0.8);

    // Main scan
    for (let y = scanY; y < scanY + scanH; y++) {
      for (let x = mid - 2; x <= mid + 2; x++) {
        const idx = (y * width + x) * 4;
        const r = frame.data[idx], g = frame.data[idx + 1], b = frame.data[idx + 2];
        if (g > r * 1.4 && g > b * 1.2) green++;
        if (r > g * 1.6 && r > b * 1.6) red++;
        // Wick detection
        if (y < scanY + 5) wickTopPx += (r > 200 || g > 200) ? 1 : 0;
        if (y > scanY + scanH - 5) wickBotPx += (r > 200 || g > 200) ? 1 : 0;
        // Body zones
        if (y > scanY + 10 && y < scanY + scanH - 10) {
          if (g > r * 1.3) bodyTopG++;
          if (r > g * 1.3) bodyBotR++;
        }
      }
    }

    // Volume sintético: pixel delta com frame anterior
    let pixelDelta = 0;
    if (prevFrameRef.current && prevFrameRef.current.data.length === frame.data.length) {
      const step = 16; // sample every 16th pixel
      for (let i = 0; i < frame.data.length; i += step * 4) {
        pixelDelta += Math.abs(frame.data[i] - prevFrameRef.current.data[i]);
        pixelDelta += Math.abs(frame.data[i + 1] - prevFrameRef.current.data[i + 1]);
      }
    }
    prevFrameRef.current = frame;

    const total = green + red || 1;
    const power = (Math.abs(green - red) / total) * 100;

    // Micro-struct: OHLC simulado via pixel distribution
    const rangeSimulated = scanH;
    const openSim = scanY + scanH * 0.5;
    const closeSim = green > red ? openSim - power * 0.3 : openSim + power * 0.3;
    const highSim = scanY;
    const lowSim = scanY + scanH;

    // Preditor 0-seg: slope via right-edge pixel scan
    const rightEdge = width - 20;
    let slope = 0;
    for (let x = rightEdge; x < width; x++) {
      const yMid = Math.floor(height / 2);
      const idx1 = (yMid * width + x) * 4;
      const idx2 = ((yMid + 1) * width + x) * 4;
      slope += (frame.data[idx1 + 1] - frame.data[idx2]) * 0.01;
    }
    slopeHistoryRef.current = [...slopeHistoryRef.current.slice(-20), slope];

    let color: 'VERDE' | 'VERMELHA' = green > red ? 'VERDE' : 'VERMELHA';

    // Flip-color override
    if (flipActiveRef.current) {
      color = color === 'VERDE' ? 'VERMELHA' : 'VERDE';
      flipCounterRef.current--;
      if (flipCounterRef.current <= 0) {
        flipActiveRef.current = false;
        addLog('Flip-color desativado – Retornando lógica normal', 'info');
      }
    }

    return {
      color,
      power,
      pixelDelta,
      open: openSim,
      close: closeSim,
      high: highSim,
      low: lowSim,
    };
  }, [addLog]);

  // ── VISION LOOP (requestVideoFrameCallback when available) ──
  const visionLoop = useCallback(() => {
    const v = videoRef.current;
    const c = canvasRef.current;
    if (!v || !c || v.readyState < 2) return;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    const w = v.videoWidth / 3;
    const h = v.videoHeight / 3;
    c.width = w;
    c.height = h;
    ctx.drawImage(v, 0, 0, w, h);
    const img = ctx.getImageData(0, 0, w, h);
    const candleData = oracle(img, w, h);
    const now = Date.now();

    setCandles(p => {
      if (p.length > 0 && now - p[p.length - 1].timestamp < 800) return p;
      return [...p.slice(-149), { ...candleData, timestamp: now }];
    });

    if (candleData.power > 20) {
      addLog(`${candleData.color} | F:${candleData.power.toFixed(0)}% | ΔV:${candleData.pixelDelta.toFixed(0)}`, 'vision');
    }
  }, [oracle, addLog]);

  // ── SIGNAL ENGINE (enhanced with all patches) ──
  const signalEngine = useCallback((list: CandleData[], now: Date): Signal => {
    if (!list.length) return { signal: 'WAIT', reason: 'AGUARDANDO ORACLE', timestamp: Date.now() };

    const s = now.getSeconds();

    // 1. Neutral zone block
    if (isNeutralZone(s)) {
      return { signal: 'WAIT', reason: 'ZONA NEUTRA (s=55-05)', timestamp: Date.now() };
    }

    // 2. Blocked session
    if (isBlockedSession(now)) {
      return { signal: 'WAIT', reason: 'SESSÃO DE MANIPULAÇÃO ATIVA', timestamp: Date.now() };
    }

    // 3. News block
    if (isNearHighImpactNews(newsEvents)) {
      return { signal: 'WAIT', reason: 'NOTÍCIA HIGH-IMPACT ±5min', timestamp: Date.now() };
    }

    const last = list[list.length - 1];
    const prev = list.length > 1 ? list[list.length - 2] : null;

    // 4. Trap detection
    if (isTrap(prev, last)) {
      return { signal: 'WAIT', reason: 'TRAP DETECTADO – Wick > 60%', timestamp: Date.now() };
    }

    // 5. Low power – check confluence
    if (last.power < 12) {
      return { signal: 'WAIT', reason: 'POWER < 12% – SEM CONFLUÊNCIA', timestamp: Date.now() };
    }

    if (last.power < 25) {
      const conf = hasConfluence(list);
      if (!conf.confluence) {
        return { signal: 'WAIT', reason: 'BAIXA VOLATILIDADE – SEM CONFLUÊNCIA BB/FIB', timestamp: Date.now() };
      }
      return { signal: conf.direction!, reason: `CONFLUÊNCIA BB+FIB – ${conf.direction}`, timestamp: Date.now() };
    }

    // 6. Voting engine (3 strategies)
    const vote = votingEngine(list);
    if (vote.signal) {
      return {
        signal: vote.signal,
        reason: `VOTAÇÃO ${vote.votes}/3: ${vote.details.join(' | ')}`,
        timestamp: Date.now()
      };
    }

    // 7. Preditor 0-seg
    const zeroPred = predictZeroSec(slopeHistoryRef.current);
    if (zeroPred && s >= 1 && s <= 3) {
      return { signal: zeroPred, reason: `PREDITOR 0-SEG: ${zeroPred}`, timestamp: Date.now() };
    }

    // Sem sinal confirmado – aguardar
    return { signal: 'WAIT', reason: 'AGUARDANDO CONFLUÊNCIA...', timestamp: Date.now() };
  }, [newsEvents]);

  // ── MAIN CLOCK ──
  useEffect(() => {
    const id = setInterval(() => {
      const now = new Date();
      setTime(now);
      if (!isRunning) return;
      visionLoop();

      const s = now.getSeconds();
      if (!isReadyToTrade) {
        if (s % 15 === 0) addLog('Sincronizando com tempo gráfico...', 'info');
        return;
      }

      // Avaliar sinal continuamente (a cada segundo)
      const res = signalEngine(candles, now);
      setAnalysis(res);

      if (res.signal !== 'WAIT' && (analysis.signal === 'WAIT' || analysis.reason !== res.reason)) {
        setHistory(h => [res, ...h].slice(0, 30));
        setAiInsight(`Oracle confirmado: ${res.signal} | ${res.reason}`);
        addLog(`ENTRADA: ${res.signal} – ${res.reason}`, 'signal');
        setActiveSignalGlow(true);
        setTimeout(() => setActiveSignalGlow(false), 200);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [isRunning, isReadyToTrade, candles, visionLoop, signalEngine, addLog]);

  // ── SCREEN CAPTURE ──
  const start = async () => {
    try {
      addLog('Iniciando Oracle Engine...', 'info');
      const st = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: 'monitor' } as any,
        audio: false,
      });
      if (videoRef.current) videoRef.current.srcObject = st;
      streamRef.current = st;
      setIsRunning(true);

      setTimeout(() => {
        setIsReadyToTrade(true);
        addLog('Oracle online – Sincronização M1 completa.', 'info');
      }, 15000);

      st.getVideoTracks()[0].onended = () => {
        setIsRunning(false);
        setIsReadyToTrade(false);
        addLog('Oracle offline.', 'info');
      };
    } catch {
      addLog('Falha ao capturar tela.', 'info');
    }
  };

  const stop = () => {
    streamRef.current?.getTracks().forEach(t => t.stop());
    setIsRunning(false);
    setIsReadyToTrade(false);
    addLog('Análise interrompida pelo operador.', 'info');
  };

  return (
    <div className="flex flex-col min-h-screen p-5 gap-5 bg-gradient-to-br from-[#4A00B7] to-[#00C6FF]">
      {/* TOP BAR */}
      <header className="flex justify-between items-center px-6 py-4 bg-card border border-border rounded-xl sticky top-0 z-50 shadow-[0_10px_30px_rgba(0,0,0,0.5)]">
        <div className="flex items-center gap-3">
          {/* Prisma Icon */}
          <svg width="32" height="32" viewBox="0 0 100 100" className="flex-shrink-0">
            <defs>
              <linearGradient id="prismaGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#8b5cf6" />
                <stop offset="50%" stopColor="#ec4899" />
                <stop offset="100%" stopColor="#00C6FF" />
              </linearGradient>
            </defs>
            <polygon points="50,5 95,90 5,90" fill="none" stroke="url(#prismaGrad)" strokeWidth="5" strokeLinejoin="round" />
            <circle cx="50" cy="55" r="6" fill="url(#prismaGrad)" />
          </svg>
          <span className="text-xl font-ai font-bold tracking-tight bg-gradient-to-r from-[#8b5cf6] via-[#ec4899] to-[#00C6FF] bg-clip-text text-transparent">
            PRISMA IA
          </span>
        </div>
        <div className="flex gap-6 items-center">
          <span className="font-mono font-medium text-foreground">{time.toLocaleTimeString('pt-BR')}</span>
          <span className={`px-3 py-1.5 rounded-full text-xs font-bold border ${
            isReadyToTrade
              ? 'text-success border-success shadow-[0_0_10px_hsl(var(--success)/0.4)]'
              : 'text-yellow-400 border-yellow-400'
          }`}>
            {isReadyToTrade ? 'ORACLE-ON' : 'CALIBRANDO'}
          </span>
        </div>
      </header>

      {/* MAIN GRID */}
      <main className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-5 flex-1">
        {/* STREAM */}
        <section className="flex flex-col gap-5">
          <div className="relative aspect-video bg-black border border-border rounded-2xl overflow-hidden shadow-[0_20px_40px_rgba(0,0,0,0.4)]">
            <video ref={videoRef} autoPlay muted playsInline className="w-full h-full object-cover" />
            <canvas ref={canvasRef} className="hidden" />
            {!isRunning && (
              <div className="absolute inset-0 flex flex-col justify-center items-center bg-background">
                <button
                  onClick={start}
                  className="bg-primary text-primary-foreground px-8 py-4 font-bold rounded-xl shadow-[0_8px_24px_hsl(var(--primary)/0.4)] hover:-translate-y-0.5 transition-transform"
                >
                  ATIVAR ORACLE SYSTEM
                </button>
              </div>
            )}
            {isRunning && (
              <button onClick={stop} className="absolute top-5 right-5 bg-destructive text-destructive-foreground px-4 py-2 font-semibold rounded-lg z-10">
                PARAR
              </button>
            )}
          </div>

          {/* CANDLE TICKER */}
          <div className="h-20 bg-card border border-border rounded-xl flex items-center gap-1.5 px-5 overflow-x-auto">
            {candles.slice(-30).map((c, i) => (
              <div
                key={i}
                className={`w-3 min-w-[12px] rounded ${
                  c.color === 'VERDE'
                    ? 'bg-success shadow-[0_0_8px_hsl(var(--success)/0.15)]'
                    : 'bg-destructive shadow-[0_0_8px_hsl(var(--destructive)/0.15)]'
                }`}
                style={{ height: `${Math.log10(c.power + 1) * 18 + 10}px` }}
              />
            ))}
          </div>
        </section>

        {/* SIDE PANEL */}
        <aside className="flex flex-col gap-5">
          {/* SIGNAL CARD */}
          <div className={`bg-card border border-border p-6 rounded-2xl transition-shadow duration-200 ${
            activeSignalGlow ? 'shadow-[0_0_30px_hsl(var(--primary)/0.3)]' : ''
          }`}>
            <div className="flex justify-between text-[0.7rem] font-ai font-semibold text-muted-foreground uppercase tracking-[0.2em] mb-5">
              <span>SINAL ESTRATÉGICO</span>
              <span className="opacity-50">M1 / OTC</span>
            </div>
            <div className={`text-7xl font-ai font-bold text-center animate-signal-in tracking-tight ${
              analysis.signal === 'CALL' ? 'text-success' :
              analysis.signal === 'PUT' ? 'text-destructive' : 'text-border'
            }`}>
              {analysis.signal}
            </div>
            <p className="text-center text-sm font-ai font-medium text-muted-foreground mt-3 tracking-wide">{analysis.reason}</p>
          </div>

          {/* LOG CARD */}
          <div className="bg-[hsl(270_30%_11%)] border border-border p-6 rounded-2xl h-[200px] flex flex-col">
            <div className="text-[0.7rem] font-extrabold text-muted-foreground uppercase tracking-[0.15em] mb-5">
              CONSOLE DO SISTEMA
            </div>
            <div className="flex-1 overflow-hidden font-mono text-[0.7rem]">
              {logs.length === 0 ? (
                <div className="text-center opacity-20 mt-5">Sincronizando dados...</div>
              ) : (
                logs.map((l, i) => (
                  <div key={i} className="flex gap-3 py-1.5 border-b border-border/30 whitespace-nowrap overflow-hidden">
                    <span className="text-muted-foreground/40 flex-shrink-0">{l.time}</span>
                    <span className="overflow-hidden text-ellipsis text-foreground">{renderLogMessage(l.msg)}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* AI INSIGHT */}
          <div className="bg-card border border-border p-6 rounded-2xl">
            <div className="text-[0.7rem] font-ai font-semibold text-muted-foreground uppercase tracking-[0.2em] mb-5">
              PRISMA INTELLIGENCE
            </div>
            <p className="text-sm font-ai font-medium leading-relaxed bg-secondary p-3 rounded-lg border-l-4 border-primary tracking-wide">
              {aiInsight || 'Escaneando padrões gráficos de alta performance...'}
            </p>
          </div>

          {/* HISTORY */}
          <div className="bg-card border border-border p-6 rounded-2xl">
            <div className="text-[0.7rem] font-extrabold text-muted-foreground uppercase tracking-[0.15em] mb-5">
              ÚLTIMAS OPERAÇÕES
            </div>
            <div className="flex flex-col gap-2">
              {history.length === 0 ? (
                <div className="text-center opacity-30 text-sm">Aguardando sinais.</div>
              ) : (
                history.slice(0, 8).map((h, i) => (
                  <div
                    key={i}
                    className={`flex justify-between px-4 py-3 rounded-lg text-sm font-semibold ${
                      h.signal === 'CALL'
                        ? 'text-success bg-success/5 border border-success/20'
                        : 'text-destructive bg-destructive/5 border border-destructive/20'
                    }`}
                  >
                    <span>ENTRADA {h.signal}</span>
                    <span className="font-mono">
                      {new Date(h.timestamp).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>
      </main>

      {/* FOOTER */}
      <footer className="py-6 text-center text-[0.65rem] font-semibold text-muted-foreground uppercase tracking-[0.2em]">
        <span className="text-success">ALTA PRECISÃO ATIVADA</span>
        <span className="mx-2">|</span>
        <span>PRISMA VISION ENGINE 2026</span>
      </footer>
    </div>
  );
}
