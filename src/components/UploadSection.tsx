import type { ChangeEvent } from 'react';
import type {
  CalendarRecord,
  DatasetType,
  FoodPrepRecord,
  MealRecord,
  StagedUpload,
} from '../types/messwise';
import {
  SCHEMAS,
  getMissingRequiredMappings,
} from '../lib/csvHandler';

export interface StagingState {
  meals: StagedUpload<MealRecord> | null;
  food: StagedUpload<FoodPrepRecord> | null;
  calendar: StagedUpload<CalendarRecord> | null;
}

interface UploadSectionProps {
  staging: StagingState;
  onFileSelected: (type: DatasetType, file: File) => void;
  onUpdateMapping: (type: DatasetType, field: string, column: string) => void;
  onRevalidate: () => void;
  onFixCell: (type: DatasetType, rowIndex: number, field: string, value: string) => void;
  onExcludeRow: (type: DatasetType, rowIndex: number) => void;
  onExcludeAllInvalid: () => void;
  onCommit: () => void;
  onLoadDemo: () => void;
  onDownloadSamples: () => void;
}

export function UploadSection({
  staging,
  onFileSelected,
  onUpdateMapping,
  onRevalidate,
  onFixCell,
  onExcludeRow,
  onExcludeAllInvalid,
  onCommit,
  onLoadDemo,
  onDownloadSamples,
}: UploadSectionProps) {
  const handleFileChange =
    (type: DatasetType) => (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) onFileSelected(type, file);
    };

  const hasAnyStaged = Boolean(staging.meals || staging.food || staging.calendar);

  const types: DatasetType[] = ['meals', 'food', 'calendar'];

  return (
    <div className="space-y-6">
      {/* Upload Card */}
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Upload Mess CSV Datasets
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Upload <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">Meals.csv</code>,{' '}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">Food_Preparation.csv</code>, and{' '}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">Calendar.csv</code>. Uploading real files immediately clears synthetic demo data so they are never mixed.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onLoadDemo}
              className="whitespace-nowrap rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Load Demo Dataset
            </button>
            <button
              type="button"
              onClick={onDownloadSamples}
              className="whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              Download Sample CSVs
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
          {types.map((type) => {
            const schema = SCHEMAS[type];
            const staged = staging[type];
            return (
              <div
                key={type}
                className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-slate-900">
                    {schema.label}
                  </h4>
                  <span className="text-xs font-medium text-slate-600">
                    {type === 'calendar' ? 'Recommended' : 'Required'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Fields: {[...schema.required, ...(schema.optional || [])].join(', ')}
                </p>
                <label className="mt-3 block">
                  <span className="sr-only">Choose {schema.label}</span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={handleFileChange(type)}
                    className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-md file:border file:border-slate-300 file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-slate-800 hover:file:bg-slate-100"
                  />
                </label>
                <div className="mt-2 text-xs text-slate-600">
                  {staged
                    ? `Loaded ${staged.rawRows.length} rows from ${staged.fileName}`
                    : 'Waiting for file...'}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Column Mapping Panel */}
      {hasAnyStaged && (
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Column Mapping
              </h3>
              <p className="mt-0.5 text-sm text-slate-600">
                Verify or adjust how your CSV columns map to expected MessWise fields.
              </p>
            </div>
            <button
              type="button"
              onClick={onRevalidate}
              className="whitespace-nowrap rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Re-validate Mapped Data
            </button>
          </div>

          <div className="mt-4 space-y-5">
            {types.map((type) => {
              const st = staging[type];
              if (!st) return null;
              const schema = SCHEMAS[type];
              const missing = getMissingRequiredMappings(type, st.mapping);
              const fields = [...schema.required, ...(schema.optional || [])];
              return (
                <div
                  key={type}
                  className="border-t border-slate-200 pt-4 first:border-t-0 first:pt-0"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-slate-900">
                      {schema.label}{' '}
                      <span className="font-normal text-slate-500">
                        ({st.fileName})
                      </span>
                    </div>
                    <span
                      className={`text-xs font-semibold ${
                        missing.length ? 'text-red-700' : 'text-emerald-700'
                      }`}
                    >
                      {missing.length
                        ? `Missing required: ${missing.join(', ')}`
                        : 'All required columns mapped'}
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {fields.map((field) => (
                      <div key={field}>
                        <label className="block text-xs font-medium text-slate-700">
                          {field}{' '}
                          {schema.required.includes(field) ? '*' : '(optional)'}
                        </label>
                        <select
                          value={st.mapping[field] || ''}
                          onChange={(e) =>
                            onUpdateMapping(type, field, e.target.value)
                          }
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                        >
                          <option value="">-- Not Mapped --</option>
                          {st.headers.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Validation Summary & Inline Issue Resolution */}
      {hasAnyStaged && (
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Data Validation &amp; Quality Report
              </h3>
              <p className="mt-0.5 text-sm text-slate-600">
                Invalid records are never silently deleted. Fix values inline or explicitly exclude flagged rows before committing.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onExcludeAllInvalid}
                className="whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                Exclude All Flagged Rows
              </button>
              <button
                type="button"
                onClick={onCommit}
                className="whitespace-nowrap rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Commit Validated Data &amp; Train Models
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            {types.map((type) => {
              const st = staging[type];
              if (!st) return null;
              const missing = getMissingRequiredMappings(type, st.mapping);
              if (missing.length) {
                return (
                  <div
                    key={type}
                    className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-900"
                  >
                    <strong>{SCHEMAS[type].label}:</strong> Map required columns ({missing.join(', ')})
                  </div>
                );
              }
              const s = st.validation?.stats;
              if (!s) return null;
              return (
                <div
                  key={type}
                  className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 space-y-1"
                >
                  <div className="font-semibold text-slate-900">{SCHEMAS[type].label}</div>
                  <div className="font-mono-tabular">
                    Valid records: <strong>{s.validCount}</strong> / {s.totalRows}
                  </div>
                  <div className="font-mono-tabular">
                    Missing/Invalid: <strong>{s.missingValueCount}</strong> · Bad dates: <strong>{s.invalidDateCount}</strong>
                  </div>
                  <div className="font-mono-tabular">
                    Duplicates: <strong>{s.duplicateCount}</strong>
                    {type === 'food' && (
                      <> · Inconsistent units: <strong>{s.inconsistentUnitCount}</strong></>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-5 space-y-5">
            {types.map((type) => {
              const st = staging[type];
              if (!st || !st.validation) return null;
              const issues = st.validation.issues;
              if (!issues.length) {
                return (
                  <div
                    key={type}
                    className="rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-900"
                  >
                    {SCHEMAS[type].label}: All mapped rows passed validation with zero errors.
                  </div>
                );
              }
              return (
                <div key={type}>
                  <h4 className="mb-2 text-sm font-semibold text-slate-900">
                    {SCHEMAS[type].label} — Flagged Issues ({issues.length})
                  </h4>
                  <div className="max-h-80 overflow-auto rounded-md border border-slate-200">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="sticky top-0 bg-slate-100 text-slate-700">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Row</th>
                          <th className="px-3 py-2 font-semibold">Issue</th>
                          <th className="px-3 py-2 font-semibold">Field</th>
                          <th className="px-3 py-2 font-semibold">Details</th>
                          <th className="px-3 py-2 font-semibold">Edit Value</th>
                          <th className="px-3 py-2 font-semibold">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 bg-white">
                        {issues.slice(0, 80).map((iss, i) => {
                          const rawVal =
                            st.rawRows[iss.rowIndex]?.[iss.field] ?? '';
                          return (
                            <IssueRow
                              key={`${iss.rowIndex}-${iss.field}-${i}`}
                              issue={iss}
                              rawVal={rawVal}
                              onSave={(val) =>
                                onFixCell(type, iss.rowIndex, iss.field, val)
                              }
                              onExclude={() => onExcludeRow(type, iss.rowIndex)}
                            />
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function IssueRow({
  issue,
  rawVal,
  onSave,
  onExclude,
}: {
  issue: { rowNum: number; type: string; field: string; message: string };
  rawVal: string;
  onSave: (val: string) => void;
  onExclude: () => void;
}) {
  return (
    <tr>
      <td className="px-3 py-2 font-mono-tabular">{issue.rowNum}</td>
      <td className="px-3 py-2 font-medium text-red-700">{issue.type}</td>
      <td className="px-3 py-2 font-mono-tabular">{issue.field}</td>
      <td className="px-3 py-2 text-slate-600">{issue.message}</td>
      <td className="px-3 py-2">
        <input
          type="text"
          defaultValue={rawVal}
          onBlur={(e) => {
            if (e.target.value !== rawVal) onSave(e.target.value);
          }}
          aria-label={`Edit ${issue.field} on row ${issue.rowNum}`}
          className="w-36 rounded border border-slate-300 px-2 py-1 text-xs"
        />
      </td>
      <td className="px-3 py-2">
        <button
          type="button"
          onClick={onExclude}
          className="rounded border border-red-200 bg-red-50 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
        >
          Exclude
        </button>
      </td>
    </tr>
  );
}
