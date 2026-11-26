import type {
  PredictionQuery,
  PredictionResult,
  PrepPlanResult,
} from '../types/messwise';

interface PrepPlanSectionProps {
  query: PredictionQuery | null;
  prediction: PredictionResult | null;
  prepPlan: PrepPlanResult | null;
  safetyMarginPct: number;
  onChangeSafetyMargin: (val: number) => void;
  onAdjustItem: (key: string, val: number) => void;
  onResetAdjustments: () => void;
  onExportCSV: () => void;
}

export function PrepPlanSection({
  query,
  prediction,
  prepPlan,
  safetyMarginPct,
  onChangeSafetyMargin,
  onAdjustItem,
  onResetAdjustments,
  onExportCSV,
}: PrepPlanSectionProps) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Food Preparation Plan
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            {query && prediction
              ? `${query.Date} (${query.Meal_Type}) · Predicted Attendance: ${prediction.predictedAttendance} students · Incompatible units (kg / L) are kept separate.`
              : 'Load data and generate a prediction to compute item-level preparation quantities.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label htmlFor="plan-safety-margin" className="text-xs font-semibold text-slate-700 whitespace-nowrap">
              Safety Margin (%)
            </label>
            <input
              id="plan-safety-margin"
              type="number"
              min={0}
              max={50}
              step={1}
              value={safetyMarginPct}
              onChange={(e) =>
                onChangeSafetyMargin(
                  Math.max(0, Math.min(50, Number(e.target.value) || 0))
                )
              }
              className="w-20 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm font-mono-tabular text-slate-900"
            />
          </div>

          <button
            type="button"
            onClick={onResetAdjustments}
            disabled={!prepPlan || !prepPlan.items.length}
            className="whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            Reset Adjustments
          </button>

          <button
            type="button"
            onClick={onExportCSV}
            disabled={!prepPlan || !prepPlan.items.length}
            className="whitespace-nowrap rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            Export Plan (CSV)
          </button>
        </div>
      </div>

      {prepPlan && prepPlan.alerts.length > 0 && (
        <div className="space-y-2">
          {prepPlan.alerts.map((a, i) => {
            const cls =
              a.level === 'danger'
                ? 'border-red-200 bg-red-50 text-red-900'
                : a.level === 'warn'
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900';
            return (
              <div key={i} className={`rounded-md border px-3.5 py-2 text-sm ${cls}`}>
                {a.text}
              </div>
            );
          })}
        </div>
      )}

      <div className="overflow-x-auto rounded-md border border-slate-200">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="bg-slate-50 text-xs font-semibold text-slate-700">
            <tr>
              <th className="px-3 py-2.5">Food Item</th>
              <th className="px-3 py-2.5">Unit</th>
              <th className="px-3 py-2.5 text-right">Cons. / Student</th>
              <th className="px-3 py-2.5 text-right">Predicted Demand</th>
              <th className="px-3 py-2.5 text-right">Safety Margin</th>
              <th className="px-3 py-2.5 text-right">Original Rec.</th>
              <th className="px-3 py-2.5 text-right">Adjusted Prep Qty</th>
              <th className="px-3 py-2.5 text-right">Expected Leftover</th>
              <th className="px-3 py-2.5">Shortage / Waste Risk</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 bg-white">
            {!prepPlan || !prepPlan.items.length ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-sm text-slate-500">
                  Load a dataset and generate a prediction to view food preparation recommendations.
                </td>
              </tr>
            ) : (
              prepPlan.items.map((it) => {
                const toneCls =
                  it.overallRiskTone === 'danger'
                    ? 'border-red-200 bg-red-50 text-red-800'
                    : it.overallRiskTone === 'warn'
                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800';
                return (
                  <tr key={it.key} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2.5 font-medium text-slate-900">{it.item}</td>
                    <td className="px-3 py-2.5 font-mono-tabular text-xs text-slate-600">
                      {it.unit}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular text-xs">
                      {it.consPerStudent.toFixed(3)} {it.unit}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular">
                      {it.expectedConsumption.toFixed(1)} {it.unit}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular">
                      +{it.safetyMarginPct}%
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular font-semibold text-slate-900">
                      {it.originalRecommended.toFixed(1)} {it.unit}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        aria-label={`Adjusted quantity for ${it.item}`}
                        value={it.adjustedQty}
                        onChange={(e) =>
                          onAdjustItem(it.key, Math.max(0, Number(e.target.value) || 0))
                        }
                        className="w-24 rounded border border-slate-300 px-2 py-1 text-right text-sm font-mono-tabular text-slate-900"
                      />
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular text-xs">
                      {it.expectedLeftover.toFixed(1)} {it.unit} ({it.wastePct.toFixed(1)}%)
                    </td>
                    <td className="px-3 py-2.5">
                      <span className={`inline-block rounded-md border px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${toneCls}`}>
                        {it.overallRiskLabel}
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {prepPlan && Object.keys(prepPlan.unitTotals).length > 0 && (
        <div className="flex flex-wrap gap-6 rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-800">
          {Object.entries(prepPlan.unitTotals).map(([u, t]) => (
            <div key={u} className="font-mono-tabular">
              <strong>Total ({u}):</strong> Demand {t.expectedDemand.toFixed(1)} {u} · Original Rec {t.recommended.toFixed(1)} {u} · Adjusted {t.adjusted.toFixed(1)} {u} · Est. Leftover {t.leftover.toFixed(1)} {u}
            </div>
          ))}
        </div>
      )}

      {prepPlan && prepPlan.explanations.length > 0 && (
        <div className="border-t border-slate-200 pt-4">
          <h4 className="text-sm font-semibold text-slate-900">
            Recommendation Explanations
          </h4>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-slate-700">
            {prepPlan.explanations.map((exp, idx) => (
              <li key={idx}>{exp}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
