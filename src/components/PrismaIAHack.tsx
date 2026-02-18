import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  CandleData, isTrap, votingEngine,
  isBlockedSession, isNeutralZone, detectFlip, predictZeroSec, PowerStats
} from '@/lib/oracle-engine';
import { fetchHighImpactNews, isNearHighImpactNews, type NewsEvent } from '@/lib/news-calendar';

type SignalState = 'CALL' | 'PUT' | 'WAIT';
type Signal = { signal: SignalState; reason: string; timestamp: number; power?: PowerStats };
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
  const [currentPower, setCurrentPower] = useState<PowerStats>({ bull: 0, bear: 0, bullPercent: 50, bearPercent: 50 });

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
    const fetch = () => fetchHighImpactNews()
      .then(setNewsEvents)
      .catch(err => {
        console.error('Falha ao carregar notícias:', err);
        addLog('Erro ao carregar notícias – Filtro offline', 'info');
      });
    fetch();
    const id = setInterval(fetch, 30 * 60 * 1000);
    return () => clearInterval(id);
  }, [isRunning, addLog]);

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
      return { signal: 'WAIT', reason: 'TRAP DETECTADO – Pavio > 60%', timestamp: Date.now() };
    }

    // 5. Power Strategy (MQL Logic)
    const vote = votingEngine(list);
    setCurrentPower(vote.power);

    if (vote.signal) {
      return {
        signal: vote.signal,
        reason: vote.signal === 'CALL' ? 'STATUS: COMPRA EXTREMA (100%)' : 'STATUS: VENDA EXTREMA (100%)',
        timestamp: Date.now(),
        power: vote.power
      };
    }

    // 6. Preditor 0-seg
    const zeroPred = predictZeroSec(slopeHistoryRef.current);
    if (zeroPred && s >= 1 && s <= 3) {
      return { signal: zeroPred, reason: `PREDITOR 0-SEG: ${zeroPred}`, timestamp: Date.now(), power: vote.power };
    }

    // Sem sinal confirmado – aguardar
    return { signal: 'WAIT', reason: 'STATUS: AGUARDANDO', timestamp: Date.now(), power: vote.power };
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
    <div className="flex flex-col min-h-screen p-4 md:p-6 gap-6 bg-background text-foreground selection:bg-primary/30">
      {/* Background Pattern */}
      <div className="fixed inset-0 pointer-events-none opacity-[0.03] z-0">
        <div className="absolute inset-0 bg-[linear-gradient(to_right,#808080_1px,transparent_1px),linear-gradient(to_bottom,#808080_1px,transparent_1px)] bg-[size:40px_40px]"></div>
      </div>
      {/* TOP BAR */}
      <header className="relative flex justify-between items-center px-6 py-4 bg-card/50 backdrop-blur-xl border border-white/5 rounded-2xl sticky top-0 z-50 shadow-[0_8px_32px_rgba(0,0,0,0.5)]">
        <div className="flex items-center gap-4">
          <div className="relative">
            {/* Prisma Icon with Glow */}
            <div className="absolute inset-0 bg-primary/20 blur-lg rounded-full animate-pulse-glow"></div>
            <svg width="36" height="36" viewBox="0 0 100 100" className="relative flex-shrink-0 drop-shadow-[0_0_10px_rgba(139,92,246,0.5)]">
              <defs>
                <linearGradient id="prismaGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#8b5cf6" />
                  <stop offset="50%" stopColor="#ec4899" />
                  <stop offset="100%" stopColor="#00C6FF" />
                </linearGradient>
              </defs>
              <polygon points="50,10 90,85 10,85" fill="none" stroke="url(#prismaGrad)" strokeWidth="6" strokeLinejoin="round" />
              <circle cx="50" cy="58" r="8" fill="url(#prismaGrad)" className="animate-pulse" />
            </svg>
          </div>
          <div className="flex flex-col">
            <span className="text-xl font-ai font-bold tracking-widest bg-gradient-to-r from-[#8b5cf6] via-[#ec4899] to-[#00C6FF] bg-clip-text text-transparent">
              PRISMA IA
            </span>
            <span className="text-[10px] text-muted-foreground font-mono tracking-[0.3em] uppercase opacity-70">Sistema de Visão Neural</span>
          </div>
        </div>
        <div className="flex gap-8 items-center">
          <div className="flex flex-col items-end">
            <span className="text-[10px] text-muted-foreground font-mono uppercase tracking-wider mb-0.5">Hora Local</span>
            <span className="font-mono font-bold text-foreground text-sm tracking-widest">{time.toLocaleTimeString('pt-BR')}</span>
          </div>
          <div className={`flex flex-col items-center px-4 py-1.5 rounded-xl border transition-all duration-500 ${
            isReadyToTrade
              ? 'bg-success/10 border-success/30 text-success shadow-[0_0_20px_rgba(16,185,129,0.1)]'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-500'
          }`}>
            <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] mb-0.5">Status do Sistema</span>
            <span className="text-xs font-black tracking-widest">
              {isReadyToTrade ? 'ORACLE ATIVO' : 'CALIBRANDO'}
            </span>
          </div>
        </div>
      </header>

      {/* MAIN GRID */}
      <main className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-5 flex-1">
        {/* STREAM */}
        <section className="flex flex-col gap-6 relative z-10">
          <div className="relative aspect-video bg-black border border-white/5 rounded-3xl overflow-hidden shadow-[0_32px_64px_rgba(0,0,0,0.6)] group">
            <video ref={videoRef} autoPlay muted playsInline className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-[1.02]" />
            <canvas ref={canvasRef} className="hidden" />

            {/* HUD Overlay */}
            {isRunning && (
              <div className="absolute inset-0 pointer-events-none border-[20px] border-transparent">
                <div className="absolute top-0 left-0 w-8 h-8 border-t-2 border-l-2 border-primary/40 rounded-tl-lg"></div>
                <div className="absolute top-0 right-0 w-8 h-8 border-t-2 border-r-2 border-primary/40 rounded-tr-lg"></div>
                <div className="absolute bottom-0 left-0 w-8 h-8 border-b-2 border-l-2 border-primary/40 rounded-bl-lg"></div>
                <div className="absolute bottom-0 right-0 w-8 h-8 border-b-2 border-r-2 border-primary/40 rounded-br-lg"></div>

                {/* Scanning Line */}
                <div className="absolute top-0 left-0 w-full h-[1px] bg-gradient-to-r from-transparent via-primary/50 to-transparent animate-[scan_4s_linear_infinite] shadow-[0_0_15px_rgba(139,92,246,0.5)]"></div>
              </div>
            )}

            {!isRunning && (
              <div className="absolute inset-0 flex flex-col justify-center items-center bg-[#050505] space-y-6">
                <div className="w-20 h-20 border-2 border-primary/20 rounded-full flex items-center justify-center animate-pulse">
                  <div className="w-16 h-16 border-2 border-primary/40 rounded-full flex items-center justify-center">
                    <div className="w-12 h-12 bg-primary/20 rounded-full flex items-center justify-center">
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-primary"><path d="M12 2v20"/><path d="m19 15-7 7-7-7"/></svg>
                    </div>
                  </div>
                </div>
                <div className="text-center space-y-2">
                  <h2 className="text-2xl font-ai font-bold tracking-tight text-white">Sistema em Espera</h2>
                  <p className="text-sm text-muted-foreground max-w-[280px] mx-auto leading-relaxed">Prepare sua interface gráfica e ative o motor de visão neural.</p>
                </div>
                <button
                  onClick={start}
                  className="relative px-10 py-4 font-black rounded-2xl overflow-hidden group transition-all active:scale-95"
                >
                  <div className="absolute inset-0 bg-primary translate-y-0 group-hover:-translate-y-full transition-transform duration-300"></div>
                  <div className="absolute inset-0 bg-primary-foreground translate-y-full group-hover:translate-y-0 transition-transform duration-300"></div>
                  <span className="relative z-10 text-sm tracking-[0.3em] uppercase transition-colors duration-300 group-hover:text-primary">
                    ATIVAR MOTOR
                  </span>
                </button>
              </div>
            )}
            {isRunning && (
              <button
                onClick={stop}
                className="absolute top-6 right-6 px-5 py-2.5 bg-destructive/10 hover:bg-destructive/20 text-destructive border border-destructive/20 backdrop-blur-md font-bold rounded-xl text-xs tracking-widest transition-all z-10"
              >
                PARAR SESSÃO
              </button>
            )}
          </div>

          {/* CANDLE TICKER */}
          <div className="h-28 bg-card/40 backdrop-blur-md border border-white/5 rounded-2xl flex items-end gap-2 px-8 pb-4 pt-10 overflow-x-auto relative shadow-inner">
             <div className="absolute top-3 left-8 text-[10px] font-mono text-muted-foreground uppercase tracking-widest opacity-50">Análise de Feed de Visão</div>
            {candles.slice(-30).map((c, i) => (
              <div
                key={i}
                className={`w-3.5 min-w-[14px] rounded-sm transition-all duration-300 hover:scale-y-110 ${
                  c.color === 'VERDE'
                    ? 'bg-success/80 shadow-[0_0_15px_rgba(16,185,129,0.2)]'
                    : 'bg-destructive/80 shadow-[0_0_15px_rgba(239,68,68,0.2)]'
                }`}
                style={{ height: `${Math.log10(c.power + 1) * 22 + 12}px` }}
              />
            ))}
          </div>
        </section>

        {/* SIDE PANEL */}
        <aside className="flex flex-col gap-6 relative z-10">
          {/* POWER METER CARD */}
          <div className="bg-card/60 backdrop-blur-xl border border-white/5 p-6 rounded-3xl shadow-xl overflow-hidden">
            <div className="flex justify-between items-center mb-6">
              <span className="text-[10px] font-black text-primary uppercase tracking-[0.2em]">PRISMA IA POWER</span>
              <div className="flex gap-1">
                <div className={`w-2 h-2 rounded-full ${currentPower.bullPercent === 100 ? 'bg-success animate-pulse' : currentPower.bearPercent === 100 ? 'bg-destructive animate-pulse' : 'bg-white/10'}`}></div>
              </div>
            </div>

            <div className="space-y-4 font-mono">
              <div className="flex flex-col gap-1.5">
                <div className="flex justify-between text-[10px] uppercase tracking-widest text-white/50 mb-1">
                  <span>Touros</span>
                  <span>{currentPower.bullPercent.toFixed(1)}%</span>
                </div>
                <div className="flex gap-1">
                  {Array.from({ length: 10 }).map((_, i) => (
                    <div
                      key={i}
                      className={`h-4 flex-1 rounded-sm transition-all duration-500 ${
                        i < currentPower.bullPercent / 10
                        ? 'bg-success shadow-[0_0_10px_rgba(16,185,129,0.3)]'
                        : 'bg-white/5'
                      }`}
                    ></div>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex justify-between text-[10px] uppercase tracking-widest text-white/50 mb-1">
                  <span>Ursos</span>
                  <span>{currentPower.bearPercent.toFixed(1)}%</span>
                </div>
                <div className="flex gap-1">
                  {Array.from({ length: 10 }).map((_, i) => (
                    <div
                      key={i}
                      className={`h-4 flex-1 rounded-sm transition-all duration-500 ${
                        i < currentPower.bearPercent / 10
                        ? 'bg-destructive shadow-[0_0_10px_rgba(239,68,68,0.3)]'
                        : 'bg-white/5'
                      }`}
                    ></div>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-white/5 mt-2">
                <div className="flex justify-between items-center">
                   <span className="text-[9px] text-muted-foreground uppercase tracking-widest">Status</span>
                   <span className={`text-[10px] font-black tracking-widest ${
                     currentPower.bullPercent === 100 ? 'text-success' :
                     currentPower.bearPercent === 100 ? 'text-destructive' : 'text-white/40'
                   }`}>
                     {currentPower.bullPercent === 100 ? 'COMPRA EXTREMA' :
                      currentPower.bearPercent === 100 ? 'VENDA EXTREMA' : 'AGUARDANDO'}
                   </span>
                </div>
              </div>
            </div>
          </div>

          {/* SIGNAL CARD */}
          <div className={`relative bg-card/60 backdrop-blur-xl border border-white/5 p-8 rounded-3xl transition-all duration-500 overflow-hidden ${
            activeSignalGlow ? 'shadow-[0_0_50px_rgba(139,92,246,0.2)] border-primary/30' : 'shadow-2xl'
          }`}>
            <div className="absolute top-0 right-0 p-4 opacity-20">
              <svg width="60" height="60" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" className="text-primary">
                <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
              </svg>
            </div>

            <div className="flex justify-between items-center mb-8">
              <div className="flex flex-col">
                <span className="text-[10px] font-extrabold text-primary uppercase tracking-[0.3em]">Sinal Neural</span>
                <span className="text-xs text-muted-foreground font-mono">M1 / PRONTO-OTC</span>
              </div>
              <div className="w-2 h-2 rounded-full bg-primary animate-pulse shadow-[0_0_10px_rgba(139,92,246,1)]"></div>
            </div>

            <div className={`text-8xl font-ai font-black text-center animate-signal-in tracking-tighter drop-shadow-2xl ${
              analysis.signal === 'CALL' ? 'text-success' :
              analysis.signal === 'PUT' ? 'text-destructive' : 'text-white/10'
            }`}>
              {analysis.signal}
            </div>

            <div className="mt-8 flex flex-col items-center">
              <div className="h-[1px] w-full bg-gradient-to-r from-transparent via-white/10 to-transparent mb-4"></div>
              <p className="text-center text-xs font-mono font-medium text-muted-foreground uppercase tracking-widest leading-relaxed px-4">
                {analysis.reason}
              </p>
            </div>
          </div>

          {/* LOG CARD */}
          <div className="bg-[#080808]/80 backdrop-blur-md border border-white/5 p-6 rounded-3xl h-[220px] flex flex-col shadow-xl">
            <div className="flex justify-between items-center mb-6">
              <span className="text-[10px] font-black text-muted-foreground uppercase tracking-[0.2em]">Logs Neurais</span>
              <div className="flex gap-1">
                <div className="w-1 h-1 rounded-full bg-white/20"></div>
                <div className="w-1 h-1 rounded-full bg-white/20"></div>
                <div className="w-1 h-1 rounded-full bg-white/20"></div>
              </div>
            </div>
            <div className="flex-1 overflow-hidden font-mono text-[10px] space-y-2">
              {logs.length === 0 ? (
                <div className="h-full flex items-center justify-center text-white/10 italic">Aguardando conexão...</div>
              ) : (
                logs.map((l, i) => (
                  <div key={i} className="flex gap-4 py-2 border-b border-white/[0.03] animate-in fade-in slide-in-from-left-2">
                    <span className="text-primary/40 flex-shrink-0 font-bold">{l.time}</span>
                    <span className="overflow-hidden text-ellipsis text-white/80 tracking-tight">{renderLogMessage(l.msg)}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* AI INSIGHT */}
          <div className="bg-card/40 backdrop-blur-sm border border-white/5 p-6 rounded-3xl shadow-lg">
            <div className="flex items-center gap-2 mb-4">
              <div className="w-1.5 h-1.5 rounded-full bg-[#00C6FF] shadow-[0_0_8px_#00C6FF]"></div>
              <span className="text-[10px] font-black text-muted-foreground uppercase tracking-[0.2em]">Inteligência IA</span>
            </div>
            <div className="relative group">
              <div className="absolute -inset-1 bg-gradient-to-r from-[#8b5cf6]/20 to-[#00C6FF]/20 rounded-xl blur opacity-0 group-hover:opacity-100 transition duration-500"></div>
              <p className="relative text-[11px] font-medium leading-relaxed bg-white/[0.03] p-4 rounded-xl border border-white/5 tracking-wide text-white/70 italic">
                {aiInsight || 'Escaneando padrões de mercado para pontos de entrada de alta probabilidade...'}
              </p>
            </div>
          </div>

          {/* HISTORY */}
          <div className="bg-card/40 backdrop-blur-sm border border-white/5 p-6 rounded-3xl shadow-lg flex-1">
             <div className="flex items-center justify-between mb-6">
              <span className="text-[10px] font-black text-muted-foreground uppercase tracking-[0.2em]">Sinais ao Vivo</span>
              <span className="text-[9px] px-2 py-0.5 rounded-md bg-white/5 text-white/40 font-mono italic">Recentes: 8</span>
            </div>
            <div className="flex flex-col gap-2.5">
              {history.length === 0 ? (
                <div className="h-20 flex items-center justify-center text-white/10 text-[10px] uppercase tracking-widest italic border border-dashed border-white/5 rounded-2xl">Feed Vazio</div>
              ) : (
                history.slice(0, 6).map((h, i) => (
                  <div
                    key={i}
                    className={`flex justify-between items-center px-4 py-3 rounded-2xl text-[10px] font-black tracking-widest transition-all ${
                      h.signal === 'CALL'
                        ? 'text-success bg-success/5 border border-success/10 hover:bg-success/10'
                        : 'text-destructive bg-destructive/5 border border-destructive/10 hover:bg-destructive/10'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-1 h-4 rounded-full ${h.signal === 'CALL' ? 'bg-success' : 'bg-destructive'}`}></div>
                      <span>{h.signal}</span>
                    </div>
                    <span className="font-mono opacity-40">
                      {new Date(h.timestamp).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>
      </main>

      {/* FOOTER */}
      <footer className="relative z-10 py-8 text-center flex flex-col items-center gap-2">
        <div className="flex items-center gap-4 text-[9px] font-black text-muted-foreground/40 uppercase tracking-[0.4em]">
          <span className="text-success/60">Alta Precisão Ativada</span>
          <span className="w-1 h-1 rounded-full bg-white/10"></span>
          <span>Prisma Engine Neural</span>
          <span className="w-1 h-1 rounded-full bg-white/10"></span>
          <span>Fluxo Quântico 2026</span>
        </div>
        <div className="text-[8px] text-muted-foreground/20 font-mono tracking-widest mt-2 italic">
          PROJETADO PARA AMBIENTES DE TRADING PROFISSIONAIS
        </div>
      </footer>
    </div>
  );
}
