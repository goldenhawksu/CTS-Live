import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Columns2,
  FlipVertical2,
  Loader2,
  Mic,
  MicOff,
  PhoneOff,
  Rows2,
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

interface DuoTranslateViewProps {
  connectionState: ConnectionState;
  activeChannel: TranslationChannel;
  isMuted: boolean;
  isOutputMuted: boolean;
  settings: TranslateSettings;
  transcript: TranscriptMessage[];
  onChangeSettings: (next: TranslateSettings) => void;
  onStartWithChannel: (channel: TranslationChannel) => void;
  onStop: () => void;
  onSwitchChannel: (channel: TranslationChannel) => void;
  onToggleMute: () => void;
  onToggleOutputMute: () => void;
}

type DuoOrientation = 'auto' | 'vertical' | 'horizontal';

export function DuoTranslateView({
  connectionState,
  activeChannel,
  isMuted,
  isOutputMuted,
  settings,
  transcript,
  onChangeSettings,
  onStartWithChannel,
  onStop,
  onSwitchChannel,
  onToggleMute,
  onToggleOutputMute,
}: DuoTranslateViewProps) {
  const [flipPartner, setFlipPartner] = useState(true);
  const [orientation, setOrientation] = useState<DuoOrientation>('auto');
  const [isWideViewport, setIsWideViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : false
  );

  const sideABottomRef = useRef<HTMLDivElement | null>(null);
  const sideBBottomRef = useRef<HTMLDivElement | null>(null);

  const isConnected = connectionState === 'connected';
  const isConnecting = connectionState === 'connecting';

  useEffect(() => {
    const onResize = () => setIsWideViewport(window.innerWidth >= 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    sideABottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    sideBBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcript]);

  const effectiveHorizontal =
    orientation === 'horizontal' || (orientation === 'auto' && isWideViewport);

  // Messages shown on Partner's pane (Side B): what I said translated into Partner's language + Partner's own speech
  const latestFromA = [...transcript]
    .reverse()
    .find((m) => (m.channel ?? 'A') === 'A');
  const latestFromB = [...transcript]
    .reverse()
    .find((m) => m.channel === 'B');

  const handleSidePress = (channel: TranslationChannel) => {
    if (isConnecting) return;
    if (!isConnected) {
      onStartWithChannel(channel);
      return;
    }
    if (activeChannel === channel) {
      onToggleMute();
    } else {
      onSwitchChannel(channel);
    }
  };

  const swapLanguages = () => {
    onChangeSettings({
      ...settings,
      myLanguage: settings.partnerLanguage,
      partnerLanguage: settings.myLanguage,
    });
  };

  const toggleOrientation = () => {
    setOrientation((prev) => {
      if (prev === 'auto') return isWideViewport ? 'vertical' : 'horizontal';
      return prev === 'horizontal' ? 'vertical' : 'horizontal';
    });
  };

  const isSideASpeaking = isConnected && activeChannel === 'A' && !isMuted;
  const isSideBSpeaking = isConnected && activeChannel === 'B' && !isMuted;

  return (
    <div className="flex-1 min-h-0 flex flex-col p-2.5 sm:p-4 gap-2.5 overflow-hidden">
      {/* Dual-Pane Foldable / iPhone Duo Stage */}
      <div
        className={`flex-1 min-h-0 duo-split-auto ${
          effectiveHorizontal
            ? 'grid grid-cols-2 gap-3'
            : 'flex flex-col gap-2.5'
        }`}
      >
        {/* Partner Pane (Side B — Dark Slate High Contrast, optional 180deg flip for face-to-face table use) */}
        <section
          aria-label="对方翻译视区"
          className={`flex-1 min-h-0 rounded-2xl bg-[#0F172A] border border-slate-800 text-white flex flex-col overflow-hidden transition-transform duration-200 ${
            flipPartner && !effectiveHorizontal ? 'rotate-180' : ''
          }`}
        >
          {/* Partner Top Strip */}
          <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span
                aria-hidden="true"
                className={`w-2 h-2 rounded-full shrink-0 ${
                  isSideBSpeaking ? 'bg-teal-400' : 'bg-slate-600'
                }`}
              />
              <span className="text-xs font-medium text-slate-300 whitespace-nowrap">
                对方视角
              </span>
              <select
                aria-label="对方语言"
                value={settings.partnerLanguage}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    partnerLanguage: e.target.value,
                  })
                }
                className="min-h-[36px] rounded-lg bg-slate-800 border border-slate-700 px-2.5 py-1 text-xs font-semibold text-white focus:border-blue-400 focus:outline-none cursor-pointer"
              >
                {TRANSLATION_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.name}
                  </option>
                ))}
              </select>
            </div>

            <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">
              {isSideBSpeaking ? '正在听对方说话' : '译文显示区'}
            </span>
          </div>

          {/* Partner Live Caption Area */}
          <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col justify-center">
            {latestFromA ? (
              <div className="space-y-2">
                <p className="text-xs text-slate-400 leading-relaxed">
                  {latestFromA.text}
                </p>
                <p className="text-xl sm:text-2xl font-semibold text-white leading-snug tracking-tight">
                  {latestFromA.translatedText || 'Translating…'}
                </p>
              </div>
            ) : (
              <p className="text-sm sm:text-base text-slate-400 text-center">
                {getLanguageNative(settings.partnerLanguage)} · 对方看到的实时译文将显示于此
              </p>
            )}
            <div ref={sideBBottomRef} />
          </div>

          {/* Partner Ergonomic 48px Speak Trigger */}
          <div className="p-3 border-t border-white/10 shrink-0">
            <button
              type="button"
              onClick={() => handleSidePress('B')}
              disabled={isConnecting}
              className={`w-full min-h-[48px] px-4 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 ${
                isSideBSpeaking
                  ? 'bg-teal-500 hover:bg-teal-600 text-slate-950'
                  : 'bg-slate-800 hover:bg-slate-700 text-white border border-slate-700'
              }`}
            >
              {isConnecting && activeChannel === 'B' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>正在连接双通道</span>
                </>
              ) : isSideBSpeaking ? (
                <>
                  <MicOff className="w-4 h-4" />
                  <span>正在说 {getLanguageNative(settings.partnerLanguage)} · 点击暂停</span>
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4" />
                  <span>点击说 {getLanguageNative(settings.partnerLanguage)}</span>
                </>
              )}
            </button>
          </div>
        </section>

        {/* Center Hinge / Fold Seam Control Bar (only inline between panes in vertical mode) */}
        {!effectiveHorizontal && (
          <div className="shrink-0 bg-white border border-slate-200 rounded-xl px-3 py-1.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={swapLanguages}
                title="互换双方语言"
                className="min-h-[40px] min-w-[40px] px-2.5 rounded-lg inline-flex items-center justify-center gap-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
              >
                <ArrowLeftRight className="w-4 h-4" />
                <span className="hidden xs:inline">互换</span>
              </button>

              <button
                type="button"
                onClick={() => setFlipPartner((prev) => !prev)}
                title="翻转对方 180 度"
                className={`min-h-[40px] px-2.5 rounded-lg inline-flex items-center justify-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  flipPartner
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <FlipVertical2 className="w-4 h-4" />
                <span>{flipPartner ? '已翻转' : '翻转对方'}</span>
              </button>

              <button
                type="button"
                onClick={toggleOrientation}
                title="切换上下分屏 / 左右双屏"
                className="min-h-[40px] px-2.5 rounded-lg inline-flex items-center justify-center gap-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Columns2 className="w-4 h-4" />
                <span>左右双屏</span>
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onToggleOutputMute}
                aria-label={isOutputMuted ? '开启语音播报' : '静音仅看字幕'}
                className={`min-h-[40px] min-w-[40px] rounded-lg inline-flex items-center justify-center transition-colors cursor-pointer ${
                  isOutputMuted
                    ? 'bg-amber-50 text-amber-700'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                {isOutputMuted ? (
                  <VolumeX className="w-4 h-4" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>

              {isConnected && (
                <button
                  type="button"
                  onClick={onStop}
                  className="min-h-[40px] px-3 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <PhoneOff className="w-3.5 h-3.5" />
                  <span>结束</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* My Pane (Side A — Crisp Daylight White) */}
        <section
          aria-label="我的翻译视区"
          className="flex-1 min-h-0 rounded-2xl bg-white border border-slate-200 text-slate-900 flex flex-col overflow-hidden"
        >
          {/* My Top Strip */}
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span
                aria-hidden="true"
                className={`w-2 h-2 rounded-full shrink-0 ${
                  isSideASpeaking ? 'bg-blue-600' : 'bg-slate-300'
                }`}
              />
              <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
                我的视角
              </span>
              <select
                aria-label="我的语言"
                value={settings.myLanguage}
                onChange={(e) =>
                  onChangeSettings({ ...settings, myLanguage: e.target.value })
                }
                className="min-h-[36px] rounded-lg bg-[#F8F9FB] border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none cursor-pointer"
              >
                {TRANSLATION_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.name}
                  </option>
                ))}
              </select>
            </div>

            <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">
              {isSideASpeaking ? '正在听我说话' : '译文显示区'}
            </span>
          </div>

          {/* My Live Caption Area */}
          <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col justify-center">
            {latestFromB ? (
              <div className="space-y-2">
                <p className="text-xs text-slate-500 leading-relaxed">
                  {latestFromB.text}
                </p>
                <p className="text-xl sm:text-2xl font-semibold text-slate-900 leading-snug tracking-tight">
                  {latestFromB.translatedText || '正在实时翻译…'}
                </p>
              </div>
            ) : (
              <p className="text-sm sm:text-base text-slate-400 text-center">
                {getLanguageNative(settings.myLanguage)} · 对方发言后将实时译为您的语言
              </p>
            )}
            <div ref={sideABottomRef} />
          </div>

          {/* My Ergonomic 48px Speak Trigger */}
          <div className="p-3 border-t border-slate-100 shrink-0">
            <button
              type="button"
              onClick={() => handleSidePress('A')}
              disabled={isConnecting}
              className={`w-full min-h-[48px] px-4 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 ${
                isSideASpeaking
                  ? 'bg-blue-600 hover:bg-blue-700 text-white'
                  : 'bg-slate-900 hover:bg-slate-800 text-white'
              }`}
            >
              {isConnecting && activeChannel === 'A' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>正在连接双通道</span>
                </>
              ) : isSideASpeaking ? (
                <>
                  <MicOff className="w-4 h-4" />
                  <span>正在说 {getLanguageNative(settings.myLanguage)} · 点击暂停</span>
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4" />
                  <span>点击说 {getLanguageNative(settings.myLanguage)}</span>
                </>
              )}
            </button>
          </div>
        </section>
      </div>

      {/* Bottom Bar when in Horizontal Dual-Screen (iPhone Duo Unfolded / Tablet / Desktop) */}
      {effectiveHorizontal && (
        <div className="shrink-0 bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="font-medium text-slate-800">
              iPhone Duo 双屏面对面模式
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-[11px]">{settings.model}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={swapLanguages}
              className="min-h-[40px] px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>互换语言</span>
            </button>

            <button
              type="button"
              onClick={toggleOrientation}
              className="min-h-[40px] px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Rows2 className="w-3.5 h-3.5" />
              <span>上下面对面</span>
            </button>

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
                  <span>仅看字幕</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>语音播报</span>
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
                <span>结束双语翻译</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
