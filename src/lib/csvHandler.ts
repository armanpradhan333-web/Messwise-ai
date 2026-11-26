import Papa from 'papaparse';
import type {
  CalendarRecord,
  DatasetType,
  FoodPrepRecord,
  MealRecord,
  ValidationIssue,
  ValidationResult,
} from '../types/messwise';
import {
  normalizeDate,
  normalizeMealType,
  normalizeUnit,
  parseQuantityAndUnit,
} from './utils';

export interface SchemaDef {
  label: string;
  required: string[];
  optional?: string[];
  aliases: Record<string, string[]>;
}

export const SCHEMAS: Record<DatasetType, SchemaDef> = {
  meals: {
    label: 'Meals.csv',
    required: ['Date', 'Meal_Type', 'Menu', 'Expected_Students', 'Actual_Attendance'],
    aliases: {
      Date: ['date', 'meal_date', 'day'],
      Meal_Type: ['meal_type', 'mealtype', 'meal', 'session'],
      Menu: ['menu', 'items', 'dish', 'food_menu'],
      Expected_Students: ['expected_students', 'eligible_students', 'total_students', 'population', 'expected'],
      Actual_Attendance: ['actual_attendance', 'attendance', 'actual_students', 'headcount', 'present'],
    },
  },
  food: {
    label: 'Food_Preparation.csv',
    required: ['Date', 'Meal_Type', 'Item', 'Quantity_Prepared', 'Quantity_Consumed', 'Quantity_Leftover'],
    optional: ['Unit'],
    aliases: {
      Date: ['date', 'meal_date'],
      Meal_Type: ['meal_type', 'mealtype', 'meal'],
      Item: ['item', 'food_item', 'dish', 'category', 'name'],
      Quantity_Prepared: ['quantity_prepared', 'prepared', 'qty_prepared', 'prep_qty'],
      Quantity_Consumed: ['quantity_consumed', 'consumed', 'qty_consumed', 'used'],
      Quantity_Leftover: ['quantity_leftover', 'leftover', 'qty_leftover', 'waste', 'remaining'],
      Unit: ['unit', 'uom', 'measure'],
    },
  },
  calendar: {
    label: 'Calendar.csv',
    required: ['Date', 'Day_Type', 'Event', 'Attendance_Impact'],
    aliases: {
      Date: ['date', 'calendar_date'],
      Day_Type: ['day_type', 'daytype', 'type', 'category', 'status'],
      Event: ['event', 'occasion', 'remarks', 'description', 'holiday_name'],
      Attendance_Impact: ['attendance_impact', 'impact', 'expected_impact'],
    },
  },
};

function normHeader(h: string): string {
  return String(h || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

export interface ParsedCSV {
  headers: string[];
  rows: Record<string, string>[];
  parseErrors: Papa.ParseError[];
}

export function parseCSVFile(file: File): Promise<ParsedCSV> {
  return new Promise((resolve, reject) => {
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: 'greedy',
      complete: (results) => {
        if (results.errors && results.errors.length && !results.data.length) {
          reject(new Error(`Failed to parse CSV: ${results.errors[0].message}`));
          return;
        }
        resolve({
          headers: results.meta.fields || [],
          rows: results.data || [],
          parseErrors: results.errors || [],
        });
      },
      error: (err) => reject(err),
    });
  });
}

export function parseCSVString(csvText: string): ParsedCSV {
  const results = Papa.parse<Record<string, string>>(csvText, {
    header: true,
    skipEmptyLines: 'greedy',
  });
  return {
    headers: results.meta.fields || [],
    rows: results.data || [],
    parseErrors: results.errors || [],
  };
}

export function autoMapColumns(type: DatasetType, headers: string[]): Record<string, string> {
  const schema = SCHEMAS[type];
  const mapping: Record<string, string> = {};
  const normalizedHeaders = headers.map((h) => ({ raw: h, norm: normHeader(h) }));

  const allFields = [...schema.required, ...(schema.optional || [])];
  allFields.forEach((target) => {
    const candidateAliases = schema.aliases[target] || [normHeader(target)];
    let match = normalizedHeaders.find((h) => h.norm === normHeader(target));
    if (!match) {
      match = normalizedHeaders.find((h) => candidateAliases.includes(h.norm));
    }
    if (!match) {
      match = normalizedHeaders.find((h) =>
        candidateAliases.some((al) => h.norm.includes(al) || al.includes(h.norm))
      );
    }
    mapping[target] = match ? match.raw : '';
  });
  return mapping;
}

export function getMissingRequiredMappings(type: DatasetType, mapping: Record<string, string>): string[] {
  return SCHEMAS[type].required.filter((req) => !mapping[req]);
}

export function validateDataset<T extends MealRecord | FoodPrepRecord | CalendarRecord>(
  type: DatasetType,
  rawRows: Record<string, string>[],
  mapping: Record<string, string>,
  excludedIndices: Set<number> = new Set()
): ValidationResult<T> {
  const issues: ValidationIssue[] = [];
  const validRows: T[] = [];
  const seenKeys = new Map<string, number>();
  const itemUnitTracker = new Map<string, { dominant: string; distinctCount: number }>();

  let invalidDateCount = 0;
  let missingValueCount = 0;
  let duplicateCount = 0;
  let inconsistentUnitCount = 0;

  if (type === 'food') {
    const itemUnitCounts = new Map<string, Map<string, number>>();
    rawRows.forEach((raw, idx) => {
      if (excludedIndices.has(idx)) return;
      const item = String(raw[mapping.Item] || '').trim();
      if (!item) return;
      const pPrep = parseQuantityAndUnit(raw[mapping.Quantity_Prepared]);
      const colUnit =
        mapping.Unit && raw[mapping.Unit] ? normalizeUnit(raw[mapping.Unit], item) : null;
      const unit = pPrep.unit || colUnit || normalizeUnit(null, item);
      if (!itemUnitCounts.has(item)) itemUnitCounts.set(item, new Map());
      const m = itemUnitCounts.get(item)!;
      m.set(unit, (m.get(unit) || 0) + 1);
    });
    itemUnitCounts.forEach((counts, item) => {
      let bestUnit = 'kg';
      let bestC = -1;
      counts.forEach((c, u) => {
        if (c > bestC) {
          bestC = c;
          bestUnit = u;
        }
      });
      itemUnitTracker.set(item, { dominant: bestUnit, distinctCount: counts.size });
    });
  }

  rawRows.forEach((raw, idx) => {
    if (excludedIndices.has(idx)) return;
    const rowNum = idx + 2;
    const rowIssues: ValidationIssue[] = [];

    const dateRaw = raw[mapping.Date];
    const normDate = normalizeDate(dateRaw);
    if (!normDate) {
      invalidDateCount++;
      rowIssues.push({
        rowIndex: idx,
        rowNum,
        field: mapping.Date,
        type: 'Invalid Date',
        rawValue: dateRaw,
        message: `Cannot parse date "${dateRaw ?? ''}"`,
      });
    }

    if (type === 'meals') {
      const mealRaw = raw[mapping.Meal_Type];
      const mealType = normalizeMealType(mealRaw);
      const menu = String(raw[mapping.Menu] ?? '').trim();
      const expRaw = raw[mapping.Expected_Students];
      const actRaw = raw[mapping.Actual_Attendance];
      const expNum = Number(expRaw);
      const actNum = Number(actRaw);

      if (!mealType) {
        missingValueCount++;
        rowIssues.push({
          rowIndex: idx,
          rowNum,
          field: mapping.Meal_Type,
          type: 'Missing/Invalid Value',
          rawValue: mealRaw,
          message: 'Meal_Type must be Breakfast, Lunch, or Dinner',
        });
      }
      if (!menu) {
        missingValueCount++;
        rowIssues.push({
          rowIndex: idx,
          rowNum,
          field: mapping.Menu,
          type: 'Missing Value',
          rawValue: menu,
          message: 'Menu is empty',
        });
      }
      if (expRaw === '' || expRaw === undefined || !Number.isFinite(expNum) || expNum <= 0) {
        missingValueCount++;
        rowIssues.push({
          rowIndex: idx,
          rowNum,
          field: mapping.Expected_Students,
          type: 'Invalid Number',
          rawValue: expRaw,
          message: 'Expected_Students must be > 0',
        });
      }
      if (actRaw === '' || actRaw === undefined || !Number.isFinite(actNum) || actNum < 0) {
        missingValueCount++;
        rowIssues.push({
          rowIndex: idx,
          rowNum,
          field: mapping.Actual_Attendance,
          type: 'Invalid Number',
          rawValue: actRaw,
          message: 'Actual_Attendance must be >= 0',
        });
      }

      if (normDate && mealType) {
        const key = `${normDate}|${mealType}`;
        if (seenKeys.has(key)) {
          duplicateCount++;
          rowIssues.push({
            rowIndex: idx,
            rowNum,
            field: mapping.Date,
            type: 'Duplicate Record',
            rawValue: key,
            message: `Duplicate meal entry (first at row ${seenKeys.get(key)})`,
          });
        } else {
          seenKeys.set(key, rowNum);
        }
      }

      if (!rowIssues.length && normDate && mealType) {
        validRows.push({
          Date: normDate,
          Meal_Type: mealType,
          Menu: menu,
          Expected_Students: Math.round(expNum),
          Actual_Attendance: Math.round(actNum),
        } as T);
      }
    } else if (type === 'food') {
      const mealRaw = raw[mapping.Meal_Type];
      const mealType = normalizeMealType(mealRaw);
      const item = String(raw[mapping.Item] ?? '').trim();
      const pPrep = parseQuantityAndUnit(raw[mapping.Quantity_Prepared]);
      const pCons = parseQuantityAndUnit(raw[mapping.Quantity_Consumed]);
      const pLeft = parseQuantityAndUnit(raw[mapping.Quantity_Leftover]);

      if (!mealType) {
        missingValueCount++;
        rowIssues.push({
          rowIndex: idx,
          rowNum,
          field: mapping.Meal_Type,
          type: 'Missing/Invalid Value',
          rawValue: mealRaw,
          message: 'Invalid Meal_Type',
        });
      }
      if (!item) {
        missingValueCount++;
        rowIssues.push({
          rowIndex: idx,
          rowNum,
          field: mapping.Item,
          type: 'Missing Value',
          rawValue: item,
          message: 'Item name is empty',
        });
      }
      if (!Number.isFinite(pPrep.value) || pPrep.value < 0) {
        missingValueCount++;
        rowIssues.push({
          rowIndex: idx,
          rowNum,
          field: mapping.Quantity_Prepared,
          type: 'Invalid Quantity',
          rawValue: raw[mapping.Quantity_Prepared],
          message: 'Invalid Quantity_Prepared',
        });
      }
      if (!Number.isFinite(pCons.value) || pCons.value < 0) {
        missingValueCount++;
        rowIssues.push({
          rowIndex: idx,
          rowNum,
          field: mapping.Quantity_Consumed,
          type: 'Invalid Quantity',
          rawValue: raw[mapping.Quantity_Consumed],
          message: 'Invalid Quantity_Consumed',
        });
      }
      if (!Number.isFinite(pLeft.value) || pLeft.value < 0) {
        missingValueCount++;
        rowIssues.push({
          rowIndex: idx,
          rowNum,
          field: mapping.Quantity_Leftover,
          type: 'Invalid Quantity',
          rawValue: raw[mapping.Quantity_Leftover],
          message: 'Invalid Quantity_Leftover',
        });
      }

      const inlineUnits = [pPrep.unit, pCons.unit, pLeft.unit].filter((u): u is string => Boolean(u));
      const colUnit =
        mapping.Unit && raw[mapping.Unit] ? normalizeUnit(raw[mapping.Unit], item) : null;
      const distinctRowUnits = new Set(colUnit ? [...inlineUnits, colUnit] : inlineUnits);
      const unit = inlineUnits[0] || colUnit || normalizeUnit(null, item);

      if (distinctRowUnits.size > 1) {
        inconsistentUnitCount++;
        rowIssues.push({
          rowIndex: idx,
          rowNum,
          field: mapping.Quantity_Prepared,
          type: 'Inconsistent Units',
          rawValue: [...distinctRowUnits].join(' vs '),
          message: 'Conflicting units within the same row',
        });
      } else if (item && itemUnitTracker.has(item)) {
        const info = itemUnitTracker.get(item)!;
        if (info.distinctCount > 1 && unit !== info.dominant) {
          inconsistentUnitCount++;
          rowIssues.push({
            rowIndex: idx,
            rowNum,
            field: mapping.Unit || mapping.Quantity_Prepared,
            type: 'Inconsistent Units',
            rawValue: `${unit} (expected ${info.dominant})`,
            message: `Item "${item}" uses ${info.dominant} elsewhere but ${unit} here`,
          });
        }
      }

      if (normDate && mealType && item) {
        const key = `${normDate}|${mealType}|${item.toLowerCase()}`;
        if (seenKeys.has(key)) {
          duplicateCount++;
          rowIssues.push({
            rowIndex: idx,
            rowNum,
            field: mapping.Item,
            type: 'Duplicate Record',
            rawValue: key,
            message: `Duplicate food item entry (first at row ${seenKeys.get(key)})`,
          });
        } else {
          seenKeys.set(key, rowNum);
        }
      }

      if (!rowIssues.length && normDate && mealType) {
        validRows.push({
          Date: normDate,
          Meal_Type: mealType,
          Item: item,
          Quantity_Prepared: pPrep.value,
          Quantity_Consumed: pCons.value,
          Quantity_Leftover: pLeft.value,
          Unit: unit,
        } as T);
      }
    } else if (type === 'calendar') {
      const dayType = String(raw[mapping.Day_Type] ?? '').trim();
      const event = String(raw[mapping.Event] ?? '').trim();
      const impact = String(raw[mapping.Attendance_Impact] ?? 'Neutral').trim();

      if (!dayType) {
        missingValueCount++;
        rowIssues.push({
          rowIndex: idx,
          rowNum,
          field: mapping.Day_Type,
          type: 'Missing Value',
          rawValue: dayType,
          message: 'Day_Type is empty',
        });
      }
      if (normDate) {
        if (seenKeys.has(normDate)) {
          duplicateCount++;
          rowIssues.push({
            rowIndex: idx,
            rowNum,
            field: mapping.Date,
            type: 'Duplicate Record',
            rawValue: normDate,
            message: `Duplicate date (first at row ${seenKeys.get(normDate)})`,
          });
        } else {
          seenKeys.set(normDate, rowNum);
        }
      }

      if (!rowIssues.length && normDate) {
        validRows.push({
          Date: normDate,
          Day_Type: dayType,
          Event: event || 'Regular Day',
          Attendance_Impact: impact || 'Neutral',
        } as T);
      }
    }

    issues.push(...rowIssues);
  });

  return {
    validRows,
    issues,
    stats: {
      totalRows: rawRows.length - excludedIndices.size,
      validCount: validRows.length,
      issueCount: issues.length,
      invalidDateCount,
      missingValueCount,
      duplicateCount,
      inconsistentUnitCount,
    },
  };
}
