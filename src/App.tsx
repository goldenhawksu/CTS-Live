import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CameraOff,
  Columns2,
  Headphones,
  History,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Phone,
  PhoneOff,
  Send,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { AcousticStage } from './components/AcousticStage';
import { ConfigSidebar } from './components/ConfigSidebar';
import { DuoTranslateView } from './components/DuoTranslateView';
import { EarphoneTranslateView } from './components/EarphoneTranslateView';
import { HistoryView } from './components/HistoryView';
import { HumanRelayView } from './components/HumanRelayView';
import { ScenariosView } from './components/ScenariosView';
import { TranscriptPanel } from './components/TranscriptPanel';
import { INTERACTION_MODES, SCENARIO_PRESETS } from './data/presets';
import { useGeminiLive } from './hooks/useGeminiLive';
import {
  DEFAULT_LIVE_MODEL,
  DEFAULT_TRANSLATE_MODEL,
  type DiscoveredModel,
  type InteractionMode,
  type LiveSessionConfig,
  type LiveSessionStartConfig,
  type ScenarioPreset,
  type SessionRecord,
  type TranscriptMessage,
  type TranslateSettings,
  type TranslationChannel,
  type UpstreamEndpointConfig,
} from './shared/liveTypes';

type ActiveTab = 'studio' | 'scenarios' | 'history';

const HISTORY_STORAGE_KEY = 'shengjing_live_session_history_v1';

function loadHistory(): SessionRecord[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? (parsed as SessionRecord[]).map((r) => ({
          ...r,
          mode: r.mode ?? 'ai-chat',
        }))
      : [];
  } catch {
    return [];
  }
}

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function formatTranscriptForExport(
  title: string,
  messages: TranscriptMessage[],
  isTranslation: boolean
): string {
  const header = `${title}\n导出时间：${new Date().toLocaleString('zh-CN')}\n${'='.repeat(40)}\n\n`;
  const body = messages
    .map((m) => {
      const time = new Date(m.timestamp).toLocaleTimeString('zh-CN', {
        hour12: false,
      });
      if (isTranslation) {
        const speaker = m.channel === 'B' ? '对方 / B 方' : '我 / A 方';
        const orig = m.text ? `原文：${m.text}\n` : '';
        const trans = m.translatedText ? `译文：${m.translatedText}` : '';
        return `[${time}] ${speaker}\n${orig}${trans}`.trim();
      }
      const speaker = m.role === 'user' ? '你' : 'Gemini';
      return `[${time}] ${speaker}：${m.text}`;
    })
    .join('\n\n');
  return header + body + '\n';
}

export default function App() {
  const defaultScenario = SCENARIO_PRESETS[0];

  const [activeTab, setActiveTab] = useState<ActiveTab>('studio');
  const [mode, setMode] = useState<InteractionMode>('ai-chat');
  const [activeScenarioId, setActiveScenarioId] = useState<string>(
    defaultScenario.id
  );
  const [chatConfig, setChatConfig] = useState<LiveSessionConfig>({
    model: defaultScenario.model,
    voiceName: defaultScenario.voiceName,
    systemInstruction: defaultScenario.systemInstruction,
    thinkingLevel: defaultScenario.thinkingLevel,
  });
  const [translateSettings, setTranslateSettings] = useState<TranslateSettings>({
    model: DEFAULT_TRANSLATE_MODEL,
    myLanguage: 'zh',
    partnerLanguage: 'en',
    echoTargetLanguage: false,
  });
  // Keep custom API key strictly in React memory (never persisted to localStorage)
  const [upstreamConfig, setUpstreamConfig] = useState<UpstreamEndpointConfig>({
    useCustom: false,
    baseUrl: 'https://generativelanguage.googleapis.com',
    apiKey: '',
  });
  const [discoveredModels, setDiscoveredModels] = useState<DiscoveredModel[]>([]);
  const [isLoadingModels, setIsLoadingModels] = useState(false);
  const [modelFetchError, setModelFetchError] = useState<string | null>(null);
  const [appliedSignature, setAppliedSignature] = useState<string | null>(null);
  const [textDraft, setTextDraft] = useState('');
  const [history, setHistory] = useState<SessionRecord[]>(() => loadHistory());
  const [mobileSettingsOpen, setMobileSettingsOpen] = useState(false);

  const pendingStarterRef = useRef<string | null>(null);
  const activeModeRef = useRef<InteractionMode>(mode);
  const activeScenarioNameRef = useRef(defaultScenario.name);
  const chatConfigRef = useRef(chatConfig);
  const translateSettingsRef = useRef(translateSettings);

  const activeScenario = useMemo(
    () =>
      SCENARIO_PRESETS.find((s) => s.id === activeScenarioId) ??
      defaultScenario,
    [activeScenarioId, defaultScenario]
  );

  const activeModeMeta = useMemo(
    () => INTERACTION_MODES.find((m) => m.id === mode) ?? INTERACTION_MODES[0],
    [mode]
  );

  useEffect(() => {
    activeModeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    activeScenarioNameRef.current = activeScenario.name;
  }, [activeScenario.name]);

  useEffect(() => {
    chatConfigRef.current = chatConfig;
  }, [chatConfig]);

  useEffect(() => {
    translateSettingsRef.current = translateSettings;
  }, [translateSettings]);

  const handleSessionFinished = useCallback(
    ({
      startedAt,
      durationSeconds,
      messages,
    }: {
      startedAt: number;
      durationSeconds: number;
      messages: TranscriptMessage[];
    }) => {
      if (messages.length === 0) return;
      const currentMode = activeModeRef.current;
      const isTranslate = currentMode !== 'ai-chat';
      const firstLine =
        messages.find((m) => m.translatedText || m.text)?.translatedText ||
        messages[0]?.text;
      const modeName =
        INTERACTION_MODES.find((m) => m.id === currentMode)?.shortLabel ??
        '实时对话';
      const fallbackTitle = `${modeName} · ${new Date(
        startedAt
      ).toLocaleTimeString('zh-CN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })}`;
      const title = firstLine
        ? firstLine.slice(0, 28) + (firstLine.length > 28 ? '…' : '')
        : fallbackTitle;

      const record: SessionRecord = {
        id: `session-${startedAt}`,
        title,
        scenarioName: isTranslate ? modeName : activeScenarioNameRef.current,
        mode: currentMode,
        model: isTranslate
          ? translateSettingsRef.current.model.trim() || DEFAULT_TRANSLATE_MODEL
          : chatConfigRef.current.model.trim() || DEFAULT_LIVE_MODEL,
        voiceName: isTranslate ? undefined : chatConfigRef.current.voiceName,
        startedAt,
        durationSeconds,
        messages,
      };

      setHistory((prev) => {
        const next = [record, ...prev].slice(0, 40);
        try {
          window.localStorage.setItem(
            HISTORY_STORAGE_KEY,
            JSON.stringify(next)
          );
        } catch {
          // Ignore storage quota errors
        }
        return next;
      });
    },
    []
  );

  const live = useGeminiLive({ onSessionFinished: handleSessionFinished });
  const isConnected = live.connectionState === 'connected';
  const isConnecting = live.connectionState === 'connecting';

  const currentConfigSignature = useMemo(() => {
    const upstreamPart = upstreamConfig.useCustom
      ? {
          useCustom: true,
          baseUrl: upstreamConfig.baseUrl.trim(),
          hasKey: Boolean(upstreamConfig.apiKey.trim()),
          keyLen: upstreamConfig.apiKey.trim().length,
        }
      : { useCustom: false };
    if (mode === 'ai-chat') {
      return JSON.stringify({ mode, chatConfig, upstreamPart });
    }
    return JSON.stringify({ mode, translateSettings, upstreamPart });
  }, [chatConfig, mode, translateSettings, upstreamConfig]);

  const hasPendingConfigChanges =
    isConnected &&
    appliedSignature !== null &&
    appliedSignature !== currentConfigSignature;

  const handleFetchUpstreamModels = useCallback(async () => {
    setIsLoadingModels(true);
    setModelFetchError(null);
    try {
      const res = await fetch('/api/upstream/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          upstreamConfig.useCustom
            ? {
                useCustom: true,
                baseUrl: upstreamConfig.baseUrl.trim(),
                apiKey: upstreamConfig.apiKey.trim(),
              }
            : { useCustom: false }
        ),
      });
      const data = (await res.json()) as {
        models?: DiscoveredModel[];
        error?: string;
      };
      if (!res.ok) {
        setModelFetchError(data.error || '无法拉取该上游端点的模型列表。');
        return;
      }
      const list = Array.isArray(data.models) ? data.models : [];
      setDiscoveredModels(list);
      if (list.length === 0) {
        setModelFetchError('该上游端点返回的模型列表为空，您可以直接手动输入模型名称。');
      }
    } catch {
      setModelFetchError('网络请求失败，请检查上游地址与网络连接。');
    } finally {
      setIsLoadingModels(false);
    }
  }, [upstreamConfig]);

  // Flush queued starter prompt once chat connection becomes ready
  useEffect(() => {
    if (isConnected && mode === 'ai-chat' && pendingStarterRef.current) {
      const prompt = pendingStarterRef.current;
      pendingStarterRef.current = null;
      live.sendTextMessage(prompt);
    }
  }, [isConnected, live, mode]);

  const buildStartConfig = useCallback(
    (
      targetMode: InteractionMode,
      overrideChat?: LiveSessionConfig,
      overrideTranslate?: TranslateSettings
    ): LiveSessionStartConfig => {
      const upstream: UpstreamEndpointConfig | undefined = upstreamConfig.useCustom
        ? {
            useCustom: true,
            baseUrl: upstreamConfig.baseUrl.trim(),
            apiKey: upstreamConfig.apiKey.trim(),
          }
        : undefined;

      if (targetMode === 'ai-chat') {
        const c = overrideChat ?? chatConfig;
        return {
          sessionType: 'chat',
          model: c.model.trim() || DEFAULT_LIVE_MODEL,
          voiceName: c.voiceName,
          systemInstruction: c.systemInstruction,
          thinkingLevel: c.thinkingLevel,
          upstream,
        };
      }

      const t = overrideTranslate ?? translateSettings;
      if (targetMode === 'earphone-translate') {
        return {
          sessionType: 'translate',
          model: t.model.trim() || DEFAULT_TRANSLATE_MODEL,
          targetLanguageCode: t.myLanguage,
          echoTargetLanguage: t.echoTargetLanguage,
          upstream,
        };
      }

      // Dual-channel instant translation for Duo Face-to-Face & Human-to-Human Relay
      return {
        sessionType: 'translate',
        model: t.model.trim() || DEFAULT_TRANSLATE_MODEL,
        targetLanguageCode: t.partnerLanguage,
        echoTargetLanguage: t.echoTargetLanguage,
        dualChannels: {
          targetForA: t.partnerLanguage,
          targetForB: t.myLanguage,
        },
        upstream,
      };
    },
    [chatConfig, translateSettings, upstreamConfig]
  );

  const handleStartLive = useCallback(
    async (opts?: {
      targetMode?: InteractionMode;
      overrideChat?: LiveSessionConfig;
      overrideTranslate?: TranslateSettings;
      initialChannel?: TranslationChannel;
    }) => {
      const targetMode = opts?.targetMode ?? mode;
      const startConfig = buildStartConfig(
        targetMode,
        opts?.overrideChat,
        opts?.overrideTranslate
      );
      const upstreamPart = upstreamConfig.useCustom
        ? {
            useCustom: true,
            baseUrl: upstreamConfig.baseUrl.trim(),
            hasKey: Boolean(upstreamConfig.apiKey.trim()),
            keyLen: upstreamConfig.apiKey.trim().length,
          }
        : { useCustom: false };
      setAppliedSignature(
        targetMode === 'ai-chat'
          ? JSON.stringify({
              mode: targetMode,
              chatConfig: opts?.overrideChat ?? chatConfig,
              upstreamPart,
            })
          : JSON.stringify({
              mode: targetMode,
              translateSettings: opts?.overrideTranslate ?? translateSettings,
              upstreamPart,
            })
      );
      setActiveTab('studio');
      await live.connect(startConfig, opts?.initialChannel ?? 'A');
    },
    [buildStartConfig, chatConfig, live, mode, translateSettings, upstreamConfig]
  );

  const handleToggleConnection = useCallback(() => {
    if (isConnected || isConnecting) {
      live.disconnect();
    } else {
      handleStartLive();
    }
  }, [handleStartLive, isConnected, isConnecting, live]);

  const handleSwitchMode = useCallback(
    (nextMode: InteractionMode) => {
      if (nextMode === mode && activeTab === 'studio') return;
      if (isConnected || isConnecting) {
        live.disconnect();
      }
      live.clearTranscript();
      setMode(nextMode);
      setActiveTab('studio');
    },
    [activeTab, isConnected, isConnecting, live, mode]
  );

  const handleSelectScenario = useCallback(
    (preset: ScenarioPreset, autoConnect: boolean) => {
      const nextConfig: LiveSessionConfig = {
        model: preset.model,
        voiceName: preset.voiceName,
        systemInstruction: preset.systemInstruction,
        thinkingLevel: preset.thinkingLevel,
      };
      setActiveScenarioId(preset.id);
      setChatConfig(nextConfig);
      setMode('ai-chat');
      setActiveTab('studio');
      if (autoConnect) {
        live.clearTranscript();
        handleStartLive({ targetMode: 'ai-chat', overrideChat: nextConfig });
      }
    },
    [handleStartLive, live]
  );

  const handleSelectStarter = useCallback(
    (prompt: string) => {
      if (isConnected && mode === 'ai-chat') {
        live.sendTextMessage(prompt);
      } else {
        pendingStarterRef.current = prompt;
        handleStartLive({ targetMode: 'ai-chat' });
      }
    },
    [handleStartLive, isConnected, live, mode]
  );

  const handleTextSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const trimmed = textDraft.trim();
      if (!trimmed) return;
      if (isConnected && mode === 'ai-chat') {
        if (live.sendTextMessage(trimmed)) {
          setTextDraft('');
        }
      } else {
        pendingStarterRef.current = trimmed;
        setTextDraft('');
        handleStartLive({ targetMode: 'ai-chat' });
      }
    },
    [handleStartLive, isConnected, live, mode, textDraft]
  );

  const handleExportCurrentTranscript = useCallback(() => {
    if (live.transcript.length === 0) return;
    const isTranslate = mode !== 'ai-chat';
    const text = formatTranscriptForExport(
      `CTS-静听 — ${isTranslate ? activeModeMeta.title : activeScenario.name}`,
      live.transcript,
      isTranslate
    );
    downloadTextFile(
      `shengjing-live-${new Date().toISOString().slice(0, 10)}.txt`,
      text
    );
  }, [activeModeMeta.title, activeScenario.name, live.transcript, mode]);

  const handleExportRecord = useCallback((record: SessionRecord) => {
    const text = formatTranscriptForExport(
      record.title,
      record.messages,
      record.mode !== 'ai-chat'
    );
    downloadTextFile(`shengjing-live-${record.id}.txt`, text);
  }, []);

  const handleDeleteRecord = useCallback((id: string) => {
    setHistory((prev) => {
      const next = prev.filter((item) => item.id !== id);
      try {
        window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const chatModelLabel = chatConfig.model.trim() || DEFAULT_LIVE_MODEL;

  return (
    <div className="h-[100dvh] flex flex-col bg-[#F7F8FA] text-[#111827] overflow-hidden">
      {/* Top Bar: Clean 3-Zone Desktop Contract & Compact Mobile Header */}
      <header className="shrink-0 bg-white/95 backdrop-blur-md border-b border-slate-200 pt-safe px-safe z-30">
        <div className="h-[52px] lg:h-14 px-4 lg:px-6 flex items-center justify-between gap-4 lg:gap-8">
          {/* Zone 1: Single text element wordmark */}
          <a
            href="#studio"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('studio');
            }}
            className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            CTS-静听
          </a>

          {/* Zone 2 (Desktop): Clean single-line navigation links */}
          <nav
            aria-label="主导航"
            className="hidden lg:flex items-center gap-6 text-sm font-medium"
          >
            <button
              type="button"
              onClick={() => setActiveTab('studio')}
              className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'studio'
                  ? 'border-blue-600 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              实时工作台
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('scenarios')}
              className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'scenarios'
                  ? 'border-blue-600 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              预设角色
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'history'
                  ? 'border-blue-600 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              会话记录
            </button>
          </nav>

          {/* Center Title on Mobile */}
          <span className="lg:hidden text-xs font-medium text-slate-500 truncate">
            {activeTab === 'history'
              ? '会话记录'
              : activeTab === 'scenarios'
                ? '预设角色'
                : activeModeMeta.shortLabel}
          </span>

          {/* Zone 3: Single primary action on desktop / Settings trigger on mobile */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMobileSettingsOpen(true)}
              aria-label="打开模型与语言设置"
              className="lg:hidden min-h-[40px] px-3 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>设置</span>
            </button>

            <button
              type="button"
              onClick={handleToggleConnection}
              disabled={isConnecting}
              className={`hidden lg:inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-65 ${
                isConnected
                  ? 'bg-red-600 hover:bg-red-700 text-white'
                  : 'bg-blue-600 hover:bg-blue-700 text-white'
              }`}
            >
              {isConnecting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>连接中</span>
                </>
              ) : isConnected ? (
                <>
                  <PhoneOff className="w-3.5 h-3.5" />
                  <span>结束实时连接</span>
                </>
              ) : (
                <>
                  <Phone className="w-3.5 h-3.5" />
                  <span>开始{activeModeMeta.shortLabel}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      {activeTab === 'studio' ? (
        <main className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
          {/* Desktop Left Configuration Sidebar */}
          <ConfigSidebar
            mode={mode}
            upstreamConfig={upstreamConfig}
            discoveredModels={discoveredModels}
            isLoadingModels={isLoadingModels}
            modelFetchError={modelFetchError}
            chatConfig={chatConfig}
            translateSettings={translateSettings}
            activeScenarioName={activeScenario.name}
            isConnected={isConnected}
            hasPendingChanges={hasPendingConfigChanges}
            onChangeUpstreamConfig={setUpstreamConfig}
            onFetchUpstreamModels={handleFetchUpstreamModels}
            onChangeChatConfig={setChatConfig}
            onChangeTranslateSettings={setTranslateSettings}
            onApplyAndReconnect={() => handleStartLive()}
            onOpenScenarios={() => setActiveTab('scenarios')}
          />

          {/* Center + Right Dynamic Studio Viewport */}
          <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
            {/* Desktop Workspace Mode Switcher Toolbar (4 Real-Time Interaction Modes) */}
            <div className="hidden lg:flex items-center justify-between gap-4 px-5 py-2.5 bg-white border-b border-slate-200 shrink-0">
              <div
                role="tablist"
                aria-label="实时互动场景"
                className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
              >
                {INTERACTION_MODES.map((item) => {
                  const active = mode === item.id;
                  return (
                    <button
                      key={item.id}
                      role="tab"
                      type="button"
                      aria-selected={active}
                      onClick={() => handleSwitchMode(item.id)}
                      className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {item.shortLabel}
                    </button>
                  );
                })}
              </div>

              <span className="text-xs text-slate-500 truncate">
                {activeModeMeta.subtitle}
              </span>
            </div>

            {/* Global Live Error / Microphone Notice Banner */}
            {(live.errorMessage || live.micNotice) && (
              <div className="px-3 sm:px-5 pt-3 shrink-0">
                {live.errorMessage ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 px-4 py-2.5 rounded-xl border border-red-200 bg-red-50 text-red-800 text-xs leading-relaxed"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                    <span>{live.errorMessage}</span>
                  </div>
                ) : live.micNotice ? (
                  <div className="flex items-start gap-2.5 px-4 py-2.5 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs leading-relaxed">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                    <span>{live.micNotice}</span>
                  </div>
                ) : null}
              </div>
            )}

            {/* Scenario-Specific Interactive Viewports */}
            {mode === 'ai-chat' ? (
              <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
                {/* Center Interactive Acoustic & Multimodal Stage */}
                <section className="flex-1 min-w-0 flex flex-col p-3 sm:p-5 gap-3 sm:gap-4 lg:overflow-hidden">
                  <AcousticStage
                    connectionState={live.connectionState}
                    assistantState={live.assistantState}
                    isMuted={live.isMuted}
                    videoMode={live.videoMode}
                    videoStream={live.videoStream}
                    durationSeconds={live.durationSeconds}
                    scenarioName={activeScenario.name}
                    voiceName={chatConfig.voiceName}
                    modelLabel={chatModelLabel}
                    getAudioTelemetry={live.getAudioTelemetry}
                    onStopVideo={live.stopVideo}
                  />

                  {/* Unified Media & Text Control Dock */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 space-y-3 shrink-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={live.toggleMute}
                          disabled={!isConnected || !live.micAvailable}
                          className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:pointer-events-none ${
                            live.isMuted
                              ? 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                              : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                          }`}
                        >
                          {live.isMuted ? (
                            <>
                              <MicOff className="w-4 h-4" />
                              <span>已静音</span>
                            </>
                          ) : (
                            <>
                              <Mic className="w-4 h-4" />
                              <span className="hidden sm:inline">麦克风</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => live.toggleVideoMode('camera')}
                          disabled={!isConnected}
                          aria-label="切换摄像头"
                          className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:pointer-events-none ${
                            live.videoMode === 'camera'
                              ? 'border-blue-600 bg-blue-50 text-blue-700'
                              : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                          }`}
                        >
                          {live.videoMode === 'camera' ? (
                            <>
                              <CameraOff className="w-4 h-4" />
                              <span className="hidden sm:inline">关摄像头</span>
                            </>
                          ) : (
                            <>
                              <Camera className="w-4 h-4" />
                              <span className="hidden sm:inline">摄像头</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => live.toggleVideoMode('screen')}
                          disabled={!isConnected}
                          aria-label="共享屏幕"
                          className={`hidden sm:inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:pointer-events-none ${
                            live.videoMode === 'screen'
                              ? 'border-blue-600 bg-blue-50 text-blue-700'
                              : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                          }`}
                        >
                          {live.videoMode === 'screen' ? (
                            <>
                              <MonitorOff className="w-4 h-4" />
                              <span>停共享</span>
                            </>
                          ) : (
                            <>
                              <Monitor className="w-4 h-4" />
                              <span>共享屏幕</span>
                            </>
                          )}
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={handleToggleConnection}
                        disabled={isConnecting}
                        className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-65 ${
                          isConnected
                            ? 'bg-red-600 hover:bg-red-700 text-white'
                            : 'bg-blue-600 hover:bg-blue-700 text-white'
                        }`}
                      >
                        {isConnecting ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>正在建立连接</span>
                          </>
                        ) : isConnected ? (
                          <>
                            <PhoneOff className="w-4 h-4" />
                            <span>挂断并保存</span>
                          </>
                        ) : (
                          <>
                            <Phone className="w-4 h-4" />
                            <span>开始实时语音</span>
                          </>
                        )}
                      </button>
                    </div>

                    <form
                      onSubmit={handleTextSubmit}
                      className="flex items-center gap-2"
                    >
                      <input
                        type="text"
                        value={textDraft}
                        onChange={(e) => setTextDraft(e.target.value)}
                        placeholder={
                          isConnected
                            ? '输入文字补充对话，Gemini 实时语音回复…'
                            : '输入一句话，发送即可自动开启实时对话…'
                        }
                        className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-slate-200 bg-[#F8F9FB] px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 transition-colors"
                      />
                      <button
                        type="submit"
                        disabled={!textDraft.trim() || isConnecting}
                        aria-label="发送消息"
                        className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>发送</span>
                      </button>
                    </form>
                  </div>
                </section>

                {/* Right Live Transcript Panel */}
                <TranscriptPanel
                  messages={live.transcript}
                  starters={activeScenario.starters}
                  isConnected={isConnected}
                  onSelectStarter={handleSelectStarter}
                  onClear={live.clearTranscript}
                  onExport={handleExportCurrentTranscript}
                />
              </div>
            ) : mode === 'earphone-translate' ? (
              <EarphoneTranslateView
                connectionState={live.connectionState}
                assistantState={live.assistantState}
                isMuted={live.isMuted}
                isOutputMuted={live.isOutputMuted}
                durationSeconds={live.durationSeconds}
                settings={translateSettings}
                transcript={live.transcript}
                getAudioTelemetry={live.getAudioTelemetry}
                onChangeSettings={setTranslateSettings}
                onStart={() =>
                  handleStartLive({ targetMode: 'earphone-translate' })
                }
                onStop={live.disconnect}
                onToggleMute={live.toggleMute}
                onToggleOutputMute={live.toggleOutputMute}
                onClear={live.clearTranscript}
                onExport={handleExportCurrentTranscript}
              />
            ) : mode === 'duo-translate' ? (
              <DuoTranslateView
                connectionState={live.connectionState}
                activeChannel={live.activeChannel}
                isMuted={live.isMuted}
                isOutputMuted={live.isOutputMuted}
                settings={translateSettings}
                transcript={live.transcript}
                onChangeSettings={setTranslateSettings}
                onStartWithChannel={(ch) =>
                  handleStartLive({
                    targetMode: 'duo-translate',
                    initialChannel: ch,
                  })
                }
                onStop={live.disconnect}
                onSwitchChannel={live.setActiveChannel}
                onToggleMute={live.toggleMute}
                onToggleOutputMute={live.toggleOutputMute}
              />
            ) : (
              <HumanRelayView
                connectionState={live.connectionState}
                activeChannel={live.activeChannel}
                isMuted={live.isMuted}
                isOutputMuted={live.isOutputMuted}
                durationSeconds={live.durationSeconds}
                settings={translateSettings}
                transcript={live.transcript}
                onChangeSettings={setTranslateSettings}
                onStartWithChannel={(ch) =>
                  handleStartLive({
                    targetMode: 'human-relay',
                    initialChannel: ch,
                  })
                }
                onStop={live.disconnect}
                onSwitchChannel={live.setActiveChannel}
                onToggleMute={live.toggleMute}
                onToggleOutputMute={live.toggleOutputMute}
                onClear={live.clearTranscript}
                onExport={handleExportCurrentTranscript}
              />
            )}
          </div>
        </main>
      ) : activeTab === 'scenarios' ? (
        <ScenariosView
          activeScenarioId={activeScenarioId}
          onSelectScenario={handleSelectScenario}
        />
      ) : (
        <HistoryView
          records={history}
          onDeleteRecord={handleDeleteRecord}
          onExportRecord={handleExportRecord}
          onStartNewSession={() => setActiveTab('studio')}
        />
      )}

      {/* Mobile & iPhone Duo Bottom Thumb-Zone Tab Bar (56px + safe-area) */}
      <nav
        aria-label="移动端场景导航"
        className="lg:hidden shrink-0 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe px-safe z-30"
      >
        <div className="grid grid-cols-5 h-14 items-center">
          {(
            [
              {
                key: 'ai-chat',
                label: '人机',
                icon: MessageSquare,
                active: activeTab === 'studio' && mode === 'ai-chat',
                onClick: () => handleSwitchMode('ai-chat'),
              },
              {
                key: 'earphone-translate',
                label: '听译',
                icon: Headphones,
                active:
                  activeTab === 'studio' && mode === 'earphone-translate',
                onClick: () => handleSwitchMode('earphone-translate'),
              },
              {
                key: 'duo-translate',
                label: '双屏',
                icon: Columns2,
                active: activeTab === 'studio' && mode === 'duo-translate',
                onClick: () => handleSwitchMode('duo-translate'),
              },
              {
                key: 'human-relay',
                label: '会议',
                icon: Users,
                active: activeTab === 'studio' && mode === 'human-relay',
                onClick: () => handleSwitchMode('human-relay'),
              },
              {
                key: 'history',
                label: '记录',
                icon: History,
                active: activeTab === 'history',
                onClick: () => setActiveTab('history'),
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={tab.onClick}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  tab.active ? 'text-blue-600' : 'text-slate-500'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-medium leading-none">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Mobile Slide-Up Settings Bottom Sheet */}
      {mobileSettingsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="模型与语言设置"
          className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end bg-slate-950/50 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileSettingsOpen(false);
          }}
        >
          <ConfigSidebar
            isSheet
            mode={mode}
            upstreamConfig={upstreamConfig}
            discoveredModels={discoveredModels}
            isLoadingModels={isLoadingModels}
            modelFetchError={modelFetchError}
            chatConfig={chatConfig}
            translateSettings={translateSettings}
            activeScenarioName={activeScenario.name}
            isConnected={isConnected}
            hasPendingChanges={hasPendingConfigChanges}
            onChangeUpstreamConfig={setUpstreamConfig}
            onFetchUpstreamModels={handleFetchUpstreamModels}
            onChangeChatConfig={setChatConfig}
            onChangeTranslateSettings={setTranslateSettings}
            onApplyAndReconnect={() => handleStartLive()}
            onOpenScenarios={() => setActiveTab('scenarios')}
            onCloseSheet={() => setMobileSettingsOpen(false)}
          />
        </div>
      )}
    </div>
  );
}
