import { ArrowRight } from 'lucide-react';
import { SCENARIO_PRESETS } from '../data/presets';
import type { ScenarioPreset } from '../shared/liveTypes';

interface ScenariosViewProps {
  activeScenarioId: string;
  onSelectScenario: (preset: ScenarioPreset, autoConnect: boolean) => void;
}

export function ScenariosView({
  activeScenarioId,
  onSelectScenario,
}: ScenariosViewProps) {
  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-5xl mx-auto px-6 py-10">
        <header className="max-w-2xl">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 [text-wrap:balance]">
            预设互动场景
          </h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            选择适合当下目标的实时对话角色，系统将自动配置对应的 Gemini Live 模型、语音音色与对话指令。
          </p>
        </header>

        <div className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {SCENARIO_PRESETS.map((preset) => {
            const isActive = preset.id === activeScenarioId;

            return (
              <article
                key={preset.id}
                className={`bg-white rounded-xl border p-6 flex flex-col justify-between transition-colors ${
                  isActive
                    ? 'border-blue-600 ring-1 ring-blue-600/15'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div>
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 flex-wrap">
                    <span>{preset.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[11px]">{preset.model}</span>
                    <span aria-hidden="true">·</span>
                    <span>{preset.voiceName}</span>
                  </div>

                  <h2 className="mt-2.5 text-base font-semibold text-slate-900">
                    {preset.name}
                  </h2>

                  <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                    {preset.summary}
                  </p>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onSelectScenario(preset, false)}
                    className="text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {isActive ? '当前已选用' : '载入配置'}
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectScenario(preset, true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <span>立即开始</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
