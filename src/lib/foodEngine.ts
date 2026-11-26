import type {
  AppSettings,
  ConfidenceLevel,
  EnrichedMeal,
  FoodPrepRecord,
  FoodRecommendationItem,
  PredictionQuery,
  PredictionResult,
  PrepAlert,
  PrepPlanResult,
  RiskLevel,
  UnitTotals,
} from '../types/messwise';
import {
  classifyMenuCategory,
  daysBetween,
  mean,
  normalizeUnit,
  stdDev,
} from './utils';

export function evaluatePreparedQuantity(params: {
  preparedQty: number;
  expectedConsumption: number;
  upperDemand: number;
  confidenceLevel: ConfidenceLevel;
  shortageThreshPct?: number;
  highWasteThreshPct?: number;
  medWasteThreshPct?: number;
}) {
  const {
    preparedQty,
    expectedConsumption,
    upperDemand,
    confidenceLevel,
    shortageThreshPct = 3,
    highWasteThreshPct = 15,
    medWasteThreshPct = 8,
  } = params;

  const expectedLeftover = Math.max(preparedQty - expectedConsumption, 0);
  const expectedShortage = Math.max(expectedConsumption - preparedQty, 0);
  const wastePct = preparedQty > 0 ? (expectedLeftover / preparedQty) * 100 : 0;

  let shortageRisk: RiskLevel = 'Low';
  if (
    expectedShortage > expectedConsumption * (shortageThreshPct / 100) ||
    preparedQty < expectedConsumption
  ) {
    shortageRisk = 'High';
  } else if (preparedQty < upperDemand || confidenceLevel === 'Low') {
    shortageRisk = 'Medium';
  }

  let wasteRisk: RiskLevel = 'Low';
  if (wastePct >= highWasteThreshPct) {
    wasteRisk = 'High';
  } else if (wastePct >= medWasteThreshPct) {
    wasteRisk = 'Medium';
  }

  // Safety rule: never label a meal as Low Risk / Safe if prediction uncertainty is high
  let overallRiskLabel = 'Low Risk';
  let overallRiskTone: 'safe' | 'warn' | 'danger' = 'safe';
  if (shortageRisk === 'High') {
    overallRiskLabel = 'High Shortage Risk';
    overallRiskTone = 'danger';
  } else if (wasteRisk === 'High') {
    overallRiskLabel = 'High Waste Risk';
    overallRiskTone = 'warn';
  } else if (confidenceLevel === 'Low') {
    overallRiskLabel = 'Uncertain (Low Confidence)';
    overallRiskTone = 'warn';
  } else if (shortageRisk === 'Medium' || wasteRisk === 'Medium') {
    overallRiskLabel = 'Moderate Risk';
    overallRiskTone = 'warn';
  }

  return {
    expectedLeftover,
    expectedShortage,
    wastePct,
    shortageRisk,
    wasteRisk,
    overallRiskLabel,
    overallRiskTone,
  };
}

export function buildRecommendations(params: {
  query: PredictionQuery;
  prediction: PredictionResult;
  mealsHistory: EnrichedMeal[];
  foodHistory: FoodPrepRecord[];
  settings: AppSettings;
  manualAdjustments?: Record<string, number>;
}): PrepPlanResult {
  const {
    query,
    prediction,
    mealsHistory,
    foodHistory,
    settings,
    manualAdjustments = {},
  } = params;

  if (!foodHistory.length || !mealsHistory.length) {
    return {
      items: [],
      unitTotals: {},
      alerts: [{ level: 'warn', text: 'No historical food preparation records available.' }],
      explanations: [],
    };
  }

  const mealAttendanceMap = new Map<string, EnrichedMeal>();
  mealsHistory.forEach((m) => {
    mealAttendanceMap.set(`${m.Date}|${m.Meal_Type}`, m);
  });

  interface ItemEntry extends FoodPrepRecord {
    actualAttendance: number;
    menuCategory: string;
    perStudent: number;
  }

  const itemGroups = new Map<
    string,
    { item: string; unit: string; sameMealRows: ItemEntry[]; allRows: ItemEntry[] }
  >();

  foodHistory.forEach((f) => {
    if (query.Date && f.Date >= query.Date) return;
    const meal = mealAttendanceMap.get(`${f.Date}|${f.Meal_Type}`);
    if (!meal || meal.Actual_Attendance <= 0) return;

    const unit = f.Unit || normalizeUnit(null, f.Item);
    const key = `${f.Item}|||${unit}`;
    if (!itemGroups.has(key)) {
      itemGroups.set(key, { item: f.Item, unit, sameMealRows: [], allRows: [] });
    }
    const perStu = f.Quantity_Consumed / meal.Actual_Attendance;
    const entry: ItemEntry = {
      ...f,
      actualAttendance: meal.Actual_Attendance,
      menuCategory: classifyMenuCategory(meal.Menu),
      perStudent: perStu,
    };
    const grp = itemGroups.get(key)!;
    grp.allRows.push(entry);
    if (f.Meal_Type === query.Meal_Type) {
      grp.sameMealRows.push(entry);
    }
  });

  let relevantGroups = Array.from(itemGroups.values()).filter((g) => g.sameMealRows.length > 0);
  let usedCrossMealFallback = false;
  if (!relevantGroups.length) {
    relevantGroups = Array.from(itemGroups.values());
    usedCrossMealFallback = true;
  }

  const baseMarginPct = Number(settings.safetyMarginPct ?? 8);
  const adaptiveEnabled = Boolean(settings.adaptiveMargin ?? true);
  const shortageThreshPct = Number(settings.shortageThresholdPct ?? 3);
  const highWasteThreshPct = Number(settings.highWasteThresholdPct ?? 15);
  const medWasteThreshPct = Math.max(5, Math.round(highWasteThreshPct * 0.55));

  const predAtt = prediction.predictedAttendance;
  const upperAtt = prediction.confidenceHigh;
  const attUncertaintyPct = predAtt > 0 ? Math.max(0, ((upperAtt - predAtt) / predAtt) * 100) : 15;

  const items: FoodRecommendationItem[] = [];
  const explanations: string[] = [];
  const alerts: PrepAlert[] = [];

  if (prediction.confidenceLevel === 'Low') {
    alerts.push({
      level: 'warn',
      text: `Low Prediction Confidence (${prediction.confidenceLevel}): Meal cannot be marked Low Risk / Safe. Monitor live headcount closely.`,
    });
  }
  if (usedCrossMealFallback) {
    alerts.push({
      level: 'warn',
      text: `No item records found specifically for ${query.Meal_Type}; using overall item consumption averages.`,
    });
  }

  relevantGroups.forEach((grp) => {
    const rows = grp.sameMealRows.length ? grp.sameMealRows : grp.allRows;
    let sumW = 0;
    let sumConsW = 0;
    const perStuArr: number[] = [];

    rows.forEach((r) => {
      const daysAgo = query.Date ? Math.max(0, Math.abs(daysBetween(r.Date, query.Date))) : 0;
      const w = (r.menuCategory === query.menuCategory ? 1.5 : 1.0) * Math.exp(-0.01 * daysAgo);
      sumW += w;
      sumConsW += w * r.perStudent;
      perStuArr.push(r.perStudent);
    });

    const consPerStudent = sumW > 0 ? sumConsW / sumW : mean(perStuArr);
    const itemStd = stdDev(perStuArr);
    const itemCV = consPerStudent > 0 ? itemStd / consPerStudent : 0.1;

    const expectedConsumption = predAtt * consPerStudent;
    const upperDemand = upperAtt * consPerStudent;

    let appliedMarginPct = baseMarginPct;
    if (adaptiveEnabled) {
      const uncertaintyAdd = Math.min(12, Math.round(attUncertaintyPct * 0.35 + itemCV * 20));
      appliedMarginPct = Math.min(35, Math.max(baseMarginPct, uncertaintyAdd));
    }

    const originalRecommended =
      Math.round(expectedConsumption * (1 + appliedMarginPct / 100) * 10) / 10;
    const key = `${grp.item}|||${grp.unit}`;
    const manualVal = manualAdjustments[key];
    const adjustedQty =
      manualVal !== undefined && Number.isFinite(manualVal)
        ? Math.max(0, manualVal)
        : originalRecommended;

    const evalMetrics = evaluatePreparedQuantity({
      preparedQty: adjustedQty,
      expectedConsumption,
      upperDemand,
      confidenceLevel: prediction.confidenceLevel,
      shortageThreshPct,
      highWasteThreshPct,
      medWasteThreshPct,
    });

    const reason = `${grp.item} (${grp.unit}): Based on ${rows.length} ${
      grp.sameMealRows.length ? query.Meal_Type : 'historical'
    } records (${consPerStudent.toFixed(3)} ${grp.unit}/student) × ${predAtt} predicted students = ${expectedConsumption.toFixed(
      1
    )} ${grp.unit} demand + ${appliedMarginPct}% safety margin.`;
    explanations.push(reason);

    items.push({
      key,
      item: grp.item,
      unit: grp.unit,
      recordCount: rows.length,
      consPerStudent,
      expectedConsumption,
      upperDemand,
      safetyMarginPct: appliedMarginPct,
      originalRecommended,
      adjustedQty,
      ...evalMetrics,
      reason,
    });
  });

  const unitTotals: Record<string, UnitTotals> = {};
  items.forEach((it) => {
    if (!unitTotals[it.unit]) {
      unitTotals[it.unit] = {
        recommended: 0,
        adjusted: 0,
        expectedDemand: 0,
        leftover: 0,
        shortage: 0,
      };
    }
    unitTotals[it.unit].recommended += it.originalRecommended;
    unitTotals[it.unit].adjusted += it.adjustedQty;
    unitTotals[it.unit].expectedDemand += it.expectedConsumption;
    unitTotals[it.unit].leftover += it.expectedLeftover;
    unitTotals[it.unit].shortage += it.expectedShortage;
  });

  const highShortageItems = items.filter((i) => i.shortageRisk === 'High');
  const highWasteItems = items.filter((i) => i.wasteRisk === 'High');
  if (highShortageItems.length) {
    alerts.push({
      level: 'danger',
      text: `High Shortage Risk on ${highShortageItems.length} item(s): ${highShortageItems
        .map((i) => i.item)
        .join(', ')}. Prepared qty is below expected demand.`,
    });
  }
  if (highWasteItems.length) {
    alerts.push({
      level: 'warn',
      text: `High Waste Risk on ${highWasteItems.length} item(s): ${highWasteItems
        .map((i) => `${i.item} (${i.wastePct.toFixed(1)}%)`)
        .join(', ')}.`,
    });
  }
  if (!highShortageItems.length && !highWasteItems.length && prediction.confidenceLevel !== 'Low') {
    alerts.push({
      level: 'success',
      text: `Preparation quantities are balanced within configured waste (${highWasteThreshPct}%) and shortage (${shortageThreshPct}%) thresholds.`,
    });
  }

  return { items, unitTotals, alerts, explanations };
}
