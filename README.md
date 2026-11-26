# MessWise AI — AI Mess Food-Waste Predictor

MessWise AI is a 100% browser-based hostel mess attendance forecasting, food preparation planning, and waste-reduction evaluation application. It runs entirely client-side with zero backend servers, zero database servers, zero authentication, and zero paid API keys.

## Features

1. **CSV Data Input & Non-Silent Validation**:
   - Supports `Meals.csv`, `Food_Preparation.csv`, and `Calendar.csv` via Papa Parse.
   - Flexible header matching plus manual column mapping.
   - Reports valid records, missing values, invalid dates, duplicate records, missing required columns, and inconsistent quantity units without silently deleting invalid rows.
   - Inline row fixing and explicit row exclusion.

2. **Deterministic Synthetic Demo Dataset**:
   - One-click **Load Demo Dataset** generates 95 days (285 meals) using a fixed random seed (`20261125`) with weekday/weekend variations, holidays, mid-sem/end-sem exams, campus tech fest spikes, menu preferences, and both excess-waste and shortage scenarios.
   - Synthetic data is clearly labeled and automatically cleared if real CSVs are uploaded.

3. **Attendance Prediction Engine**:
   - **Weighted Historical Attendance Model** scoring meal type, weekday/weekend, holidays, exams, special campus events, menu category, Jaccard menu token similarity, and exponential recency decay.
   - Optional **Random Forest Regression** (24 CART trees in pure TypeScript) when at least 30 training records are available.
   - Confidence bounds, confidence level (`High` / `Medium` / `Low`), factor attribution, and top matching historical meals.
   - Explicit fallback baseline with Low-Confidence warnings when historical matches are sparse.

4. **Food Preparation & Risk Engine**:
   - Calculates per-student consumption and recommended preparation per food item while strictly separating incompatible units (`kg` vs `L`).
   - Configurable and adaptive safety margins, manual quantity adjustments, expected leftover/shortage estimates, and configurable risk alerts.
   - Never labels a meal as Low Risk / Safe when prediction confidence is Low.

5. **Chronological Validation & Counterfactual Evaluation**:
   - Chronological **70% Train / 15% Validation / 15% Held-Out Test** split with zero test leakage.
   - Model selection performed strictly on Validation MAE against a historical-average baseline.
   - Evaluates MAE, RMSE, shortage/tight-supply percentage, and clearly labeled **Estimated Potential Food Saved (Simulated)**, with CSV exports for both Preparation Plans and Historical Analysis.

## Running Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in any modern desktop or mobile browser.

## Running Unit Tests

```bash
npx --yes tsx --test src/lib/messwise.test.ts
```
