import { useEffect, useRef, useState } from 'react';
import {
  Download,
  Headphones,
  Loader2,
  Mic,
  MicOff,
  PhoneOff,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  TRANSLATION_LANGUAGES,
  getLanguageLabel,
} from '../data/presets';
import type {
  AssistantState,
  ConnectionState,
  LiveAudioTelemetry,
} from '../hooks/useGeminiLive';
import type { TranscriptMessage, TranslateSettings } from '../shared/liveTypes';

interface EarphoneTranslateViewProps {
  connectionState: ConnectionState;
  assistantState: AssistantState;
  isMuted: boolean;
  isOutputMuted: boolean;
  durationSeconds: number;
  settings: TranslateSettings;
  transcript: TranscriptMessage[];
  getAudioTelemetry: () => LiveAudioTelemetry;
  onChangeSettings: (next: TranslateSettings) => void;
  onStart: () => void;
  onStop: () => void;
  onToggleMute: () => void;
  onToggleOutputMute: () => void;
  onClear: () => void;
  onExport: () => void;
}

type FontScale = 'sm' | 'md' | 'lg';

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function EarphoneTranslateView({
  connectionState,
  assistantState,
  isMuted,
  isOutputMuted,
  durationSeconds,
  settings,
  transcript,
  getAudioTelemetry,
  onChangeSettings,
  onStart,
  onStop,
  onToggleMute,
  onToggleOutputMute,
  onClear,
  onExport,
}: EarphoneTranslateViewProps) {
  const [fontScale, setFontScale] = useState<FontScale>('md');
  const [liveMeter, setLiveMeter] = useState(0);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const isConnected = connectionState === 'connected';
  const isConnecting = connectionState === 'connecting';

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcript]);

  useEffect(() => {
    if (!isConnected) {
      setLiveMeter(0);
      return;
    }
    let rafId = 0;
    const tick = () => {
      const t = getAudioTelemetry();
      setLiveMeter(Math.min(1, Math.max(t.inputLevel, t.outputLevel) * 2.2));
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [getAudioTelemetry, isConnected]);

  const translatedSizeClass =
    fontScale === 'lg'
      ? 'text-2xl sm:text-3xl leading-snug'
      : fontScale === 'sm'
        ? 'text-base sm:text-lg leading-relaxed'
        : 'text-xl sm:text-2xl leading-snug';

  return (
    <div className="flex-1 min-h-0 flex flex-col p-3 sm:p-5 gap-3 sm:gap-4 overflow-hidden">
      {/* Compact Earphone Language & Display Bar */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <Headphones className="w-4 h-4 text-blue-600 shrink-0" />
          <label
            htmlFor="earphone-target-lang"
            className="text-xs font-medium text-slate-600 whitespace-nowrap"
          >
            耳返目标语言
          </label>
          <select
            id="earphone-target-lang"
            value={settings.myLanguage}
            onChange={(e) =>
              onChangeSettings({ ...settings, myLanguage: e.target.value })
            }
            className="min-h-[36px] rounded-lg border border-slate-200 bg-[#F8F9FB] px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none cursor-pointer"
          >
            {TRANSLATION_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div
            role="group"
            aria-label="字幕字号"
            className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg"
          >
            {(
              [
                { id: 'sm', label: '小' },
                { id: 'md', label: '中' },
                { id: 'lg', label: '大' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFontScale(opt.id)}
                className={`min-w-[32px] min-h-[30px] px-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  fontScale === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onExport}
            disabled={transcript.length === 0}
            className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-35 disabled:pointer-events-none transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">导出</span>
          </button>

          <button
            type="button"
            onClick={onClear}
            disabled={transcript.length === 0}
            className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg text-xs font-medium text-slate-600 hover:text-red-600 hover:bg-red-50 disabled:opacity-35 disabled:pointer-events-none transition-colors whitespace-nowrap cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">清空</span>
          </button>
        </div>
      </div>

      {/* Main High-Contrast Simultaneous Caption Teleprompter */}
      <div className="flex-1 min-h-0 rounded-2xl bg-[#0F172A] border border-slate-800 flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 text-xs text-slate-300 min-w-0">
            <span
              aria-hidden="true"
              className={`w-2 h-2 rounded-full shrink-0 ${
                isConnected
                  ? assistantState === 'speaking'
                    ? 'bg-blue-400'
                    : 'bg-emerald-400'
                  : 'bg-slate-500'
              }`}
            />
            <span className="font-medium text-white truncate">
              {isConnected
                ? isMuted
                  ? '已暂停收音'
                  : assistantState === 'speaking'
                    ? `正在实时同声译为 ${getLanguageLabel(settings.myLanguage)}`
                    : '正在监听周围外语声源'
                : '耳机同声听译就绪'}
            </span>
            <span aria-hidden="true" className="hidden sm:inline text-slate-500">
              ·
            </span>
            <span className="hidden sm:inline font-mono text-[11px] text-slate-400 truncate">
              {settings.model}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Subtle live acoustic energy bar */}
            <div
              aria-hidden="true"
              className="hidden sm:flex items-center gap-0.5 h-3"
            >
              {[0.25, 0.5, 0.85, 0.6, 0.35].map((weight, idx) => (
                <span
                  key={idx}
                  className="w-0.5 rounded-full bg-blue-400 transition-transform duration-100"
                  style={{
                    height: '100%',
                    transform: `scaleY(${Math.max(0.2, liveMeter * weight)})`,
                  }}
                />
              ))}
            </div>
            <span className="font-mono tabular-nums text-xs text-slate-300">
              {formatDuration(durationSeconds)}
            </span>
          </div>
        </div>

        {/* Scrollable Bilingual Teleprompter Area */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-8 py-6 space-y-6">
          {transcript.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-lg mx-auto py-8">
              <p className="text-lg sm:text-xl font-semibold text-white [text-wrap:balance]">
                自动识别周围外语，实时耳返 {getLanguageLabel(settings.myLanguage)}
              </p>
              <p className="mt-2.5 text-sm text-slate-400 leading-relaxed">
                适合国际会议、外语公开课、涉外同行与海外视频直播。佩戴耳机开启听译后，译文语音会低延迟直达耳内，原文与译文同步大字滚动。
              </p>
            </div>
          ) : (
            transcript.map((item) => (
              <article
                key={item.id}
                className="space-y-2 pb-5 border-b border-white/10 last:border-b-0"
              >
                {item.text && (
                  <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                    {item.text}
                  </p>
                )}
                <p
                  className={`font-medium text-white tracking-tight ${translatedSizeClass}`}
                >
                  {item.translatedText || (
                    <span className="text-slate-500 text-base font-normal">
                      正在同步翻译…
                    </span>
                  )}
                </p>
              </article>
            ))
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      {/* Bottom Ergonomic Thumb-Zone Dock (44-48px+ targets) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleMute}
            disabled={!isConnected}
            className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:pointer-events-none ${
              isMuted
                ? 'border-red-200 bg-red-50 text-red-700'
                : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
            }`}
          >
            {isMuted ? (
              <>
                <MicOff className="w-4 h-4" />
                <span>继续收音</span>
              </>
            ) : (
              <>
                <Mic className="w-4 h-4" />
                <span>暂停收音</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleOutputMute}
            className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
              isOutputMuted
                ? 'border-amber-200 bg-amber-50 text-amber-800'
                : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
            }`}
          >
            {isOutputMuted ? (
              <>
                <VolumeX className="w-4 h-4" />
                <span>仅看字幕</span>
              </>
            ) : (
              <>
                <Volume2 className="w-4 h-4" />
                <span>耳机播报</span>
              </>
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={isConnected || isConnecting ? onStop : onStart}
          disabled={isConnecting}
          className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-2 min-h-[48px] px-6 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-65 ${
            isConnected
              ? 'bg-red-600 hover:bg-red-700 text-white'
              : 'bg-blue-600 hover:bg-blue-700 text-white'
          }`}
        >
          {isConnecting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>连接同传引擎</span>
            </>
          ) : isConnected ? (
            <>
              <PhoneOff className="w-4 h-4" />
              <span>结束听译</span>
            </>
          ) : (
            <>
              <Headphones className="w-4 h-4" />
              <span>开始耳机听译</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
