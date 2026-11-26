import { useMemo } from 'react';
import type { ChartConfiguration } from 'chart.js/auto';
import type { MealType, WasteAnalysisResult } from '../types/messwise';
import { WEEKDAYS, formatUnitMap } from '../lib/utils';
import { ChartCanvas } from './ChartCanvas';

interface WasteAnalysisSectionProps {
  wasteAnalysis: WasteAnalysisResult | null;
}

export function WasteAnalysisSection({ wasteAnalysis }: WasteAnalysisSectionProps) {
  const mealTypeChartConfig = useMemo<ChartConfiguration | null>(() => {
    if (!wasteAnalysis) return null;
    const mealTypes: MealType[] = ['Breakfast', 'Lunch', 'Dinner'];
    const units = new Set<string>();
    mealTypes.forEach((mt) =>
      Object.keys(wasteAnalysis.byMealType[mt] || {}).forEach((u) => units.add(u))
    );
    const colors: Record<string, string> = {
      kg: '#059669',
      L: '#0f172a',
      pcs: '#d97706',
      g: '#64748b',
      ml: '#2563eb',
    };

    return {
      type: 'bar',
      data: {
        labels: mealTypes,
        datasets: Array.from(units).map((u) => ({
          label: `Total Leftover (${u})`,
          data: mealTypes.map((mt) =>
            Number((wasteAnalysis.byMealType[mt]?.[u] || 0).toFixed(1))
          ),
          backgroundColor: colors[u] || '#059669',
        })),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom' } },
        scales: {
          y: { beginAtZero: true, title: { display: true, text: 'Total Historical Leftovers' } },
        },
      },
    };
  }, [wasteAnalysis]);

  const weekdayChartConfig = useMemo<ChartConfiguration | null>(() => {
    if (!wasteAnalysis) return null;
    const units = new Set<string>();
    WEEKDAYS.forEach((d) =>
      Object.keys(wasteAnalysis.byWeekday[d] || {}).forEach((u) => units.add(u))
    );
    const colors: Record<string, string> = {
      kg: '#059669',
      L: '#0f172a',
      pcs: '#d97706',
    };

    return {
      type: 'bar',
      data: {
        labels: WEEKDAYS.map((d) => d.slice(0, 3)),
        datasets: Array.from(units).map((u) => ({
          label: `Total Leftover (${u})`,
          data: WEEKDAYS.map((d) =>
            Number((wasteAnalysis.byWeekday[d]?.[u] || 0).toFixed(1))
          ),
          backgroundColor: colors[u] || '#059669',
        })),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom' } },
        scales: { y: { beginAtZero: true } },
      },
    };
  }, [wasteAnalysis]);

  if (!wasteAnalysis) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
        Load demo data or upload CSV files to analyze food waste and under-preparation patterns.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="mb-3 text-base font-semibold text-slate-900">
            Waste by Meal Type
          </h3>
          <ChartCanvas
            config={mealTypeChartConfig}
            ariaLabel="Total historical leftovers grouped by meal type and unit"
            testId="chart-waste-mealtype"
          />
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="mb-3 text-base font-semibold text-slate-900">
            Waste Trend by Day of Week
          </h3>
          <ChartCanvas
            config={weekdayChartConfig}
            ariaLabel="Total historical leftovers grouped by weekday and unit"
            testId="chart-waste-weekday"
          />
        </div>
      </div>

      {/* Item Tables */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="mb-3 text-base font-semibold text-slate-900">
            Items with Consistently High Leftovers
          </h3>
          <div className="overflow-x-auto rounded-md border border-slate-200">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-slate-50 text-slate-700">
                <tr>
                  <th className="px-3 py-2 font-semibold">Item (Unit)</th>
                  <th className="px-3 py-2 font-semibold text-right">Avg Leftover</th>
                  <th className="px-3 py-2 font-semibold text-right">Waste %</th>
                  <th className="px-3 py-2 font-semibold text-right">Total Leftover</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {wasteAnalysis.highWasteItems.map((i) => (
                  <tr key={`${i.item}-${i.unit}`}>
                    <td className="px-3 py-2 font-medium text-slate-900">
                      {i.item} ({i.unit})
                    </td>
                    <td className="px-3 py-2 text-right font-mono-tabular">
                      {i.avgLeftover.toFixed(1)} {i.unit}
                    </td>
                    <td className="px-3 py-2 text-right font-mono-tabular">
                      <span
                        className={`font-semibold ${
                          i.wastePct >= 15 ? 'text-red-700' : 'text-amber-700'
                        }`}
                      >
                        {i.wastePct.toFixed(1)}%
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right font-mono-tabular">
                      {i.totalLeftover.toFixed(1)} {i.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="mb-3 text-base font-semibold text-slate-900">
            Frequently Underprepared / Zero-Leftover Items
          </h3>
          <div className="overflow-x-auto rounded-md border border-slate-200">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-slate-50 text-slate-700">
                <tr>
                  <th className="px-3 py-2 font-semibold">Item (Unit)</th>
                  <th className="px-3 py-2 font-semibold text-right">Tight Meals</th>
                  <th className="px-3 py-2 font-semibold text-right">Freq. (%)</th>
                  <th className="px-3 py-2 font-semibold text-right">Avg Consumed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {wasteAnalysis.shortageItems.map((i) => (
                  <tr key={`${i.item}-${i.unit}`}>
                    <td className="px-3 py-2 font-medium text-slate-900">
                      {i.item} ({i.unit})
                    </td>
                    <td className="px-3 py-2 text-right font-mono-tabular">
                      {i.tightCount} / {i.count}
                    </td>
                    <td className="px-3 py-2 text-right font-mono-tabular">
                      <span
                        className={`font-semibold ${
                          i.tightPct >= 20 ? 'text-red-700' : 'text-slate-700'
                        }`}
                      >
                        {i.tightPct.toFixed(1)}%
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right font-mono-tabular">
                      {i.avgCons.toFixed(1)} {i.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Top Waste Meals & Root Causes */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="mb-3 text-base font-semibold text-slate-900">
            Highest-Waste Historical Meals
          </h3>
          <div className="overflow-x-auto rounded-md border border-slate-200">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-slate-50 text-slate-700">
                <tr>
                  <th className="px-3 py-2 font-semibold">Date</th>
                  <th className="px-3 py-2 font-semibold">Meal</th>
                  <th className="px-3 py-2 font-semibold">Menu</th>
                  <th className="px-3 py-2 font-semibold text-right">Attendance</th>
                  <th className="px-3 py-2 font-semibold text-right">Total Waste</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {wasteAnalysis.topWasteMeals.map((m) => (
                  <tr key={`${m.date}-${m.mealType}`}>
                    <td className="px-3 py-2 font-mono-tabular">{m.date}</td>
                    <td className="px-3 py-2">{m.mealType}</td>
                    <td className="px-3 py-2">{m.menu}</td>
                    <td className="px-3 py-2 text-right font-mono-tabular">{m.attendance}</td>
                    <td className="px-3 py-2 text-right font-mono-tabular font-semibold">
                      {formatUnitMap(m.wasteByUnit, 1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="mb-3 text-base font-semibold text-slate-900">
            Root-Cause Insights (Data-Backed)
          </h3>
          <ul className="list-disc space-y-2.5 pl-5 text-sm text-slate-700">
            {wasteAnalysis.causes.map((c, idx) => (
              <li key={idx}>{c}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
