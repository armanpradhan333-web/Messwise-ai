import Papa from 'papaparse';
import type { MealType } from '../types/messwise';

export const MEAL_ORDER: Record<MealType, number> = {
  Breakfast: 1,
  Lunch: 2,
  Dinner: 3,
};

export const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

/** Mulberry32 deterministic PRNG */
export function createRNG(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function validateYMD(y: number, m: number, d: number): string | null {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Normalize date strings (YYYY-MM-DD, DD-MM-YYYY, DD/MM/YYYY, YYYY/MM/DD) */
export function normalizeDate(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (!s) return null;

  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) {
    return validateYMD(Number(m[1]), Number(m[2]), Number(m[3]));
  }

  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (m) {
    const p1 = Number(m[1]);
    const p2 = Number(m[2]);
    const y = Number(m[3]);
    if (p2 <= 12 && p1 <= 31) {
      return validateYMD(y, p2, p1);
    }
    if (p1 <= 12 && p2 <= 31) {
      return validateYMD(y, p1, p2);
    }
  }

  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime()) && s.length >= 6) {
    return validateYMD(
      parsed.getUTCFullYear(),
      parsed.getUTCMonth() + 1,
      parsed.getUTCDate()
    );
  }
  return null;
}

export function getDayOfWeek(isoDate: string): number {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  return dt.getUTCDay();
}

export function getWeekdayName(isoDate: string): string {
  return WEEKDAYS[getDayOfWeek(isoDate)] || 'Unknown';
}

export function isWeekendDate(isoDate: string): boolean {
  const dow = getDayOfWeek(isoDate);
  return dow === 0 || dow === 6;
}

export function daysBetween(isoA: string, isoB: string): number {
  const a = new Date(`${isoA}T00:00:00Z`).getTime();
  const b = new Date(`${isoB}T00:00:00Z`).getTime();
  return Math.round((b - a) / 86400000);
}

export function addDays(isoDate: string, offset: number): string {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + offset);
  return dt.toISOString().slice(0, 10);
}

export function normalizeMealType(raw: unknown): MealType | null {
  if (!raw) return null;
  const s = String(raw).trim().toLowerCase();
  if (s.startsWith('b') || s.includes('break')) return 'Breakfast';
  if (s.startsWith('l') || s.includes('lunch')) return 'Lunch';
  if (s.startsWith('d') || s.includes('din') || s.includes('sup')) return 'Dinner';
  return null;
}

export function mealSortKey(date: string, mealType: MealType): string {
  return `${date}_${MEAL_ORDER[mealType] || 9}`;
}

/** Normalize units strictly without converting incompatible mass/volume */
export function normalizeUnit(rawUnit: unknown, itemName?: string): string {
  if (rawUnit !== null && rawUnit !== undefined && String(rawUnit).trim() !== '') {
    const u = String(rawUnit).trim().toLowerCase();
    if (['kg', 'kgs', 'kilogram', 'kilograms'].includes(u)) return 'kg';
    if (['g', 'gm', 'gms', 'gram', 'grams'].includes(u)) return 'g';
    if (['l', 'lt', 'ltr', 'litre', 'litres', 'liter', 'liters'].includes(u)) return 'L';
    if (['ml', 'millilitre', 'millilitres', 'milliliter', 'milliliters'].includes(u)) return 'ml';
    if (['pcs', 'pc', 'piece', 'pieces', 'nos', 'count'].includes(u)) return 'pcs';
    return String(rawUnit).trim();
  }
  const name = (itemName || '').toLowerCase();
  if (/(sambar|rasam|milk|curd|buttermilk|juice|tea|coffee|soup|gravy|kheer|payasam)/.test(name)) {
    return 'L';
  }
  return 'kg';
}

/** Parse numeric quantity + optional inline unit (e.g. "120.5 kg") */
export function parseQuantityAndUnit(rawVal: unknown): { value: number; unit: string | null } {
  if (rawVal === null || rawVal === undefined) return { value: NaN, unit: null };
  const s = String(rawVal).trim();
  if (!s) return { value: NaN, unit: null };
  const m = s.match(/^(-?\d+(?:\.\d+)?)\s*([a-zA-Z]+)?$/);
  if (!m) return { value: NaN, unit: null };
  return {
    value: parseFloat(m[1]),
    unit: m[2] ? normalizeUnit(m[2]) : null,
  };
}

export function extractMenuTokens(menu: string): string[] {
  return String(menu || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !['with', 'and', 'veg', 'steamed'].includes(w));
}

export function classifyMenuCategory(menu: string): string {
  const m = String(menu || '').toLowerCase();
  if (/(biryani|paneer|gulab|jamun|halwa|special|feast|pulao|chole|bhature)/.test(m)) {
    return 'Special';
  }
  if (/(dosa|idli|vada|uttapam|pongal|upma)/.test(m)) {
    return 'SouthIndian';
  }
  if (/(khichdi|daliya|oats|porridge|plain)/.test(m)) {
    return 'Light';
  }
  return 'Standard';
}

export function jaccardSimilarity(tokensA: string[], tokensB: string[]): number {
  if (!tokensA.length || !tokensB.length) return 0;
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let intersection = 0;
  setA.forEach((t) => {
    if (setB.has(t)) intersection++;
  });
  const union = new Set([...tokensA, ...tokensB]).size;
  return union > 0 ? intersection / union : 0;
}

export function mean(arr: number[]): number {
  if (!arr.length) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

export function stdDev(arr: number[]): number {
  if (arr.length < 2) return 0;
  const m = mean(arr);
  const variance = arr.reduce((sum, x) => sum + (x - m) ** 2, 0) / (arr.length - 1);
  return Math.sqrt(variance);
}

export function calcMAE(actuals: number[], preds: number[]): number {
  if (!actuals.length) return 0;
  let sum = 0;
  for (let i = 0; i < actuals.length; i++) sum += Math.abs(actuals[i] - preds[i]);
  return sum / actuals.length;
}

export function calcRMSE(actuals: number[], preds: number[]): number {
  if (!actuals.length) return 0;
  let sum = 0;
  for (let i = 0; i < actuals.length; i++) sum += (actuals[i] - preds[i]) ** 2;
  return Math.sqrt(sum / actuals.length);
}

/** Format unit-separated totals map { kg: 120.5, L: 45.2 } cleanly */
export function formatUnitMap(unitMap: Record<string, number> | null | undefined, decimals = 1): string {
  const entries = Object.entries(unitMap || {}).filter(([, val]) => Number.isFinite(val));
  if (!entries.length) return '0 kg';
  return entries.map(([u, v]) => `${v.toFixed(decimals)} ${u}`).join(' / ');
}

export function downloadCSV(filename: string, rows: Record<string, unknown>[]): void {
  if (!rows || !rows.length) return;
  const csvContent = Papa.unparse(rows);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
