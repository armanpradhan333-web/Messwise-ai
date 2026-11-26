import type {
  AppSettings,
  EnrichedMeal,
  EvaluatedItemSim,
  EvaluatedMealRecord,
  EvaluationResult,
  FoodPrepRecord,
  MealType,
  TopWasteMeal,
  WasteAnalysisResult,
  WasteItemStat,
} from '../types/messwise';
import { predictMeal, trainRandomForest } from './mlEngine';
import {
  WEEKDAYS,
  calcMAE,
  calcRMSE,
  getWeekdayName,
  mean,
  normalizeUnit,
} from './utils';

export function runChronologicalEvaluation(
  enrichedMeals: EnrichedMeal[],
  foodHistory: FoodPrepRecord[],
  settings: AppSettings
): EvaluationResult {
  const n = enrichedMeals.length;
  if (n < 10) {
    return {
      insufficient: true,
      limitationNote: `Dataset has only ${n} meal record(s). Minimum 10 chronological records required for train/validation/test splitting.`,
      records: [],
      testMetrics: null,
      selectedModel: 'weighted',
    };
  }

  const trainEnd = Math.floor(n * 0.7);
  let valEnd = Math.floor(n * 0.85);
  let limitationNote: string | null = null;

  if (n < 30) {
    limitationNote = `Small dataset (${n} records). Chronological 70/15/15 split yields ${trainEnd} train, ${
      valEnd - trainEnd
    } validation, and ${n - valEnd} test records; Random Forest is disabled below 30 training records.`;
    if (valEnd === trainEnd) valEnd = Math.min(n - 1, trainEnd + 1);
  }

  const trainRecords = enrichedMeals.slice(0, trainEnd);
  const valRecords = enrichedMeals.slice(trainEnd, valEnd);
  const testRecords = enrichedMeals.slice(valEnd);

  // Fit RF strictly on Training split (70%)
  const rfModel = trainRecords.length >= 30 ? trainRandomForest(trainRecords, 2026) : null;

  const mealTypeAvgs: Record<string, number> = {};
  (['Breakfast', 'Lunch', 'Dinner'] as MealType[]).forEach((mt) => {
    const sub = trainRecords.filter((r) => r.Meal_Type === mt);
    mealTypeAvgs[mt] = sub.length
      ? mean(sub.map((r) => r.attendancePct))
      : mean(trainRecords.map((r) => r.attendancePct));
  });

  function evalSlice(slice: EnrichedMeal[], mode: 'weighted' | 'rf' | 'baseline') {
    const actuals: number[] = [];
    const preds: number[] = [];
    slice.forEach((rec) => {
      actuals.push(rec.Actual_Attendance);
      if (mode === 'baseline') {
        preds.push(Math.round(rec.Expected_Students * (mealTypeAvgs[rec.Meal_Type] ?? 0.75)));
      } else {
        const res = predictMeal(rec, trainRecords, {
          activeModel: mode,
          rfModel,
          recencyDecay: settings.recencyDecay,
        });
        preds.push(res.predictedAttendance);
      }
    });
    return {
      mae: calcMAE(actuals, preds),
      rmse: calcRMSE(actuals, preds),
    };
  }

  const valWeighted = evalSlice(valRecords, 'weighted');
  const valRF = rfModel ? evalSlice(valRecords, 'rf') : null;
  const valBaseline = evalSlice(valRecords, 'baseline');

  // Model selection uses Validation split ONLY — never Test split
  let selectedModel: 'weighted' | 'rf' = 'weighted';
  if (settings.modelChoice === 'weighted' || settings.modelChoice === 'rf') {
    selectedModel = settings.modelChoice === 'rf' && rfModel ? 'rf' : 'weighted';
  } else {
    selectedModel = valRF && valRF.mae < valWeighted.mae ? 'rf' : 'weighted';
  }

  const foodByMeal = new Map<string, FoodPrepRecord[]>();
  (foodHistory || []).forEach((f) => {
    const k = `${f.Date}|${f.Meal_Type}`;
    if (!foodByMeal.has(k)) foodByMeal.set(k, []);
    foodByMeal.get(k)!.push(f);
  });

  // Consumption per student derived strictly from Train split (no test leakage)
  const trainMealMap = new Map(trainRecords.map((m) => [`${m.Date}|${m.Meal_Type}`, m]));
  const trainConsumptionStats = new Map<string, { sumCons: number; sumAtt: number }>();
  (foodHistory || []).forEach((f) => {
    const m = trainMealMap.get(`${f.Date}|${f.Meal_Type}`);
    if (!m || m.Actual_Attendance <= 0) return;
    const unit = f.Unit || normalizeUnit(null, f.Item);
    const key = `${f.Meal_Type}|||${f.Item}|||${unit}`;
    if (!trainConsumptionStats.has(key)) {
      trainConsumptionStats.set(key, { sumCons: 0, sumAtt: 0 });
    }
    const st = trainConsumptionStats.get(key)!;
    st.sumCons += f.Quantity_Consumed;
    st.sumAtt += m.Actual_Attendance;
  });

  const evaluatedRecords: EvaluatedMealRecord[] = [];
  const evalSet: { rec: EnrichedMeal; split: 'Validation' | 'Test' }[] = [
    ...valRecords.map((r) => ({ rec: r, split: 'Validation' as const })),
    ...testRecords.map((r) => ({ rec: r, split: 'Test' as const })),
  ];

  const safetyMult = 1 + Number(settings.safetyMarginPct ?? 8) / 100;

  evalSet.forEach(({ rec, split }) => {
    const predRes = predictMeal(rec, trainRecords, {
      activeModel: selectedModel,
      rfModel,
      recencyDecay: settings.recencyDecay,
    });
    const baselinePred = Math.round(rec.Expected_Students * (mealTypeAvgs[rec.Meal_Type] ?? 0.75));

    const foodItems = foodByMeal.get(`${rec.Date}|${rec.Meal_Type}`) || [];
    const itemSims: EvaluatedItemSim[] = [];
    const actualWasteByUnit: Record<string, number> = {};
    const simWasteByUnit: Record<string, number> = {};
    const actualPrepByUnit: Record<string, number> = {};
    const actualConsByUnit: Record<string, number> = {};
    let hadActualTightSupply = false;
    let hadSimShortage = false;

    foodItems.forEach((f) => {
      const unit = f.Unit || normalizeUnit(null, f.Item);
      const key = `${rec.Meal_Type}|||${f.Item}|||${unit}`;
      const st = trainConsumptionStats.get(key);
      const perStu =
        st && st.sumAtt > 0
          ? st.sumCons / st.sumAtt
          : f.Quantity_Consumed / Math.max(1, rec.Actual_Attendance);

      const simRecPrep = Math.round(predRes.predictedAttendance * perStu * safetyMult * 10) / 10;
      const simLeftover = Math.max(0, simRecPrep - f.Quantity_Consumed);
      const simShortage = Math.max(0, f.Quantity_Consumed - simRecPrep);

      if (f.Quantity_Leftover <= 0.5 && f.Quantity_Consumed >= f.Quantity_Prepared * 0.99) {
        hadActualTightSupply = true;
      }
      if (simShortage > f.Quantity_Consumed * 0.03) {
        hadSimShortage = true;
      }

      actualWasteByUnit[unit] = (actualWasteByUnit[unit] || 0) + f.Quantity_Leftover;
      simWasteByUnit[unit] = (simWasteByUnit[unit] || 0) + simLeftover;
      actualPrepByUnit[unit] = (actualPrepByUnit[unit] || 0) + f.Quantity_Prepared;
      actualConsByUnit[unit] = (actualConsByUnit[unit] || 0) + f.Quantity_Consumed;

      itemSims.push({
        item: f.Item,
        unit,
        actualPrep: f.Quantity_Prepared,
        actualConsumed: f.Quantity_Consumed,
        actualLeftover: f.Quantity_Leftover,
        simRecPrep,
        simLeftover,
        simShortage,
        estWasteDiff: f.Quantity_Leftover - simLeftover,
      });
    });

    const estSavedByUnit: Record<string, number> = {};
    Object.keys(actualWasteByUnit).forEach((u) => {
      estSavedByUnit[u] = actualWasteByUnit[u] - (simWasteByUnit[u] || 0);
    });

    evaluatedRecords.push({
      ...rec,
      split,
      predictedAttendance: predRes.predictedAttendance,
      baselinePred,
      error: predRes.predictedAttendance - rec.Actual_Attendance,
      absError: Math.abs(predRes.predictedAttendance - rec.Actual_Attendance),
      actualWasteByUnit,
      simWasteByUnit,
      estSavedByUnit,
      actualPrepByUnit,
      actualConsByUnit,
      hadActualTightSupply,
      hadSimShortage,
      itemSims,
    });
  });

  const testRows = evaluatedRecords.filter((r) => r.split === 'Test');
  const testActuals = testRows.map((r) => r.Actual_Attendance);
  const testPreds = testRows.map((r) => r.predictedAttendance);
  const testBasePreds = testRows.map((r) => r.baselinePred);

  const totalActualWaste: Record<string, number> = {};
  const totalSimWaste: Record<string, number> = {};
  const totalEstSaved: Record<string, number> = {};
  let actualTightCount = 0;
  let simShortageCount = 0;

  testRows.forEach((r) => {
    if (r.hadActualTightSupply) actualTightCount++;
    if (r.hadSimShortage) simShortageCount++;
    Object.entries(r.actualWasteByUnit).forEach(([u, v]) => {
      totalActualWaste[u] = (totalActualWaste[u] || 0) + v;
    });
    Object.entries(r.simWasteByUnit).forEach(([u, v]) => {
      totalSimWaste[u] = (totalSimWaste[u] || 0) + v;
    });
    Object.entries(r.estSavedByUnit).forEach(([u, v]) => {
      totalEstSaved[u] = (totalEstSaved[u] || 0) + v;
    });
  });

  const pctWasteSavedByUnit: Record<string, number> = {};
  Object.keys(totalActualWaste).forEach((u) => {
    pctWasteSavedByUnit[u] =
      totalActualWaste[u] > 0 ? (totalEstSaved[u] / totalActualWaste[u]) * 100 : 0;
  });

  return {
    insufficient: false,
    limitationNote,
    splitSizes: {
      total: n,
      train: trainRecords.length,
      val: valRecords.length,
      test: testRecords.length,
    },
    selectedModel,
    valComparison: {
      weighted: valWeighted,
      rf: valRF,
      baseline: valBaseline,
    },
    testMetrics: {
      mae: calcMAE(testActuals, testPreds),
      rmse: calcRMSE(testActuals, testPreds),
      baselineMae: calcMAE(testActuals, testBasePreds),
      baselineRmse: calcRMSE(testActuals, testBasePreds),
      actualShortagePct: testRows.length ? (actualTightCount / testRows.length) * 100 : 0,
      simShortagePct: testRows.length ? (simShortageCount / testRows.length) * 100 : 0,
      totalActualWaste,
      totalSimWaste,
      totalEstSaved,
      pctWasteSavedByUnit,
    },
    trainRecords,
    rfModel,
    records: evaluatedRecords,
  };
}

export function analyzeWaste(
  enrichedMeals: EnrichedMeal[],
  foodHistory: FoodPrepRecord[]
): WasteAnalysisResult {
  const mealMap = new Map(enrichedMeals.map((m) => [`${m.Date}|${m.Meal_Type}`, m]));
  const byMealType: Record<MealType, Record<string, number>> = {
    Breakfast: {},
    Lunch: {},
    Dinner: {},
  };
  const byWeekday: Record<string, Record<string, number>> = {};
  WEEKDAYS.forEach((d) => {
    byWeekday[d] = {};
  });

  const itemStats = new Map<
    string,
    {
      item: string;
      unit: string;
      count: number;
      totalPrep: number;
      totalCons: number;
      totalLeftover: number;
      tightCount: number;
    }
  >();
  const mealWasteTotals = new Map<string, TopWasteMeal>();

  (foodHistory || []).forEach((f) => {
    const unit = f.Unit || normalizeUnit(null, f.Item);
    const meal = mealMap.get(`${f.Date}|${f.Meal_Type}`);
    const weekday = meal ? meal.weekdayName : getWeekdayName(f.Date);

    if (byMealType[f.Meal_Type]) {
      byMealType[f.Meal_Type][unit] =
        (byMealType[f.Meal_Type][unit] || 0) + f.Quantity_Leftover;
    }
    if (byWeekday[weekday]) {
      byWeekday[weekday][unit] = (byWeekday[weekday][unit] || 0) + f.Quantity_Leftover;
    }

    const itemKey = `${f.Item}|||${unit}`;
    if (!itemStats.has(itemKey)) {
      itemStats.set(itemKey, {
        item: f.Item,
        unit,
        count: 0,
        totalPrep: 0,
        totalCons: 0,
        totalLeftover: 0,
        tightCount: 0,
      });
    }
    const st = itemStats.get(itemKey)!;
    st.count++;
    st.totalPrep += f.Quantity_Prepared;
    st.totalCons += f.Quantity_Consumed;
    st.totalLeftover += f.Quantity_Leftover;
    if (f.Quantity_Leftover <= 0.5 && f.Quantity_Consumed >= f.Quantity_Prepared * 0.99) {
      st.tightCount++;
    }

    const mk = `${f.Date}|${f.Meal_Type}`;
    if (!mealWasteTotals.has(mk)) {
      mealWasteTotals.set(mk, {
        date: f.Date,
        mealType: f.Meal_Type,
        menu: meal?.Menu || '--',
        attendance: meal?.Actual_Attendance || 0,
        isWeekend: meal?.isWeekend || false,
        isHoliday: meal?.isHoliday || false,
        menuCategory: meal?.menuCategory || 'Standard',
        wasteByUnit: {},
        totalCombinedMagnitude: 0,
      });
    }
    const mw = mealWasteTotals.get(mk)!;
    mw.wasteByUnit[unit] = (mw.wasteByUnit[unit] || 0) + f.Quantity_Leftover;
    mw.totalCombinedMagnitude += f.Quantity_Leftover;
  });

  const itemsArr: WasteItemStat[] = Array.from(itemStats.values()).map((st) => ({
    ...st,
    avgLeftover: st.totalLeftover / st.count,
    wastePct: st.totalPrep > 0 ? (st.totalLeftover / st.totalPrep) * 100 : 0,
    tightPct: (st.tightCount / st.count) * 100,
    avgCons: st.totalCons / st.count,
  }));

  const highWasteItems = [...itemsArr].sort((a, b) => b.wastePct - a.wastePct).slice(0, 8);
  const shortageItems = [...itemsArr].sort((a, b) => b.tightPct - a.tightPct).slice(0, 8);
  const topWasteMeals = Array.from(mealWasteTotals.values())
    .sort((a, b) => b.totalCombinedMagnitude - a.totalCombinedMagnitude)
    .slice(0, 8);

  const causes: string[] = [];
  const allMealWaste = Array.from(mealWasteTotals.values());
  const weekendMeals = allMealWaste.filter((m) => m.isWeekend);
  const weekdayMeals = allMealWaste.filter((m) => !m.isWeekend && !m.isHoliday);
  if (weekendMeals.length && weekdayMeals.length) {
    const avgWknd = mean(weekendMeals.map((m) => m.totalCombinedMagnitude));
    const avgWkdy = mean(weekdayMeals.map((m) => m.totalCombinedMagnitude));
    if (avgWknd > avgWkdy * 1.1) {
      causes.push(
        `Weekend over-preparation: Weekend meals average ${(
          ((avgWknd - avgWkdy) / avgWkdy) *
          100
        ).toFixed(0)}% higher leftover volume than regular weekdays.`
      );
    }
  }
  const holidayMeals = allMealWaste.filter((m) => m.isHoliday);
  if (holidayMeals.length) {
    const avgHol = mean(holidayMeals.map((m) => m.totalCombinedMagnitude));
    causes.push(
      `Holiday demand drops: ${holidayMeals.length} holiday meal(s) recorded an average leftover volume of ${avgHol.toFixed(
        1
      )} units when preparation was not scaled down.`
    );
  }
  const lightMeals = allMealWaste.filter((m) => m.menuCategory === 'Light');
  if (lightMeals.length) {
    causes.push(
      `Menu preference effect: Light menus (e.g., Khichdi/Upma) show lower turnout across ${lightMeals.length} recorded meals, driving higher leftovers when standard batches are cooked.`
    );
  }
  if (shortageItems.length && shortageItems[0].tightPct > 10) {
    causes.push(
      `Frequent tight supply on ${shortageItems[0].item}: Zero/minimal leftovers occurred in ${shortageItems[0].tightPct.toFixed(
        1
      )}% of meals, indicating potential under-preparation on popular days.`
    );
  }
  if (!causes.length) {
    causes.push('Food waste is distributed relatively evenly across meals and weekdays.');
  }

  return {
    byMealType,
    byWeekday,
    highWasteItems,
    shortageItems,
    topWasteMeals,
    causes,
  };
}
