import { useCallback, useEffect, useRef, useState } from 'react';
import {
  base64Pcm16ToFloat32,
  downsampleFloat32,
  float32ToPcm16Base64,
} from '../lib/pcmAudio';
import type {
  ClientToServerMessage,
  LiveSessionStartConfig,
  ServerToClientMessage,
  TranscriptMessage,
  TranslationChannel,
} from '../shared/liveTypes';

export type ConnectionState = 'idle' | 'connecting' | 'connected' | 'error';
export type AssistantState = 'idle' | 'listening' | 'thinking' | 'speaking';
export type VideoMode = 'none' | 'camera' | 'screen';

export interface LiveAudioTelemetry {
  inputLevel: number;
  outputLevel: number;
  inputBins: Uint8Array;
  outputBins: Uint8Array;
}

interface UseGeminiLiveOptions {
  onSessionFinished?: (payload: {
    startedAt: number;
    durationSeconds: number;
    messages: TranscriptMessage[];
  }) => void;
}

const INPUT_TARGET_SAMPLE_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;
const VIDEO_FRAME_INTERVAL_MS = 1000;

function createId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function useGeminiLive(options: UseGeminiLiveOptions = {}) {
  const [connectionState, setConnectionState] = useState<ConnectionState>('idle');
  const [assistantState, setAssistantState] = useState<AssistantState>('idle');
  const [activeSessionType, setActiveSessionType] = useState<'chat' | 'translate'>(
    'chat'
  );
  const [activeChannel, setActiveChannelState] = useState<TranslationChannel>('A');
  const [isMuted, setIsMuted] = useState(false);
  const [isOutputMuted, setIsOutputMuted] = useState(false);
  const [micAvailable, setMicAvailable] = useState(true);
  const [micNotice, setMicNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [videoMode, setVideoMode] = useState<VideoMode>('none');
  const [videoStream, setVideoStream] = useState<MediaStream | null>(null);
  const [transcript, setTranscript] = useState<TranscriptMessage[]>([]);
  const [durationSeconds, setDurationSeconds] = useState(0);

  // Refs accessed inside async / audio / interval callbacks
  const wsRef = useRef<WebSocket | null>(null);
  const sessionReadyRef = useRef(false);
  const sessionTypeRef = useRef<'chat' | 'translate'>('chat');
  const activeChannelRef = useRef<TranslationChannel>('A');
  const isMutedRef = useRef(false);
  const isOutputMutedRef = useRef(false);
  const videoModeRef = useRef<VideoMode>('none');
  const videoStreamRef = useRef<MediaStream | null>(null);
  const videoIntervalRef = useRef<number | null>(null);
  const hiddenVideoRef = useRef<HTMLVideoElement | null>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const inputAnalyserRef = useRef<AnalyserNode | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);

  const nextStartTimeRef = useRef(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const thinkingActiveRef = useRef(false);

  const sessionStartRef = useRef<number | null>(null);
  const timerIntervalRef = useRef<number | null>(null);
  const transcriptRef = useRef<TranscriptMessage[]>([]);
  const onSessionFinishedRef = useRef(options.onSessionFinished);

  const inputBinsRef = useRef<Uint8Array<ArrayBuffer>>(new Uint8Array(64));
  const outputBinsRef = useRef<Uint8Array<ArrayBuffer>>(new Uint8Array(64));

  useEffect(() => {
    onSessionFinishedRef.current = options.onSessionFinished;
  }, [options.onSessionFinished]);

  useEffect(() => {
    transcriptRef.current = transcript;
  }, [transcript]);

  const sendWsMessage = useCallback((msg: ClientToServerMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  const stopAllPlayback = useCallback(() => {
    for (const source of activeSourcesRef.current) {
      try {
        source.onended = null;
        source.stop();
        source.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
  }, []);

  const scheduleOutputAudio = useCallback((base64Pcm: string) => {
    if (isOutputMutedRef.current) return;
    const ctx = outputAudioCtxRef.current;
    const analyser = outputAnalyserRef.current;
    if (!ctx || !analyser) return;

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const float32 = base64Pcm16ToFloat32(base64Pcm);
    if (float32.length === 0) return;

    const audioBuffer = ctx.createBuffer(1, float32.length, OUTPUT_SAMPLE_RATE);
    audioBuffer.copyToChannel(new Float32Array(float32), 0);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(analyser);

    const now = ctx.currentTime;
    const startTime = Math.max(now + 0.02, nextStartTimeRef.current);
    source.start(startTime);
    nextStartTimeRef.current = startTime + audioBuffer.duration;

    activeSourcesRef.current.add(source);
    setAssistantState('speaking');

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0 && sessionReadyRef.current) {
        setAssistantState(thinkingActiveRef.current ? 'thinking' : 'listening');
      }
    };
  }, []);

  const appendChatTranscript = useCallback(
    (role: 'user' | 'assistant', chunk: string) => {
      if (!chunk) return;
      setTranscript((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.role === role && last.isStreaming) {
          const updated = [...prev];
          updated[updated.length - 1] = {
            ...last,
            text: last.text + chunk,
          };
          return updated;
        }
        const finalized = prev.map((m) =>
          m.isStreaming ? { ...m, isStreaming: false } : m
        );
        return [
          ...finalized,
          {
            id: createId(role),
            role,
            text: chunk,
            timestamp: Date.now(),
            source: 'voice',
            isStreaming: true,
          },
        ];
      });
    },
    []
  );

  const appendTranslationTranscript = useCallback(
    (
      kind: 'input' | 'output',
      chunk: string,
      channel: TranslationChannel = 'A'
    ) => {
      if (!chunk) return;
      setTranscript((prev) => {
        const last = prev[prev.length - 1];
        // Pair input + output chunks into the same streaming bilingual turn for this channel
        if (
          last &&
          last.isStreaming &&
          (last.channel ?? 'A') === channel
        ) {
          const updated = [...prev];
          updated[updated.length - 1] = {
            ...last,
            text: kind === 'input' ? last.text + chunk : last.text,
            translatedText:
              kind === 'output'
                ? (last.translatedText ?? '') + chunk
                : last.translatedText,
          };
          return updated;
        }

        const finalized = prev.map((m) =>
          m.isStreaming ? { ...m, isStreaming: false } : m
        );
        return [
          ...finalized,
          {
            id: createId(`tr-${channel}`),
            role: channel === 'A' ? 'user' : 'assistant',
            channel,
            text: kind === 'input' ? chunk : '',
            translatedText: kind === 'output' ? chunk : '',
            timestamp: Date.now(),
            source: 'voice',
            isStreaming: true,
          },
        ];
      });
    },
    []
  );

  const finalizeStreamingTranscript = useCallback((channel?: TranslationChannel) => {
    setTranscript((prev) => {
      let changed = false;
      const next = prev.map((item) => {
        if (
          item.isStreaming &&
          (!channel || (item.channel ?? 'A') === channel)
        ) {
          changed = true;
          return { ...item, isStreaming: false };
        }
        return item;
      });
      return changed ? next : prev;
    });
  }, []);

  const stopVideo = useCallback(() => {
    if (videoIntervalRef.current !== null) {
      window.clearInterval(videoIntervalRef.current);
      videoIntervalRef.current = null;
    }
    if (videoStreamRef.current) {
      for (const track of videoStreamRef.current.getTracks()) {
        track.onended = null;
        track.stop();
      }
      videoStreamRef.current = null;
    }
    if (hiddenVideoRef.current) {
      hiddenVideoRef.current.srcObject = null;
    }
    videoModeRef.current = 'none';
    setVideoMode('none');
    setVideoStream(null);
  }, []);

  const startVideoFrameLoop = useCallback(
    (stream: MediaStream) => {
      if (!hiddenVideoRef.current) {
        const video = document.createElement('video');
        video.muted = true;
        video.playsInline = true;
        hiddenVideoRef.current = video;
      }
      if (!captureCanvasRef.current) {
        captureCanvasRef.current = document.createElement('canvas');
      }

      const videoEl = hiddenVideoRef.current;
      videoEl.srcObject = stream;
      videoEl.play().catch(() => {});

      if (videoIntervalRef.current !== null) {
        window.clearInterval(videoIntervalRef.current);
      }

      videoIntervalRef.current = window.setInterval(() => {
        if (
          !sessionReadyRef.current ||
          sessionTypeRef.current !== 'chat' ||
          videoModeRef.current === 'none'
        ) {
          return;
        }
        const vid = hiddenVideoRef.current;
        const canvas = captureCanvasRef.current;
        if (!vid || !canvas || vid.readyState < 2 || vid.videoWidth === 0) return;

        const maxWidth = 640;
        const scale = Math.min(1, maxWidth / vid.videoWidth);
        const width = Math.max(1, Math.round(vid.videoWidth * scale));
        const height = Math.max(1, Math.round(vid.videoHeight * scale));

        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.drawImage(vid, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        const base64 = dataUrl.split(',')[1];
        if (base64) {
          sendWsMessage({ type: 'video', data: base64 });
        }
      }, VIDEO_FRAME_INTERVAL_MS);
    },
    [sendWsMessage]
  );

  const toggleVideoMode = useCallback(
    async (target: 'camera' | 'screen') => {
      if (videoModeRef.current === target) {
        stopVideo();
        return;
      }

      stopVideo();
      setErrorMessage(null);

      try {
        const stream =
          target === 'camera'
            ? await navigator.mediaDevices.getUserMedia({
                video: {
                  width: { ideal: 640 },
                  height: { ideal: 480 },
                  facingMode: 'user',
                },
                audio: false,
              })
            : await navigator.mediaDevices.getDisplayMedia({
                video: {
                  width: { ideal: 1280 },
                  height: { ideal: 720 },
                  frameRate: { ideal: 5, max: 10 },
                },
                audio: false,
              });

        const [videoTrack] = stream.getVideoTracks();
        if (videoTrack) {
          videoTrack.onended = () => {
            stopVideo();
          };
        }

        videoStreamRef.current = stream;
        videoModeRef.current = target;
        setVideoMode(target);
        setVideoStream(stream);
        startVideoFrameLoop(stream);
      } catch (err) {
        const name = err instanceof DOMException ? err.name : '';
        if (name !== 'AbortError' && name !== 'NotAllowedError') {
          setErrorMessage(
            target === 'camera'
              ? '无法开启摄像头，请检查浏览器设备权限。'
              : '当前设备或浏览器不支持屏幕共享。'
          );
        }
      }
    },
    [startVideoFrameLoop, stopVideo]
  );

  const cleanupMediaAndSocket = useCallback(
    (saveHistory: boolean) => {
      sessionReadyRef.current = false;
      thinkingActiveRef.current = false;

      if (timerIntervalRef.current !== null) {
        window.clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }

      const startedAt = sessionStartRef.current;
      sessionStartRef.current = null;
      if (saveHistory && startedAt && transcriptRef.current.length > 0) {
        const elapsed = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        const finalMessages = transcriptRef.current.map((m) => ({
          ...m,
          isStreaming: false,
        }));
        onSessionFinishedRef.current?.({
          startedAt,
          durationSeconds: elapsed,
          messages: finalMessages,
        });
      }

      stopAllPlayback();
      stopVideo();

      if (micProcessorRef.current) {
        micProcessorRef.current.onaudioprocess = null;
        try {
          micProcessorRef.current.disconnect();
        } catch {
          // Ignore disconnect errors
        }
        micProcessorRef.current = null;
      }

      if (micStreamRef.current) {
        for (const track of micStreamRef.current.getTracks()) {
          track.stop();
        }
        micStreamRef.current = null;
      }

      if (inputAudioCtxRef.current) {
        inputAudioCtxRef.current.close().catch(() => {});
        inputAudioCtxRef.current = null;
      }
      inputAnalyserRef.current = null;

      if (outputAudioCtxRef.current) {
        outputAudioCtxRef.current.close().catch(() => {});
        outputAudioCtxRef.current = null;
      }
      outputAnalyserRef.current = null;

      if (wsRef.current) {
        const ws = wsRef.current;
        wsRef.current = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        if (ws.readyState === WebSocket.OPEN) {
          try {
            ws.send(JSON.stringify({ type: 'stop' } satisfies ClientToServerMessage));
          } catch {
            // Ignore send error
          }
        }
        ws.close();
      }

      finalizeStreamingTranscript();
      setAssistantState('idle');
    },
    [finalizeStreamingTranscript, stopAllPlayback, stopVideo]
  );

  const disconnect = useCallback(() => {
    cleanupMediaAndSocket(true);
    setConnectionState('idle');
    setDurationSeconds(0);
  }, [cleanupMediaAndSocket]);

  const setActiveChannel = useCallback(
    (channel: TranslationChannel) => {
      activeChannelRef.current = channel;
      setActiveChannelState(channel);
      if (isMutedRef.current) {
        isMutedRef.current = false;
        setIsMuted(false);
      }
      stopAllPlayback();
      finalizeStreamingTranscript();
      sendWsMessage({ type: 'setChannel', channel });
    },
    [finalizeStreamingTranscript, sendWsMessage, stopAllPlayback]
  );

  const connect = useCallback(
    async (
      config: LiveSessionStartConfig,
      initialChannel: TranslationChannel = 'A'
    ) => {
      cleanupMediaAndSocket(false);
      setErrorMessage(null);
      setMicNotice(null);
      setConnectionState('connecting');
      setDurationSeconds(0);

      sessionTypeRef.current = config.sessionType;
      setActiveSessionType(config.sessionType);
      activeChannelRef.current = initialChannel;
      setActiveChannelState(initialChannel);
      isMutedRef.current = false;
      setIsMuted(false);

      // 1. Synchronously create & unlock AudioContexts inside user gesture (critical for iOS Safari / iPhone Duo)
      let outputCtx: AudioContext;
      let inputCtx: AudioContext;
      try {
        const AudioCtxCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        outputCtx = new AudioCtxCtor({ sampleRate: OUTPUT_SAMPLE_RATE });
        outputCtx.resume().catch(() => {});
        const outputAnalyser = outputCtx.createAnalyser();
        outputAnalyser.fftSize = 128;
        outputAnalyser.smoothingTimeConstant = 0.78;
        outputAnalyser.connect(outputCtx.destination);
        outputAudioCtxRef.current = outputCtx;
        outputAnalyserRef.current = outputAnalyser;

        inputCtx = new AudioCtxCtor({ sampleRate: INPUT_TARGET_SAMPLE_RATE });
        inputCtx.resume().catch(() => {});
        inputAudioCtxRef.current = inputCtx;
      } catch {
        setErrorMessage('浏览器音频引擎初始化失败，请确认设备音频可用。');
        setConnectionState('error');
        return;
      }

      // 2. Request microphone access (non-fatal in chat mode, required for translate mode)
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        micStreamRef.current = stream;
        setMicAvailable(true);

        if (inputCtx.state === 'suspended') {
          await inputCtx.resume().catch(() => {});
        }

        const source = inputCtx.createMediaStreamSource(stream);
        const inputAnalyser = inputCtx.createAnalyser();
        inputAnalyser.fftSize = 128;
        inputAnalyser.smoothingTimeConstant = 0.72;
        inputAnalyserRef.current = inputAnalyser;

        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        micProcessorRef.current = processor;

        const silentGain = inputCtx.createGain();
        silentGain.gain.value = 0;

        source.connect(inputAnalyser);
        inputAnalyser.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(inputCtx.destination);

        processor.onaudioprocess = (event) => {
          if (!sessionReadyRef.current || isMutedRef.current) return;
          const ws = wsRef.current;
          if (!ws || ws.readyState !== WebSocket.OPEN) return;

          const inputChannel = event.inputBuffer.getChannelData(0);
          const actualRate = inputCtx.sampleRate;
          const pcm16k =
            actualRate === INPUT_TARGET_SAMPLE_RATE
              ? inputChannel
              : downsampleFloat32(
                  inputChannel,
                  actualRate,
                  INPUT_TARGET_SAMPLE_RATE
                );

          const base64 = float32ToPcm16Base64(pcm16k);
          ws.send(
            JSON.stringify({
              type: 'audio',
              data: base64,
              channel:
                sessionTypeRef.current === 'translate'
                  ? activeChannelRef.current
                  : undefined,
            } satisfies ClientToServerMessage)
          );
        };
      } catch {
        setMicAvailable(false);
        if (config.sessionType === 'translate') {
          setErrorMessage('实时翻译需要麦克风权限，请在浏览器设置中允许访问麦克风。');
          cleanupMediaAndSocket(false);
          setConnectionState('error');
          return;
        }
        setMicNotice('未获取到麦克风权限，您仍可通过下方文字框与 Gemini 实时语音互动。');
      }

      // 3. Open WebSocket to server-side Gemini Live bridge
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws/live`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        sendWsMessage({ type: 'start', config });
      };

      ws.onmessage = (event) => {
        let msg: ServerToClientMessage;
        try {
          msg = JSON.parse(String(event.data)) as ServerToClientMessage;
        } catch {
          return;
        }

        switch (msg.type) {
          case 'ready': {
            sessionReadyRef.current = true;
            sessionStartRef.current = Date.now();
            if (initialChannel !== 'A') {
              sendWsMessage({ type: 'setChannel', channel: initialChannel });
            }
            setConnectionState('connected');
            setAssistantState('listening');
            if (timerIntervalRef.current !== null) {
              window.clearInterval(timerIntervalRef.current);
            }
            timerIntervalRef.current = window.setInterval(() => {
              if (sessionStartRef.current) {
                setDurationSeconds(
                  Math.floor((Date.now() - sessionStartRef.current) / 1000)
                );
              }
            }, 1000);
            break;
          }
          case 'audio': {
            scheduleOutputAudio(msg.data);
            break;
          }
          case 'inputTranscript': {
            if (sessionTypeRef.current === 'translate') {
              appendTranslationTranscript('input', msg.text, msg.channel ?? 'A');
            } else {
              appendChatTranscript('user', msg.text);
            }
            break;
          }
          case 'outputTranscript': {
            if (sessionTypeRef.current === 'translate') {
              appendTranslationTranscript('output', msg.text, msg.channel ?? 'A');
            } else {
              appendChatTranscript('assistant', msg.text);
            }
            break;
          }
          case 'interrupted': {
            stopAllPlayback();
            finalizeStreamingTranscript(msg.channel);
            if (sessionReadyRef.current) {
              setAssistantState('listening');
            }
            break;
          }
          case 'interactionStatus': {
            thinkingActiveRef.current = msg.status === 'IN_PROGRESS';
            if (activeSourcesRef.current.size === 0 && sessionReadyRef.current) {
              setAssistantState(
                msg.status === 'IN_PROGRESS' ? 'thinking' : 'listening'
              );
            }
            break;
          }
          case 'turnComplete': {
            finalizeStreamingTranscript(msg.channel);
            if (activeSourcesRef.current.size === 0 && sessionReadyRef.current) {
              setAssistantState(
                thinkingActiveRef.current ? 'thinking' : 'listening'
              );
            }
            break;
          }
          case 'error': {
            setErrorMessage(msg.message);
            cleanupMediaAndSocket(true);
            setConnectionState('error');
            break;
          }
          case 'closed': {
            if (sessionReadyRef.current) {
              cleanupMediaAndSocket(true);
              setConnectionState('idle');
            }
            break;
          }
        }
      };

      ws.onerror = () => {
        setErrorMessage('实时连接通道发生错误，请检查网络或稍后重试。');
        cleanupMediaAndSocket(true);
        setConnectionState('error');
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          cleanupMediaAndSocket(true);
          setConnectionState((prev) => (prev === 'error' ? 'error' : 'idle'));
        }
      };
    },
    [
      appendChatTranscript,
      appendTranslationTranscript,
      cleanupMediaAndSocket,
      finalizeStreamingTranscript,
      scheduleOutputAudio,
      sendWsMessage,
      stopAllPlayback,
    ]
  );

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      isMutedRef.current = next;
      return next;
    });
  }, []);

  const toggleOutputMute = useCallback(() => {
    setIsOutputMuted((prev) => {
      const next = !prev;
      isOutputMutedRef.current = next;
      if (next) {
        stopAllPlayback();
      }
      return next;
    });
  }, [stopAllPlayback]);

  const sendTextMessage = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || !sessionReadyRef.current || sessionTypeRef.current !== 'chat') {
        return false;
      }

      finalizeStreamingTranscript();
      setTranscript((prev) => [
        ...prev,
        {
          id: createId('user'),
          role: 'user',
          text: trimmed,
          timestamp: Date.now(),
          source: 'text',
          isStreaming: false,
        },
      ]);
      sendWsMessage({ type: 'text', text: trimmed });
      return true;
    },
    [finalizeStreamingTranscript, sendWsMessage]
  );

  const clearTranscript = useCallback(() => {
    setTranscript([]);
  }, []);

  const getAudioTelemetry = useCallback((): LiveAudioTelemetry => {
    const inBins = inputBinsRef.current;
    const outBins = outputBinsRef.current;
    let inputLevel = 0;
    let outputLevel = 0;

    if (inputAnalyserRef.current && !isMutedRef.current && sessionReadyRef.current) {
      inputAnalyserRef.current.getByteFrequencyData(inBins);
      let sum = 0;
      for (let i = 0; i < inBins.length; i++) sum += inBins[i];
      inputLevel = sum / (inBins.length * 255);
    } else {
      inBins.fill(0);
    }

    if (
      outputAnalyserRef.current &&
      !isOutputMutedRef.current &&
      sessionReadyRef.current
    ) {
      outputAnalyserRef.current.getByteFrequencyData(outBins);
      let sum = 0;
      for (let i = 0; i < outBins.length; i++) sum += outBins[i];
      outputLevel = sum / (outBins.length * 255);
    } else {
      outBins.fill(0);
    }

    return {
      inputLevel,
      outputLevel,
      inputBins: inBins,
      outputBins: outBins,
    };
  }, []);

  useEffect(() => {
    return () => {
      cleanupMediaAndSocket(false);
    };
  }, [cleanupMediaAndSocket]);

  return {
    connectionState,
    assistantState,
    activeSessionType,
    activeChannel,
    isMuted,
    isOutputMuted,
    micAvailable,
    micNotice,
    errorMessage,
    videoMode,
    videoStream,
    transcript,
    durationSeconds,
    connect,
    disconnect,
    setActiveChannel,
    toggleMute,
    toggleOutputMute,
    toggleVideoMode,
    stopVideo,
    sendTextMessage,
    clearTranscript,
    getAudioTelemetry,
  };
}
