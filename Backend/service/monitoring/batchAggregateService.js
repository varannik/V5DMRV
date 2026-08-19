/**
 * Compose the aggregate preview shown in review and written by apply.
 *
 * There is exactly one code path: review calls this, apply calls this. No number
 * is recomputed differently between the two screens.
 *
 * @see docs/monitoring-raw-data-dqa-plan.md
 */

import { aggregateBatch } from './aggregationEngine.js';
import { loadReadings } from './batchDqService.js';
import { listEntryComponentTargets, humanizeKey } from './entryTargetsService.js';

function periodOf(batch) {
  return {
    periodStart: batch.periodStart ? String(batch.periodStart).slice(0, 10) : null,
    periodEnd: batch.periodEnd ? String(batch.periodEnd).slice(0, 10) : null,
    periodPolicy: batch.periodPolicy || 'exclude',
  };
}

/**
 * @returns {Promise<{results: object[], componentReadiness: object[], components: object[]}>}
 */
export async function buildAggregatePreview({ tenantId, batch }) {
  const [readings, components] = await Promise.all([
    loadReadings(batch.id),
    listEntryComponentTargets(batch.entryId, { tenantId }),
  ]);

  const componentById = new Map(components.map((c) => [c.componentId, c]));
  const raw = aggregateBatch({
    batchId: batch.id,
    rules: batch.mappingRules || [],
    readings,
    period: periodOf(batch),
  });

  const results = raw.map((r) => {
    const component = componentById.get(r.componentId);
    const input = component?.inputs.find((i) => i.inputKey === r.inputKey);
    return {
      componentId: r.componentId,
      componentName: component?.componentName || r.componentId,
      inputKey: r.inputKey,
      displayName: input?.displayName || humanizeKey(r.inputKey),
      sourceColumn: r.sourceColumn,
      parameter: r.parameter,
      aggregation: r.aggregation,
      value: r.value,
      unit: r.unit,
      sourceUnit: r.sourceUnit,
      conversionFactor: r.conversionFactor,
      rowsUsed: r.rowsUsed,
      min: r.min,
      max: r.max,
      mean: r.mean,
      series: r.series,
      computationHash: r.computationHash,
      status: r.status,
      message: r.message,
    };
  });

  const derivedKeys = new Set(
    results.filter((r) => r.status === 'ready').map((r) => `${r.componentId}:${r.inputKey}`),
  );

  const componentReadiness = components.map((c) => {
    const derived = c.inputs.filter((i) => derivedKeys.has(`${c.componentId}:${i.inputKey}`)).length;
    const filled = c.inputs.filter(
      (i) => i.hasDatapoint || derivedKeys.has(`${c.componentId}:${i.inputKey}`),
    ).length;
    return {
      componentId: c.componentId,
      componentName: c.componentName,
      filled,
      required: c.inputs.length,
      derived,
      missingInputs: c.inputs
        .filter((i) => !i.hasDatapoint && !derivedKeys.has(`${c.componentId}:${i.inputKey}`))
        .map((i) => i.displayName),
    };
  });

  return { results, componentReadiness, components };
}

export default { buildAggregatePreview };
