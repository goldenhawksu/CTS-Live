import { useEffect, useRef } from 'react';
import { VideoOff } from 'lucide-react';
import type {
  AssistantState,
  ConnectionState,
  LiveAudioTelemetry,
  VideoMode,
} from '../hooks/useGeminiLive';

interface AcousticStageProps {
  connectionState: ConnectionState;
  assistantState: AssistantState;
  isMuted: boolean;
  videoMode: VideoMode;
  videoStream: MediaStream | null;
  durationSeconds: number;
  scenarioName: string;
  voiceName: string;
  modelLabel: string;
  getAudioTelemetry: () => LiveAudioTelemetry;
  onStopVideo: () => void;
}

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function AcousticStage({
  connectionState,
  assistantState,
  isMuted,
  videoMode,
  videoStream,
  durationSeconds,
  scenarioName,
  voiceName,
  modelLabel,
  getAudioTelemetry,
  onStopVideo,
}: AcousticStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);

  const stateRef = useRef({
    connectionState,
    assistantState,
    isMuted,
    hasVideo: Boolean(videoStream),
  });

  useEffect(() => {
    stateRef.current = {
      connectionState,
      assistantState,
      isMuted,
      hasVideo: Boolean(videoStream),
    };
  }, [connectionState, assistantState, isMuted, videoStream]);

  useEffect(() => {
    const videoEl = videoElRef.current;
    if (!videoEl) return;
    if (videoStream) {
      videoEl.srcObject = videoStream;
      videoEl.play().catch(() => {});
    } else {
      videoEl.srcObject = null;
    }
  }, [videoStream]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;

    let rafId = 0;
    let phase = 0;
    let smoothIn = 0;
    let smoothOut = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(rect.width * dpr));
      const h = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const draw = () => {
      const { width, height } = canvas;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = width / dpr;
      const h = height / dpr;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      const {
        connectionState: conn,
        assistantState: asst,
        isMuted: muted,
        hasVideo,
      } = stateRef.current;
      const telemetry = getAudioTelemetry();

      smoothIn += (telemetry.inputLevel - smoothIn) * 0.22;
      smoothOut += (telemetry.outputLevel - smoothOut) * 0.22;

      const energy = Math.max(smoothIn, smoothOut);
      phase += prefersReducedMotion ? 0.005 : 0.018 + energy * 0.06;

      // Subtle radial depth vignette when video is off
      if (!hasVideo) {
        const cx = w * 0.5;
        const cy = h * 0.48;
        const maxR = Math.min(w, h) * 0.42;

        // Ambient subtle acoustic aura behind rings
        const auraRadius = maxR * (0.65 + energy * 0.45);
        const aura = ctx.createRadialGradient(cx, cy, 4, cx, cy, auraRadius);
        if (asst === 'speaking') {
          aura.addColorStop(0, 'rgba(59, 130, 246, 0.22)');
          aura.addColorStop(0.55, 'rgba(37, 99, 235, 0.07)');
          aura.addColorStop(1, 'rgba(15, 23, 42, 0)');
        } else if (asst === 'thinking') {
          aura.addColorStop(0, 'rgba(245, 158, 11, 0.2)');
          aura.addColorStop(0.55, 'rgba(217, 119, 6, 0.06)');
          aura.addColorStop(1, 'rgba(15, 23, 42, 0)');
        } else if (conn === 'connected' && !muted && smoothIn > 0.03) {
          aura.addColorStop(0, 'rgba(45, 212, 191, 0.2)');
          aura.addColorStop(0.55, 'rgba(13, 148, 136, 0.06)');
          aura.addColorStop(1, 'rgba(15, 23, 42, 0)');
        } else {
          aura.addColorStop(0, 'rgba(148, 163, 184, 0.08)');
          aura.addColorStop(1, 'rgba(15, 23, 42, 0)');
        }
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(cx, cy, auraRadius, 0, Math.PI * 2);
        ctx.fill();

        // Concentric acoustic reference rings
        const ringCount = 3;
        for (let r = 1; r <= ringCount; r++) {
          const baseRadius = (maxR * 0.34) * r + energy * (14 * r);
          const breathe =
            conn === 'connected' ? Math.sin(phase * 0.9 + r * 0.7) * 3 : 0;
          ctx.beginPath();
          ctx.arc(cx, cy, baseRadius + breathe, 0, Math.PI * 2);
          ctx.strokeStyle =
            asst === 'speaking'
              ? `rgba(96, 165, 250, ${0.22 - r * 0.05})`
              : asst === 'thinking'
                ? `rgba(251, 191, 36, ${0.22 - r * 0.05})`
                : `rgba(148, 163, 184, ${0.14 - r * 0.03})`;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }

      // Draw harmonic oscilloscope waveforms across the stage
      const baselineY = hasVideo ? h - 54 : h * 0.48;
      const horizontalInset = Math.min(48, w * 0.08);
      const waveWidth = w - horizontalInset * 2;
      const points = 96;

      // Subtle center horizon line
      ctx.beginPath();
      ctx.moveTo(horizontalInset, baselineY);
      ctx.lineTo(w - horizontalInset, baselineY);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = 1;
      ctx.stroke();

      const drawWave = (
        bins: Uint8Array,
        level: number,
        color: string,
        freqMult: number,
        phaseOffset: number,
        lineWidth: number,
        maxAmp: number
      ) => {
        ctx.beginPath();
        for (let i = 0; i <= points; i++) {
          const t = i / points;
          const x = horizontalInset + t * waveWidth;
          // Hann window envelope so edges taper gracefully to zero
          const envelope = Math.sin(t * Math.PI);
          const binIdx = Math.min(
            bins.length - 1,
            Math.floor(t * (bins.length * 0.65))
          );
          const binEnergy = (bins[binIdx] || 0) / 255;

          const idleAmp = conn === 'connected' ? 4 : 1.8;
          const activeAmp = (level * 0.7 + binEnergy * 0.6) * maxAmp;
          const amplitude = (idleAmp + activeAmp) * envelope;

          const y =
            baselineY +
            Math.sin(t * Math.PI * freqMult + phase + phaseOffset) *
              amplitude *
              Math.cos(t * Math.PI * 1.5 - phase * 0.4);

          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        ctx.lineCap = 'round';
        ctx.stroke();
      };

      const maxAmp = hasVideo ? 26 : Math.min(82, h * 0.24);

      // User microphone harmonic ribbon (Teal)
      if (conn === 'connected' && !muted) {
        drawWave(
          telemetry.inputBins,
          smoothIn,
          'rgba(45, 212, 191, 0.85)',
          5.2,
          1.1,
          1.75,
          maxAmp * 0.85
        );
      }

      // Gemini output harmonic ribbons (Cobalt / Ivory or Amber when thinking)
      const primaryColor =
        asst === 'thinking'
          ? 'rgba(251, 191, 36, 0.9)'
          : asst === 'speaking'
            ? 'rgba(96, 165, 250, 0.95)'
            : conn === 'connected'
              ? 'rgba(226, 232, 240, 0.55)'
              : 'rgba(148, 163, 184, 0.35)';

      const secondaryColor =
        asst === 'thinking'
          ? 'rgba(245, 158, 11, 0.38)'
          : asst === 'speaking'
            ? 'rgba(226, 232, 240, 0.6)'
            : 'rgba(148, 163, 184, 0.2)';

      drawWave(
        telemetry.outputBins,
        asst === 'thinking' ? Math.max(smoothOut, 0.24) : smoothOut,
        secondaryColor,
        3.4,
        2.4,
        1.25,
        maxAmp * 0.65
      );
      drawWave(
        telemetry.outputBins,
        asst === 'thinking' ? Math.max(smoothOut, 0.32) : smoothOut,
        primaryColor,
        4.2,
        0,
        2.2,
        maxAmp
      );

      // Spectrum floor ticks (clean acoustic precision markers)
      if (!hasVideo) {
        const barCount = 36;
        const barAreaW = Math.min(320, w * 0.55);
        const startX = (w - barAreaW) / 2;
        const step = barAreaW / barCount;
        const baseBottom = h - 28;
        const activeBins =
          smoothOut >= smoothIn ? telemetry.outputBins : telemetry.inputBins;

        for (let b = 0; b < barCount; b++) {
          const val = (activeBins[b] || 0) / 255;
          const barH = 3 + val * 22;
          const x = startX + b * step;
          ctx.fillStyle =
            smoothOut > smoothIn && asst === 'speaking'
              ? `rgba(96, 165, 250, ${0.28 + val * 0.65})`
              : smoothIn > 0.03 && !muted
                ? `rgba(45, 212, 191, ${0.28 + val * 0.65})`
                : 'rgba(148, 163, 184, 0.22)';
          ctx.fillRect(x, baseBottom - barH, 2.5, barH);
        }
      }

      ctx.restore();
      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [getAudioTelemetry]);

  const statusText = (() => {
    if (connectionState === 'connecting') return '正在连接 Gemini Live';
    if (connectionState === 'error') return '连接已中断';
    if (connectionState === 'idle') return '等待开始实时对话';
    if (assistantState === 'speaking') return 'Gemini 正在语音回复';
    if (assistantState === 'thinking') return '深度思考中';
    if (isMuted) return '已连接 · 麦克风已静音';
    return '正在聆听 · 可随时说话或打断';
  })();

  const statusIndicatorColor = (() => {
    if (connectionState === 'error') return 'bg-red-500';
    if (connectionState === 'connecting') return 'bg-amber-400';
    if (connectionState !== 'connected') return 'bg-slate-500';
    if (assistantState === 'speaking') return 'bg-blue-400';
    if (assistantState === 'thinking') return 'bg-amber-400';
    return 'bg-emerald-400';
  })();

  return (
    <div className="relative flex-1 min-h-[320px] rounded-xl overflow-hidden bg-[#0F172A] border border-slate-800 flex flex-col justify-between">
      {/* Live Camera / Screen Feed */}
      {videoStream && (
        <video
          ref={videoElRef}
          muted
          playsInline
          className={`absolute inset-0 w-full h-full object-contain bg-slate-950 ${
            videoMode === 'camera' ? 'scale-x-[-1]' : ''
          }`}
        />
      )}

      {/* Measured contrast scrim when video is active */}
      {videoStream && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/20 to-slate-950/65"
        />
      )}

      {/* Real-time 60fps Acoustic Waveform Canvas */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none"
      />

      {/* Top Stage Header: Clean unboxed metadata with separators */}
      <div className="relative z-10 flex items-center justify-between gap-4 px-5 py-4">
        <div className="flex items-center gap-2.5 min-w-0 text-xs text-slate-300">
          {connectionState === 'connected' && (
            <span
              aria-hidden="true"
              className={`w-2 h-2 rounded-full shrink-0 ${statusIndicatorColor}`}
            />
          )}
          <span className="font-medium text-white truncate">{scenarioName}</span>
          <span aria-hidden="true" className="text-slate-500">
            ·
          </span>
          <span className="text-slate-300 whitespace-nowrap shrink-0">
            {modelLabel}
          </span>
          <span aria-hidden="true" className="hidden sm:inline text-slate-500">
            ·
          </span>
          <span className="hidden sm:inline text-slate-400 whitespace-nowrap shrink-0">
            音色 {voiceName}
          </span>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          {videoStream && (
            <button
              type="button"
              onClick={onStopVideo}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-200 bg-slate-900/80 hover:bg-slate-800 border border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <VideoOff className="w-3.5 h-3.5" />
              <span>关闭{videoMode === 'camera' ? '摄像头' : '共享画面'}</span>
            </button>
          )}
          <span className="font-mono tabular-nums text-xs text-slate-300 whitespace-nowrap shrink-0">
            {formatDuration(durationSeconds)}
          </span>
        </div>
      </div>

      {/* Center Idle Callout (only when not connected and no video) */}
      {connectionState === 'idle' && !videoStream && (
        <div className="relative z-10 flex flex-col items-center justify-center px-6 text-center pointer-events-none select-none my-auto">
          <p className="text-lg sm:text-xl font-semibold text-white tracking-tight max-w-md [text-wrap:balance]">
            直接开口对话，或共享画面让 Gemini 实时看见
          </p>
          <p className="mt-2 text-sm text-slate-400 max-w-md">
            支持 16kHz 语音采集、24kHz 低延迟自然语音输出与随时自然打断
          </p>
        </div>
      )}

      {/* Bottom Stage Status Line */}
      <div className="relative z-10 flex items-center justify-between gap-4 px-5 py-3.5 border-t border-white/10 bg-slate-950/45">
        <div className="flex items-center gap-2 text-xs font-medium text-slate-200 min-w-0">
          <span
            aria-hidden="true"
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusIndicatorColor}`}
          />
          <span className="truncate">{statusText}</span>
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-400 shrink-0">
          {videoMode !== 'none' && (
            <span className="whitespace-nowrap">
              {videoMode === 'camera' ? '摄像头画面' : '屏幕画面'} · 1 FPS
            </span>
          )}
          <span className="hidden sm:inline font-mono tabular-nums whitespace-nowrap">
            16kHz / 24kHz PCM
          </span>
        </div>
      </div>
    </div>
  );
}
