export type MealType = 'Breakfast' | 'Lunch' | 'Dinner';

export type ConfidenceLevel = 'High' | 'Medium' | 'Low';

export type RiskLevel = 'High' | 'Medium' | 'Low';

export type EventImpact =
  | 'High_Positive'
  | 'Moderate_Positive'
  | 'Neutral'
  | 'Moderate_Negative'
  | 'High_Negative';

export interface MealRecord {
  Date: string;
  Meal_Type: MealType;
  Menu: string;
  Expected_Students: number;
  Actual_Attendance: number;
}

export interface FoodPrepRecord {
  Date: string;
  Meal_Type: MealType;
  Item: string;
  Quantity_Prepared: number;
  Quantity_Consumed: number;
  Quantity_Leftover: number;
  Unit: string;
}

export interface CalendarRecord {
  Date: string;
  Day_Type: string;
  Event: string;
  Attendance_Impact: string;
}

export interface EnrichedMeal extends MealRecord {
  dow: number;
  weekdayName: string;
  menuCategory: string;
  menuTokens: string[];
  attendancePct: number;
  isWeekend: boolean;
  isHoliday: boolean;
  isExam: boolean;
  hasSpecialEvent: boolean;
  impactNum: number;
  eventText: string;
  recentSameMealPct: number | null;
  recentAllPct: number | null;
}

export interface PredictionQuery {
  Date: string;
  Meal_Type: MealType;
  Menu: string;
  Expected_Students: number;
  dow: number;
  weekdayName: string;
  menuCategory: string;
  menuTokens: string[];
  isWeekend: boolean;
  isHoliday: boolean;
  isExam: boolean;
  hasSpecialEvent: boolean;
  impactNum: number;
  recentSameMealPct: number | null;
  recentAllPct: number | null;
}

export interface SimilarMealMatch extends EnrichedMeal {
  weightShare: number;
}

export interface PredictionResult {
  modelName: string;
  predictedPct: number;
  predictedAttendance: number;
  confidenceLow: number;
  confidenceHigh: number;
  confidenceLevel: ConfidenceLevel;
  stdPct?: number;
  nEff?: number;
  isFallback: boolean;
  warning: string | null;
  topMatches: SimilarMealMatch[];
  factors: string[];
}

export interface AppSettings {
  eligiblePop: number;
  safetyMarginPct: number;
  shortageThresholdPct: number;
  highWasteThresholdPct: number;
  modelChoice: 'auto' | 'weighted' | 'rf';
  recencyDecay: number;
  adaptiveMargin: boolean;
}

export interface FoodRecommendationItem {
  key: string;
  item: string;
  unit: string;
  recordCount: number;
  consPerStudent: number;
  expectedConsumption: number;
  upperDemand: number;
  safetyMarginPct: number;
  originalRecommended: number;
  adjustedQty: number;
  expectedLeftover: number;
  expectedShortage: number;
  wastePct: number;
  shortageRisk: RiskLevel;
  wasteRisk: RiskLevel;
  overallRiskLabel: string;
  overallRiskTone: 'safe' | 'warn' | 'danger';
  reason: string;
}

export interface UnitTotals {
  recommended: number;
  adjusted: number;
  expectedDemand: number;
  leftover: number;
  shortage: number;
}

export interface PrepAlert {
  level: 'success' | 'warn' | 'danger';
  text: string;
}

export interface PrepPlanResult {
  items: FoodRecommendationItem[];
  unitTotals: Record<string, UnitTotals>;
  alerts: PrepAlert[];
  explanations: string[];
}

export interface EvaluatedItemSim {
  item: string;
  unit: string;
  actualPrep: number;
  actualConsumed: number;
  actualLeftover: number;
  simRecPrep: number;
  simLeftover: number;
  simShortage: number;
  estWasteDiff: number;
}

export interface EvaluatedMealRecord extends EnrichedMeal {
  split: 'Validation' | 'Test';
  predictedAttendance: number;
  baselinePred: number;
  error: number;
  absError: number;
  actualWasteByUnit: Record<string, number>;
  simWasteByUnit: Record<string, number>;
  estSavedByUnit: Record<string, number>;
  actualPrepByUnit: Record<string, number>;
  actualConsByUnit: Record<string, number>;
  hadActualTightSupply: boolean;
  hadSimShortage: boolean;
  itemSims: EvaluatedItemSim[];
}

export interface EvaluationResult {
  insufficient: boolean;
  limitationNote: string | null;
  splitSizes?: {
    total: number;
    train: number;
    val: number;
    test: number;
  };
  selectedModel: 'weighted' | 'rf';
  valComparison?: {
    weighted: { mae: number; rmse: number };
    rf: { mae: number; rmse: number } | null;
    baseline: { mae: number; rmse: number };
  };
  testMetrics: {
    mae: number;
    rmse: number;
    baselineMae: number;
    baselineRmse: number;
    actualShortagePct: number;
    simShortagePct: number;
    totalActualWaste: Record<string, number>;
    totalSimWaste: Record<string, number>;
    totalEstSaved: Record<string, number>;
    pctWasteSavedByUnit: Record<string, number>;
  } | null;
  trainRecords?: EnrichedMeal[];
  rfModel?: { predict: (q: PredictionQuery) => { predictedAttendance: number; predictedPct: number; confidenceLow: number; confidenceHigh: number; confidenceLevel: ConfidenceLevel; modelName: string; stdPct: number; isFallback: false } } | null;
  records: EvaluatedMealRecord[];
}

export interface WasteItemStat {
  item: string;
  unit: string;
  count: number;
  totalPrep: number;
  totalCons: number;
  totalLeftover: number;
  tightCount: number;
  avgLeftover: number;
  wastePct: number;
  tightPct: number;
  avgCons: number;
}

export interface TopWasteMeal {
  date: string;
  mealType: MealType;
  menu: string;
  attendance: number;
  isWeekend: boolean;
  isHoliday: boolean;
  menuCategory: string;
  wasteByUnit: Record<string, number>;
  totalCombinedMagnitude: number;
}

export interface WasteAnalysisResult {
  byMealType: Record<MealType, Record<string, number>>;
  byWeekday: Record<string, Record<string, number>>;
  highWasteItems: WasteItemStat[];
  shortageItems: WasteItemStat[];
  topWasteMeals: TopWasteMeal[];
  causes: string[];
}

export type DatasetType = 'meals' | 'food' | 'calendar';

export interface ValidationIssue {
  rowIndex: number;
  rowNum: number;
  field: string;
  type: string;
  rawValue: unknown;
  message: string;
}

export interface ValidationStats {
  totalRows: number;
  validCount: number;
  issueCount: number;
  invalidDateCount: number;
  missingValueCount: number;
  duplicateCount: number;
  inconsistentUnitCount: number;
}

export interface ValidationResult<T> {
  validRows: T[];
  issues: ValidationIssue[];
  stats: ValidationStats;
}

export interface StagedUpload<T> {
  fileName: string;
  headers: string[];
  rawRows: Record<string, string>[];
  mapping: Record<string, string>;
  excluded: Set<number>;
  validation: ValidationResult<T> | null;
}
