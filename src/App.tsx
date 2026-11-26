import { useCallback, useEffect, useMemo, useState } from 'react';
import { Menu, X } from 'lucide-react';
import type {
  AppSettings,
  CalendarRecord,
  DatasetType,
  EnrichedMeal,
  FoodPrepRecord,
  MealRecord,
  PredictionQuery,
  PredictionResult,
  StagedUpload,
} from './types/messwise';
import {
  addDays,
  downloadCSV,
  formatUnitMap,
  isWeekendDate,
} from './lib/utils';
import { DEMO_SEED, generateSyntheticDataset } from './lib/syntheticData';
import {
  autoMapColumns,
  getMissingRequiredMappings,
  parseCSVFile,
  validateDataset,
} from './lib/csvHandler';
import { buildQuery, enrichMeals, predictMeal } from './lib/mlEngine';
import { buildRecommendations } from './lib/foodEngine';
import { analyzeWaste, runChronologicalEvaluation } from './lib/evaluation';
import { DashboardSection } from './components/DashboardSection';
import { UploadSection, type StagingState } from './components/UploadSection';
import { PredictSection, type PredictFormState } from './components/PredictSection';
import { PrepPlanSection } from './components/PrepPlanSection';
import { WasteAnalysisSection } from './components/WasteAnalysisSection';
import { HistoricalSection } from './components/HistoricalSection';
import { SettingsSection } from './components/SettingsSection';

const SETTINGS_KEY = 'messwise_ai_settings_v1';

const DEFAULT_SETTINGS: AppSettings = {
  eligiblePop: 500,
  safetyMarginPct: 8,
  shortageThresholdPct: 3,
  highWasteThresholdPct: 15,
  modelChoice: 'auto',
  recencyDecay: 0.015,
  adaptiveMargin: true,
};

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'upload', label: 'Upload Data' },
  { id: 'predict', label: 'Predict Upcoming Meal' },
  { id: 'prep-plan', label: 'Food Preparation Plan' },
  { id: 'waste-analysis', label: 'Waste Analysis' },
  { id: 'historical', label: 'Historical Performance' },
  { id: 'settings', label: 'Settings' },
] as const;

type SectionId = (typeof NAV_ITEMS)[number]['id'];

function loadStoredSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'warn' | 'error';
}

export default function App() {
  const [activeSection, setActiveSection] = useState<SectionId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [settings, setSettings] = useState<AppSettings>(() => loadStoredSettings());
  const [isSynthetic, setIsSynthetic] = useState(false);
  const [meals, setMeals] = useState<MealRecord[]>([]);
  const [foodPrep, setFoodPrep] = useState<FoodPrepRecord[]>([]);
  const [calendar, setCalendar] = useState<CalendarRecord[]>([]);

  const [staging, setStaging] = useState<StagingState>({
    meals: null,
    food: null,
    calendar: null,
  });

  const [quickMealKey, setQuickMealKey] = useState<string>('custom');
  const [manualAdjustments, setManualAdjustments] = useState<Record<string, number>>({});
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [predictForm, setPredictForm] = useState<PredictFormState>(() => ({
    date: todayIso,
    mealType: 'Lunch',
    menu: 'Veg Biryani, Raita, Paneer Curry, Rice',
    eligibleStudents: loadStoredSettings().eligiblePop,
    isWeekend: isWeekendDate(todayIso),
    isHoliday: false,
    isExam: false,
    hasSpecialEvent: false,
    eventImpact: 'Neutral',
  }));

  const [predictionState, setPredictionState] = useState<{
    query: PredictionQuery;
    prediction: PredictionResult;
  } | null>(null);

  const pushToast = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  // Derived analytical computations
  const enrichedMeals = useMemo<EnrichedMeal[]>(() => {
    if (!meals.length) return [];
    return enrichMeals(meals, calendar);
  }, [meals, calendar]);

  const evalResult = useMemo(() => {
    if (!enrichedMeals.length) return null;
    return runChronologicalEvaluation(enrichedMeals, foodPrep, settings);
  }, [enrichedMeals, foodPrep, settings]);

  const wasteAnalysis = useMemo(() => {
    if (!enrichedMeals.length) return null;
    return analyzeWaste(enrichedMeals, foodPrep);
  }, [enrichedMeals, foodPrep]);

  const runPrediction = useCallback(
    (
      formState: PredictFormState,
      pool: EnrichedMeal[],
      currentEval: ReturnType<typeof runChronologicalEvaluation> | null,
      currentSettings: AppSettings
    ) => {
      if (!pool.length) {
        setPredictionState(null);
        return;
      }
      const priorPool = pool.filter((r) => r.Date < formState.date);
      const usablePool = priorPool.length ? priorPool : pool;

      const query = buildQuery(formState, usablePool);
      const activeModel = currentEval?.selectedModel || 'weighted';
      const prediction = predictMeal(query, usablePool, {
        activeModel,
        rfModel: activeModel === 'rf' ? currentEval?.rfModel : null,
        recencyDecay: currentSettings.recencyDecay,
      });

      setPredictionState({ query, prediction });
    },
    []
  );

  // Re-run active forecast whenever dataset, evaluation model, or settings change
  useEffect(() => {
    if (!enrichedMeals.length) {
      setPredictionState(null);
      return;
    }
    runPrediction(predictForm, enrichedMeals, evalResult, settings);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enrichedMeals, evalResult, settings]);

  const prepPlan = useMemo(() => {
    if (!predictionState || !enrichedMeals.length) return null;
    return buildRecommendations({
      query: predictionState.query,
      prediction: predictionState.prediction,
      mealsHistory: enrichedMeals,
      foodHistory: foodPrep,
      settings,
      manualAdjustments,
    });
  }, [predictionState, enrichedMeals, foodPrep, settings, manualAdjustments]);

  const saveSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const handleLoadDemo = useCallback(() => {
    const demo = generateSyntheticDataset();
    setIsSynthetic(true);
    setMeals(demo.meals);
    setFoodPrep(demo.foodPrep);
    setCalendar(demo.calendar);
    setManualAdjustments({});
    setQuickMealKey('custom');

    const lastDate = demo.meals[demo.meals.length - 1].Date;
    const nextDate = addDays(lastDate, 1);
    setPredictForm({
      date: nextDate,
      mealType: 'Lunch',
      menu: 'Veg Biryani, Raita, Paneer Curry, Rice',
      eligibleStudents: 500,
      isWeekend: isWeekendDate(nextDate),
      isHoliday: false,
      isExam: false,
      hasSpecialEvent: false,
      eventImpact: 'Neutral',
    });

    pushToast('Loaded 95-day deterministic synthetic demonstration dataset.');
  }, [pushToast]);

  // Support optional ?autostart=1 query param
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' && !meals.length) {
      handleLoadDemo();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resetDataOnly = useCallback(() => {
    setIsSynthetic(false);
    setMeals([]);
    setFoodPrep([]);
    setCalendar([]);
    setManualAdjustments({});
    setQuickMealKey('custom');
    setPredictionState(null);
    setStaging({ meals: null, food: null, calendar: null });
  }, []);

  const handleFullReset = useCallback(() => {
    localStorage.removeItem(SETTINGS_KEY);
    saveSettings({ ...DEFAULT_SETTINGS });
    resetDataOnly();
    pushToast('Application completely reset.');
  }, [pushToast, resetDataOnly, saveSettings]);

  const handleQuickMealSelect = (val: string) => {
    setQuickMealKey(val);
    if (!enrichedMeals.length) return;
    if (val === 'custom') {
      runPrediction(predictForm, enrichedMeals, evalResult, settings);
      return;
    }
    const found = enrichedMeals.find((m) => `${m.Date}|${m.Meal_Type}` === val);
    if (found) {
      const nextForm: PredictFormState = {
        date: found.Date,
        mealType: found.Meal_Type,
        menu: found.Menu,
        eligibleStudents: found.Expected_Students,
        isWeekend: found.isWeekend,
        isHoliday: found.isHoliday,
        isExam: found.isExam,
        hasSpecialEvent: found.hasSpecialEvent,
        eventImpact:
          found.impactNum >= 2
            ? 'High_Positive'
            : found.impactNum === 1
            ? 'Moderate_Positive'
            : found.impactNum <= -2
            ? 'High_Negative'
            : found.impactNum === -1
            ? 'Moderate_Negative'
            : 'Neutral',
      };
      setPredictForm(nextForm);
      setManualAdjustments({});
      runPrediction(nextForm, enrichedMeals, evalResult, settings);
    }
  };

  // CSV Upload & Validation Handlers
  const runValidationForStaging = useCallback((nextStaging: StagingState): StagingState => {
    const validateOne = <T extends MealRecord | FoodPrepRecord | CalendarRecord>(
      type: DatasetType,
      st: StagedUpload<T> | null
    ): StagedUpload<T> | null => {
      if (!st) return null;
      const missing = getMissingRequiredMappings(type, st.mapping);
      if (missing.length) return { ...st, validation: null };
      const validation = validateDataset<T>(type, st.rawRows, st.mapping, st.excluded);
      return { ...st, validation };
    };

    return {
      meals: validateOne('meals', nextStaging.meals),
      food: validateOne('food', nextStaging.food),
      calendar: validateOne('calendar', nextStaging.calendar),
    };
  }, []);

  const handleFileSelected = async (type: DatasetType, file: File) => {
    if (isSynthetic) {
      resetDataOnly();
      pushToast(
        'Synthetic demo data cleared so it is never mixed with real uploaded CSV files.',
        'warn'
      );
    }
    try {
      const parsed = await parseCSVFile(file);
      const mapping = autoMapColumns(type, parsed.headers);
      const stagedObj: StagedUpload<never> = {
        fileName: file.name,
        headers: parsed.headers,
        rawRows: parsed.rows,
        mapping,
        excluded: new Set<number>(),
        validation: null,
      };
      setStaging((prev) =>
        runValidationForStaging({
          ...prev,
          [type]: stagedObj,
        })
      );
      pushToast(`Parsed ${parsed.rows.length} rows from ${file.name}.`);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to parse CSV file.', 'error');
    }
  };

  const handleUpdateMapping = (type: DatasetType, field: string, column: string) => {
    setStaging((prev) => {
      const target = prev[type];
      if (!target) return prev;
      return runValidationForStaging({
        ...prev,
        [type]: {
          ...target,
          mapping: { ...target.mapping, [field]: column },
        },
      });
    });
  };

  const handleFixCell = (
    type: DatasetType,
    rowIndex: number,
    field: string,
    value: string
  ) => {
    setStaging((prev) => {
      const target = prev[type];
      if (!target) return prev;
      const nextRows = target.rawRows.map((r, i) =>
        i === rowIndex ? { ...r, [field]: value } : r
      );
      return runValidationForStaging({
        ...prev,
        [type]: { ...target, rawRows: nextRows },
      });
    });
    pushToast('Updated cell value and re-validated.');
  };

  const handleExcludeRow = (type: DatasetType, rowIndex: number) => {
    setStaging((prev) => {
      const target = prev[type];
      if (!target) return prev;
      const nextExcl = new Set(target.excluded);
      nextExcl.add(rowIndex);
      return runValidationForStaging({
        ...prev,
        [type]: { ...target, excluded: nextExcl },
      });
    });
  };

  const handleExcludeAllInvalid = () => {
    setStaging((prev) => {
      const exclOne = <T extends MealRecord | FoodPrepRecord | CalendarRecord>(
        st: StagedUpload<T> | null
      ): StagedUpload<T> | null => {
        if (!st || !st.validation) return st;
        const nextExcl = new Set(st.excluded);
        st.validation.issues.forEach((iss) => nextExcl.add(iss.rowIndex));
        return { ...st, excluded: nextExcl };
      };
      return runValidationForStaging({
        meals: exclOne(prev.meals),
        food: exclOne(prev.food),
        calendar: exclOne(prev.calendar),
      });
    });
    pushToast('Flagged rows excluded from import.');
  };

  const handleCommitStaged = () => {
    const mRows = staging.meals?.validation?.validRows || [];
    const fRows = staging.food?.validation?.validRows || [];
    const cRows = staging.calendar?.validation?.validRows || [];

    if (!mRows.length) {
      pushToast('Valid Meals.csv records are required before committing.', 'error');
      return;
    }
    if (!fRows.length) {
      pushToast('Valid Food_Preparation.csv records are required before committing.', 'error');
      return;
    }

    setIsSynthetic(false);
    setMeals(mRows);
    setFoodPrep(fRows);
    setCalendar(cRows);
    setManualAdjustments({});
    setQuickMealKey('custom');

    const latest = mRows[mRows.length - 1];
    if (latest) {
      const nextDate = addDays(latest.Date, 1);
      setPredictForm({
        date: nextDate,
        mealType: latest.Meal_Type,
        menu: latest.Menu,
        eligibleStudents: latest.Expected_Students,
        isWeekend: isWeekendDate(nextDate),
        isHoliday: false,
        isExam: false,
        hasSpecialEvent: false,
        eventImpact: 'Neutral',
      });
    }

    pushToast(`Committed ${mRows.length} meal records and ${fRows.length} food preparation rows.`);
    setActiveSection('dashboard');
  };

  const handleDownloadSamples = () => {
    const sample = generateSyntheticDataset();
    downloadCSV('Meals_sample.csv', sample.meals.slice(0, 45) as unknown as Record<string, unknown>[]);
    downloadCSV(
      'Food_Preparation_sample.csv',
      sample.foodPrep.slice(0, 160) as unknown as Record<string, unknown>[]
    );
    downloadCSV(
      'Calendar_sample.csv',
      sample.calendar.slice(0, 15) as unknown as Record<string, unknown>[]
    );
    pushToast('Downloaded sample CSV templates.');
  };

  const handleExportPrepCSV = () => {
    if (!prepPlan || !predictionState) return;
    const rows = prepPlan.items.map((it) => ({
      Date: predictionState.query.Date,
      Meal_Type: predictionState.query.Meal_Type,
      Predicted_Attendance: predictionState.prediction.predictedAttendance,
      Item: it.item,
      Unit: it.unit,
      Historical_Consumption_Per_Student: it.consPerStudent.toFixed(4),
      Expected_Demand: it.expectedConsumption.toFixed(1),
      Safety_Margin_Pct: it.safetyMarginPct,
      Original_Recommended_Qty: it.originalRecommended.toFixed(1),
      Adjusted_Prepared_Qty: it.adjustedQty.toFixed(1),
      Expected_Leftover: it.expectedLeftover.toFixed(1),
      Expected_Shortage: it.expectedShortage.toFixed(1),
      Risk_Status: it.overallRiskLabel,
    }));
    downloadCSV(
      `MessWise_Prep_Plan_${predictionState.query.Date}_${predictionState.query.Meal_Type}.csv`,
      rows
    );
    pushToast('Food preparation plan exported to CSV.');
  };

  const handleExportHistoryCSV = () => {
    if (!evalResult || !evalResult.records.length) return;
    const rows = evalResult.records.map((r) => ({
      Date: r.Date,
      Meal_Type: r.Meal_Type,
      Split: r.split,
      Predicted_Attendance: r.predictedAttendance,
      Actual_Attendance: r.Actual_Attendance,
      Prediction_Error: r.error,
      Baseline_Prediction: r.baselinePred,
      Actual_Prepared: formatUnitMap(r.actualPrepByUnit, 1),
      Actual_Consumed: formatUnitMap(r.actualConsByUnit, 1),
      Actual_Leftover: formatUnitMap(r.actualWasteByUnit, 1),
      Simulated_AI_Leftover: formatUnitMap(r.simWasteByUnit, 1),
      Estimated_Potential_Saved: formatUnitMap(r.estSavedByUnit, 1),
    }));
    downloadCSV('MessWise_Historical_Evaluation.csv', rows);
    pushToast('Historical evaluation exported to CSV.');
  };

  const recentMealsForSelector = useMemo(
    () => enrichedMeals.slice(-15).reverse(),
    [enrichedMeals]
  );

  const activeTitle =
    NAV_ITEMS.find((n) => n.id === activeSection)?.label || 'Dashboard';

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-slate-900 text-white transition-transform duration-150 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Primary Navigation"
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div>
            <h1 className="text-lg font-bold tracking-tight text-white">
              MessWise AI
            </h1>
            <p className="text-xs text-slate-400">Food-Waste Predictor</p>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-md p-1 text-slate-300 hover:bg-slate-800 lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {NAV_ITEMS.map((item) => {
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveSection(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`flex w-full items-center rounded-lg px-3.5 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-emerald-600 text-white font-semibold'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="space-y-2 border-t border-slate-800 p-4">
          <div className="text-xs font-medium text-slate-300">
            {!enrichedMeals.length
              ? 'Dataset: Not loaded'
              : isSynthetic
              ? `Demo Data (${enrichedMeals.length} meals)`
              : `Live CSV (${enrichedMeals.length} meals)`}
          </div>
          <button
            type="button"
            onClick={handleLoadDemo}
            className="w-full rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
          >
            Load Demo Dataset
          </button>
          <button
            type="button"
            onClick={handleFullReset}
            className="w-full rounded-lg border border-slate-700 bg-transparent px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
          >
            Reset App
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-3.5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-md border border-slate-200 p-1.5 text-slate-700 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h2 className="text-lg font-semibold text-slate-900 whitespace-nowrap">
              {activeTitle}
            </h2>
          </div>

          <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto sm:gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-2 sm:flex-initial">
              <label
                htmlFor="quick-meal-select"
                className="text-xs font-medium text-slate-600 whitespace-nowrap shrink-0"
              >
                Active Meal:
              </label>
              <select
                id="quick-meal-select"
                value={quickMealKey}
                onChange={(e) => handleQuickMealSelect(e.target.value)}
                className="min-w-0 flex-1 truncate rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 sm:w-56 sm:flex-initial"
              >
                <option value="custom">Upcoming Meal Forecast (Form)</option>
                {recentMealsForSelector.map((m) => (
                  <option
                    key={`${m.Date}|${m.Meal_Type}`}
                    value={`${m.Date}|${m.Meal_Type}`}
                  >
                    {m.Date} — {m.Meal_Type} ({m.Menu.slice(0, 26)})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleLoadDemo}
              className="whitespace-nowrap rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Load Demo Dataset
            </button>
          </div>
        </header>

        {/* Synthetic Data Mode Banner */}
        {isSynthetic && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 px-6 py-2 text-xs text-amber-900 sm:flex-nowrap">
            <div className="min-w-0 flex-1">
              <strong>Demonstration Mode (Synthetic Data):</strong> Displaying deterministic synthetic records (Seed:{' '}
              <code className="rounded bg-amber-100 px-1 py-0.5 font-mono-tabular">{DEMO_SEED}</code>). Do not interpret as real operational data.
            </div>
            <button
              type="button"
              onClick={() => {
                resetDataOnly();
                pushToast('Synthetic demo data removed. Upload your CSV files to continue.');
              }}
              className="shrink-0 whitespace-nowrap rounded-md border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100"
            >
              Remove Synthetic Data
            </button>
          </div>
        )}

        {/* Main Workspace */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 p-6">
          {activeSection === 'dashboard' && (
            <DashboardSection
              enrichedMeals={enrichedMeals}
              prediction={predictionState?.prediction || null}
              query={predictionState?.query || null}
              prepPlan={prepPlan}
              evalResult={evalResult}
              onLoadDemo={handleLoadDemo}
              onNavigate={(sec) => setActiveSection(sec as SectionId)}
            />
          )}

          {activeSection === 'upload' && (
            <UploadSection
              staging={staging}
              onFileSelected={handleFileSelected}
              onUpdateMapping={handleUpdateMapping}
              onRevalidate={() => setStaging((prev) => runValidationForStaging(prev))}
              onFixCell={handleFixCell}
              onExcludeRow={handleExcludeRow}
              onExcludeAllInvalid={handleExcludeAllInvalid}
              onCommit={handleCommitStaged}
              onLoadDemo={handleLoadDemo}
              onDownloadSamples={handleDownloadSamples}
            />
          )}

          {activeSection === 'predict' && (
            <PredictSection
              form={predictForm}
              onChangeForm={(patch) => {
                setPredictForm((prev) => {
                  const next = { ...prev, ...patch };
                  if (patch.date) {
                    next.isWeekend = isWeekendDate(patch.date);
                  }
                  return next;
                });
              }}
              onSubmit={() => {
                if (!enrichedMeals.length) {
                  pushToast('Load demo data or upload CSV files first.', 'warn');
                  return;
                }
                setQuickMealKey('custom');
                setManualAdjustments({});
                runPrediction(predictForm, enrichedMeals, evalResult, settings);
                pushToast('Prediction updated across Dashboard and Preparation Plan.');
              }}
              prediction={predictionState?.prediction || null}
              hasData={enrichedMeals.length > 0}
            />
          )}

          {activeSection === 'prep-plan' && (
            <PrepPlanSection
              query={predictionState?.query || null}
              prediction={predictionState?.prediction || null}
              prepPlan={prepPlan}
              safetyMarginPct={settings.safetyMarginPct}
              onChangeSafetyMargin={(val) => {
                const next = { ...settings, safetyMarginPct: val };
                saveSettings(next);
              }}
              onAdjustItem={(key, val) => {
                setManualAdjustments((prev) => ({ ...prev, [key]: val }));
              }}
              onResetAdjustments={() => {
                setManualAdjustments({});
                pushToast('Manual quantity adjustments reset to AI recommendations.');
              }}
              onExportCSV={handleExportPrepCSV}
            />
          )}

          {activeSection === 'waste-analysis' && (
            <WasteAnalysisSection wasteAnalysis={wasteAnalysis} />
          )}

          {activeSection === 'historical' && (
            <HistoricalSection
              evalResult={evalResult}
              onExportHistory={handleExportHistoryCSV}
            />
          )}

          {activeSection === 'settings' && (
            <SettingsSection
              settings={settings}
              onSaveSettings={(next) => {
                saveSettings(next);
                pushToast('Settings saved to localStorage.');
              }}
              onRestoreDefaults={() => {
                saveSettings({ ...DEFAULT_SETTINGS });
                pushToast('Settings restored to defaults.');
              }}
              onFullReset={handleFullReset}
            />
          )}
        </main>
      </div>

      {/* Toast Notifications */}
      <div
        className="fixed top-16 right-5 z-50 flex max-w-sm flex-col gap-2"
        aria-live="polite"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-xs font-medium shadow-md ${
              t.tone === 'error'
                ? 'border-red-300 bg-red-900 text-white'
                : t.tone === 'warn'
                ? 'border-amber-300 bg-amber-900 text-white'
                : 'border-slate-700 bg-slate-900 text-white'
            }`}
          >
            <span>{t.text}</span>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              className="shrink-0 text-slate-300 hover:text-white"
              aria-label="Dismiss notification"
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
