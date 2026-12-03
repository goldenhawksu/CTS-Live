import { useMemo, useState } from 'react';
import { Download, Search, Trash2, ArrowRight } from 'lucide-react';
import type { SessionRecord } from '../shared/liveTypes';

interface HistoryViewProps {
  records: SessionRecord[];
  onDeleteRecord: (id: string) => void;
  onExportRecord: (record: SessionRecord) => void;
  onStartNewSession: () => void;
}

function formatDateTime(ts: number): string {
  return new Date(ts).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function formatDurationText(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m === 0) return `${s} 秒`;
  return `${m} 分 ${s} 秒`;
}

export function HistoryView({
  records,
  onDeleteRecord,
  onExportRecord,
  onStartNewSession,
}: HistoryViewProps) {
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(
    records[0]?.id ?? null
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return records;
    return records.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.scenarioName.toLowerCase().includes(q) ||
        r.messages.some((m) => m.text.toLowerCase().includes(q))
    );
  }, [records, query]);

  const activeRecord =
    filtered.find((r) => r.id === selectedId) ?? filtered[0] ?? null;

  if (records.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center px-6 py-16">
        <div className="max-w-md text-center">
          <h1 className="text-xl font-semibold text-slate-900">
            暂无历史会话记录
          </h1>
          <p className="mt-2 text-sm text-slate-500 leading-relaxed">
            当您完成一次实时语音或文字对话并结束连接后，完整的字幕记录会自动保存在本地浏览器中，方便随时查阅与导出。
          </p>
          <button
            type="button"
            onClick={onStartNewSession}
            className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
          >
            <span>前往开始第一次对话</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
      {/* Left list column */}
      <aside className="w-full lg:w-[340px] shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col min-h-[240px]">
        <div className="p-4 border-b border-slate-200">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索历史对话内容…"
              className="w-full rounded-lg border border-slate-200 bg-[#F8F9FB] pl-9 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 transition-colors"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {filtered.length === 0 ? (
            <p className="p-5 text-xs text-slate-500">
              未找到包含“{query}”的会话记录。
            </p>
          ) : (
            filtered.map((record) => {
              const selected = activeRecord?.id === record.id;
              return (
                <button
                  key={record.id}
                  type="button"
                  onClick={() => setSelectedId(record.id)}
                  className={`w-full text-left px-5 py-4 transition-colors cursor-pointer ${
                    selected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <p
                    className={`text-sm font-medium truncate ${
                      selected ? 'text-blue-900' : 'text-slate-900'
                    }`}
                  >
                    {record.title}
                  </p>
                  <div className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500">
                    <span className="truncate">{record.scenarioName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums shrink-0">
                      {formatDateTime(record.startedAt)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums shrink-0">
                      {record.messages.length} 条
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right detail pane */}
      <div className="flex-1 overflow-y-auto bg-[#F7F8FA]">
        {activeRecord ? (
          <div className="max-w-3xl mx-auto px-6 py-8">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-6 border-b border-slate-200">
              <div className="min-w-0">
                <h1 className="text-xl font-semibold text-slate-900 break-words">
                  {activeRecord.title}
                </h1>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>{activeRecord.scenarioName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{activeRecord.model}</span>
                  <span aria-hidden="true">·</span>
                  <span>音色 {activeRecord.voiceName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    时长 {formatDurationText(activeRecord.durationSeconds)}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onExportRecord(activeRecord)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>导出文本</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteRecord(activeRecord.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-red-50 hover:border-red-200 hover:text-red-700 text-xs font-medium text-slate-700 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>删除</span>
                </button>
              </div>
            </div>

            <div className="mt-6 space-y-6">
              {activeRecord.messages.map((msg) => (
                <article key={msg.id} className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <span
                      className={`font-semibold ${
                        msg.role === 'user' ? 'text-slate-900' : 'text-blue-700'
                      }`}
                    >
                      {activeRecord.mode === 'ai-chat'
                        ? msg.role === 'user'
                          ? '你'
                          : 'Gemini'
                        : msg.channel === 'B'
                          ? '对方 / B 方'
                          : '我 / A 方'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{msg.source === 'voice' ? '语音' : '文字'}</span>
                  </div>
                  {msg.text && (
                    <p
                      className={`leading-relaxed whitespace-pre-wrap ${
                        msg.translatedText
                          ? 'text-xs text-slate-500'
                          : 'text-sm text-slate-800'
                      }`}
                    >
                      {msg.text}
                    </p>
                  )}
                  {msg.translatedText && (
                    <p className="text-sm font-medium text-slate-900 leading-relaxed whitespace-pre-wrap">
                      {msg.translatedText}
                    </p>
                  )}
                </article>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
