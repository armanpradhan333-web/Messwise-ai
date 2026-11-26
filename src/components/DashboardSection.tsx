import { useMemo } from 'react';
import type { ChartConfiguration } from 'chart.js/auto';
import type {
  EnrichedMeal,
  EvaluationResult,
  PredictionQuery,
  PredictionResult,
  PrepPlanResult,
} from '../types/messwise';
import { formatUnitMap } from '../lib/utils';
import { ChartCanvas } from './ChartCanvas';

interface DashboardSectionProps {
  enrichedMeals: EnrichedMeal[];
  prediction: PredictionResult | null;
  query: PredictionQuery | null;
  prepPlan: PrepPlanResult | null;
  evalResult: EvaluationResult | null;
  onLoadDemo: () => void;
  onNavigate: (section: string) => void;
}

export function DashboardSection({
  enrichedMeals,
  prediction,
  query,
  prepPlan,
  evalResult,
  onLoadDemo,
  onNavigate,
}: DashboardSectionProps) {
  const attendanceChartConfig = useMemo<ChartConfiguration | null>(() => {
    if (!enrichedMeals.length) return null;
    const recent = enrichedMeals.slice(-30);
    const labels = recent.map((r) => `${r.Date.slice(5)} ${r.Meal_Type[0]}`);
    const actualData: (number | null)[] = recent.map((r) => r.Actual_Attendance);

    const forecastSeries: (number | null)[] = recent.map(() => null);
    if (prediction && query) {
      labels.push(`${query.Date.slice(5)} ${query.Meal_Type[0]} (Forecast)`);
      actualData.push(null);
      if (forecastSeries.length > 0) {
        forecastSeries[forecastSeries.length - 1] =
          recent[recent.length - 1].Actual_Attendance;
      }
      forecastSeries.push(prediction.predictedAttendance);
    }

    return {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Historical Actual Attendance',
            data: actualData,
            borderColor: '#0f172a',
            backgroundColor: 'rgba(15, 23, 42, 0.06)',
            tension: 0.25,
            fill: true,
            pointRadius: 3,
          },
          {
            label: 'Predicted Attendance (Forecast)',
            data: forecastSeries,
            borderColor: '#059669',
            backgroundColor: '#10b981',
            borderDash: [6, 4],
            pointRadius: 6,
            pointBackgroundColor: '#059669',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom' } },
        scales: {
          y: {
            beginAtZero: false,
            title: { display: true, text: 'Students' },
          },
        },
      },
    };
  }, [enrichedMeals, prediction, query]);

  const foodChartConfig = useMemo<ChartConfiguration | null>(() => {
    if (!prepPlan || !prepPlan.items.length) return null;
    const items = prepPlan.items;
    return {
      type: 'bar',
      data: {
        labels: items.map((i) => `${i.item} (${i.unit})`),
        datasets: [
          {
            label: 'Predicted Demand',
            data: items.map((i) => Number(i.expectedConsumption.toFixed(1))),
            backgroundColor: '#0f172a',
          },
          {
            label: 'Prepared / Adjusted Qty',
            data: items.map((i) => Number(i.adjustedQty.toFixed(1))),
            backgroundColor: '#059669',
          },
          {
            label: 'Expected Leftover',
            data: items.map((i) => Number(i.expectedLeftover.toFixed(1))),
            backgroundColor: '#d97706',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom' } },
        scales: {
          y: {
            beginAtZero: true,
            title: { display: true, text: 'Quantity (Item Unit)' },
          },
        },
      },
    };
  }, [prepPlan]);

  if (!enrichedMeals.length) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-10 text-center">
        <h3 className="text-xl font-semibold text-slate-900">
          Welcome to MessWise AI
        </h3>
        <p className="mx-auto mt-2 max-w-xl text-sm text-slate-600">
          Predict hostel mess attendance, optimize daily food preparation quantities, and evaluate waste and shortage reductions entirely in your browser.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onLoadDemo}
            className="whitespace-nowrap rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700"
          >
            Load Demo Dataset (95 Days)
          </button>
          <button
            type="button"
            onClick={() => onNavigate('upload')}
            className="whitespace-nowrap rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50"
          >
            Upload Your CSV Files
          </button>
        </div>
      </div>
    );
  }

  if (!prediction || !query || !prepPlan) return null;

  const firstDate = enrichedMeals[0].Date;
  const lastDate = enrichedMeals[enrichedMeals.length - 1].Date;

  const recMap: Record<string, number> = {};
  const leftMap: Record<string, number> = {};
  Object.entries(prepPlan.unitTotals).forEach(([u, t]) => {
    recMap[u] = t.adjusted;
    leftMap[u] = t.leftover;
  });

  const totalPrepKg = prepPlan.unitTotals.kg?.adjusted || 0;
  const totalLeftKg = prepPlan.unitTotals.kg?.leftover || 0;
  const wastePctDisp = totalPrepKg > 0 ? ((totalLeftKg / totalPrepKg) * 100).toFixed(1) : '0.0';

  const hasHighShortage = prepPlan.items.some((i) => i.shortageRisk === 'High');
  const hasHighWaste = prepPlan.items.some((i) => i.wasteRisk === 'High');

  let riskLabel = 'Low Risk';
  let riskClass = 'bg-emerald-50 text-emerald-800 border-emerald-200';
  if (hasHighShortage) {
    riskLabel = 'High Shortage Risk';
    riskClass = 'bg-red-50 text-red-800 border-red-200';
  } else if (prediction.confidenceLevel === 'Low') {
    riskLabel = 'Uncertain (Low Confidence)';
    riskClass = 'bg-amber-50 text-amber-800 border-amber-200';
  } else if (hasHighWaste) {
    riskLabel = 'High Waste Risk';
    riskClass = 'bg-amber-50 text-amber-800 border-amber-200';
  } else if (prepPlan.items.some((i) => i.shortageRisk === 'Medium')) {
    riskLabel = 'Moderate Risk';
    riskClass = 'bg-amber-50 text-amber-800 border-amber-200';
  }

  const tm = evalResult?.testMetrics;
  const savedPcts = tm
    ? Object.entries(tm.pctWasteSavedByUnit || {})
        .map(([u, p]) => `${p.toFixed(0)}% (${u})`)
        .join(' · ')
    : '';

  return (
    <div className="space-y-6">
      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Total Historical Meals</div>
          <div className="mt-1.5 font-mono-tabular text-2xl font-bold text-slate-900" data-testid="kpi-total-meals">
            {enrichedMeals.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono-tabular">
            {firstDate} to {lastDate}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Predicted Attendance</div>
          <div className="mt-1.5 font-mono-tabular text-2xl font-bold text-slate-900" data-testid="kpi-pred-attendance">
            {prediction.predictedAttendance} / {query.Expected_Students}
          </div>
          <div className="mt-1 text-xs text-slate-600 tabular-nums">
            {(prediction.predictedPct * 100).toFixed(1)}% · {prediction.confidenceLevel} ({prediction.confidenceLow}–{prediction.confidenceHigh})
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Recommended Prep</div>
          <div className="mt-1.5 font-mono-tabular text-lg font-bold leading-snug text-slate-900" data-testid="kpi-rec-prep">
            {formatUnitMap(recMap, 1)}
          </div>
          <div className="mt-1 text-xs text-slate-500">Units kept separate (kg / L)</div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Estimated Leftover</div>
          <div className="mt-1.5 font-mono-tabular text-lg font-bold leading-snug text-slate-900" data-testid="kpi-est-leftover">
            {formatUnitMap(leftMap, 1)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Est. ~{wastePctDisp}% leftover on solid items
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Shortage &amp; Waste Risk</div>
          <div className="mt-2" data-testid="kpi-shortage-risk">
            <span className={`inline-block rounded-md border px-2.5 py-1 text-xs font-semibold ${riskClass}`}>
              {riskLabel}
            </span>
          </div>
          <div className="mt-1.5 text-xs text-slate-500 truncate" title={prediction.modelName}>
            {prediction.modelName}
          </div>
        </div>

        <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-4">
          <div className="text-xs font-medium text-emerald-900">Est. Potential Waste Saved</div>
          <div className="mt-1.5 font-mono-tabular text-xl font-bold text-emerald-900" data-testid="kpi-waste-reduction">
            {tm ? formatUnitMap(tm.totalEstSaved, 1) : 'N/A'}
          </div>
          <div className="mt-1 text-xs text-emerald-800 tabular-nums">
            {tm ? `Simulated on Test set (${savedPcts})` : 'Need ≥ 10 meals for test split'}
          </div>
        </div>
      </div>

      {/* Selected Meal Context & Alerts */}
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              {query.Date} ({query.weekdayName}) — {query.Meal_Type}
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Menu: <span className="font-medium text-slate-800">{query.Menu}</span>
              <span className="mx-2 text-slate-300">/</span>
              Eligible: <span className="font-mono-tabular">{query.Expected_Students}</span>
              <span className="mx-2 text-slate-300">/</span>
              Confidence Range: <span className="font-mono-tabular">{prediction.confidenceLow}–{prediction.confidenceHigh}</span>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigate('predict')}
              className="whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              Edit Forecast Inputs
            </button>
            <button
              type="button"
              onClick={() => onNavigate('prep-plan')}
              className="whitespace-nowrap rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Open Prep Plan
            </button>
          </div>
        </div>

        {prepPlan.alerts.length > 0 && (
          <div className="mt-4 space-y-2">
            {prepPlan.alerts.map((alert, i) => {
              const cls =
                alert.level === 'danger'
                  ? 'border-red-200 bg-red-50 text-red-900'
                  : alert.level === 'warn'
                  ? 'border-amber-200 bg-amber-50 text-amber-900'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-900';
              return (
                <div key={i} className={`rounded-md border px-3.5 py-2.5 text-sm ${cls}`}>
                  {alert.text}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Interactive Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <h3 className="text-base font-semibold text-slate-900">
              Attendance Trend &amp; Forecast
            </h3>
            <span className="text-xs text-slate-500">Recent 30 meals + active forecast</span>
          </div>
          <ChartCanvas
            config={attendanceChartConfig}
            ariaLabel="Historical attendance trend and upcoming meal forecast chart"
            testId="chart-dash-attendance"
          />
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <h3 className="text-base font-semibold text-slate-900">
              Predicted Demand vs Prepared Quantity
            </h3>
            <span className="text-xs text-slate-500">By food item and unit</span>
          </div>
          <ChartCanvas
            config={foodChartConfig}
            ariaLabel="Predicted food demand versus prepared quantity and expected leftover by item"
            testId="chart-dash-food"
          />
        </div>
      </div>
    </div>
  );
}
