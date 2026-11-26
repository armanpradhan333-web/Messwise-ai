import type { CalendarRecord, FoodPrepRecord, MealRecord, MealType } from '../types/messwise';
import { addDays, createRNG, getDayOfWeek } from './utils';

export const DEMO_SEED = 20261125;

const MENUS: Record<MealType, { text: string; appeal: number }[]> = {
  Breakfast: [
    { text: 'Masala Dosa, Sambar, Chutney, Tea', appeal: 0.08 },
    { text: 'Aloo Paratha, Curd, Pickle, Tea', appeal: 0.07 },
    { text: 'Poha, Jalebi, Boiled Eggs, Milk', appeal: 0.02 },
    { text: 'Idli, Vada, Sambar, Coffee', appeal: 0.03 },
    { text: 'Upma, Bread Butter, Tea', appeal: -0.09 },
  ],
  Lunch: [
    { text: 'Veg Biryani, Raita, Paneer Curry, Rice', appeal: 0.1 },
    { text: 'Steamed Rice, Dal Tadka, Mix Veg, Roti', appeal: 0.01 },
    { text: 'Rajma Chawal, Aloo Jeera, Curd, Roti', appeal: 0.06 },
    { text: 'Steamed Rice, Sambar, Bhindi Fry, Dal', appeal: -0.02 },
    { text: 'Khichdi, Kadhi, Papad, Pickle', appeal: -0.1 },
  ],
  Dinner: [
    { text: 'Paneer Butter Masala, Jeera Rice, Dal Fry, Roti, Gulab Jamun', appeal: 0.11 },
    { text: 'Chole Bhature, Steamed Rice, Dal, Salad', appeal: 0.08 },
    { text: 'Steamed Rice, Dal Tadka, Aloo Gobi, Roti', appeal: 0.0 },
    { text: 'Veg Pulao, Dal Makhani, Mix Veg, Roti', appeal: 0.04 },
    { text: 'Plain Rice, Moong Dal, Lauki Sabzi, Roti', appeal: -0.09 },
  ],
};

export interface SyntheticDataset {
  isSynthetic: true;
  seed: number;
  meals: MealRecord[];
  foodPrep: FoodPrepRecord[];
  calendar: CalendarRecord[];
}

export function generateSyntheticDataset(): SyntheticDataset {
  const rng = createRNG(DEMO_SEED);
  const startDate = '2026-08-15';
  const numDays = 95;
  const eligibleStudents = 500;

  const meals: MealRecord[] = [];
  const foodPrep: FoodPrepRecord[] = [];
  const calendar: CalendarRecord[] = [];

  for (let d = 0; d < numDays; d++) {
    const date = addDays(startDate, d);
    const dow = getDayOfWeek(date);
    const isWeekend = dow === 0 || dow === 6;

    let dayType = isWeekend ? 'Weekend' : 'Working_Day';
    let event = 'Regular Academic Day';
    let impact = 'Neutral';
    let eventShift = 0;

    if (d === 0 || d === 18 || d === 46 || d === 47 || d === 76) {
      dayType = 'Holiday';
      event = d === 76 ? 'Diwali Break' : 'Public / Campus Holiday';
      impact = 'High_Negative';
      eventShift = -0.24;
    } else if (d >= 34 && d <= 39) {
      dayType = 'Examination';
      event = 'Mid-Semester Examinations';
      impact = 'Moderate_Negative';
      eventShift = -0.06;
    } else if (d >= 83 && d <= 88) {
      dayType = 'Examination';
      event = 'End-Semester Examinations';
      impact = 'Moderate_Negative';
      eventShift = -0.07;
    } else if (d >= 59 && d <= 61) {
      dayType = 'Special_Event';
      event = 'Annual Campus Tech Fest';
      impact = 'High_Positive';
      eventShift = 0.13;
    } else if (d === 25 || d === 68) {
      dayType = 'Special_Event';
      event = 'Hostel Cultural Dinner / Alumni Meet';
      impact = 'Moderate_Positive';
      eventShift = 0.08;
    }

    calendar.push({
      Date: date,
      Day_Type: dayType,
      Event: event,
      Attendance_Impact: impact,
    });

    const mealTypes: MealType[] = ['Breakfast', 'Lunch', 'Dinner'];
    mealTypes.forEach((mealType) => {
      const menuList = MENUS[mealType];
      let menuIdx = Math.floor(rng() * menuList.length);
      if ((dow === 3 || dow === 5) && mealType === 'Dinner' && rng() < 0.65) {
        menuIdx = 0;
      }
      const chosenMenu = menuList[menuIdx];

      let baseRate = mealType === 'Breakfast' ? 0.64 : mealType === 'Lunch' ? 0.84 : 0.78;
      if (isWeekend) {
        baseRate -= mealType === 'Breakfast' ? 0.14 : 0.11;
      }
      if (dow === 5 && mealType === 'Dinner') {
        baseRate += 0.03;
      }
      if (dayType === 'Examination' && mealType === 'Breakfast') {
        baseRate -= 0.05;
      }

      const noise = (rng() - 0.5) * 0.07;
      const pct = Math.max(0.28, Math.min(0.98, baseRate + chosenMenu.appeal + eventShift + noise));
      const actualAttendance = Math.round(eligibleStudents * pct);

      meals.push({
        Date: date,
        Meal_Type: mealType,
        Menu: chosenMenu.text,
        Expected_Students: eligibleStudents,
        Actual_Attendance: actualAttendance,
      });

      const naiveStaffExpected = mealType === 'Breakfast' ? 335 : mealType === 'Lunch' ? 425 : 400;
      const staffNoise = 1 + (rng() - 0.45) * 0.09;
      const shortageBias = chosenMenu.appeal >= 0.08 && rng() < 0.45 ? 0.89 : 1.0;
      const wasteBias = (isWeekend || dayType === 'Holiday') && rng() < 0.75 ? 1.12 : 1.0;

      const itemsForMeal =
        mealType === 'Breakfast'
          ? [
              { name: 'Breakfast Main (Poha/Dosa/Paratha)', perStu: 0.19, unit: 'kg' },
              { name: 'Sambar / Chutney', perStu: 0.13, unit: 'L' },
              { name: 'Tea / Milk', perStu: 0.16, unit: 'L' },
            ]
          : [
              { name: 'Rice', perStu: 0.175, unit: 'kg' },
              { name: 'Dal', perStu: 0.085, unit: 'kg' },
              { name: 'Vegetables', perStu: 0.135, unit: 'kg' },
              { name: 'Curry / Gravy', perStu: 0.145, unit: 'L' },
            ];

      itemsForMeal.forEach((item) => {
        const itemDemandPerStu = item.perStu * (0.94 + rng() * 0.12);
        const actualDemand = actualAttendance * itemDemandPerStu;

        let qtyPrepared = naiveStaffExpected * item.perStu * staffNoise * shortageBias * wasteBias;
        qtyPrepared = Math.max(10, Math.round(qtyPrepared * 10) / 10);

        const qtyConsumed = Math.round(Math.min(qtyPrepared, actualDemand) * 10) / 10;
        const qtyLeftover = Math.round(Math.max(0, qtyPrepared - qtyConsumed) * 10) / 10;

        foodPrep.push({
          Date: date,
          Meal_Type: mealType,
          Item: item.name,
          Quantity_Prepared: qtyPrepared,
          Quantity_Consumed: qtyConsumed,
          Quantity_Leftover: qtyLeftover,
          Unit: item.unit,
        });
      });
    });
  }

  return {
    isSynthetic: true,
    seed: DEMO_SEED,
    meals,
    foodPrep,
    calendar,
  };
}
