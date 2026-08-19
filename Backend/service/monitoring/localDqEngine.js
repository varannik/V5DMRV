/**
 * Local data-quality engine for normalized monitoring readings.
 *
 * Emits exactly the shape `preflightService.mapRow()` returns, so the UI renders
 * local and DataSentinel results through one component. This lane always works,
 * including when DataSentinel credentials are absent.
 *
 * Pure: takes readings in, returns a report. No database or network imports.
 *
 * @see docs/monitoring-raw-data-dqa-plan.md
 */

export const DIMENSIONS = [
  'completeness',
  'uniqueness',
  'validity',
  'timeliness',
  'consistency',
  'plausibility',
  'traceability',
];

/** Severity ranking used for the gate and for ordering the violation list. */
const SEVERITY_RANK = { critical: 3, high: 2, medium: 1, low: 0 };

function median(sorted) {
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function quantile(sorted, q) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/** Most common gap between consecutive readings, in ms. */
function modalInterval(times) {
  if (times.length < 3) return null;
  const gaps = [];
  for (let i = 1; i < times.length; i += 1) {
    const g = times[i] - times[i - 1];
    if (g > 0) gaps.push(g);
  }
  if (!gaps.length) return null;
  gaps.sort((a, b) => a - b);
  return median(gaps);
}

function group(readings) {
  const byParam = new Map();
  for (const r of readings) {
    if (!byParam.has(r.parameter)) byParam.set(r.parameter, []);
    byParam.get(r.parameter).push(r);
  }
  for (const list of byParam.values()) {
    list.sort((a, b) => a.measuredAt - b.measuredAt);
  }
  return byParam;
}

/**
 * @param {Array<{parameter,measuredAt:Date,value:number|null,unit,qualityFlag,rowNumber,inPeriod}>} readings
 * @param {object} context batch metadata: periodStart, periodEnd, periodPolicy,
 *   timestampColumn, hasEvidenceSource, expectedParameters
 * @returns {{gatePassed, readinessScore, dimensionScores, violations, report}}
 */
export function evaluateReadings(readings, context = {}) {
  const {
    periodStart = null,
    periodEnd = null,
    periodPolicy = 'exclude',
    timestampColumn = null,
    hasEvidenceSource = false,
    expectedParameters = [],
  } = context;

  const violations = [];
  const scores = {};
  const addViolation = (v) => {
    violations.push({
      id: `${v.dimension}:${v.rule_id}:${violations.length}`,
      rule_id: v.rule_id,
      rule_name: v.rule_name,
      dimension: v.dimension,
      severity: v.severity,
      affected_field: v.affected_field || null,
      record_count: v.record_count ?? 0,
      violation_detail: v.detail || {},
      row_numbers: v.rowNumbers ? v.rowNumbers.slice(0, 500) : [],
      status: 'open',
    });
  };

  const start = periodStart ? new Date(`${periodStart}T00:00:00.000Z`) : null;
  const end = periodEnd ? new Date(`${periodEnd}T23:59:59.999Z`) : null;

  // Rows the aggregation engine will actually use.
  const effective = periodPolicy === 'exclude' ? readings.filter((r) => r.inPeriod) : readings;
  const byParam = group(effective);
  const allByParam = group(readings);

  if (!readings.length) {
    for (const d of DIMENSIONS) scores[d] = 0;
    addViolation({
      rule_id: 'no_readings',
      rule_name: 'No readings to check',
      dimension: 'completeness',
      severity: 'critical',
      record_count: 0,
      detail: { message: 'The mapped columns produced no readings.' },
    });
    return finalize({ scores, violations, readings, effective, context });
  }

  // ── completeness: blank values, missing parameters, period coverage ────────
  {
    let nullCount = 0;
    const nullRows = [];
    for (const r of effective) {
      if (r.value === null || r.value === undefined || Number.isNaN(r.value)) {
        nullCount += 1;
        if (nullRows.length < 500) nullRows.push(r.rowNumber);
      }
    }
    const nullRatio = effective.length ? nullCount / effective.length : 0;

    if (nullCount > 0) {
      addViolation({
        rule_id: 'null_values',
        rule_name: `${nullCount} blank value${nullCount === 1 ? '' : 's'} in mapped columns`,
        dimension: 'completeness',
        severity: nullRatio > 0.2 ? 'high' : nullRatio > 0.05 ? 'medium' : 'low',
        record_count: nullCount,
        rowNumbers: nullRows,
        detail: { nullRatio: Number(nullRatio.toFixed(4)) },
      });
    }

    const missing = expectedParameters.filter((p) => !byParam.has(p) || byParam.get(p).length === 0);
    if (missing.length) {
      addViolation({
        rule_id: 'missing_parameters',
        rule_name: `No readings for ${missing.length} mapped input${missing.length === 1 ? '' : 's'}`,
        dimension: 'completeness',
        severity: 'high',
        affected_field: missing.join(', '),
        record_count: missing.length,
        detail: { parameters: missing },
      });
    }

    // Coverage of the entry period by observed timestamps.
    let coverage = 1;
    if (start && end && effective.length) {
      const times = effective.map((r) => r.measuredAt.getTime()).sort((a, b) => a - b);
      const span = end.getTime() - start.getTime();
      const observed = Math.min(end.getTime(), times[times.length - 1]) -
        Math.max(start.getTime(), times[0]);
      coverage = span > 0 ? Math.max(0, Math.min(1, observed / span)) : 1;
      if (coverage < 0.9) {
        addViolation({
          rule_id: 'period_coverage',
          rule_name: `Readings cover only ${Math.round(coverage * 100)}% of the entry period`,
          dimension: 'completeness',
          severity: coverage < 0.5 ? 'high' : 'medium',
          record_count: effective.length,
          detail: { coverage: Number(coverage.toFixed(4)) },
        });
      }
    }

    scores.completeness = clamp01(
      (1 - Math.min(nullRatio * 2, 1)) * 0.5 +
        coverage * 0.3 +
        (missing.length ? 0 : 0.2),
    );
  }

  // ── uniqueness: duplicate (parameter, timestamp) pairs ────────────────────
  {
    let duplicates = 0;
    const dupRows = [];
    for (const list of byParam.values()) {
      const seen = new Set();
      for (const r of list) {
        const key = r.measuredAt.getTime();
        if (seen.has(key)) {
          duplicates += 1;
          if (dupRows.length < 500) dupRows.push(r.rowNumber);
        } else {
          seen.add(key);
        }
      }
    }
    const ratio = effective.length ? duplicates / effective.length : 0;
    if (duplicates > 0) {
      addViolation({
        rule_id: 'duplicate_timestamps',
        rule_name: `${duplicates} duplicate timestamp${duplicates === 1 ? '' : 's'} — the later reading wins`,
        dimension: 'uniqueness',
        severity: ratio > 0.1 ? 'high' : 'medium',
        record_count: duplicates,
        rowNumbers: dupRows,
        detail: { duplicateRatio: Number(ratio.toFixed(4)) },
      });
    }
    scores.uniqueness = clamp01(1 - Math.min(ratio * 3, 1));
  }

  // ── validity: non-numeric text, negatives on cumulative quantities ────────
  {
    let invalid = 0;
    const invalidRows = [];
    let negative = 0;
    const negativeRows = [];

    for (const r of effective) {
      const rawCell = r.raw?.cell;
      if (
        (r.value === null || r.value === undefined) &&
        rawCell !== undefined &&
        String(rawCell).trim() !== ''
      ) {
        invalid += 1;
        if (invalidRows.length < 500) invalidRows.push(r.rowNumber);
      }
      if (typeof r.value === 'number' && r.value < 0) {
        negative += 1;
        if (negativeRows.length < 500) negativeRows.push(r.rowNumber);
      }
    }

    if (invalid > 0) {
      addViolation({
        rule_id: 'non_numeric',
        rule_name: `${invalid} value${invalid === 1 ? '' : 's'} could not be read as a number`,
        dimension: 'validity',
        severity: 'high',
        record_count: invalid,
        rowNumbers: invalidRows,
        detail: {},
      });
    }
    if (negative > 0) {
      addViolation({
        rule_id: 'negative_values',
        rule_name: `${negative} negative value${negative === 1 ? '' : 's'}`,
        dimension: 'validity',
        severity: 'medium',
        record_count: negative,
        rowNumbers: negativeRows,
        detail: {
          message:
            'Negative readings are valid for some parameters (net flows) and impossible for others (masses). Confirm before applying.',
        },
      });
    }

    const invalidRatio = effective.length ? invalid / effective.length : 0;
    const negativeRatio = effective.length ? negative / effective.length : 0;
    scores.validity = clamp01(1 - Math.min(invalidRatio * 3, 1) - Math.min(negativeRatio, 0.3));
  }

  // ── timeliness: out-of-period rows, gaps, missing timestamp column ─────────
  {
    const outside = readings.filter((r) => !r.inPeriod);
    if (outside.length) {
      addViolation({
        rule_id: 'outside_period',
        rule_name: `${outside.length} reading${outside.length === 1 ? '' : 's'} fall outside the entry period`,
        dimension: 'timeliness',
        severity: periodPolicy === 'include' ? 'high' : 'medium',
        record_count: outside.length,
        rowNumbers: outside.slice(0, 500).map((r) => r.rowNumber),
        detail: {
          periodPolicy,
          message:
            periodPolicy === 'include'
              ? 'The batch is set to include them, so they will inflate the period totals.'
              : 'They are excluded from the totals.',
        },
      });
    }

    if (!timestampColumn) {
      addViolation({
        rule_id: 'no_timestamp_column',
        rule_name: 'No timestamp column detected',
        dimension: 'timeliness',
        severity: 'high',
        record_count: readings.length,
        detail: {
          message:
            'Readings were given synthetic timestamps, so gap detection and rate integration are unreliable.',
        },
      });
    }

    let gapCount = 0;
    let worstGapRatio = 0;
    for (const list of byParam.values()) {
      const times = list.map((r) => r.measuredAt.getTime());
      const interval = modalInterval(times);
      if (!interval) continue;
      for (let i = 1; i < times.length; i += 1) {
        const gap = times[i] - times[i - 1];
        if (gap > interval * 3) {
          gapCount += 1;
          worstGapRatio = Math.max(worstGapRatio, gap / interval);
        }
      }
    }
    if (gapCount > 0) {
      addViolation({
        rule_id: 'sampling_gaps',
        rule_name: `${gapCount} gap${gapCount === 1 ? '' : 's'} longer than 3× the usual interval`,
        dimension: 'timeliness',
        severity: worstGapRatio > 10 ? 'high' : 'medium',
        record_count: gapCount,
        detail: { worstGapRatio: Math.round(worstGapRatio) },
      });
    }

    const outsideRatio = readings.length ? outside.length / readings.length : 0;
    scores.timeliness = clamp01(
      (timestampColumn ? 0.5 : 0.1) +
        0.3 * (1 - Math.min(outsideRatio * 2, 1)) +
        0.2 * (gapCount === 0 ? 1 : Math.max(0, 1 - gapCount / 20)),
    );
  }

  // ── consistency: unit drift, non-monotonic totalizers ─────────────────────
  {
    let unitDrift = 0;
    for (const [parameter, list] of allByParam) {
      const units = new Set(list.map((r) => r.unit || '').filter(Boolean));
      if (units.size > 1) {
        unitDrift += 1;
        addViolation({
          rule_id: 'unit_drift',
          rule_name: `"${parameter}" mixes units: ${[...units].join(', ')}`,
          dimension: 'consistency',
          severity: 'critical',
          affected_field: parameter,
          record_count: list.length,
          detail: { units: [...units] },
        });
      }
    }

    // A column that only ever rises is probably a totalizer; a single drop is
    // usually a reset or a bad row, which changes what `delta` would compute.
    let resets = 0;
    for (const [parameter, list] of byParam) {
      const values = list.map((r) => r.value).filter((v) => typeof v === 'number');
      if (values.length < 5) continue;
      let rises = 0;
      let drops = 0;
      const dropRows = [];
      for (let i = 1; i < values.length; i += 1) {
        if (values[i] > values[i - 1]) rises += 1;
        else if (values[i] < values[i - 1]) {
          drops += 1;
          if (dropRows.length < 100) dropRows.push(list[i].rowNumber);
        }
      }
      if (rises > values.length * 0.8 && drops > 0) {
        resets += 1;
        addViolation({
          rule_id: 'totalizer_reset',
          rule_name: `"${parameter}" looks cumulative but drops ${drops} time${drops === 1 ? '' : 's'}`,
          dimension: 'consistency',
          severity: 'high',
          affected_field: parameter,
          record_count: drops,
          rowNumbers: dropRows,
          detail: {
            message:
              'If this is a totalizer, a reset breaks a delta aggregation. Split the period or correct the reset.',
          },
        });
      }
    }

    scores.consistency = clamp01(1 - unitDrift * 0.5 - resets * 0.25);
  }

  // ── plausibility: IQR outliers and rate-of-change spikes ──────────────────
  {
    let outliers = 0;
    let spikes = 0;

    for (const [parameter, list] of byParam) {
      const numeric = list.filter((r) => typeof r.value === 'number');
      if (numeric.length < 8) continue;

      const sorted = numeric.map((r) => r.value).sort((a, b) => a - b);
      const q1 = quantile(sorted, 0.25);
      const q3 = quantile(sorted, 0.75);
      const iqr = q3 - q1;
      if (iqr > 0) {
        const lo = q1 - 3 * iqr;
        const hi = q3 + 3 * iqr;
        const rows = [];
        for (const r of numeric) {
          if (r.value < lo || r.value > hi) {
            outliers += 1;
            if (rows.length < 200) rows.push(r.rowNumber);
          }
        }
        if (rows.length) {
          addViolation({
            rule_id: 'outliers',
            rule_name: `"${parameter}" has ${rows.length} extreme outlier${rows.length === 1 ? '' : 's'}`,
            dimension: 'plausibility',
            severity: rows.length > numeric.length * 0.05 ? 'high' : 'medium',
            affected_field: parameter,
            record_count: rows.length,
            rowNumbers: rows,
            detail: {
              lowerBound: Number(lo.toFixed(4)),
              upperBound: Number(hi.toFixed(4)),
            },
          });
        }
      }

      // Step changes far beyond the typical step suggest a stuck or faulty sensor.
      const deltas = [];
      for (let i = 1; i < numeric.length; i += 1) {
        deltas.push(Math.abs(numeric[i].value - numeric[i - 1].value));
      }
      const sortedDeltas = [...deltas].sort((a, b) => a - b);
      const medDelta = median(sortedDeltas);
      if (medDelta && medDelta > 0) {
        const spikeRows = [];
        for (let i = 0; i < deltas.length; i += 1) {
          if (deltas[i] > medDelta * 20) {
            spikes += 1;
            if (spikeRows.length < 200) spikeRows.push(numeric[i + 1].rowNumber);
          }
        }
        if (spikeRows.length) {
          addViolation({
            rule_id: 'rate_spikes',
            rule_name: `"${parameter}" jumps sharply ${spikeRows.length} time${spikeRows.length === 1 ? '' : 's'}`,
            dimension: 'plausibility',
            severity: 'medium',
            affected_field: parameter,
            record_count: spikeRows.length,
            rowNumbers: spikeRows,
            detail: { medianStep: Number(medDelta.toFixed(4)) },
          });
        }
      }

      // A sensor that never moves across a whole period is usually stuck.
      if (new Set(numeric.map((r) => r.value)).size === 1) {
        addViolation({
          rule_id: 'constant_series',
          rule_name: `"${parameter}" never changes across the period`,
          dimension: 'plausibility',
          severity: 'medium',
          affected_field: parameter,
          record_count: numeric.length,
          detail: { value: numeric[0].value },
        });
      }
    }

    const total = effective.length || 1;
    scores.plausibility = clamp01(
      1 - Math.min((outliers / total) * 5, 0.6) - Math.min((spikes / total) * 5, 0.3),
    );
  }

  // ── traceability: evidence source and quality flags ───────────────────────
  {
    if (!hasEvidenceSource) {
      addViolation({
        rule_id: 'no_evidence_source',
        rule_name: 'Raw file is not attached as an evidence source',
        dimension: 'traceability',
        severity: 'medium',
        record_count: 0,
        detail: {
          message:
            'Verifiers expect the underlying file to be linked to the datapoints it produced. Sync it on the apply step.',
        },
      });
    }

    const flagged = effective.filter(
      (r) => r.qualityFlag && !/^(ok|good|valid|1|true|normal)$/i.test(r.qualityFlag),
    );
    if (flagged.length) {
      addViolation({
        rule_id: 'quality_flagged',
        rule_name: `${flagged.length} reading${flagged.length === 1 ? '' : 's'} carry a non-OK quality flag`,
        dimension: 'traceability',
        severity: 'medium',
        record_count: flagged.length,
        rowNumbers: flagged.slice(0, 500).map((r) => r.rowNumber),
        detail: { flags: [...new Set(flagged.map((r) => r.qualityFlag))].slice(0, 10) },
      });
    }

    scores.traceability = clamp01(
      (hasEvidenceSource ? 0.6 : 0.2) +
        0.4 * (1 - Math.min(flagged.length / (effective.length || 1), 1)),
    );
  }

  return finalize({ scores, violations, readings, effective, context });
}

function clamp01(n) {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

function finalize({ scores, violations, readings, effective, context }) {
  for (const d of DIMENSIONS) {
    if (scores[d] === undefined) scores[d] = 1;
    scores[d] = Number(clamp01(scores[d]).toFixed(4));
  }

  let critical = 0;
  let high = 0;
  for (const v of violations) {
    if (v.severity === 'critical') critical += 1;
    else if (v.severity === 'high') high += 1;
  }

  const readiness =
    DIMENSIONS.reduce((sum, d) => sum + scores[d], 0) / DIMENSIONS.length;

  violations.sort(
    (a, b) => (SEVERITY_RANK[b.severity] ?? 0) - (SEVERITY_RANK[a.severity] ?? 0),
  );

  return {
    gatePassed: critical + high === 0,
    readinessScore: Number(readiness.toFixed(4)),
    dimensionScores: scores,
    highViolationCount: high,
    criticalViolationCount: critical,
    totalViolations: violations.length,
    violations,
    report: {
      engine: 'minrv_local',
      version: 1,
      dimension_scores: scores,
      readiness_score: Number(readiness.toFixed(4)),
      gate_passed: critical + high === 0,
      rows_checked: readings.length,
      rows_effective: effective.length,
      parameters: [...new Set(effective.map((r) => r.parameter))],
      period: {
        start: context.periodStart || null,
        end: context.periodEnd || null,
        policy: context.periodPolicy || 'exclude',
      },
    },
  };
}

export default { evaluateReadings, DIMENSIONS };
