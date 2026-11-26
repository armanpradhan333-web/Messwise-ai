import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeDate,
  normalizeMealType,
  normalizeUnit,
  parseQuantityAndUnit,
} from './utils';
import { generateSyntheticDataset } from './syntheticData';
import { autoMapColumns, validateDataset } from './csvHandler';
import { buildQuery, enrichMeals, predictMeal, predictWeighted } from './mlEngine';
import { buildRecommendations, evaluatePreparedQuantity } from './foodEngine';
import { analyzeWaste, runChronologicalEvaluation } from './evaluation';
import type { AppSettings } from '../types/messwise';

const DEFAULT_SETTINGS: AppSettings = {
  eligiblePop: 500,
  safetyMarginPct: 8,
  shortageThresholdPct: 3,
  highWasteThresholdPct: 15,
  modelChoice: 'auto',
  recencyDecay: 0.015,
  adaptiveMargin: true,
};

test('date, meal type, and unit normalization', () => {
  assert.equal(normalizeDate('2026-09-15'), '2026-09-15');
  assert.equal(normalizeDate('15/09/2026'), '2026-09-15');
  assert.equal(normalizeDate('2026-02-30'), null);
  assert.equal(normalizeMealType('breakfast'), 'Breakfast');
  assert.equal(normalizeMealType('LUNCH'), 'Lunch');
  assert.equal(normalizeUnit('litres', 'Curry'), 'L');
  assert.equal(normalizeUnit('kgs', 'Rice'), 'kg');
  const parsed = parseQuantityAndUnit('42.5 L');
  assert.equal(parsed.value, 42.5);
  assert.equal(parsed.unit, 'L');
});

test('synthetic dataset is deterministic and spans 95 days (285 meals)', () => {
  const a = generateSyntheticDataset();
  const b = generateSyntheticDataset();
  assert.equal(a.meals.length, 285);
  assert.equal(a.calendar.length, 95);
  assert.deepEqual(a.meals[0], b.meals[0]);
  assert.deepEqual(a.foodPrep[10], b.foodPrep[10]);
  const units = new Set(a.foodPrep.map((r) => r.Unit));
  assert.ok(units.has('kg'));
  assert.ok(units.has('L'));
});

test('CSV validation catches invalid dates, missing values, duplicates, and inconsistent units without silent deletion', () => {
  const headers = [
    'date',
    'meal',
    'food_item',
    'prepared',
    'consumed',
    'leftover',
    'unit',
  ];
  const mapping = autoMapColumns('food', headers);
  const rawRows = [
    {
      date: '2026-09-01',
      meal: 'Lunch',
      food_item: 'Rice',
      prepared: '80',
      consumed: '74',
      leftover: '6',
      unit: 'kg',
    },
    {
      date: '2026-09-01',
      meal: 'Lunch',
      food_item: 'Rice',
      prepared: '80',
      consumed: '74',
      leftover: '6',
      unit: 'kg',
    }, // duplicate
    {
      date: 'not-a-date',
      meal: 'Lunch',
      food_item: 'Rice',
      prepared: '50',
      consumed: '45',
      leftover: '5',
      unit: 'L',
    }, // bad date + inconsistent unit
    {
      date: '2026-09-02',
      meal: 'Dinner',
      food_item: '',
      prepared: '-5',
      consumed: '10',
      leftover: '0',
      unit: 'kg',
    }, // missing item + negative prepared
  ];

  const res = validateDataset('food', rawRows, mapping);
  assert.equal(res.validRows.length, 1);
  assert.ok(res.stats.duplicateCount >= 1);
  assert.ok(res.stats.invalidDateCount >= 1);
  assert.ok(res.stats.inconsistentUnitCount >= 1);
  assert.ok(res.stats.missingValueCount >= 2);
  assert.ok(res.issues.length >= 4);

  // Excluding flagged rows keeps only valid row cleanly
  const excluded = new Set([1, 2, 3]);
  const resAfter = validateDataset('food', rawRows, mapping, excluded);
  assert.equal(resAfter.validRows.length, 1);
  assert.equal(resAfter.issues.length, 0);
});

test('ML prediction uses fallback warning on sparse history and accurate predictions on full dataset', () => {
  const demo = generateSyntheticDataset();
  const enriched = enrichMeals(demo.meals, demo.calendar);

  // Sparse test (< 3 matching records)
  const sparseQuery = buildQuery(
    {
      date: '2026-11-20',
      mealType: 'Lunch',
      menu: 'Veg Biryani',
      eligibleStudents: 500,
      isWeekend: false,
      isHoliday: false,
      isExam: false,
      hasSpecialEvent: false,
      eventImpact: 'Neutral',
    },
    enriched.slice(0, 2)
  );
  const fallbackRes = predictWeighted(sparseQuery, enriched.slice(0, 2));
  assert.equal(fallbackRes.isFallback, true);
  assert.equal(fallbackRes.confidenceLevel, 'Low');

  // Full dataset prediction
  const fullQuery = buildQuery(
    {
      date: '2026-11-20',
      mealType: 'Lunch',
      menu: 'Veg Biryani, Raita, Paneer Curry, Rice',
      eligibleStudents: 500,
      isWeekend: false,
      isHoliday: false,
      isExam: false,
      hasSpecialEvent: false,
      eventImpact: 'Neutral',
    },
    enriched
  );
  const fullRes = predictMeal(fullQuery, enriched, { activeModel: 'weighted' });
  assert.equal(fullRes.isFallback, false);
  assert.ok(fullRes.predictedAttendance > 350 && fullRes.predictedAttendance <= 500);
  assert.ok(fullRes.confidenceLow <= fullRes.predictedAttendance);
  assert.ok(fullRes.confidenceHigh >= fullRes.predictedAttendance);
  assert.equal(fullRes.topMatches.length, 5);
});

test('food preparation recommendations separate units and respect low-confidence safety rule', () => {
  const demo = generateSyntheticDataset();
  const enriched = enrichMeals(demo.meals, demo.calendar);
  const query = buildQuery(
    {
      date: '2026-11-20',
      mealType: 'Lunch',
      menu: 'Veg Biryani, Raita',
      eligibleStudents: 500,
      isWeekend: false,
      isHoliday: false,
      isExam: false,
      hasSpecialEvent: false,
      eventImpact: 'Neutral',
    },
    enriched
  );
  const pred = predictMeal(query, enriched, { activeModel: 'weighted' });
  const plan = buildRecommendations({
    query,
    prediction: pred,
    mealsHistory: enriched,
    foodHistory: demo.foodPrep,
    settings: DEFAULT_SETTINGS,
  });

  assert.ok(plan.unitTotals.kg.adjusted > 0);
  assert.ok(plan.unitTotals.L.adjusted > 0);

  // Verify waste/shortage math & low-confidence guard
  const lowConfEval = evaluatePreparedQuantity({
    preparedQty: 100,
    expectedConsumption: 95,
    upperDemand: 105,
    confidenceLevel: 'Low',
  });
  assert.equal(lowConfEval.expectedLeftover, 5);
  assert.equal(lowConfEval.expectedShortage, 0);
  assert.notEqual(lowConfEval.overallRiskLabel, 'Low Risk');
});

test('chronological 70/15/15 evaluation runs cleanly without leakage and beats naive baseline on demo dataset', () => {
  const demo = generateSyntheticDataset();
  const enriched = enrichMeals(demo.meals, demo.calendar);
  const ev = runChronologicalEvaluation(enriched, demo.foodPrep, DEFAULT_SETTINGS);

  assert.equal(ev.insufficient, false);
  assert.ok(ev.splitSizes);
  assert.equal(ev.splitSizes.train + ev.splitSizes.val + ev.splitSizes.test, 285);
  assert.ok(ev.testMetrics);
  assert.ok(ev.testMetrics.mae < ev.testMetrics.baselineMae);

  const waste = analyzeWaste(enriched, demo.foodPrep);
  assert.ok(waste.highWasteItems.length > 0);
  assert.ok(waste.causes.length > 0);
});
