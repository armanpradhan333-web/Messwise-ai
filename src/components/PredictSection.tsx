import type { FormEvent } from 'react';
import type { EventImpact, MealType, PredictionResult } from '../types/messwise';

export interface PredictFormState {
  date: string;
  mealType: MealType;
  menu: string;
  eligibleStudents: number;
  isWeekend: boolean;
  isHoliday: boolean;
  isExam: boolean;
  hasSpecialEvent: boolean;
  eventImpact: EventImpact;
}

interface PredictSectionProps {
  form: PredictFormState;
  onChangeForm: (patch: Partial<PredictFormState>) => void;
  onSubmit: () => void;
  prediction: PredictionResult | null;
  hasData: boolean;
}

const MENU_PRESETS = [
  { label: 'Paneer Special', menu: 'Paneer Butter Masala, Jeera Rice, Dal Tadka, Roti' },
  { label: 'Veg Biryani', menu: 'Veg Biryani, Raita, Mix Veg Curry' },
  { label: 'Standard Lunch', menu: 'Steamed Rice, Sambar, Aloo Gobi, Dal Fry' },
  { label: 'Light Khichdi', menu: 'Khichdi, Curd, Papad' },
  { label: 'South Indian Breakfast', menu: 'Masala Dosa, Sambar, Chutney, Poha' },
];

export function PredictSection({
  form,
  onChangeForm,
  onSubmit,
  prediction,
  hasData,
}: PredictSectionProps) {
  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit();
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
      {/* Form */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-5">
        <h3 className="text-base font-semibold text-slate-900">
          Upcoming Meal Parameters
        </h3>
        <p className="mt-1 text-sm text-slate-600">
          Configure meal context to forecast student attendance and food demand.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="pred-date" className="block text-xs font-semibold text-slate-700">
                Date
              </label>
              <input
                id="pred-date"
                type="date"
                required
                value={form.date}
                onChange={(e) => onChangeForm({ date: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="pred-meal-type" className="block text-xs font-semibold text-slate-700">
                Meal Type
              </label>
              <select
                id="pred-meal-type"
                value={form.mealType}
                onChange={(e) => onChangeForm({ mealType: e.target.value as MealType })}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="Breakfast">Breakfast</option>
                <option value="Lunch">Lunch</option>
                <option value="Dinner">Dinner</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="pred-menu" className="block text-xs font-semibold text-slate-700">
              Menu
            </label>
            <input
              id="pred-menu"
              type="text"
              required
              placeholder="e.g., Veg Biryani, Raita, Paneer Butter Masala"
              value={form.menu}
              onChange={(e) => onChangeForm({ menu: e.target.value })}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {MENU_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => onChangeForm({ menu: p.menu })}
                  className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-emerald-400 hover:bg-emerald-50"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="pred-eligible" className="block text-xs font-semibold text-slate-700">
              Eligible Student Population
            </label>
            <input
              id="pred-eligible"
              type="number"
              min={10}
              max={10000}
              step={1}
              required
              value={form.eligibleStudents}
              onChange={(e) =>
                onChangeForm({ eligibleStudents: Number(e.target.value) || 100 })
              }
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono-tabular text-slate-900"
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isWeekend}
                onChange={(e) => onChangeForm({ isWeekend: e.target.checked })}
              />
              <span>Weekend (Sat / Sun)</span>
            </label>

            <label className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isHoliday}
                onChange={(e) => onChangeForm({ isHoliday: e.target.checked })}
              />
              <span>Holiday / Vacation</span>
            </label>

            <label className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isExam}
                onChange={(e) => onChangeForm({ isExam: e.target.checked })}
              />
              <span>Examinations Active</span>
            </label>

            <label className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={form.hasSpecialEvent}
                onChange={(e) => onChangeForm({ hasSpecialEvent: e.target.checked })}
              />
              <span>Special Campus Event</span>
            </label>
          </div>

          {form.hasSpecialEvent && (
            <div>
              <label htmlFor="pred-event-impact" className="block text-xs font-semibold text-slate-700">
                Event Attendance Impact
              </label>
              <select
                id="pred-event-impact"
                value={form.eventImpact}
                onChange={(e) =>
                  onChangeForm({ eventImpact: e.target.value as EventImpact })
                }
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="High_Positive">High Positive (Fest / Guest Meal)</option>
                <option value="Moderate_Positive">Moderate Positive</option>
                <option value="Neutral">Neutral</option>
                <option value="Moderate_Negative">Moderate Negative</option>
                <option value="High_Negative">High Negative</option>
              </select>
            </div>
          )}

          <button
            type="submit"
            disabled={!hasData}
            className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            Generate Prediction
          </button>
        </form>
      </div>

      {/* Forecast & Explainability Output */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-7">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-base font-semibold text-slate-900">
            Forecast &amp; Explainability
          </h3>
          <span className="text-xs font-medium text-slate-500">
            {prediction ? prediction.modelName : 'Awaiting Forecast'}
          </span>
        </div>

        {!prediction ? (
          <div className="mt-4 rounded-md border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-600">
            Load a dataset and click <strong>Generate Prediction</strong> to view the forecast, confidence range, factor breakdown, and matching historical meals.
          </div>
        ) : (
          <div className="mt-4 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-emerald-200 bg-emerald-50/70 p-4">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-emerald-900">
                  Predicted Attendance
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-mono-tabular text-3xl font-bold text-slate-900" data-testid="out-pred-students">
                    {prediction.predictedAttendance} Students
                  </span>
                  <span className="font-mono-tabular text-base font-semibold text-emerald-800">
                    ({(prediction.predictedPct * 100).toFixed(1)}%)
                  </span>
                </div>
              </div>

              <div className="space-y-1 text-xs text-slate-700">
                <div>
                  <strong>Confidence Range:</strong>{' '}
                  <span className="font-mono-tabular">
                    {prediction.confidenceLow} – {prediction.confidenceHigh} students
                  </span>
                </div>
                <div>
                  <strong>Confidence Level:</strong>{' '}
                  <span
                    className={`font-semibold ${
                      prediction.confidenceLevel === 'High'
                        ? 'text-emerald-700'
                        : prediction.confidenceLevel === 'Medium'
                        ? 'text-amber-700'
                        : 'text-red-700'
                    }`}
                  >
                    {prediction.confidenceLevel}
                  </span>
                </div>
                <div>
                  <strong>Model Used:</strong> {prediction.modelName}
                </div>
              </div>
            </div>

            {prediction.warning && (
              <div className="rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
                {prediction.warning}
              </div>
            )}

            <div>
              <h4 className="text-sm font-semibold text-slate-900">
                Why this prediction? (Factor Breakdown)
              </h4>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-slate-700">
                {prediction.factors.map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ul>
            </div>

            <div>
              <h4 className="mb-2 text-sm font-semibold text-slate-900">
                Most Similar Historical Meals Driving Prediction
              </h4>
              <div className="overflow-x-auto rounded-md border border-slate-200">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="bg-slate-50 text-slate-700">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Date</th>
                      <th className="px-3 py-2 font-semibold">Day</th>
                      <th className="px-3 py-2 font-semibold">Menu</th>
                      <th className="px-3 py-2 font-semibold">Conditions</th>
                      <th className="px-3 py-2 font-semibold">Attendance</th>
                      <th className="px-3 py-2 font-semibold">Weight</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {!prediction.topMatches.length ? (
                      <tr>
                        <td colSpan={6} className="px-3 py-4 text-center text-slate-500">
                          No matching historical records available.
                        </td>
                      </tr>
                    ) : (
                      prediction.topMatches.map((m) => {
                        const conds = [
                          m.isWeekend ? 'Weekend' : 'Weekday',
                          m.isHoliday ? 'Holiday' : null,
                          m.isExam ? 'Exam' : null,
                          m.hasSpecialEvent ? 'Event' : null,
                        ]
                          .filter(Boolean)
                          .join(' · ');
                        return (
                          <tr key={`${m.Date}-${m.Meal_Type}`}>
                            <td className="px-3 py-2 font-mono-tabular">{m.Date}</td>
                            <td className="px-3 py-2">{m.weekdayName.slice(0, 3)}</td>
                            <td className="px-3 py-2">{m.Menu}</td>
                            <td className="px-3 py-2 text-slate-600">{conds}</td>
                            <td className="px-3 py-2 font-mono-tabular">
                              {m.Actual_Attendance} ({(m.attendancePct * 100).toFixed(0)}%)
                            </td>
                            <td className="px-3 py-2 font-mono-tabular">
                              {m.weightShare.toFixed(1)}%
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
