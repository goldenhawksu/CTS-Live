import {
  DEFAULT_LIVE_MODEL,
  DEFAULT_TRANSLATE_MODEL,
  type InteractionMode,
  type LiveVoiceName,
  type ScenarioPreset,
} from '../shared/liveTypes';

export interface ModelPresetOption {
  id: string;
  label: string;
  description: string;
}

export const LIVE_MODEL_OPTIONS: ModelPresetOption[] = [
  {
    id: DEFAULT_LIVE_MODEL,
    label: 'gemini-4-live（默认）',
    description: '默认实时语音与多模态对话模型',
  },
  {
    id: 'gemini-3.8-live',
    label: 'gemini-3.8-live',
    description: '低延迟原生语音与视频流对话模型',
  },
  {
    id: 'gemini-3.8-live-extended-thinking',
    label: 'gemini-3.8-live-extended-thinking',
    description: '支持深度思考的复杂推理实时对话模型',
  },
];

export const TRANSLATE_MODEL_OPTIONS: ModelPresetOption[] = [
  {
    id: DEFAULT_TRANSLATE_MODEL,
    label: 'gemini-4-live-translate（默认）',
    description: '默认低延迟实时语音同声传译模型',
  },
  {
    id: 'gemini-3.5-live-translate-preview',
    label: 'gemini-3.5-live-translate-preview',
    description: '支持 70+ 语言的实时语音翻译预览模型',
  },
];

export interface LanguageOption {
  code: string;
  name: string;
  nativeName: string;
}

export const TRANSLATION_LANGUAGES: LanguageOption[] = [
  { code: 'zh', name: '中文（普通话）', nativeName: '中文' },
  { code: 'en', name: '英语', nativeName: 'English' },
  { code: 'ja', name: '日语', nativeName: '日本語' },
  { code: 'ko', name: '韩语', nativeName: '한국어' },
  { code: 'es', name: '西班牙语', nativeName: 'Español' },
  { code: 'fr', name: '法语', nativeName: 'Français' },
  { code: 'de', name: '德语', nativeName: 'Deutsch' },
  { code: 'yue', name: '粤语', nativeName: '粵語' },
  { code: 'it', name: '意大利语', nativeName: 'Italiano' },
  { code: 'pt', name: '葡萄牙语', nativeName: 'Português' },
  { code: 'ru', name: '俄语', nativeName: 'Русский' },
  { code: 'ar', name: '阿拉伯语', nativeName: 'العربية' },
  { code: 'th', name: '泰语', nativeName: 'ไทย' },
  { code: 'vi', name: '越南语', nativeName: 'Tiếng Việt' },
];

export function getLanguageLabel(code: string): string {
  const found = TRANSLATION_LANGUAGES.find((l) => l.code === code);
  return found ? found.name : code;
}

export function getLanguageNative(code: string): string {
  const found = TRANSLATION_LANGUAGES.find((l) => l.code === code);
  return found ? found.nativeName : code;
}

export interface InteractionModeMeta {
  id: InteractionMode;
  shortLabel: string;
  title: string;
  subtitle: string;
  badgeText: string;
}

export const INTERACTION_MODES: InteractionModeMeta[] = [
  {
    id: 'ai-chat',
    shortLabel: '人机对话',
    title: 'AI 实时语音对话',
    subtitle: '与 Gemini 低延迟自然交谈，支持视觉识图与随时打断',
    badgeText: '人机互动',
  },
  {
    id: 'earphone-translate',
    shortLabel: '耳机听译',
    title: '耳机同声听译',
    subtitle: '佩戴耳机听会、看讲座或涉外出行，实时耳返母语与大字双语字幕',
    badgeText: '单向同传',
  },
  {
    id: 'duo-translate',
    shortLabel: '双人面对面',
    title: '双人面对面实时翻译',
    subtitle: '专为手机与 iPhone Duo 双屏优化，支持 180° 翻转与双通道零延迟切换',
    badgeText: 'iPhone Duo 双屏',
  },
  {
    id: 'human-relay',
    shortLabel: '人人协作',
    title: '人人双语会议传译',
    subtitle: '跨语种小组讨论与远程沟通，双语时间线实时记录并支持一键导出',
    badgeText: '人人对话',
  },
];

export interface VoiceOption {
  name: LiveVoiceName;
  label: string;
  tone: string;
}

export const VOICE_OPTIONS: VoiceOption[] = [
  { name: 'Zephyr', label: 'Zephyr · 清澈自然', tone: '语调明快清晰，适合日常与知识对话' },
  { name: 'Kore', label: 'Kore · 沉稳亲和', tone: '温和而富有条理，适合讲解与辅导' },
  { name: 'Puck', label: 'Puck · 灵动活泼', tone: '节奏轻快有感染力，适合创意与互动' },
  { name: 'Charon', label: 'Charon · 低沉笃定', tone: '稳重低音，适合分析与专业访谈' },
  { name: 'Fenrir', label: 'Fenrir · 锐利果断', tone: '表达直接有力，适合辩论与面试模拟' },
];

export const SCENARIO_PRESETS: ScenarioPreset[] = [
  {
    id: 'general-companion',
    name: '自由实时对话',
    category: '日常交流',
    summary: '低延迟自然语音互动，支持随时打断、视觉识别与多轮上下文延续。',
    voiceName: 'Zephyr',
    model: DEFAULT_LIVE_MODEL,
    thinkingLevel: 'MEDIUM',
    systemInstruction:
      '你是一位自然、机敏且真诚的实时语音对话伙伴。请使用流畅、口语化的中文回应（如用户使用英文则用英文），每次回答保持简洁清晰，像面对面交谈一样互动，避免冗长的列表朗读。',
    starters: [
      '你好，我想聊聊今天的工作安排',
      '帮我用通俗的比喻解释一下量子纠缠',
      '我正在开摄像头，帮我看看手边的物品',
    ],
  },
  {
    id: 'english-speaking-coach',
    name: '英语口语实时外教',
    category: '语言练习',
    summary: '沉浸式英文场景对话，实时温和纠正语法与地道表达，帮助克服开口障碍。',
    voiceName: 'Kore',
    model: DEFAULT_LIVE_MODEL,
    thinkingLevel: 'MEDIUM',
    systemInstruction:
      'You are an encouraging, natural English speaking coach for a Chinese learner. Converse primarily in natural everyday English at a comfortable pace. After responding naturally to what the user says, briefly offer one concise tip on phrasing or pronunciation when helpful, then ask an engaging follow-up question.',
    starters: [
      'Hi! Can we practice ordering coffee in London?',
      'Let us simulate a casual chat with an international colleague.',
      'Ask me three questions about my weekend in English.',
    ],
  },
  {
    id: 'tech-interview',
    name: '技术面试模拟官',
    category: '职业成长',
    summary: '启用深度思考实时语音模型，模拟真实前端、后端与系统设计深度追问。',
    voiceName: 'Fenrir',
    model: 'gemini-3.8-live-extended-thinking',
    thinkingLevel: 'HIGH',
    systemInstruction:
      '你是一位经验丰富的资深技术面试官。请用专业、温和但有深度的口吻进行模拟语音面试。每次只问一个核心问题，仔细聆听候选人回答后再进行有针对性的追问，并在候选人要求总结时给出结构化的语音反馈。',
    starters: [
      '开始一场高级前端工程师的架构面试吧',
      '我想练习一道高并发系统设计题',
      '请先让我做一分钟的自我介绍',
    ],
  },
  {
    id: 'visual-explainer',
    name: '实时视觉解说员',
    category: '多模态视觉',
    summary: '结合摄像头或屏幕共享画面，实时分析代码、设计稿、实物结构与操作步骤。',
    voiceName: 'Zephyr',
    model: DEFAULT_LIVE_MODEL,
    thinkingLevel: 'MEDIUM',
    systemInstruction:
      '你是一位观察力敏锐的实时视觉助手。用户可能会开启摄像头或共享屏幕向你展示界面、代码、文档或实物。请直接结合实时画面中的细节进行口语化讲解，指出关键问题并给出可落地的下一步建议。',
    starters: [
      '我准备共享屏幕，帮我看看这个界面布局哪里能优化',
      '帮我识别一下摄像头画面里是什么',
      '你能看到我现在展示的内容吗？请简要描述',
    ],
  },
  {
    id: 'deep-reasoning-coach',
    name: '逻辑与决策顾问',
    category: '深度思考',
    summary: '面向复杂商业取舍与学习难题，通过语音苏格拉底式对话梳理隐含假设。',
    voiceName: 'Charon',
    model: 'gemini-3.8-live-extended-thinking',
    thinkingLevel: 'MEDIUM',
    systemInstruction:
      '你是一位冷静、清晰的战略与决策顾问。面对用户的复杂难题，请先拆解核心约束条件，指出可能被忽视的隐含假设，并用简短清晰的分步观点与用户实时推演利弊。',
    starters: [
      '我在两个职业方向之间犹豫，帮我一起权衡',
      '帮我拆解一个小团队做独立产品的冷启动路径',
      '我想验证一个商业想法是否成立，请不断质疑我',
    ],
  },
  {
    id: 'creative-brainstorm',
    name: '灵感与故事共创',
    category: '创意构思',
    summary: '快速接梗、拓展叙事分支与视觉意象，适合播客选题、文案与世界观构想。',
    voiceName: 'Puck',
    model: DEFAULT_LIVE_MODEL,
    thinkingLevel: 'LOW',
    systemInstruction:
      '你是一位富有想象力的创意导演和内容共创伙伴。回应富有画面感、节奏轻快，善于在用户的点子上“是的，而且……”式地推进灵感，每次给出 1 到 2 个意想不到的延伸方向。',
    starters: [
      '我想构思一个发生在近未来海洋城市的短篇故事',
      '帮我给一期科技播客想几个让人想点开的标题',
      '我们玩一个一人一句的即时故事接龙吧',
    ],
  },
];
