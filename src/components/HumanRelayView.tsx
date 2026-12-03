import { useEffect, useRef } from 'react';
import {
  ArrowLeftRight,
  Download,
  Loader2,
  Mic,
  MicOff,
  PhoneOff,
  Trash2,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  TRANSLATION_LANGUAGES,
  getLanguageNative,
} from '../data/presets';
import type { ConnectionState } from '../hooks/useGeminiLive';
import type {
  TranscriptMessage,
  TranslateSettings,
  TranslationChannel,
} from '../shared/liveTypes';

interface HumanRelayViewProps {
  connectionState: ConnectionState;
  activeChannel: TranslationChannel;
  isMuted: boolean;
  isOutputMuted: boolean;
  durationSeconds: number;
  settings: TranslateSettings;
  transcript: TranscriptMessage[];
  onChangeSettings: (next: TranslateSettings) => void;
  onStartWithChannel: (channel: TranslationChannel) => void;
  onStop: () => void;
  onSwitchChannel: (channel: TranslationChannel) => void;
  onToggleMute: () => void;
  onToggleOutputMute: () => void;
  onClear: () => void;
  onExport: () => void;
}

function formatClock(ts: number): string {
  return new Date(ts).toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function HumanRelayView({
  connectionState,
  activeChannel,
  isMuted,
  isOutputMuted,
  durationSeconds,
  settings,
  transcript,
  onChangeSettings,
  onStartWithChannel,
  onStop,
  onSwitchChannel,
  onToggleMute,
  onToggleOutputMute,
  onClear,
  onExport,
}: HumanRelayViewProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const isConnected = connectionState === 'connected';
  const isConnecting = connectionState === 'connecting';

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcript]);

  const swapLanguages = () => {
    onChangeSettings({
      ...settings,
      myLanguage: settings.partnerLanguage,
      partnerLanguage: settings.myLanguage,
    });
  };

  const handleChannelClick = (channel: TranslationChannel) => {
    if (isConnecting) return;
    if (!isConnected) {
      onStartWithChannel(channel);
    } else if (activeChannel === channel) {
      onToggleMute();
    } else {
      onSwitchChannel(channel);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col p-3 sm:p-5 gap-3 sm:gap-4 overflow-hidden">
      {/* Top Language Pair & Meeting Actions Bar */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <Users className="w-4 h-4 text-blue-600 shrink-0" />
          <select
            aria-label="发言方 A 语言"
            value={settings.myLanguage}
            onChange={(e) =>
              onChangeSettings({ ...settings, myLanguage: e.target.value })
            }
            className="min-h-[36px] rounded-lg border border-slate-200 bg-[#F8F9FB] px-2.5 py-1 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none cursor-pointer"
          >
            {TRANSLATION_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={swapLanguages}
            aria-label="互换语言方向"
            className="min-h-[36px] min-w-[36px] rounded-lg inline-flex items-center justify-center text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <ArrowLeftRight className="w-4 h-4" />
          </button>

          <select
            aria-label="发言方 B 语言"
            value={settings.partnerLanguage}
            onChange={(e) =>
              onChangeSettings({ ...settings, partnerLanguage: e.target.value })
            }
            className="min-h-[36px] rounded-lg border border-slate-200 bg-[#F8F9FB] px-2.5 py-1 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none cursor-pointer"
          >
            {TRANSLATION_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="font-mono tabular-nums text-xs text-slate-500">
            {formatDuration(durationSeconds)}
          </span>
          <button
            type="button"
            onClick={onExport}
            disabled={transcript.length === 0}
            className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">导出双语纪要</span>
          </button>
          <button
            type="button"
            onClick={onClear}
            disabled={transcript.length === 0}
            className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg text-xs font-medium text-slate-600 hover:text-red-600 hover:bg-red-50 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">清空</span>
          </button>
        </div>
      </div>

      {/* Bilingual Meeting Timeline */}
      <div className="flex-1 min-h-0 bg-white border border-slate-200 rounded-2xl overflow-y-auto px-4 sm:px-6 py-5">
        {transcript.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto py-8">
            <p className="text-base sm:text-lg font-semibold text-slate-900">
              人人双语会议实时传译与纪要
            </p>
            <p className="mt-2 text-xs sm:text-sm text-slate-500 leading-relaxed">
              适合跨语种团队讨论、圆桌访谈与双语通话。点击下方对应语言通道即可即时互译并生成完整双语对照记录。
            </p>
          </div>
        ) : (
          <div className="space-y-5 max-w-3xl mx-auto">
            {transcript.map((item) => {
              const isA = (item.channel ?? 'A') === 'A';
              const srcName = getLanguageNative(
                isA ? settings.myLanguage : settings.partnerLanguage
              );
              const dstName = getLanguageNative(
                isA ? settings.partnerLanguage : settings.myLanguage
              );

              return (
                <article
                  key={item.id}
                  className="pb-5 border-b border-slate-100 last:border-b-0 space-y-2"
                >
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <span
                      className={`font-semibold ${
                        isA ? 'text-blue-700' : 'text-teal-700'
                      }`}
                    >
                      {isA ? '发言方 A' : '发言方 B'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {srcName} → {dstName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <time className="font-mono tabular-nums text-[11px] text-slate-400">
                      {formatClock(item.timestamp)}
                    </time>
                  </div>

                  {item.text && (
                    <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
                      {item.text}
                    </p>
                  )}
                  <p className="text-base sm:text-lg font-medium text-slate-900 leading-relaxed">
                    {item.translatedText || '正在同步翻译…'}
                  </p>
                </article>
              );
            })}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* Bottom Dual-Speaker Switch Dock */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 space-y-2.5 shrink-0">
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => handleChannelClick('A')}
            disabled={isConnecting}
            className={`min-h-[48px] px-3 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 ${
              isConnected && activeChannel === 'A' && !isMuted
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-900'
            }`}
          >
            {isConnecting && activeChannel === 'A' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : isConnected && activeChannel === 'A' && !isMuted ? (
              <MicOff className="w-4 h-4" />
            ) : (
              <Mic className="w-4 h-4" />
            )}
            <span className="truncate">
              A 发言 ({getLanguageNative(settings.myLanguage)})
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleChannelClick('B')}
            disabled={isConnecting}
            className={`min-h-[48px] px-3 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 ${
              isConnected && activeChannel === 'B' && !isMuted
                ? 'bg-teal-600 text-white'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-900'
            }`}
          >
            {isConnecting && activeChannel === 'B' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : isConnected && activeChannel === 'B' && !isMuted ? (
              <MicOff className="w-4 h-4" />
            ) : (
              <Mic className="w-4 h-4" />
            )}
            <span className="truncate">
              B 发言 ({getLanguageNative(settings.partnerLanguage)})
            </span>
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onToggleOutputMute}
            className={`min-h-[40px] px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              isOutputMuted
                ? 'border-amber-200 bg-amber-50 text-amber-800'
                : 'border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {isOutputMuted ? (
              <>
                <VolumeX className="w-3.5 h-3.5" />
                <span>静音仅看字幕</span>
              </>
            ) : (
              <>
                <Volume2 className="w-3.5 h-3.5" />
                <span>开启语音播报</span>
              </>
            )}
          </button>

          {isConnected && (
            <button
              type="button"
              onClick={onStop}
              className="min-h-[40px] px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <PhoneOff className="w-3.5 h-3.5" />
              <span>结束会议并保存</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
