export const DEFAULT_LIVE_MODEL = 'gemini-4-live';
export const DEFAULT_TRANSLATE_MODEL = 'gemini-4-live-translate';

export type LiveModelId = string;

export type LiveVoiceName = 'Zephyr' | 'Puck' | 'Charon' | 'Kore' | 'Fenrir';

export type LiveThinkingLevel = 'LOW' | 'MEDIUM' | 'HIGH';

export type InteractionMode =
  | 'ai-chat'
  | 'earphone-translate'
  | 'duo-translate'
  | 'human-relay';

export type TranslationChannel = 'A' | 'B';

export interface UpstreamEndpointConfig {
  useCustom: boolean;
  baseUrl: string;
  apiKey: string;
}

export interface DiscoveredModel {
  id: string;
  displayName: string;
  description?: string;
  category: 'chat' | 'translate' | 'other';
  supportsLive: boolean;
}

export interface LiveChatSessionConfig {
  sessionType: 'chat';
  model: LiveModelId;
  voiceName: LiveVoiceName;
  systemInstruction: string;
  thinkingLevel: LiveThinkingLevel;
  upstream?: UpstreamEndpointConfig;
}

export interface LiveTranslateSessionConfig {
  sessionType: 'translate';
  model: LiveModelId;
  /** Target language code for single-channel (Earphone Interpreter) mode */
  targetLanguageCode: string;
  /** Whether to repeat speech already in target language */
  echoTargetLanguage?: boolean;
  /**
   * Optional dual-channel configuration for Face-to-Face / Human-to-Human modes:
   * Channel A translates Speaker A's speech into targetForA (Person B's language).
   * Channel B translates Speaker B's speech into targetForB (Person A's language).
   */
  dualChannels?: {
    targetForA: string;
    targetForB: string;
  };
  upstream?: UpstreamEndpointConfig;
}

export type LiveSessionStartConfig =
  | LiveChatSessionConfig
  | LiveTranslateSessionConfig;

export interface LiveSessionConfig {
  model: LiveModelId;
  voiceName: LiveVoiceName;
  systemInstruction: string;
  thinkingLevel: LiveThinkingLevel;
}

export interface TranslateSettings {
  model: LiveModelId;
  myLanguage: string;
  partnerLanguage: string;
  echoTargetLanguage: boolean;
}

export type ClientToServerMessage =
  | { type: 'start'; config: LiveSessionStartConfig }
  | { type: 'audio'; data: string; channel?: TranslationChannel }
  | { type: 'video'; data: string }
  | { type: 'text'; text: string }
  | { type: 'setChannel'; channel: TranslationChannel }
  | { type: 'stop' };

export type ServerToClientMessage =
  | {
      type: 'ready';
      model: LiveModelId;
      sessionType: 'chat' | 'translate';
      voiceName?: LiveVoiceName;
      dualMode?: boolean;
    }
  | { type: 'audio'; data: string; channel?: TranslationChannel }
  | { type: 'inputTranscript'; text: string; channel?: TranslationChannel }
  | { type: 'outputTranscript'; text: string; channel?: TranslationChannel }
  | { type: 'interrupted'; channel?: TranslationChannel }
  | { type: 'turnComplete'; channel?: TranslationChannel }
  | { type: 'interactionStatus'; status: 'IN_PROGRESS' | 'IDLE' }
  | { type: 'error'; message: string }
  | { type: 'closed'; reason?: string };

export interface TranscriptMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  /** For translation turns, optional paired translated output */
  translatedText?: string;
  channel?: TranslationChannel;
  sourceLang?: string;
  targetLang?: string;
  timestamp: number;
  source: 'voice' | 'text';
  isStreaming?: boolean;
}

export interface SessionRecord {
  id: string;
  title: string;
  scenarioName: string;
  mode: InteractionMode;
  model: LiveModelId;
  voiceName?: LiveVoiceName;
  startedAt: number;
  durationSeconds: number;
  messages: TranscriptMessage[];
}

export interface ScenarioPreset {
  id: string;
  name: string;
  category: string;
  summary: string;
  voiceName: LiveVoiceName;
  model: LiveModelId;
  thinkingLevel: LiveThinkingLevel;
  systemInstruction: string;
  starters: string[];
}
