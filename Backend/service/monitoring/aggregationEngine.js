/**
 * Turn normalized monitoring readings into the single scalar each component
 * input needs, applying the operator's aggregation rule and unit conversion.
 *
 * Pure: readings in, aggregates out. No database or network imports, so the
 * numbers shown in review are exactly the numbers apply writes.
 *
 * Duplicate timestamps resolve latest-wins, matching
 * `validationService._calculateTotals` so raw-derived and legacy LCA totals
 * agree on the same input file.
 *
 * @see docs/monitoring-raw-data-dqa-plan.md
 */

import { createHash } from 'node:crypto';
import { conversionFactor, describeUnit, integratedUnit } from './unitConversion.js';

export const AGGREGATION_RULES = [
  'sum',
  'mean',
  'median',
  'min',
  'max',
  'first',
  'last',
  'delta',
  'integrate_over_time',
  'weighted_mean',
  'count',
  'constant',
];

const MS_PER_HOUR = 3600000;

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Clip to the period and collapse duplicate timestamps latest-wins.
 * `clamp` keeps out-of-period readings by pulling their timestamp to the edge.
 */
export function prepareSeries(readings, { periodStart, periodEnd, periodPolicy = 'exclude' } = {}) {
  const start = periodStart ? new Date(`${periodStart}T00:00:00.000Z`).getTime() : null;
  const end = periodEnd ? new Date(`${periodEnd}T23:59:59.999Z`).getTime() : null;

  const kept = [];
  for (const r of readings) {
    if (r.value === null || r.value === undefined || Number.isNaN(Number(r.value))) continue;
    let t = r.measuredAt instanceof Date ? r.measuredAt.getTime() : new Date(r.measuredAt).getTime();
    if (!Number.isFinite(t)) continue;

    const outside = start !== null && end !== null && (t < start || t > end);
    if (outside) {
      if (periodPolicy === 'exclude') continue;
      if (periodPolicy === 'clamp') t = t < start ? start : end;
    }
    kept.push({ t, value: Number(r.value), rowNumber: r.rowNumber, raw: r.raw || {} });
  }

  kept.sort((a, b) => a.t - b.t || a.rowNumber - b.rowNumber);

  // Latest row for each instant wins.
  const byTime = new Map();
  for (const point of kept) byTime.set(point.t, point);
  return [...byTime.values()].sort((a, b) => a.t - b.t);
}

/**
 * Trapezoidal integration of a rate series over elapsed time, in hours.
 * A rate in kg/h integrated over the period yields kg.
 */
export function integrateOverTime(series) {
  if (series.length === 0) return null;
  if (series.length === 1) return 0;
  let total = 0;
  for (let i = 1; i < series.length; i += 1) {
    const hours = (series[i].t - series[i - 1].t) / MS_PER_HOUR;
    total += ((series[i].value + series[i - 1].value) / 2) * hours;
  }
  return total;
}

function applyRule(rule, series) {
  const values = series.map((p) => p.value);

  switch (rule) {
    case 'sum':
      return values.reduce((a, b) => a + b, 0);
    case 'mean':
      return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
    case 'median':
      return median(values);
    case 'min':
      return values.length ? Math.min(...values) : null;
    case 'max':
      return values.length ? Math.max(...values) : null;
    case 'first':
      return values.length ? values[0] : null;
    case 'last':
      return values.length ? values[values.length - 1] : null;
    case 'delta':
      return values.length ? values[values.length - 1] - values[0] : null;
    case 'count':
      return values.length;
    case 'integrate_over_time':
      return integrateOverTime(series);
    case 'weighted_mean': {
      let num = 0;
      let den = 0;
      for (const p of series) {
        const w = Number(p.raw?.weight);
        if (!Number.isFinite(w)) continue;
        num += p.value * w;
        den += w;
      }
      return den === 0 ? null : num / den;
    }
    default:
      return null;
  }
}

/**
 * Aggregate one mapping rule.
 * @returns {{value, unit, sourceUnit, conversionFactor, rowsUsed, min, max, mean,
 *            series, status, message}}
 */
export function aggregateRule({ rule, readings, period }) {
  const series = prepareSeries(readings, period);

  const base = {
    parameter: rule.parameter,
    aggregation: rule.aggregation,
    rowsUsed: series.length,
    min: null,
    max: null,
    mean: null,
    series: [],
    sourceUnit: rule.source_unit || null,
    unit: rule.target_unit || rule.source_unit || null,
    conversionFactor: null,
    value: null,
    status: 'no_data',
    message: null,
  };

  if (!series.length) {
    return {
      ...base,
      message:
        'No readings fall inside the entry period for this column. Widen the period, change the out-of-period policy, or enter the value manually.',
    };
  }

  const values = series.map((p) => p.value);
  base.min = Math.min(...values);
  base.max = Math.max(...values);
  base.mean = values.reduce((a, b) => a + b, 0) / values.length;
  base.series = downsampleSeries(series);

  const raw = applyRule(rule.aggregation, series);
  if (raw === null || !Number.isFinite(raw)) {
    return {
      ...base,
      status: 'error',
      message:
        rule.aggregation === 'weighted_mean'
          ? 'The weight column has no usable numeric values.'
          : `The ${rule.aggregation} rule produced no value for this column.`,
    };
  }

  // Integration consumes the time dimension: a rate over hours becomes a quantity.
  const effectiveSourceUnit = rule.source_unit || null;
  if (rule.aggregation === 'integrate_over_time') {
    const src = describeUnit(effectiveSourceUnit);
    if (src?.kind === 'rate') {
      // integrateOverTime multiplies by elapsed *hours*, so a rate expressed per
      // minute or per second still needs its own time basis divided out:
      // 5 L/min over 2 h is 5 × 2 / (1/60) = 600 L, not 10.
      const integrated = raw / (src.timeFactor || 1);
      return finish(
        { ...base, sourceUnit: rule.source_unit },
        integrated,
        integratedUnit(effectiveSourceUnit),
        rule,
      );
    }
  }
  if (rule.aggregation === 'count') {
    return {
      ...base,
      value: raw,
      unit: rule.target_unit || 'count',
      conversionFactor: 1,
      status: 'ready',
    };
  }

  return finish(base, raw, effectiveSourceUnit, rule);
}

function finish(base, rawValue, effectiveSourceUnit, rule) {
  const targetUnit = rule.target_unit || effectiveSourceUnit || null;
  let factor = 1;
  try {
    factor = conversionFactor(effectiveSourceUnit, targetUnit);
  } catch (err) {
    return {
      ...base,
      status: 'error',
      unit: targetUnit,
      message: err.message,
    };
  }

  return {
    ...base,
    value: rawValue * factor,
    unit: targetUnit,
    conversionFactor: factor,
    status: 'ready',
  };
}

/** Keep sparklines cheap: at most 120 evenly spaced points. */
function downsampleSeries(series, maxPoints = 120) {
  if (series.length <= maxPoints) {
    return series.map((p) => ({ t: new Date(p.t).toISOString(), v: p.value }));
  }
  const step = series.length / maxPoints;
  const out = [];
  for (let i = 0; i < maxPoints; i += 1) {
    const p = series[Math.floor(i * step)];
    out.push({ t: new Date(p.t).toISOString(), v: p.value });
  }
  return out;
}

/**
 * A stable fingerprint over everything that determines the computed values.
 * Re-applying the same batch with the same rules produces the same hash, which
 * is what makes apply idempotent.
 */
export function computationHash({ batchId, rule, period, value }) {
  const payload = JSON.stringify({
    batchId,
    source_column: rule.source_column,
    parameter: rule.parameter,
    component_id: rule.component_id,
    input_key: rule.input_key,
    source_unit: rule.source_unit || null,
    target_unit: rule.target_unit || null,
    aggregation: rule.aggregation,
    weight_column: rule.weight_column || null,
    periodStart: period?.periodStart || null,
    periodEnd: period?.periodEnd || null,
    periodPolicy: period?.periodPolicy || 'exclude',
    value: value === null || value === undefined ? null : Number(value.toPrecision(12)),
  });
  return createHash('sha256').update(payload).digest('hex').slice(0, 32);
}

/**
 * Aggregate every mapping rule on a batch.
 * @param {object} args
 * @param {string} args.batchId
 * @param {Array} args.rules mapping rules
 * @param {Array} args.readings normalized readings for the batch
 * @param {object} args.period { periodStart, periodEnd, periodPolicy }
 * @returns {Array} one result per rule, in rule order
 */
export function aggregateBatch({ batchId, rules, readings, period }) {
  const byParameter = new Map();
  for (const r of readings) {
    if (!byParameter.has(r.parameter)) byParameter.set(r.parameter, []);
    byParameter.get(r.parameter).push(r);
  }

  return (rules || []).map((rule) => {
    const result = aggregateRule({
      rule,
      readings: byParameter.get(rule.parameter) || [],
      period,
    });
    return {
      ...result,
      componentId: rule.component_id,
      inputKey: rule.input_key,
      sourceColumn: rule.source_column,
      computationHash:
        result.status === 'ready'
          ? computationHash({ batchId, rule, period, value: result.value })
          : null,
    };
  });
}

export default {
  aggregateBatch,
  aggregateRule,
  prepareSeries,
  integrateOverTime,
  computationHash,
  AGGREGATION_RULES,
};
