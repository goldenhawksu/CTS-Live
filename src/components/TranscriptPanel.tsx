import { useEffect, useRef } from 'react';
import { Download, Trash2, ArrowUpRight } from 'lucide-react';
import type { TranscriptMessage } from '../shared/liveTypes';

interface TranscriptPanelProps {
  messages: TranscriptMessage[];
  starters: string[];
  isConnected: boolean;
  onSelectStarter: (prompt: string) => void;
  onClear: () => void;
  onExport: () => void;
}

function formatClockTime(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function TranscriptPanel({
  messages,
  starters,
  isConnected,
  onSelectStarter,
  onClear,
  onExport,
}: TranscriptPanelProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  return (
    <section className="w-full lg:w-[380px] xl:w-[410px] shrink-0 bg-white border-t lg:border-t-0 lg:border-l border-slate-200 flex flex-col min-h-[340px] lg:min-h-0">
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-sm font-semibold text-slate-900 whitespace-nowrap">
            实时字幕记录
          </h2>
          {messages.length > 0 && (
            <span className="text-xs text-slate-400 font-mono tabular-nums">
              · {messages.length}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onExport}
            disabled={messages.length === 0}
            title="导出字幕为文本文件"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-35 disabled:pointer-events-none transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>导出</span>
          </button>
          <button
            type="button"
            onClick={onClear}
            disabled={messages.length === 0}
            title="清空当前对话记录"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-600 hover:text-red-600 hover:bg-red-50 disabled:opacity-35 disabled:pointer-events-none transition-colors whitespace-nowrap cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>清空</span>
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-5">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col justify-between gap-6">
            <div>
              <p className="text-sm font-medium text-slate-900">
                对话字幕将在此实时同步
              </p>
              <p className="mt-1.5 text-xs text-slate-500 leading-relaxed">
                开启实时对话后，您说出的每一句话和 Gemini 的语音回应都会自动转写。您也可以直接点击下方话题快速开场：
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-500">推荐开场话题</p>
              <div className="divide-y divide-slate-100 border-y border-slate-100">
                {starters.map((starter) => (
                  <button
                    key={starter}
                    type="button"
                    onClick={() => onSelectStarter(starter)}
                    className="w-full py-3 flex items-center justify-between gap-3 text-left text-xs text-slate-700 hover:text-blue-700 group transition-colors cursor-pointer"
                  >
                    <span className="leading-relaxed">{starter}</span>
                    <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-slate-400 pt-1">
                {isConnected
                  ? '点击话题后将立即以文字发送给当前实时会话。'
                  : '点击话题将自动连接 Gemini Live 并立即开启对话。'}
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <article key={msg.id} className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <span
                      className={`font-semibold ${
                        isUser ? 'text-slate-900' : 'text-blue-700'
                      }`}
                    >
                      {isUser ? '你' : 'Gemini'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{msg.source === 'voice' ? '语音' : '文字'}</span>
                    <span aria-hidden="true">·</span>
                    <time className="font-mono tabular-nums text-[11px] text-slate-400">
                      {formatClockTime(msg.timestamp)}
                    </time>
                    {msg.isStreaming && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-blue-600">转写中</span>
                      </>
                    )}
                  </div>
                  <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap break-words">
                    {msg.text}
                  </p>
                </article>
              );
            })}
            <div ref={bottomRef} />
          </div>
        )}
      </div>
    </section>
  );
}
