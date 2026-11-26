import { useMemo, useState } from 'react';
import type { ChartConfiguration } from 'chart.js/auto';
import type { EvaluatedMealRecord, EvaluationResult } from '../types/messwise';
import { formatUnitMap } from '../lib/utils';
import { ChartCanvas } from './ChartCanvas';

interface HistoricalSectionProps {
  evalResult: EvaluationResult | null;
  onExportHistory: () => void;
}

export function HistoricalSection({
  evalResult,
  onExportHistory,
}: HistoricalSectionProps) {
  const [splitFilter, setSplitFilter] = useState<'test' | 'val' | 'all'>('test');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const filteredRecords = useMemo<EvaluatedMealRecord[]>(() => {
    if (!evalResult?.records) return [];
    return evalResult.records
      .filter((r) => {
        if (splitFilter === 'test') return r.split === 'Test';
        if (splitFilter === 'val') return r.split === 'Validation';
        return true;
      })
      .slice()
      .reverse();
  }, [evalResult, splitFilter]);

  const inspectedRecord = useMemo<EvaluatedMealRecord | null>(() => {
    if (!filteredRecords.length) return null;
    if (selectedKey) {
      const found = filteredRecords.find(
        (r) => `${r.Date}|${r.Meal_Type}` === selectedKey
      );
      if (found) return found;
    }
    return filteredRecords[0];
  }, [filteredRecords, selectedKey]);

  const chartConfig = useMemo<ChartConfiguration | null>(() => {
    const rows = (evalResult?.records || []).slice(-45);
    if (!rows.length) return null;

    return {
      type: 'line',
      data: {
        labels: rows.map((r) => `${r.Date.slice(5)} ${r.Meal_Type[0]} (${r.split[0]})`),
        datasets: [
          {
            label: 'Actual Attendance',
            data: rows.map((r) => r.Actual_Attendance),
            borderColor: '#0f172a',
            backgroundColor: 'rgba(15, 23, 42, 0.06)',
            tension: 0.2,
            pointRadius: 3,
          },
          {
            label: 'AI Predicted Attendance',
            data: rows.map((r) => r.predictedAttendance),
            borderColor: '#059669',
            tension: 0.2,
            pointRadius: 3,
          },
          {
            label: 'Historical-Average Baseline',
            data: rows.map((r) => r.baselinePred),
            borderColor: '#94a3b8',
            borderDash: [5, 4],
            tension: 0.1,
            pointRadius: 0,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom' } },
        scales: { y: { beginAtZero: false, title: { display: true, text: 'Students' } } },
      },
    };
  }, [evalResult]);

  if (!evalResult) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
        Load demo data or upload CSV files to run chronological model evaluation.
      </div>
    );
  }

  const sp = evalResult.splitSizes;
  const valW = evalResult.valComparison?.weighted;
  const valR = evalResult.valComparison?.rf;
  const tm = evalResult.testMetrics;

  return (
    <div className="space-y-6">
      {/* Chronological Evaluation Summary */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Chronological Model Evaluation &amp; Counterfactual Simulation
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              {sp && valW
                ? `Split: ${sp.train} Train (70%) · ${sp.val} Validation (15%, Val MAE: Weighted ${valW.mae.toFixed(
                    1
                  )}${valR ? `, RF ${valR.mae.toFixed(1)}` : ''}) · ${sp.test} Held-Out Test (15%). Selected: ${
                    evalResult.selectedModel === 'rf'
                      ? 'Random Forest'
                      : 'Weighted Historical'
                  }.`
                : 'Earliest 70% Train / Next 15% Validation (model selection) / Latest 15% Held-Out Test.'}
            </p>
          </div>

          <button
            type="button"
            onClick={onExportHistory}
            disabled={!evalResult.records.length}
            className="whitespace-nowrap rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            Export Historical Analysis (CSV)
          </button>
        </div>

        {evalResult.limitationNote && (
          <div className="rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
            {evalResult.limitationNote}
          </div>
        )}

        {tm && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
              <div className="text-xs font-medium text-slate-500">Test MAE (Attendance)</div>
              <div className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900">
                {tm.mae.toFixed(1)} students
              </div>
              <div className="mt-1 text-xs text-slate-600 font-mono-tabular">
                Baseline MAE: {tm.baselineMae.toFixed(1)} students
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
              <div className="text-xs font-medium text-slate-500">Test RMSE</div>
              <div className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900">
                {tm.rmse.toFixed(1)} students
              </div>
              <div className="mt-1 text-xs text-slate-600 font-mono-tabular">
                Baseline RMSE: {tm.baselineRmse.toFixed(1)} students
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
              <div className="text-xs font-medium text-slate-500">
                Tight / Shortage Meals (Hist vs Sim)
              </div>
              <div className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900">
                {tm.actualShortagePct.toFixed(1)}% vs {tm.simShortagePct.toFixed(1)}%
              </div>
              <div className="mt-1 text-xs text-slate-600">
                Actual tight supply vs Simulated shortage
              </div>
            </div>

            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-4">
              <div className="text-xs font-medium text-emerald-900">
                Est. Potential Food Saved (Simulated)
              </div>
              <div className="mt-1 font-mono-tabular text-xl font-bold text-emerald-900">
                {formatUnitMap(tm.totalEstSaved, 1)}
              </div>
              <div className="mt-1 text-xs text-emerald-800 font-mono-tabular">
                Actual: {formatUnitMap(tm.totalActualWaste, 1)} → Sim: {formatUnitMap(tm.totalSimWaste, 1)}
              </div>
            </div>
          </div>
        )}

        {chartConfig && (
          <ChartCanvas
            config={chartConfig}
            ariaLabel="Chronological historical evaluation comparing actual attendance, AI prediction, and baseline"
            testId="chart-hist-performance"
            heightClass="h-80"
          />
        )}
      </div>

      {/* Completed Meals Log + Meal Inspector */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        <div className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-slate-900">
              Completed Meals Log (Select Row)
            </h3>
            <select
              aria-label="Filter evaluated split"
              value={splitFilter}
              onChange={(e) => setSplitFilter(e.target.value as 'test' | 'val' | 'all')}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
            >
              <option value="test">Held-Out Test Set (15%)</option>
              <option value="val">Validation Set (15%)</option>
              <option value="all">All Evaluated Meals</option>
            </select>
          </div>

          <div className="max-h-96 overflow-auto rounded-md border border-slate-200">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 text-slate-700">
                <tr>
                  <th className="px-2.5 py-2 font-semibold">Date</th>
                  <th className="px-2.5 py-2 font-semibold">Meal</th>
                  <th className="px-2.5 py-2 font-semibold">Split</th>
                  <th className="px-2.5 py-2 font-semibold text-right">Pred</th>
                  <th className="px-2.5 py-2 font-semibold text-right">Actual</th>
                  <th className="px-2.5 py-2 font-semibold text-right">Err</th>
                  <th className="px-2.5 py-2 font-semibold text-right">Est. Saved</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {!filteredRecords.length ? (
                  <tr>
                    <td colSpan={7} className="px-3 py-6 text-center text-slate-500">
                      No evaluated meals in this split.
                    </td>
                  </tr>
                ) : (
                  filteredRecords.map((r) => {
                    const key = `${r.Date}|${r.Meal_Type}`;
                    const isSelected =
                      inspectedRecord &&
                      `${inspectedRecord.Date}|${inspectedRecord.Meal_Type}` === key;
                    return (
                      <tr
                        key={key}
                        onClick={() => setSelectedKey(key)}
                        className={`cursor-pointer ${
                          isSelected ? 'bg-emerald-50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="px-2.5 py-2 font-mono-tabular">{r.Date}</td>
                        <td className="px-2.5 py-2">{r.Meal_Type}</td>
                        <td className="px-2.5 py-2 text-slate-600">{r.split}</td>
                        <td className="px-2.5 py-2 text-right font-mono-tabular">
                          {r.predictedAttendance}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono-tabular">
                          {r.Actual_Attendance}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono-tabular">
                          {r.error >= 0 ? '+' : ''}
                          {r.error}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono-tabular font-semibold">
                          {formatUnitMap(r.estSavedByUnit, 1)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Individual Meal Outcome Inspector */}
        <div className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-6">
          <h3 className="mb-3 text-base font-semibold text-slate-900">
            Individual Meal Outcome Inspector
          </h3>

          {!inspectedRecord ? (
            <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-600">
              Select a meal row to inspect item-level prepared vs consumed vs simulated AI preparation.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-3">
                <div>
                  <div className="text-slate-500">Date / Meal</div>
                  <div className="font-semibold text-slate-900 font-mono-tabular">
                    {inspectedRecord.Date} · {inspectedRecord.Meal_Type}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Menu</div>
                  <div className="font-semibold text-slate-900">{inspectedRecord.Menu}</div>
                </div>
                <div>
                  <div className="text-slate-500">Pred vs Actual</div>
                  <div className="font-semibold text-slate-900 font-mono-tabular">
                    {inspectedRecord.predictedAttendance} vs {inspectedRecord.Actual_Attendance} (Err{' '}
                    {inspectedRecord.error >= 0 ? '+' : ''}
                    {inspectedRecord.error})
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto rounded-md border border-slate-200">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="bg-slate-50 text-slate-700">
                    <tr>
                      <th className="px-2.5 py-2 font-semibold">Item (Unit)</th>
                      <th className="px-2.5 py-2 font-semibold text-right">Actual Prep</th>
                      <th className="px-2.5 py-2 font-semibold text-right">Consumed</th>
                      <th className="px-2.5 py-2 font-semibold text-right">Act. Leftover</th>
                      <th className="px-2.5 py-2 font-semibold text-right">AI Rec. Prep</th>
                      <th className="px-2.5 py-2 font-semibold text-right">Est. Waste Diff</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {inspectedRecord.itemSims.map((it) => (
                      <tr key={`${it.item}-${it.unit}`}>
                        <td className="px-2.5 py-2 font-medium text-slate-900">
                          {it.item} ({it.unit})
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono-tabular">
                          {it.actualPrep.toFixed(1)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono-tabular">
                          {it.actualConsumed.toFixed(1)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono-tabular">
                          {it.actualLeftover.toFixed(1)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono-tabular">
                          {it.simRecPrep.toFixed(1)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono-tabular font-semibold">
                          {it.estWasteDiff >= 0
                            ? `Saved ${it.estWasteDiff.toFixed(1)}`
                            : `+${Math.abs(it.estWasteDiff).toFixed(1)}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
