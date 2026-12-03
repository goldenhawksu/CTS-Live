import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  InteractionStatus,
  LiveServerMessage,
  Modality,
  ThinkingLevel,
  type Session,
} from '@google/genai';
import {
  DEFAULT_LIVE_MODEL,
  DEFAULT_TRANSLATE_MODEL,
  type ClientToServerMessage,
  type LiveModelId,
  type LiveThinkingLevel,
  type LiveVoiceName,
  type ServerToClientMessage,
  type TranslationChannel,
  type UpstreamEndpointConfig,
} from './src/shared/liveTypes.ts';
import {
  fetchUpstreamModels,
  resolveUpstreamClient,
  sanitizeSecretFromText,
} from './src/server/upstream.ts';

import { createAccessAuth, sameOrigin, sessionCookie } from './src/server/auth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MODEL_NAME_PATTERN = /^[a-zA-Z0-9._/-]+$/;
const LANG_CODE_PATTERN = /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,4})?$/;
const ALLOWED_VOICES = new Set<LiveVoiceName>([
  'Zephyr',
  'Puck',
  'Charon',
  'Kore',
  'Fenrir',
]);

function mapThinkingLevel(level: LiveThinkingLevel): ThinkingLevel {
  switch (level) {
    case 'LOW':
      return ThinkingLevel.LOW;
    case 'HIGH':
      return ThinkingLevel.HIGH;
    case 'MEDIUM':
    default:
      return ThinkingLevel.MEDIUM;
  }
}

function sendJson(ws: WebSocket, payload: ServerToClientMessage) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function formatErrorMessage(err: unknown, model?: string): string {
  const raw = sanitizeSecretFromText(
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : '连接 Gemini Live 服务时发生未知错误'
  );

  if (
    raw.includes('API_KEY_INVALID') ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('403')
  ) {
    return '上游 API 密钥无效或无权限，请检查密钥配置。';
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return '当前 API 配额已达上限，请稍后重试或检查配额。';
  }
  if (
    raw.includes('NOT_FOUND') ||
    raw.includes('not found') ||
    raw.includes('is not supported for bidiGenerateContent') ||
    raw.includes('404')
  ) {
    const modelHint = model ? `（当前模型：${model}）` : '';
    return `所选模型暂不支持实时 Live 连接或名称不存在${modelHint}，请在设置中切换其他可用模型。`;
  }
  return raw;
}

function sanitizeModel(raw: string | undefined, fallback: string): LiveModelId {
  const trimmed = (raw || '').trim();
  return trimmed && MODEL_NAME_PATTERN.test(trimmed) ? trimmed : fallback;
}

function sanitizeLang(raw: string | undefined, fallback: string): string {
  const trimmed = (raw || '').trim();
  return trimmed && LANG_CODE_PATTERN.test(trimmed) ? trimmed : fallback;
}

async function startServer() {
  const app = express();
  const auth = createAccessAuth(process.env.ACCESS_PASSWORD || '', process.env.ACCESS_PASSWORD_VERSION);
  app.use(express.json({ limit: '16kb' }));
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!auth.configured) {
      res.status(503).json({ error: 'Access password is not configured' });
    } else if (!sameOrigin(req)) {
      res.status(403).json({ error: 'Cross-origin request rejected' });
    } else {
      next();
    }
  });
  app.post('/api/auth/login', (req, res) => {
    if (!auth.checkPassword(req.body?.password)) {
      res.status(401).json({ error: '访问密码不正确' });
      return;
    }
    res.setHeader('Set-Cookie', sessionCookie(req, auth.issue()));
    res.json({ authenticated: true });
  });
  app.use('/api', (req, res, next) => {
    if (!auth.valid(auth.token(req))) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    next();
  });
  app.get('/api/auth/session', (_req, res) => res.json({ authenticated: true }));
  app.post('/api/auth/logout', (req, res) => {
    res.setHeader('Set-Cookie', sessionCookie(req, ''));
    res.json({ authenticated: false });
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      hasApiKey: Boolean(process.env.GEMINI_API_KEY),
      defaultChatModel: DEFAULT_LIVE_MODEL,
      defaultTranslateModel: DEFAULT_TRANSLATE_MODEL,
    });
  });

  app.post('/api/upstream/models', async (req, res) => {
    try {
      const body = (req.body ?? {}) as Partial<UpstreamEndpointConfig>;
      const upstream: UpstreamEndpointConfig | undefined = body.useCustom
        ? {
            useCustom: true,
            baseUrl: typeof body.baseUrl === 'string' ? body.baseUrl : '',
            apiKey: typeof body.apiKey === 'string' ? body.apiKey : '',
          }
        : undefined;
      const result = await fetchUpstreamModels(upstream);
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: formatErrorMessage(err),
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    const status = !auth.configured ? 503 : !sameOrigin(req) ? 403 :
      !auth.valid(auth.token(req)) ? 401 : req.url?.split('?')[0] !== '/ws/live' ? 404 : 0;
    if (status) {
      socket.write(`HTTP/1.1 ${status} Rejected\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  wss.on('connection', (clientWs: WebSocket) => {
    let sessionType: 'chat' | 'translate' = 'chat';
    let primarySessionPromise: Promise<Session> | null = null;
    let primarySession: Session | null = null;
    let secondarySessionPromise: Promise<Session> | null = null;
    let secondarySession: Session | null = null;
    let activeChannel: TranslationChannel = 'A';
    let isClosed = false;
    let stopRequested = false;

    const cleanupSessions = () => {
      for (const s of [primarySession, secondarySession]) {
        if (s) {
          try {
            s.close();
          } catch {
            // Ignore teardown errors
          }
        }
      }
      primarySession = null;
      secondarySession = null;
      primarySessionPromise = null;
      secondarySessionPromise = null;
    };

    const connectLiveSession = (
      ai: GoogleGenAI,
      model: string,
      liveConfig: Record<string, unknown>,
      channel?: TranslationChannel
    ): Promise<Session> => {
      return ai.live.connect({
        model,
        config: liveConfig,
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            if (isClosed) return;
            const serverContent = message.serverContent;
            if (!serverContent) return;

            if (serverContent.interrupted) {
              sendJson(clientWs, { type: 'interrupted', channel });
            }

            if (serverContent.inputTranscription?.text) {
              sendJson(clientWs, {
                type: 'inputTranscript',
                text: serverContent.inputTranscription.text,
                channel,
              });
            }

            if (serverContent.outputTranscription?.text) {
              sendJson(clientWs, {
                type: 'outputTranscript',
                text: serverContent.outputTranscription.text,
                channel,
              });
            }

            const parts = serverContent.modelTurn?.parts ?? [];
            for (const part of parts) {
              if (part.inlineData?.data) {
                sendJson(clientWs, {
                  type: 'audio',
                  data: part.inlineData.data,
                  channel,
                });
              }
            }

            if (serverContent.interactionStatus) {
              const status =
                serverContent.interactionStatus === InteractionStatus.IN_PROGRESS
                  ? 'IN_PROGRESS'
                  : 'IDLE';
              sendJson(clientWs, { type: 'interactionStatus', status });
            }

            if (serverContent.turnComplete) {
              sendJson(clientWs, { type: 'turnComplete', channel });
            }
          },
          onerror: (event) => {
            if (isClosed || stopRequested) return;
            const errMsg =
              event && typeof event === 'object' && 'message' in event
                ? String((event as { message?: unknown }).message)
                : 'Gemini Live 实时连接中断';
            sendJson(clientWs, {
              type: 'error',
              message: formatErrorMessage(errMsg, model),
            });
          },
          onclose: (event) => {
            if (isClosed || stopRequested) return;
            const code = event?.code;
            const reason = event?.reason || '';
            if (channel === 'B') {
              secondarySession = null;
              secondarySessionPromise = null;
            } else {
              primarySession = null;
              primarySessionPromise = null;
            }
            // Surface non-normal close reasons as clear errors rather than silent disconnects
            if (code && code !== 1000 && reason) {
              sendJson(clientWs, {
                type: 'error',
                message: formatErrorMessage(reason, model),
              });
            } else {
              sendJson(clientWs, {
                type: 'closed',
                reason,
              });
            }
          },
        },
      });
    };

    clientWs.on('message', async (rawData) => {
      let msg: ClientToServerMessage;
      try {
        msg = JSON.parse(rawData.toString()) as ClientToServerMessage;
      } catch {
        sendJson(clientWs, { type: 'error', message: '无效的消息格式。' });
        return;
      }

      if (msg.type === 'start') {
        stopRequested = false;
        cleanupSessions();

        const startConfig = msg.config;
        let ai: GoogleGenAI;
        try {
          const resolved = await resolveUpstreamClient(startConfig.upstream);
          ai = resolved.ai;
        } catch (err) {
          sendJson(clientWs, {
            type: 'error',
            message: formatErrorMessage(err),
          });
          return;
        }

        // Branch 1: Real-time Speech-to-Speech Translation Pipeline
        if (startConfig.sessionType === 'translate') {
          sessionType = 'translate';
          activeChannel = 'A';
          const model = sanitizeModel(startConfig.model, DEFAULT_TRANSLATE_MODEL);
          const echoTargetLanguage = Boolean(startConfig.echoTargetLanguage);

          try {
            if (startConfig.dualChannels) {
              const targetForA = sanitizeLang(
                startConfig.dualChannels.targetForA,
                'en'
              );
              const targetForB = sanitizeLang(
                startConfig.dualChannels.targetForB,
                'zh'
              );

              const configA: Record<string, unknown> = {
                responseModalities: [Modality.AUDIO],
                inputAudioTranscription: {},
                outputAudioTranscription: {},
                translationConfig: {
                  targetLanguageCode: targetForA,
                  echoTargetLanguage,
                },
              };
              const configB: Record<string, unknown> = {
                responseModalities: [Modality.AUDIO],
                inputAudioTranscription: {},
                outputAudioTranscription: {},
                translationConfig: {
                  targetLanguageCode: targetForB,
                  echoTargetLanguage,
                },
              };

              primarySessionPromise = connectLiveSession(ai, model, configA, 'A');
              secondarySessionPromise = connectLiveSession(ai, model, configB, 'B');

              const [sA, sB] = await Promise.all([
                primarySessionPromise,
                secondarySessionPromise,
              ]);

              if (isClosed || stopRequested) {
                sA.close();
                sB.close();
                return;
              }
              primarySession = sA;
              secondarySession = sB;
              sendJson(clientWs, {
                type: 'ready',
                model,
                sessionType: 'translate',
                dualMode: true,
              });
            } else {
              const targetLanguageCode = sanitizeLang(
                startConfig.targetLanguageCode,
                'zh'
              );
              const liveConfig: Record<string, unknown> = {
                responseModalities: [Modality.AUDIO],
                inputAudioTranscription: {},
                outputAudioTranscription: {},
                translationConfig: {
                  targetLanguageCode,
                  echoTargetLanguage,
                },
              };

              primarySessionPromise = connectLiveSession(ai, model, liveConfig, 'A');
              const session = await primarySessionPromise;
              if (isClosed || stopRequested) {
                session.close();
                return;
              }
              primarySession = session;
              sendJson(clientWs, {
                type: 'ready',
                model,
                sessionType: 'translate',
                dualMode: false,
              });
            }
          } catch (err) {
            cleanupSessions();
            sendJson(clientWs, {
              type: 'error',
              message: formatErrorMessage(err, model),
            });
          }
          return;
        }

        // Branch 2: Standard / Extended-Thinking Conversational Live Pipeline
        sessionType = 'chat';
        const model = sanitizeModel(startConfig.model, DEFAULT_LIVE_MODEL);
        const voiceName: LiveVoiceName = ALLOWED_VOICES.has(startConfig.voiceName)
          ? startConfig.voiceName
          : 'Zephyr';
        const systemInstruction =
          (startConfig.systemInstruction || '').trim() ||
          '你是一位自然、真诚、反应敏捷的中文实时语音对话伙伴。请用口语化、简洁、富有同理心的方式回应，避免冗长的书面列举。';

        const liveConfig: Record<string, unknown> = {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction,
        };

        if (model.includes('extended-thinking')) {
          liveConfig.thinkingConfig = {
            thinkingLevel: mapThinkingLevel(startConfig.thinkingLevel),
          };
        }

        try {
          primarySessionPromise = connectLiveSession(ai, model, liveConfig);
          const session = await primarySessionPromise;
          if (isClosed || stopRequested) {
            session.close();
            return;
          }
          primarySession = session;
          sendJson(clientWs, {
            type: 'ready',
            model,
            sessionType: 'chat',
            voiceName,
          });
        } catch (err) {
          cleanupSessions();
          sendJson(clientWs, {
            type: 'error',
            message: formatErrorMessage(err, model),
          });
        }
        return;
      }

      if (msg.type === 'setChannel') {
        activeChannel = msg.channel === 'B' ? 'B' : 'A';
        return;
      }

      if (msg.type === 'stop') {
        stopRequested = true;
        cleanupSessions();
        sendJson(clientWs, { type: 'closed', reason: 'user_stopped' });
        return;
      }

      const targetChannel: TranslationChannel =
        msg.type === 'audio' && msg.channel ? msg.channel : activeChannel;
      const targetPromise =
        sessionType === 'translate' &&
        targetChannel === 'B' &&
        secondarySessionPromise
          ? secondarySessionPromise
          : primarySessionPromise;

      if (!targetPromise) {
        return;
      }

      try {
        const session = await targetPromise;
        if (!session || isClosed || stopRequested) return;

        if (msg.type === 'audio' && typeof msg.data === 'string' && msg.data.length > 0) {
          session.sendRealtimeInput({
            audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (
          sessionType === 'chat' &&
          msg.type === 'video' &&
          typeof msg.data === 'string' &&
          msg.data.length > 0
        ) {
          session.sendRealtimeInput({
            video: { data: msg.data, mimeType: 'image/jpeg' },
          });
        } else if (
          sessionType === 'chat' &&
          msg.type === 'text' &&
          typeof msg.text === 'string' &&
          msg.text.trim()
        ) {
          session.sendRealtimeInput({
            text: msg.text.trim(),
          });
        }
      } catch (err) {
        sendJson(clientWs, {
          type: 'error',
          message: formatErrorMessage(err),
        });
      }
    });

    clientWs.on('close', () => {
      isClosed = true;
      cleanupSessions();
    });

    clientWs.on('error', () => {
      isClosed = true;
      cleanupSessions();
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
