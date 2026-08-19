/**
 * Pure parsing / profiling helpers for uploaded raw monitoring files.
 * Deliberately free of database imports so it can be unit tested directly.
 *
 * @see docs/monitoring-raw-data-dqa-plan.md
 */

import { parse as parseCsvSync } from 'csv-parse/sync';
import ExcelJS from 'exceljs';

export const MAX_ROWS = Number(process.env.MONITORING_MAX_UPLOAD_ROWS || 200000);
export const MAX_PREVIEW_ROWS = 50;

const TIMESTAMP_NAME_HINTS = [
  'timestamp',
  'datetime',
  'date_time',
  'measured_at',
  'measuredat',
  'reading_time',
  'recorded_at',
  'date',
  'time',
  'ts',
];

/** Column-name patterns → unit. Ordered so compound rates win over bare units. */
const UNIT_PATTERNS = [
  [/(^|[_\s-])kg[_/\s-]?(hr|h|hour)\b/i, 'kg/h'],
  [/(^|[_\s-])t[_/\s-]?(hr|h|hour)\b/i, 't/h'],
  [/(^|[_\s-])m3[_/\s-]?(hr|h|hour)\b/i, 'm3/h'],
  [/(^|[_\s-])l[_/\s-]?(min)\b/i, 'L/min'],
  [/(^|[_\s-])(kwh)\b/i, 'kWh'],
  [/(^|[_\s-])(mwh)\b/i, 'MWh'],
  [/(^|[_\s-])(gj)\b/i, 'GJ'],
  [/(^|[_\s-])(mj)\b/i, 'MJ'],
  [/(^|[_\s-])(tco2e?)\b/i, 'tCO2e'],
  [/(^|[_\s-])(kgco2e?)\b/i, 'kgCO2e'],
  [/(^|[_\s-])(tonnes?|tons?)\b/i, 't'],
  [/(^|[_\s-])(kgs?)\b/i, 'kg'],
  [/(^|[_\s-])(lbs?)\b/i, 'lb'],
  [/(^|[_\s-])(m3)\b/i, 'm3'],
  [/(^|[_\s-])(litres?|liters?)\b/i, 'L'],
  [/(^|[_\s-])(km)\b/i, 'km'],
  [/(^|[_\s-])(pct|percent|percentage)\b/i, '%'],
  [/(^|[_\s-])(deg_?c|celsius)\b/i, 'degC'],
  [/(^|[_\s-])(barg?a?)\b/i, 'bar'],
  [/(^|[_\s-])(kpa)\b/i, 'kPa'],
  [/(^|[_\s-])(hours?|hrs?)\b/i, 'h'],
  [/(^|[_\s-])(grams?)\b/i, 'g'],
  [/(^|[_\s-])(l)$/i, 'L'],
  [/(^|[_\s-])(g)$/i, 'g'],
  [/(^|[_\s-])(m)$/i, 'm'],
];

export function inferUnitFromName(name) {
  const clean = String(name || '');
  // A trailing parenthetical is the most explicit signal, e.g. "CO2 injected (kg)".
  const paren = clean.match(/\(([^)]{1,12})\)\s*$/);
  if (paren) return paren[1].trim();
  for (const [re, unit] of UNIT_PATTERNS) {
    if (re.test(clean)) return unit;
  }
  return null;
}

/** Tolerant numeric parse: strips thousands separators and common null tokens. */
export function toNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const cleaned = String(value).trim().replace(/,/g, '').replace(/\s+/g, '');
  if (cleaned === '' || /^(na|n\/a|null|nan|none|-+)$/i.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** Parse a cell into a Date, accepting ISO, Excel serials and DD/MM/YYYY. */
export function toDate(value) {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;

  const raw = String(value).trim();
  if (!raw) return null;

  // Excel serial day numbers, only in a plausible range (1954..2064).
  if (/^\d{5}(\.\d+)?$/.test(raw)) {
    const serial = Number(raw);
    if (serial > 20000 && serial < 60000) {
      return new Date(Math.round((serial - 25569) * 86400 * 1000));
    }
  }

  // DD/MM/YYYY before Date parsing, which would read it as MM/DD/YYYY.
  const m = raw.match(
    /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/,
  );
  if (m) {
    const [, d, mo, y, h = '0', mi = '0', s = '0'] = m;
    if (Number(mo) <= 12) {
      const dt = new Date(
        Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s)),
      );
      if (!Number.isNaN(dt.getTime())) return dt;
    }
  }

  // Bare numbers are measurements, not dates: `new Date('120.5')` yields year 120,
  // which would otherwise misclassify numeric sensor columns as timestamps.
  if (/^[\d.]+$/.test(raw)) return null;
  // Require something date-shaped: a 4-digit year or a month name.
  if (!/\d{4}/.test(raw) && !/[a-z]{3}/i.test(raw)) return null;

  const direct = new Date(raw);
  return Number.isNaN(direct.getTime()) ? null : direct;
}

function normalizeHeader(h, index) {
  const clean = String(h ?? '').trim();
  return clean || `column_${index + 1}`;
}

function parseCsvBuffer(buffer) {
  const text = buffer.toString('utf8');
  const records = parseCsvSync(text, {
    bom: true,
    skip_empty_lines: true,
    relax_column_count: true,
    relax_quotes: true,
    trim: true,
  });
  if (!records.length) throw new Error('File contains no rows');
  const headers = records[0].map(normalizeHeader);
  const rows = records.slice(1, MAX_ROWS + 1);
  return { headers, rows, truncated: records.length - 1 > MAX_ROWS };
}

async function parseXlsxBuffer(buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const sheet = wb.worksheets[0];
  if (!sheet) throw new Error('Workbook has no worksheets');

  const all = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    if (all.length > MAX_ROWS + 1) return;
    const values = [];
    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      let v = cell.value;
      if (v && typeof v === 'object' && !(v instanceof Date)) {
        if ('text' in v) v = v.text;
        else if ('result' in v) v = v.result;
        else if ('richText' in v) v = v.richText.map((t) => t.text).join('');
        else v = String(v);
      }
      values[colNumber - 1] = v ?? '';
    });
    all.push(values);
  });

  if (!all.length) throw new Error('File contains no rows');
  const headers = all[0].map(normalizeHeader);
  const rows = all.slice(1, MAX_ROWS + 1);
  return { headers, rows, truncated: all.length - 1 > MAX_ROWS };
}

export async function parseUploadedFile({ buffer, filename, mimetype }) {
  const name = String(filename || '').toLowerCase();
  const isXlsx =
    name.endsWith('.xlsx') ||
    name.endsWith('.xlsm') ||
    String(mimetype || '').includes('spreadsheetml');
  if (isXlsx) return parseXlsxBuffer(buffer);
  return parseCsvBuffer(buffer);
}

/**
 * Pick the timestamp column: strongest name hint that also parses as dates,
 * else any column where nearly every sampled cell parses as a date.
 */
export function detectTimestampColumn(headers, rows) {
  const sample = rows.slice(0, 200);
  const parseRate = (idx) => {
    let ok = 0;
    let seen = 0;
    for (const row of sample) {
      const cell = row[idx];
      if (cell === '' || cell === null || cell === undefined) continue;
      seen += 1;
      if (toDate(cell)) ok += 1;
    }
    return seen === 0 ? 0 : ok / seen;
  };

  const byHint = headers
    .map((h, idx) => ({
      h,
      idx,
      hint: TIMESTAMP_NAME_HINTS.findIndex((k) =>
        h.toLowerCase().replace(/\s+/g, '_').includes(k),
      ),
    }))
    .filter((c) => c.hint >= 0)
    .sort((a, b) => a.hint - b.hint);

  for (const cand of byHint) {
    if (parseRate(cand.idx) >= 0.6) return cand.h;
  }
  for (let idx = 0; idx < headers.length; idx += 1) {
    if (parseRate(idx) >= 0.9) return headers[idx];
  }
  return null;
}

/** Per-column profile driving mapping auto-suggest. */
export function profileColumns(headers, rows, timestampColumn) {
  return headers.map((name, idx) => {
    const isTimestamp = name === timestampColumn;
    let nullCount = 0;
    let numericCount = 0;
    let dateCount = 0;
    let filled = 0;
    let min = null;
    let max = null;
    let sum = 0;
    const distinct = new Set();
    const samples = [];

    for (const row of rows) {
      const cell = row[idx];
      if (cell === '' || cell === null || cell === undefined) {
        nullCount += 1;
        continue;
      }
      filled += 1;
      if (distinct.size < 1000) distinct.add(String(cell));
      if (samples.length < 3) {
        samples.push(String(cell instanceof Date ? cell.toISOString() : cell));
      }

      const n = toNumber(cell);
      if (n !== null) {
        numericCount += 1;
        sum += n;
        if (min === null || n < min) min = n;
        if (max === null || n > max) max = n;
      } else if (toDate(cell)) {
        dateCount += 1;
      }
    }

    let type = 'text';
    if (isTimestamp || (filled > 0 && dateCount / filled > 0.8)) type = 'timestamp';
    else if (filled === 0) type = 'empty';
    else if (filled > 0 && numericCount / filled > 0.8) type = 'numeric';

    return {
      name,
      index: idx,
      type,
      inferredUnit: type === 'numeric' ? inferUnitFromName(name) : null,
      nullCount,
      filledCount: filled,
      distinctCount: distinct.size,
      min: type === 'numeric' ? min : null,
      max: type === 'numeric' ? max : null,
      mean: type === 'numeric' && numericCount > 0 ? sum / numericCount : null,
      samples,
    };
  });
}

/** Earliest / latest parsed timestamp in the grid. */
export function dataRange(headers, rows, timestampColumn) {
  if (!timestampColumn) return { start: null, end: null };
  const idx = headers.indexOf(timestampColumn);
  if (idx < 0) return { start: null, end: null };
  let start = null;
  let end = null;
  for (const row of rows) {
    const d = toDate(row[idx]);
    if (!d) continue;
    if (!start || d < start) start = d;
    if (!end || d > end) end = d;
  }
  return { start, end };
}

export default {
  parseUploadedFile,
  detectTimestampColumn,
  profileColumns,
  dataRange,
  inferUnitFromName,
  toNumber,
  toDate,
  MAX_ROWS,
  MAX_PREVIEW_ROWS,
};
