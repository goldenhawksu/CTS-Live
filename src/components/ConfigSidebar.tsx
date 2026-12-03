import { useMemo, useState } from 'react';
import {
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  RotateCw,
  Server,
  X,
} from 'lucide-react';
import {
  LIVE_MODEL_OPTIONS,
  TRANSLATE_MODEL_OPTIONS,
  TRANSLATION_LANGUAGES,
  VOICE_OPTIONS,
} from '../data/presets';
import {
  DEFAULT_LIVE_MODEL,
  DEFAULT_TRANSLATE_MODEL,
  type DiscoveredModel,
  type InteractionMode,
  type LiveSessionConfig,
  type LiveThinkingLevel,
  type LiveVoiceName,
  type TranslateSettings,
  type UpstreamEndpointConfig,
} from '../shared/liveTypes';

interface ConfigSidebarProps {
  mode: InteractionMode;
  upstreamConfig: UpstreamEndpointConfig;
  discoveredModels: DiscoveredModel[];
  isLoadingModels: boolean;
  modelFetchError: string | null;
  chatConfig: LiveSessionConfig;
  translateSettings: TranslateSettings;
  activeScenarioName: string;
  isConnected: boolean;
  hasPendingChanges: boolean;
  isSheet?: boolean;
  onChangeUpstreamConfig: (next: UpstreamEndpointConfig) => void;
  onFetchUpstreamModels: () => void;
  onChangeChatConfig: (next: LiveSessionConfig) => void;
  onChangeTranslateSettings: (next: TranslateSettings) => void;
  onApplyAndReconnect: () => void;
  onOpenScenarios: () => void;
  onCloseSheet?: () => void;
}

const THINKING_LEVELS: { value: LiveThinkingLevel; label: string }[] = [
  { value: 'LOW', label: '轻量' },
  { value: 'MEDIUM', label: '均衡' },
  { value: 'HIGH', label: '深度' },
];

export function ConfigSidebar({
  mode,
  upstreamConfig,
  discoveredModels,
  isLoadingModels,
  modelFetchError,
  chatConfig,
  translateSettings,
  activeScenarioName,
  isConnected,
  hasPendingChanges,
  isSheet = false,
  onChangeUpstreamConfig,
  onFetchUpstreamModels,
  onChangeChatConfig,
  onChangeTranslateSettings,
  onApplyAndReconnect,
  onOpenScenarios,
  onCloseSheet,
}: ConfigSidebarProps) {
  const [showApiKey, setShowApiKey] = useState(false);
  const [showAllDiscovered, setShowAllDiscovered] = useState(false);

  const isTranslateMode = mode !== 'ai-chat';
  const supportsThinking = chatConfig.model.includes('extended-thinking');

  const updateChat = <K extends keyof LiveSessionConfig>(
    key: K,
    value: LiveSessionConfig[K]
  ) => {
    onChangeChatConfig({ ...chatConfig, [key]: value });
  };

  const updateTranslate = <K extends keyof TranslateSettings>(
    key: K,
    value: TranslateSettings[K]
  ) => {
    onChangeTranslateSettings({ ...translateSettings, [key]: value });
  };

  const updateUpstream = <K extends keyof UpstreamEndpointConfig>(
    key: K,
    value: UpstreamEndpointConfig[K]
  ) => {
    onChangeUpstreamConfig({ ...upstreamConfig, [key]: value });
  };

  const setVoice = (voiceName: LiveVoiceName) => updateChat('voiceName', voiceName);

  // Filter discovered upstream models for current target type (chat vs translate)
  const upstreamChatCandidates = useMemo(() => {
    if (discoveredModels.length === 0) return [];
    if (showAllDiscovered) return discoveredModels;
    const matched = discoveredModels.filter(
      (m) => m.category === 'chat' || (m.supportsLive && m.category !== 'translate')
    );
    return matched.length > 0 ? matched : discoveredModels;
  }, [discoveredModels, showAllDiscovered]);

  const upstreamTranslateCandidates = useMemo(() => {
    if (discoveredModels.length === 0) return [];
    if (showAllDiscovered) return discoveredModels;
    const matched = discoveredModels.filter(
      (m) => m.category === 'translate' || m.supportsLive
    );
    return matched.length > 0 ? matched : discoveredModels;
  }, [discoveredModels, showAllDiscovered]);

  const liveDiscoveredCount = useMemo(
    () => discoveredModels.filter((m) => m.supportsLive).length,
    [discoveredModels]
  );

  return (
    <aside
      className={
        isSheet
          ? 'w-full flex flex-col max-h-[85dvh] bg-white rounded-t-3xl overflow-hidden'
          : 'hidden lg:flex w-[300px] shrink-0 bg-white border-r border-slate-200 flex-col'
      }
    >
      {isSheet && (
        <div className="pt-3 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1.5 rounded-full bg-slate-300" />
        </div>
      )}

      <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
        <h2 className="text-sm font-semibold text-slate-900">
          {isTranslateMode ? '端点与翻译设置' : '端点与对话设置'}
        </h2>
        <div className="flex items-center gap-2">
          {!isTranslateMode && (
            <button
              type="button"
              onClick={() => {
                onCloseSheet?.();
                onOpenScenarios();
              }}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              预设角色
            </button>
          )}
          {isSheet && onCloseSheet && (
            <button
              type="button"
              onClick={onCloseSheet}
              aria-label="关闭设置"
              className="min-h-[36px] min-w-[36px] rounded-lg inline-flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
        {/* Upstream Endpoint Configuration */}
        <section className="px-5 py-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
              <Server className="w-3.5 h-3.5 text-slate-500" />
              <span>上游服务端点</span>
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => updateUpstream('useCustom', false)}
              className={`min-h-[34px] px-2.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                !upstreamConfig.useCustom
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              内置默认
            </button>
            <button
              type="button"
              onClick={() => updateUpstream('useCustom', true)}
              className={`min-h-[34px] px-2.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                upstreamConfig.useCustom
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              自定义端点
            </button>
          </div>

          {upstreamConfig.useCustom && (
            <div className="space-y-2.5 pt-0.5">
              <div>
                <label
                  htmlFor="upstream-base-url"
                  className="block text-[11px] font-medium text-slate-600 mb-1"
                >
                  Base URL（HTTPS）
                </label>
                <input
                  id="upstream-base-url"
                  type="url"
                  value={upstreamConfig.baseUrl}
                  onChange={(e) => updateUpstream('baseUrl', e.target.value)}
                  placeholder="https://generativelanguage.googleapis.com"
                  spellCheck={false}
                  autoComplete="off"
                  className="w-full min-h-[38px] rounded-lg border border-slate-200 bg-[#F8F9FB] px-3 py-1.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                />
              </div>

              <div>
                <label
                  htmlFor="upstream-api-key"
                  className="block text-[11px] font-medium text-slate-600 mb-1"
                >
                  API Key（仅存当前会话内存）
                </label>
                <div className="relative">
                  <input
                    id="upstream-api-key"
                    type={showApiKey ? 'text' : 'password'}
                    value={upstreamConfig.apiKey}
                    onChange={(e) => updateUpstream('apiKey', e.target.value)}
                    placeholder="输入该上游端点的密钥…"
                    spellCheck={false}
                    autoComplete="off"
                    className="w-full min-h-[38px] rounded-lg border border-slate-200 bg-[#F8F9FB] pl-3 pr-9 py-1.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey((prev) => !prev)}
                    aria-label={showApiKey ? '隐藏密钥' : '显示密钥'}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-md inline-flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showApiKey ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={onFetchUpstreamModels}
            disabled={
              isLoadingModels ||
              (upstreamConfig.useCustom &&
                (!upstreamConfig.baseUrl.trim() || !upstreamConfig.apiKey.trim()))
            }
            className="w-full min-h-[38px] px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-45 disabled:pointer-events-none text-xs font-medium text-slate-800 inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
          >
            {isLoadingModels ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>正在拉取上游模型…</span>
              </>
            ) : (
              <>
                <RefreshCw className="w-3.5 h-3.5" />
                <span>获取该端点可用模型</span>
              </>
            )}
          </button>

          {modelFetchError && (
            <p className="text-[11px] text-red-600 leading-relaxed">
              {modelFetchError}
            </p>
          )}

          {discoveredModels.length > 0 && !modelFetchError && (
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>
                已加载 {discoveredModels.length} 个模型
                {liveDiscoveredCount > 0 ? ` · ${liveDiscoveredCount} 个实时` : ''}
              </span>
              <button
                type="button"
                onClick={() => setShowAllDiscovered((prev) => !prev)}
                className="text-blue-600 hover:text-blue-700 font-medium whitespace-nowrap cursor-pointer"
              >
                {showAllDiscovered ? '仅看实时模型' : '查看全部'}
              </button>
            </div>
          )}
        </section>

        {/* Model Selection (Adapts between Translation Model and Chat Model, supports both discovered & preset models) */}
        {isTranslateMode ? (
          <>
            <section className="px-5 py-4">
              <div className="flex items-center justify-between gap-2 mb-2">
                <label
                  htmlFor="translate-model-input"
                  className="text-xs font-medium text-slate-700"
                >
                  实时翻译模型
                </label>
                {translateSettings.model !== DEFAULT_TRANSLATE_MODEL && (
                  <button
                    type="button"
                    onClick={() => updateTranslate('model', DEFAULT_TRANSLATE_MODEL)}
                    className="text-[11px] font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap cursor-pointer"
                  >
                    恢复默认
                  </button>
                )}
              </div>

              <input
                id="translate-model-input"
                type="text"
                value={translateSettings.model}
                onChange={(e) => updateTranslate('model', e.target.value)}
                placeholder={DEFAULT_TRANSLATE_MODEL}
                spellCheck={false}
                className="w-full min-h-[40px] rounded-lg border border-slate-200 bg-[#F8F9FB] px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />

              {upstreamTranslateCandidates.length > 0 && (
                <div className="mt-3">
                  <p className="text-[11px] font-medium text-slate-500 mb-1.5">
                    上游端点可用翻译 / 实时模型
                  </p>
                  <div className="max-h-40 overflow-y-auto space-y-1 pr-0.5">
                    {upstreamTranslateCandidates.map((m) => {
                      const selected = translateSettings.model.trim() === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => updateTranslate('model', m.id)}
                          className={`w-full text-left min-h-[34px] px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
                            selected
                              ? 'bg-blue-50 text-blue-800'
                              : 'hover:bg-slate-50 text-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] font-medium truncate">
                              {m.id}
                            </span>
                            <span className="text-[10px] text-slate-400 shrink-0">
                              {selected
                                ? '已选'
                                : m.category === 'translate'
                                  ? '翻译'
                                  : m.supportsLive
                                    ? '实时'
                                    : ''}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="mt-3 space-y-1">
                <p className="text-[11px] font-medium text-slate-500 mb-1">
                  常用翻译模型快捷选项
                </p>
                {TRANSLATE_MODEL_OPTIONS.map((opt) => {
                  const selected = translateSettings.model.trim() === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateTranslate('model', opt.id)}
                      className={`w-full text-left min-h-[36px] px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
                        selected
                          ? 'bg-blue-50 text-blue-800'
                          : 'hover:bg-slate-50 text-slate-600'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-medium truncate">
                          {opt.label}
                        </span>
                        {selected && (
                          <span className="text-[11px] font-medium text-blue-600 shrink-0">
                            当前
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Language Pair Configuration */}
            <section className="px-5 py-4 space-y-3.5">
              <div>
                <label
                  htmlFor="sidebar-my-lang"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  我的语言（耳返 / A 方）
                </label>
                <select
                  id="sidebar-my-lang"
                  value={translateSettings.myLanguage}
                  onChange={(e) => updateTranslate('myLanguage', e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 bg-[#F8F9FB] px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none cursor-pointer"
                >
                  {TRANSLATION_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.name} ({l.nativeName})
                    </option>
                  ))}
                </select>
              </div>

              {mode !== 'earphone-translate' && (
                <div>
                  <label
                    htmlFor="sidebar-partner-lang"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    对方语言（B 方）
                  </label>
                  <select
                    id="sidebar-partner-lang"
                    value={translateSettings.partnerLanguage}
                    onChange={(e) =>
                      updateTranslate('partnerLanguage', e.target.value)
                    }
                    className="w-full min-h-[40px] rounded-lg border border-slate-200 bg-[#F8F9FB] px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none cursor-pointer"
                  >
                    {TRANSLATION_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.name} ({l.nativeName})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <label className="flex items-start gap-2.5 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={translateSettings.echoTargetLanguage}
                  onChange={(e) =>
                    updateTranslate('echoTargetLanguage', e.target.checked)
                  }
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
                <span className="text-xs text-slate-600 leading-relaxed">
                  听到目标语言时也同步复述播报（默认关闭，避免重复播报母语）
                </span>
              </label>
            </section>
          </>
        ) : (
          <>
            {/* Configurable Chat Model ID */}
            <section className="px-5 py-4">
              <div className="flex items-center justify-between gap-2 mb-2">
                <label
                  htmlFor="live-model-input"
                  className="text-xs font-medium text-slate-700"
                >
                  实时对话模型
                </label>
                {chatConfig.model !== DEFAULT_LIVE_MODEL && (
                  <button
                    type="button"
                    onClick={() => updateChat('model', DEFAULT_LIVE_MODEL)}
                    className="text-[11px] font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap cursor-pointer"
                  >
                    恢复默认
                  </button>
                )}
              </div>

              <input
                id="live-model-input"
                type="text"
                value={chatConfig.model}
                onChange={(e) => updateChat('model', e.target.value)}
                placeholder={DEFAULT_LIVE_MODEL}
                spellCheck={false}
                className="w-full min-h-[40px] rounded-lg border border-slate-200 bg-[#F8F9FB] px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/15 transition-colors"
              />

              {upstreamChatCandidates.length > 0 && (
                <div className="mt-3">
                  <p className="text-[11px] font-medium text-slate-500 mb-1.5">
                    上游端点可用对话模型
                  </p>
                  <div className="max-h-40 overflow-y-auto space-y-1 pr-0.5">
                    {upstreamChatCandidates.map((m) => {
                      const selected = chatConfig.model.trim() === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => updateChat('model', m.id)}
                          className={`w-full text-left min-h-[34px] px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
                            selected
                              ? 'bg-blue-50 text-blue-800'
                              : 'hover:bg-slate-50 text-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] font-medium truncate">
                              {m.id}
                            </span>
                            <span className="text-[10px] text-slate-400 shrink-0">
                              {selected
                                ? '已选'
                                : m.category === 'chat'
                                  ? '对话'
                                  : m.category === 'translate'
                                    ? '翻译'
                                    : ''}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="mt-3 space-y-1">
                <p className="text-[11px] font-medium text-slate-500 mb-1">
                  常用对话模型快捷选项
                </p>
                {LIVE_MODEL_OPTIONS.map((option) => {
                  const selected = chatConfig.model.trim() === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => updateChat('model', option.id)}
                      className={`w-full text-left min-h-[36px] px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
                        selected
                          ? 'bg-blue-50 text-blue-800'
                          : 'hover:bg-slate-50 text-slate-600'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-medium truncate">
                          {option.label}
                        </span>
                        {selected && (
                          <span className="text-[11px] font-medium text-blue-600 shrink-0">
                            当前
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {supportsThinking && (
                <div className="mt-3.5">
                  <label className="block text-xs font-medium text-slate-700 mb-2">
                    思考强度
                  </label>
                  <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                    {THINKING_LEVELS.map((item) => (
                      <button
                        key={item.value}
                        type="button"
                        onClick={() => updateChat('thinkingLevel', item.value)}
                        className={`min-h-[34px] px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                          chatConfig.thinkingLevel === item.value
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Voice Selection */}
            <section className="px-5 py-4">
              <label className="block text-xs font-medium text-slate-700 mb-2.5">
                语音音色
              </label>
              <div className="space-y-1">
                {VOICE_OPTIONS.map((voice) => {
                  const selected = chatConfig.voiceName === voice.name;
                  return (
                    <button
                      key={voice.name}
                      type="button"
                      onClick={() => setVoice(voice.name)}
                      className={`w-full text-left min-h-[44px] px-3 py-2 rounded-lg transition-colors cursor-pointer ${
                        selected
                          ? 'bg-blue-50 text-blue-950'
                          : 'hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-xs font-semibold ${
                            selected ? 'text-blue-700' : 'text-slate-900'
                          }`}
                        >
                          {voice.label}
                        </span>
                        {selected && (
                          <span className="text-[11px] font-medium text-blue-600 shrink-0">
                            已选
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500 leading-snug">
                        {voice.tone}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Persona / System Instruction */}
            <section className="px-5 py-4">
              <div className="flex items-center justify-between gap-2 mb-2">
                <label
                  htmlFor="system-instruction-input"
                  className="text-xs font-medium text-slate-700"
                >
                  角色指令
                </label>
                <span className="text-[11px] text-slate-400 truncate max-w-[130px]">
                  {activeScenarioName}
                </span>
              </div>
              <textarea
                id="system-instruction-input"
                value={chatConfig.systemInstruction}
                onChange={(e) => updateChat('systemInstruction', e.target.value)}
                rows={4}
                placeholder="定义 Gemini 的对话风格、语言习惯与角色背景…"
                className="w-full rounded-lg border border-slate-200 bg-[#F8F9FB] px-3 py-2.5 text-xs text-slate-800 leading-relaxed placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/15 resize-none transition-colors"
              />
            </section>
          </>
        )}
      </div>

      {isConnected && hasPendingChanges && (
        <div className="p-4 border-t border-slate-200 bg-slate-50 pb-safe shrink-0">
          <p className="text-xs text-slate-600 mb-2.5">
            端点或模型配置已更改，重新连接后立即生效。
          </p>
          <button
            type="button"
            onClick={() => {
              onCloseSheet?.();
              onApplyAndReconnect();
            }}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>应用并重连</span>
          </button>
        </div>
      )}
    </aside>
  );
}
