/**
 * Map raw file columns onto GHG entry component inputs, then normalize the wide
 * grid into canonical long rows in `monitoring_readings`.
 *
 * @see docs/monitoring-raw-data-dqa-plan.md
 */

import { query } from '../../config/dbConnection.js';
import logger from '../../logger.js';
import { toDate, toNumber } from './rawFileParser.js';
import { getBatchGrid, updateBatch } from './rawIngestService.js';
import { listEntryComponentTargets } from './entryTargetsService.js';
import { areUnitsCompatible, describeUnit, normalizeUnit } from './unitConversion.js';

export const AGGREGATIONS = new Set([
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
]);

const QUALITY_COLUMN_HINTS = ['quality', 'quality_flag', 'flag', 'status', 'valid'];

const STOPWORDS = new Set([
  'the',
  'of',
  'per',
  'total',
  'value',
  'avg',
  'average',
  'kg',
  'kgs',
  't',
  'm3',
  'hr',
  'h',
  'kwh',
  'mj',
  'gj',
  'pct',
  'percent',
]);

function tokenize(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

/** Jaccard overlap of the two token sets, 0..1. */
function nameSimilarity(a, b) {
  const ta = new Set(tokenize(a));
  const tb = new Set(tokenize(b));
  if (!ta.size || !tb.size) return 0;
  let shared = 0;
  for (const t of ta) if (tb.has(t)) shared += 1;
  return shared / new Set([...ta, ...tb]).size;
}

/** A rate column integrated over time yields the numerator quantity. */
function defaultAggregation(sourceUnit, targetUnit) {
  const src = describeUnit(sourceUnit);
  if (src?.kind === 'rate') {
    const tgt = describeUnit(targetUnit);
    if (!tgt || tgt.kind === 'scalar') return 'integrate_over_time';
  }
  const t = normalizeUnit(targetUnit) || '';
  // Intensities and concentrations average over a period; quantities add up.
  if (t === '%' || t === 'pct' || t === 'percent' || t === 'ppm' || t === 'fraction') {
    return 'mean';
  }
  if (t === 'degc' || t === 'bar' || t === 'kpa') return 'mean';
  return 'sum';
}

/**
 * Suggest column → input pairings. Name overlap is the strongest signal; unit
 * compatibility alone is a weak fallback that still needs operator confirmation.
 */
export function buildSuggestions(columnProfile, components) {
  const numeric = (columnProfile || []).filter((c) => c.type === 'numeric');
  const suggestions = [];
  const usedColumns = new Set();

  const candidates = [];
  for (const component of components) {
    for (const input of component.inputs || []) {
      if (input.hasDatapoint) continue;
      for (const col of numeric) {
        const score = nameSimilarity(col.name, `${input.inputKey} ${input.displayName}`);
        const unitOk =
          col.inferredUnit && input.unit
            ? areUnitsCompatible(col.inferredUnit, input.unit)
            : false;
        if (score < 0.2 && !unitOk) continue;
        candidates.push({ col, component, input, score, unitOk });
      }
    }
  }

  // Greedy best-first so one column is not proposed for two inputs.
  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return Number(b.unitOk) - Number(a.unitOk);
  });

  const usedInputs = new Set();
  for (const cand of candidates) {
    const inputKey = `${cand.component.componentId}:${cand.input.inputKey}`;
    if (usedColumns.has(cand.col.name) || usedInputs.has(inputKey)) continue;
    usedColumns.add(cand.col.name);
    usedInputs.add(inputKey);

    const targetUnit = cand.input.unit || cand.col.inferredUnit || null;
    suggestions.push({
      source_column: cand.col.name,
      component_id: cand.component.componentId,
      input_key: cand.input.inputKey,
      parameter: cand.input.inputKey,
      source_unit: cand.col.inferredUnit || targetUnit,
      target_unit: targetUnit,
      aggregation: defaultAggregation(cand.col.inferredUnit, targetUnit),
      confidence: cand.score >= 0.4 ? 'name' : cand.unitOk ? 'unit' : 'none',
    });
  }

  return suggestions;
}

export async function getMappingContext({ tenantId, batch }) {
  const [components, profilesRes] = await Promise.all([
    listEntryComponentTargets(batch.entryId, { tenantId }),
    query(
      `SELECT id, name, rules FROM monitoring_mapping_profiles
       WHERE tenant_id = $1 AND local_project_id = $2
       ORDER BY updated_at DESC LIMIT 20`,
      [tenantId, batch.localProjectId],
    ).catch(() => ({ rows: [] })),
  ]);

  return {
    components,
    suggestions: buildSuggestions(batch.columnProfile, components),
    profiles: profilesRes.rows.map((r) => ({ id: r.id, name: r.name, rules: r.rules || [] })),
  };
}

/**
 * Validate rules against the file's columns and the entry's blueprint inputs.
 * @returns {{ valid: object[], errors: string[] }}
 */
export function validateRules(rules, { columnProfile, components }) {
  const errors = [];
  const valid = [];

  const columnsByName = new Map((columnProfile || []).map((c) => [c.name, c]));
  const inputsByComponent = new Map(
    (components || []).map((c) => [c.componentId, new Map(c.inputs.map((i) => [i.inputKey, i]))]),
  );

  const seenTargets = new Set();

  for (const rule of rules || []) {
    const column = rule?.source_column;
    const componentId = rule?.component_id;
    const inputKey = rule?.input_key;

    if (!column || !componentId || !inputKey) {
      errors.push('Every mapping needs a column, a component and an input key.');
      continue;
    }
    const col = columnsByName.get(column);
    if (!col) {
      errors.push(`Column "${column}" is not in the uploaded file.`);
      continue;
    }
    if (col.type !== 'numeric') {
      errors.push(`Column "${column}" is not numeric, so it cannot fill an input.`);
      continue;
    }
    const inputs = inputsByComponent.get(componentId);
    if (!inputs) {
      errors.push(`Component ${componentId} is not on this GHG entry.`);
      continue;
    }
    const input = inputs.get(inputKey);
    if (!input) {
      errors.push(`Input "${inputKey}" does not exist on ${componentId}.`);
      continue;
    }

    const targetId = `${componentId}:${inputKey}`;
    if (seenTargets.has(targetId)) {
      errors.push(`${input.displayName} on this component is mapped more than once.`);
      continue;
    }
    seenTargets.add(targetId);

    const aggregation = String(rule.aggregation || 'sum');
    if (!AGGREGATIONS.has(aggregation)) {
      errors.push(`"${aggregation}" is not a supported aggregation rule.`);
      continue;
    }
    if (aggregation === 'weighted_mean' && !rule.weight_column) {
      errors.push(`${input.displayName} uses a weighted mean but has no weight column.`);
      continue;
    }
    if (rule.weight_column && !columnsByName.has(rule.weight_column)) {
      errors.push(`Weight column "${rule.weight_column}" is not in the uploaded file.`);
      continue;
    }

    const sourceUnit = rule.source_unit || col.inferredUnit || null;
    const targetUnit = rule.target_unit || input.unit || sourceUnit;

    if (aggregation === 'integrate_over_time') {
      const src = describeUnit(sourceUnit);
      if (!src || src.kind !== 'rate') {
        errors.push(
          `${input.displayName} integrates over time, which needs a rate source unit such as kg/h — got "${sourceUnit || 'none'}".`,
        );
        continue;
      }
    } else if (sourceUnit && targetUnit && !areUnitsCompatible(sourceUnit, targetUnit)) {
      errors.push(
        `${input.displayName}: cannot convert "${sourceUnit}" to "${targetUnit}". Pick a compatible unit or convert the column before uploading.`,
      );
      continue;
    }

    valid.push({
      source_column: column,
      parameter: String(rule.parameter || inputKey),
      source_unit: sourceUnit,
      component_id: componentId,
      input_key: inputKey,
      target_unit: targetUnit,
      aggregation,
      time_basis: rule.time_basis || null,
      weight_column: rule.weight_column || null,
    });
  }

  return { valid, errors };
}

function detectQualityColumn(headers) {
  const lower = headers.map((h) => String(h).toLowerCase().replace(/\s+/g, '_'));
  for (const hint of QUALITY_COLUMN_HINTS) {
    const idx = lower.indexOf(hint);
    if (idx >= 0) return idx;
  }
  return -1;
}

/**
 * Normalize the wide grid into long rows, one per (parameter, timestamp).
 * Rows outside the entry period are kept but flagged so the DQ engine and the
 * aggregation engine can honour the batch's period policy.
 */
export async function normalizeReadings({ batch, rules }) {
  const grid = await getBatchGrid(batch.id);
  if (!grid) throw new Error('Original file is no longer available for this batch');

  const { headers, rows } = grid;
  const tsIdx = batch.timestampColumn ? headers.indexOf(batch.timestampColumn) : -1;
  const qualityIdx = detectQualityColumn(headers);

  const periodStart = batch.periodStart ? new Date(`${batch.periodStart}T00:00:00Z`) : null;
  const periodEnd = batch.periodEnd ? new Date(`${batch.periodEnd}T23:59:59.999Z`) : null;

  const columnIdx = new Map(headers.map((h, i) => [h, i]));
  const weightIdxByRule = new Map();
  for (const rule of rules) {
    if (rule.weight_column) {
      weightIdxByRule.set(rule.source_column, columnIdx.get(rule.weight_column) ?? -1);
    }
  }

  // A synthetic timestamp keeps rows distinguishable when the file has none;
  // the DQ engine reports the missing timestamp column separately.
  const fallbackBase = periodStart || new Date(batch.createdAt || Date.now());

  const values = [];
  let skippedNoTimestamp = 0;

  rows.forEach((row, rowIdx) => {
    let measuredAt = tsIdx >= 0 ? toDate(row[tsIdx]) : null;
    if (!measuredAt) {
      if (tsIdx >= 0) {
        skippedNoTimestamp += 1;
        return;
      }
      measuredAt = new Date(fallbackBase.getTime() + rowIdx * 1000);
    }

    const inPeriod =
      !periodStart || !periodEnd
        ? true
        : measuredAt >= periodStart && measuredAt <= periodEnd;

    const qualityFlag =
      qualityIdx >= 0 && row[qualityIdx] !== undefined && row[qualityIdx] !== ''
        ? String(row[qualityIdx]).slice(0, 64)
        : null;

    for (const rule of rules) {
      const idx = columnIdx.get(rule.source_column);
      if (idx === undefined) continue;
      const cell = row[idx];
      const value = toNumber(cell);

      const raw = { row: rowIdx + 2, column: rule.source_column, cell: String(cell ?? '') };
      const weightIdx = weightIdxByRule.get(rule.source_column);
      if (weightIdx !== undefined && weightIdx >= 0) {
        raw.weight = toNumber(row[weightIdx]);
      }

      values.push([
        batch.id,
        batch.tenantId,
        batch.localProjectId,
        measuredAt.toISOString(),
        rule.parameter,
        value,
        rule.source_unit || null,
        qualityFlag,
        rowIdx + 2, // 1-based including the header row, matching a spreadsheet
        inPeriod,
        JSON.stringify(raw),
      ]);
    }
  });

  await query(`DELETE FROM monitoring_readings WHERE batch_id = $1`, [batch.id]);

  const CHUNK = 500;
  for (let i = 0; i < values.length; i += CHUNK) {
    const chunk = values.slice(i, i + CHUNK);
    const placeholders = chunk
      .map(
        (_, r) =>
          `($${r * 11 + 1},$${r * 11 + 2},$${r * 11 + 3},$${r * 11 + 4},$${r * 11 + 5},$${
            r * 11 + 6
          },$${r * 11 + 7},$${r * 11 + 8},$${r * 11 + 9},$${r * 11 + 10},$${r * 11 + 11})`,
      )
      .join(',');
    await query(
      `INSERT INTO monitoring_readings
         (batch_id, tenant_id, local_project_id, measured_at, parameter, value, unit,
          quality_flag, row_number, in_period, raw)
       VALUES ${placeholders}
       ON CONFLICT (batch_id, parameter, measured_at, row_number) DO NOTHING`,
      chunk.flat(),
    );
  }

  if (skippedNoTimestamp) {
    logger.warn(
      `Batch ${batch.id}: ${skippedNoTimestamp} rows skipped — unparseable timestamp`,
    );
  }

  return { readingsWritten: values.length, skippedNoTimestamp };
}

export async function saveMapping({ tenantId, batch, rules, saveProfileName }) {
  const components = await listEntryComponentTargets(batch.entryId, { tenantId });
  const { valid, errors } = validateRules(rules, {
    columnProfile: batch.columnProfile,
    components,
  });

  if (errors.length) {
    const err = new Error(errors[0]);
    err.status = 400;
    err.details = errors;
    throw err;
  }
  if (!valid.length) {
    const err = new Error('Map at least one column to a component input before continuing.');
    err.status = 400;
    throw err;
  }

  const { readingsWritten, skippedNoTimestamp } = await normalizeReadings({
    batch,
    rules: valid,
  });

  let profileId = batch.mappingProfileId || null;
  if (saveProfileName) {
    const inserted = await query(
      `INSERT INTO monitoring_mapping_profiles
         (tenant_id, local_project_id, name, rules)
       VALUES ($1,$2,$3,$4)
       RETURNING id`,
      [tenantId, batch.localProjectId, String(saveProfileName).slice(0, 120), JSON.stringify(valid)],
    );
    profileId = inserted.rows[0]?.id || profileId;
  }

  await updateBatch(batch.id, {
    mapping_rules: JSON.stringify(valid),
    mapping_profile_id: profileId,
    status: 'mapped',
    dq_run_id: null,
    error_message: null,
  });

  return { rules: valid, readingsWritten, skippedNoTimestamp, profileId };
}

export default {
  getMappingContext,
  buildSuggestions,
  validateRules,
  normalizeReadings,
  saveMapping,
  AGGREGATIONS,
};
