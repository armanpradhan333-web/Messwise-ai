import { useEffect, useState, type FormEvent } from 'react';
import type { AppSettings } from '../types/messwise';

interface SettingsSectionProps {
  settings: AppSettings;
  onSaveSettings: (next: AppSettings) => void;
  onRestoreDefaults: () => void;
  onFullReset: () => void;
}

export function SettingsSection({
  settings,
  onSaveSettings,
  onRestoreDefaults,
  onFullReset,
}: SettingsSectionProps) {
  const [draft, setDraft] = useState<AppSettings>(settings);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSaveSettings({
      eligiblePop: Math.max(10, Number(draft.eligiblePop) || 500),
      safetyMarginPct: Math.max(0, Math.min(50, Number(draft.safetyMarginPct) || 0)),
      shortageThresholdPct: Math.max(0, Math.min(30, Number(draft.shortageThresholdPct) || 3)),
      highWasteThresholdPct: Math.max(5, Math.min(50, Number(draft.highWasteThresholdPct) || 15)),
      modelChoice: draft.modelChoice,
      recencyDecay: Math.max(0.001, Math.min(0.1, Number(draft.recencyDecay) || 0.015)),
      adaptiveMargin: draft.adaptiveMargin,
    });
  };

  return (
    <div className="max-w-3xl rounded-lg border border-slate-200 bg-white p-6">
      <h3 className="text-base font-semibold text-slate-900">
        Application &amp; Model Settings
      </h3>
      <p className="mt-1 text-sm text-slate-600">
        Preferences are saved locally in your browser via <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">localStorage</code>.
      </p>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="set-eligible-pop" className="block text-xs font-semibold text-slate-700">
              Default Eligible Student Population
            </label>
            <input
              id="set-eligible-pop"
              type="number"
              min={10}
              max={10000}
              value={draft.eligiblePop}
              onChange={(e) => setDraft({ ...draft, eligiblePop: Number(e.target.value) })}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono-tabular"
            />
          </div>

          <div>
            <label htmlFor="set-safety-margin" className="block text-xs font-semibold text-slate-700">
              Default Safety Margin (%)
            </label>
            <input
              id="set-safety-margin"
              type="number"
              min={0}
              max={50}
              step={1}
              value={draft.safetyMarginPct}
              onChange={(e) => setDraft({ ...draft, safetyMarginPct: Number(e.target.value) })}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono-tabular"
            />
          </div>

          <div>
            <label htmlFor="set-shortage-threshold" className="block text-xs font-semibold text-slate-700">
              High Shortage Risk Threshold (% below demand)
            </label>
            <input
              id="set-shortage-threshold"
              type="number"
              min={0}
              max={30}
              step={1}
              value={draft.shortageThresholdPct}
              onChange={(e) =>
                setDraft({ ...draft, shortageThresholdPct: Number(e.target.value) })
              }
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono-tabular"
            />
          </div>

          <div>
            <label htmlFor="set-waste-threshold" className="block text-xs font-semibold text-slate-700">
              High Waste Risk Threshold (% est. leftover)
            </label>
            <input
              id="set-waste-threshold"
              type="number"
              min={5}
              max={50}
              step={1}
              value={draft.highWasteThresholdPct}
              onChange={(e) =>
                setDraft({ ...draft, highWasteThresholdPct: Number(e.target.value) })
              }
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono-tabular"
            />
          </div>

          <div>
            <label htmlFor="set-model-choice" className="block text-xs font-semibold text-slate-700">
              Prediction Model Selection
            </label>
            <select
              id="set-model-choice"
              value={draft.modelChoice}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  modelChoice: e.target.value as AppSettings['modelChoice'],
                })
              }
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="auto">Auto-Select Best on Chronological Validation</option>
              <option value="weighted">Weighted Historical Attendance Model</option>
              <option value="rf">Random Forest Regression (when &ge; 30 train records)</option>
            </select>
          </div>

          <div>
            <label htmlFor="set-recency-decay" className="block text-xs font-semibold text-slate-700">
              Recency Decay Rate (&lambda; per day)
            </label>
            <input
              id="set-recency-decay"
              type="number"
              min={0.001}
              max={0.1}
              step={0.001}
              value={draft.recencyDecay}
              onChange={(e) => setDraft({ ...draft, recencyDecay: Number(e.target.value) })}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono-tabular"
            />
          </div>
        </div>

        <label className="flex items-center gap-2.5 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-800 cursor-pointer">
          <input
            type="checkbox"
            checked={draft.adaptiveMargin}
            onChange={(e) => setDraft({ ...draft, adaptiveMargin: e.target.checked })}
          />
          <span>
            Adaptive Safety Margin (automatically scale margin when prediction uncertainty is elevated)
          </span>
        </label>

        <div className="flex flex-wrap gap-3 pt-2">
          <button
            type="submit"
            className="whitespace-nowrap rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Save Settings
          </button>
          <button
            type="button"
            onClick={onRestoreDefaults}
            className="whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            Restore Defaults
          </button>
          <button
            type="button"
            onClick={onFullReset}
            className="whitespace-nowrap rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
          >
            Reset Entire Application
          </button>
        </div>
      </form>
    </div>
  );
}
