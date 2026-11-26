import type {
  CalendarRecord,
  ConfidenceLevel,
  EnrichedMeal,
  EventImpact,
  MealRecord,
  MealType,
  PredictionQuery,
  PredictionResult,
} from '../types/messwise';
import {
  classifyMenuCategory,
  createRNG,
  daysBetween,
  extractMenuTokens,
  getDayOfWeek,
  getWeekdayName,
  isWeekendDate,
  jaccardSimilarity,
  mealSortKey,
  mean,
  stdDev,
} from './utils';

function parseCalendarFlags(calRow: CalendarRecord | undefined, date: string) {
  const isWeekend = isWeekendDate(date) || /weekend/i.test(calRow?.Day_Type || '');
  const dayType = (calRow?.Day_Type || (isWeekend ? 'Weekend' : 'Working_Day')).toLowerCase();
  const eventText = (calRow?.Event || '').toLowerCase();
  const impactStr = String(calRow?.Attendance_Impact || 'Neutral');

  const isHoliday =
    /holiday|vacation|break|off/.test(dayType) ||
    /holiday|vacation|diwali|break/.test(eventText);
  const isExam =
    /exam|test|mid-sem|end-sem/.test(dayType) ||
    /exam|mid-sem|end-sem/.test(eventText);
  const hasSpecialEvent =
    /special|fest|cultural|alumni/.test(dayType) ||
    /fest|cultural|alumni|celebration/.test(eventText);

  const impactMap: Record<string, number> = {
    High_Positive: 2,
    Moderate_Positive: 1,
    Neutral: 0,
    Moderate_Negative: -1,
    High_Negative: -2,
  };
  let impactNum = impactMap[impactStr];
  if (impactNum === undefined) {
    const n = parseFloat(impactStr);
    impactNum = Number.isFinite(n) ? n : isHoliday ? -2 : isExam ? -1 : hasSpecialEvent ? 1 : 0;
  }

  return {
    isWeekend,
    isHoliday,
    isExam,
    hasSpecialEvent,
    impactNum,
    eventText: calRow?.Event || 'Regular Day',
  };
}

/** Merge Meals + Calendar into chronological feature-enriched records */
export function enrichMeals(meals: MealRecord[], calendar: CalendarRecord[]): EnrichedMeal[] {
  const calMap = new Map((calendar || []).map((c) => [c.Date, c]));
  const sorted = [...meals].sort((a, b) =>
    mealSortKey(a.Date, a.Meal_Type).localeCompare(mealSortKey(b.Date, b.Meal_Type))
  );

  const enriched: EnrichedMeal[] = sorted.map((m) => {
    const cal = calMap.get(m.Date);
    const flags = parseCalendarFlags(cal, m.Date);
    const pct = m.Expected_Students > 0 ? m.Actual_Attendance / m.Expected_Students : 0.75;
    return {
      ...m,
      dow: getDayOfWeek(m.Date),
      weekdayName: getWeekdayName(m.Date),
      menuCategory: classifyMenuCategory(m.Menu),
      menuTokens: extractMenuTokens(m.Menu),
      attendancePct: Math.max(0.05, Math.min(1.05, pct)),
      ...flags,
      recentSameMealPct: null,
      recentAllPct: null,
    };
  });

  // Strictly causal lag features (only prior records before current index)
  for (let i = 0; i < enriched.length; i++) {
    const cur = enriched[i];
    const priorSameMeal: number[] = [];
    const priorAll: number[] = [];
    for (let j = i - 1; j >= 0 && priorAll.length < 15; j--) {
      priorAll.push(enriched[j].attendancePct);
      if (enriched[j].Meal_Type === cur.Meal_Type && priorSameMeal.length < 5) {
        priorSameMeal.push(enriched[j].attendancePct);
      }
    }
    cur.recentSameMealPct = priorSameMeal.length ? mean(priorSameMeal) : null;
    cur.recentAllPct = priorAll.length ? mean(priorAll) : null;
  }

  return enriched;
}

export interface BuildQueryParams {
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

export function buildQuery(params: BuildQueryParams, priorRecords: EnrichedMeal[]): PredictionQuery {
  const impactMap: Record<EventImpact, number> = {
    High_Positive: 2,
    Moderate_Positive: 1,
    Neutral: 0,
    Moderate_Negative: -1,
    High_Negative: -2,
  };
  const impactNum = params.hasSpecialEvent
    ? impactMap[params.eventImpact] ?? 1
    : params.isHoliday
    ? -2
    : params.isExam
    ? -1
    : 0;

  const prior = (priorRecords || []).filter((r) => r.Date < params.date);
  const sameMealPrior = prior.filter((r) => r.Meal_Type === params.mealType).slice(-5);
  const allPrior = prior.slice(-15);

  return {
    Date: params.date,
    Meal_Type: params.mealType,
    Menu: params.menu,
    Expected_Students: params.eligibleStudents,
    dow: getDayOfWeek(params.date),
    weekdayName: getWeekdayName(params.date),
    menuCategory: classifyMenuCategory(params.menu),
    menuTokens: extractMenuTokens(params.menu),
    isWeekend: Boolean(params.isWeekend),
    isHoliday: Boolean(params.isHoliday),
    isExam: Boolean(params.isExam),
    hasSpecialEvent: Boolean(params.hasSpecialEvent),
    impactNum,
    recentSameMealPct: sameMealPrior.length ? mean(sameMealPrior.map((r) => r.attendancePct)) : null,
    recentAllPct: allPrior.length ? mean(allPrior.map((r) => r.attendancePct)) : null,
  };
}

export function predictWeighted(
  query: PredictionQuery,
  trainRecords: EnrichedMeal[],
  options: { recencyDecay?: number } = {}
): PredictionResult {
  const decay = options.recencyDecay ?? 0.015;
  const sameMealRecords = trainRecords.filter((r) => r.Meal_Type === query.Meal_Type);

  if (sameMealRecords.length < 3) {
    const fallbackPool = trainRecords.length ? trainRecords : [];
    const fallbackPct = fallbackPool.length ? mean(fallbackPool.map((r) => r.attendancePct)) : 0.72;
    const pred = Math.round(query.Expected_Students * fallbackPct);
    const margin = Math.round(query.Expected_Students * 0.15);
    return {
      modelName: 'Fallback Baseline (Insufficient Matching History)',
      predictedPct: fallbackPct,
      predictedAttendance: pred,
      confidenceLow: Math.max(0, pred - margin),
      confidenceHigh: Math.min(query.Expected_Students, pred + margin),
      confidenceLevel: 'Low',
      isFallback: true,
      warning: `Only ${sameMealRecords.length} historical ${query.Meal_Type} record(s) found. Using low-confidence fallback.`,
      topMatches: [],
      factors: [
        `Insufficient historical data for ${query.Meal_Type} (${sameMealRecords.length} record(s)).`,
        `Applied fallback attendance rate of ${(fallbackPct * 100).toFixed(1)}%.`,
      ],
    };
  }

  const scored = sameMealRecords.map((rec) => {
    let sim = 1.0;
    if (rec.dow === query.dow) sim += 2.0;
    else if (rec.isWeekend === query.isWeekend) sim += 0.9;

    if (rec.isHoliday === query.isHoliday) sim += query.isHoliday ? 3.5 : 0.8;
    else sim *= 0.25;

    if (rec.isExam === query.isExam) sim += query.isExam ? 2.5 : 0.5;
    else sim *= 0.55;

    if (rec.hasSpecialEvent === query.hasSpecialEvent) {
      if (query.hasSpecialEvent && Math.sign(rec.impactNum) === Math.sign(query.impactNum)) {
        sim += 2.8;
      } else {
        sim += 0.4;
      }
    } else if (query.hasSpecialEvent) {
      sim *= 0.4;
    }

    if (rec.menuCategory === query.menuCategory) sim += 1.4;
    const tokenSim = jaccardSimilarity(rec.menuTokens, query.menuTokens);
    sim += tokenSim * 2.5;

    const deltaDays = Math.max(0, Math.abs(daysBetween(rec.Date, query.Date)));
    const recency = Math.exp(-decay * deltaDays);

    const weight = Math.max(0.01, sim * (0.35 + 0.65 * recency));
    return { rec, weight };
  });

  const sumW = scored.reduce((s, x) => s + x.weight, 0);
  const sumW2 = scored.reduce((s, x) => s + x.weight * x.weight, 0);
  const weightedPct = scored.reduce((s, x) => s + x.weight * x.rec.attendancePct, 0) / sumW;

  let adjustedPct = weightedPct;
  const matchedHoliday = sameMealRecords.some((r) => r.isHoliday === query.isHoliday);
  const matchedEvent = sameMealRecords.some((r) => r.hasSpecialEvent === query.hasSpecialEvent);
  const factors: string[] = [];

  if (query.isHoliday && !matchedHoliday) {
    adjustedPct *= 0.78;
    factors.push('No prior holiday records found for this meal; applied conservative -22% holiday adjustment.');
  }
  if (query.hasSpecialEvent && !matchedEvent) {
    const factor = query.impactNum > 0 ? 1.08 : query.impactNum < 0 ? 0.85 : 1.0;
    adjustedPct *= factor;
    factors.push('No matching historical special event; applied contextual event impact scaling.');
  }

  adjustedPct = Math.max(0.1, Math.min(1.0, adjustedPct));

  const wVar =
    scored.reduce((s, x) => s + x.weight * (x.rec.attendancePct - weightedPct) ** 2, 0) / sumW;
  const wStd = Math.sqrt(Math.max(0.0004, wVar));
  const nEff = sumW2 > 0 ? (sumW * sumW) / sumW2 : 1;

  const predStudents = Math.round(query.Expected_Students * adjustedPct);
  const halfBand = Math.round(query.Expected_Students * 1.645 * wStd);

  let confidenceLevel: ConfidenceLevel = 'High';
  if (nEff < 5 || wStd > 0.11 || (query.isHoliday && !matchedHoliday)) {
    confidenceLevel = 'Low';
  } else if (nEff < 12 || wStd > 0.065) {
    confidenceLevel = 'Medium';
  }

  const topMatches = [...scored]
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 5)
    .map((x) => ({
      ...x.rec,
      weightShare: (x.weight / sumW) * 100,
    }));

  const mealAvg = mean(sameMealRecords.map((r) => r.attendancePct));
  factors.unshift(
    `Weighted average across ${sameMealRecords.length} ${query.Meal_Type} records (baseline avg ${(mealAvg * 100).toFixed(1)}%).`
  );
  factors.push(
    `Day pattern: ${query.weekdayName} (${query.isWeekend ? 'Weekend' : 'Weekday'}) · Menu category: ${query.menuCategory}.`
  );
  factors.push(
    `Effective matched sample size: ${nEff.toFixed(1)} records · Weighted std dev: ${(wStd * 100).toFixed(1)}%.`
  );
  if (query.recentSameMealPct !== null) {
    factors.push(
      `Recent 5-${query.Meal_Type} trend: ${(query.recentSameMealPct * 100).toFixed(1)}% attendance.`
    );
  }

  return {
    modelName: 'Weighted Historical Model',
    predictedPct: adjustedPct,
    predictedAttendance: predStudents,
    confidenceLow: Math.max(0, predStudents - halfBand),
    confidenceHigh: Math.min(query.Expected_Students, predStudents + halfBand),
    confidenceLevel,
    stdPct: wStd,
    nEff,
    isFallback: false,
    warning:
      confidenceLevel === 'Low'
        ? 'High variance or sparse matching historical conditions; treat forecast cautiously.'
        : null,
    topMatches,
    factors,
  };
}

interface TreeLeaf {
  leaf: true;
  val: number;
}
interface TreeSplit {
  leaf: false;
  feat: number;
  thresh: number;
  left: TreeNode;
  right: TreeNode;
}
type TreeNode = TreeLeaf | TreeSplit;

export interface RandomForestModel {
  predict: (query: PredictionQuery) => {
    modelName: string;
    predictedPct: number;
    predictedAttendance: number;
    confidenceLow: number;
    confidenceHigh: number;
    confidenceLevel: ConfidenceLevel;
    stdPct: number;
    isFallback: false;
  };
}

export function trainRandomForest(trainRecords: EnrichedMeal[], seed = 42): RandomForestModel | null {
  if (trainRecords.length < 30) return null;

  const globalMean = mean(trainRecords.map((r) => r.attendancePct));
  const catSums: Record<string, number> = {};
  const catCounts: Record<string, number> = {};
  trainRecords.forEach((r) => {
    catSums[r.menuCategory] = (catSums[r.menuCategory] || 0) + r.attendancePct;
    catCounts[r.menuCategory] = (catCounts[r.menuCategory] || 0) + 1;
  });
  const menuEncoding: Record<string, number> = {};
  Object.keys(catSums).forEach((k) => {
    menuEncoding[k] = (catSums[k] + 5 * globalMean) / (catCounts[k] + 5);
  });

  function toFeatures(rec: EnrichedMeal | PredictionQuery): number[] {
    return [
      rec.Meal_Type === 'Breakfast' ? 1 : 0,
      rec.Meal_Type === 'Lunch' ? 1 : 0,
      rec.Meal_Type === 'Dinner' ? 1 : 0,
      rec.dow,
      rec.isWeekend ? 1 : 0,
      rec.isHoliday ? 1 : 0,
      rec.isExam ? 1 : 0,
      rec.hasSpecialEvent ? 1 : 0,
      rec.impactNum || 0,
      menuEncoding[rec.menuCategory] ?? globalMean,
      rec.recentSameMealPct ?? globalMean,
      rec.recentAllPct ?? globalMean,
    ];
  }

  const X = trainRecords.map(toFeatures);
  const y = trainRecords.map((r) => r.attendancePct);
  const rng = createRNG(seed);
  const n = X.length;
  const numFeatures = X[0].length;
  const mtry = Math.max(3, Math.ceil(Math.sqrt(numFeatures)));
  const nTrees = 24;
  const maxDepth = 5;
  const minLeaf = 3;

  function buildTree(indices: number[], depth: number): TreeNode {
    const vals = indices.map((i) => y[i]);
    const nodeMean = mean(vals);
    if (depth >= maxDepth || indices.length < minLeaf * 2) {
      return { leaf: true, val: nodeMean };
    }

    const featPool = Array.from({ length: numFeatures }, (_, i) => i);
    for (let i = featPool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [featPool[i], featPool[j]] = [featPool[j], featPool[i]];
    }
    const selectedFeats = featPool.slice(0, mtry);

    let bestGain = 1e-7;
    let bestFeat = -1;
    let bestThresh = 0;
    let bestLeft: number[] = [];
    let bestRight: number[] = [];

    const totalSSE = vals.reduce((s, v) => s + (v - nodeMean) ** 2, 0);

    selectedFeats.forEach((f) => {
      const pairs = indices
        .map((idx) => ({ x: X[idx][f], y: y[idx], idx }))
        .sort((a, b) => a.x - b.x);
      let leftSum = 0;
      let leftCount = 0;
      const totalSum = pairs.reduce((s, p) => s + p.y, 0);

      for (let k = 0; k < pairs.length - 1; k++) {
        leftSum += pairs[k].y;
        leftCount++;
        if (pairs[k].x === pairs[k + 1].x) continue;
        const rightCount = pairs.length - leftCount;
        if (leftCount < minLeaf || rightCount < minLeaf) continue;

        const rightSum = totalSum - leftSum;
        const leftMean = leftSum / leftCount;
        const rightMean = rightSum / rightCount;
        const score =
          leftCount * leftMean * leftMean +
          rightCount * rightMean * rightMean -
          pairs.length * nodeMean * nodeMean;
        if (score > bestGain && totalSSE > 0) {
          bestGain = score;
          bestFeat = f;
          bestThresh = (pairs[k].x + pairs[k + 1].x) / 2;
          bestLeft = pairs.slice(0, k + 1).map((p) => p.idx);
          bestRight = pairs.slice(k + 1).map((p) => p.idx);
        }
      }
    });

    if (bestFeat === -1) {
      return { leaf: true, val: nodeMean };
    }

    return {
      leaf: false,
      feat: bestFeat,
      thresh: bestThresh,
      left: buildTree(bestLeft, depth + 1),
      right: buildTree(bestRight, depth + 1),
    };
  }

  function predictTree(tree: TreeNode, row: number[]): number {
    let node = tree;
    while (!node.leaf) {
      node = row[node.feat] <= node.thresh ? node.left : node.right;
    }
    return node.val;
  }

  const trees: TreeNode[] = [];
  for (let t = 0; t < nTrees; t++) {
    const boot = Array.from({ length: n }, () => Math.floor(rng() * n));
    trees.push(buildTree(boot, 0));
  }

  return {
    predict(query: PredictionQuery) {
      const feat = toFeatures(query);
      const preds = trees.map((tree) => predictTree(tree, feat));
      const pct = Math.max(0.1, Math.min(1.0, mean(preds)));
      const std = Math.max(0.025, stdDev(preds));
      const predStudents = Math.round(query.Expected_Students * pct);
      const halfBand = Math.round(query.Expected_Students * 1.645 * std);

      return {
        modelName: 'Random Forest Regression (24 Trees)',
        predictedPct: pct,
        predictedAttendance: predStudents,
        confidenceLow: Math.max(0, predStudents - halfBand),
        confidenceHigh: Math.min(query.Expected_Students, predStudents + halfBand),
        confidenceLevel: std > 0.08 ? 'Low' : std > 0.045 ? 'Medium' : 'High',
        stdPct: std,
        isFallback: false,
      };
    },
  };
}

export function predictMeal(
  query: PredictionQuery,
  trainRecords: EnrichedMeal[],
  options: {
    activeModel?: 'weighted' | 'rf';
    rfModel?: RandomForestModel | null;
    recencyDecay?: number;
  } = {}
): PredictionResult {
  const weightedRes = predictWeighted(query, trainRecords, options);
  const modelChoice = options.activeModel || 'weighted';

  if (modelChoice === 'rf' && trainRecords.length >= 30 && !weightedRes.isFallback) {
    const rf = options.rfModel || trainRandomForest(trainRecords);
    if (rf) {
      const rfRes = rf.predict(query);
      return {
        ...weightedRes,
        ...rfRes,
        factors: [
          `Random Forest ensemble (24 CART trees) trained on ${trainRecords.length} prior records.`,
          ...weightedRes.factors.slice(1),
        ],
        warning:
          rfRes.confidenceLevel === 'Low'
            ? 'Elevated variance across Random Forest trees; review confidence interval carefully.'
            : null,
      };
    }
  }
  return weightedRes;
}
