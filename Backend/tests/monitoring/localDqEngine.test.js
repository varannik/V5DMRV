import { describe, it, expect } from 'vitest';
import { evaluateReadings, DIMENSIONS } from '../../service/monitoring/localDqEngine.js';

const PERIOD = { periodStart: '2026-01-01', periodEnd: '2026-01-31' };

/** Hourly clean series across the whole period. */
function cleanReadings({ parameter = 'co2_injected', hours = 24 * 31, unit = 'kg' } = {}) {
  const out = [];
  const base = Date.UTC(2026, 0, 1, 0, 0, 0);
  for (let i = 0; i < hours; i += 1) {
    out.push({
      parameter,
      measuredAt: new Date(base + i * 3600_000),
      value: 100 + (i % 5),
      unit,
      qualityFlag: 'OK',
      rowNumber: i + 2,
      inPeriod: true,
      raw: { cell: String(100 + (i % 5)) },
    });
  }
  return out;
}

function ruleIds(result) {
  return result.violations.map((v) => v.rule_id);
}

function findRule(result, ruleId) {
  return result.violations.find((v) => v.rule_id === ruleId);
}

describe('localDqEngine — report shape', () => {
  it('returns the preflight mapRow shape', () => {
    const result = evaluateReadings(cleanReadings(), {
      ...PERIOD,
      timestampColumn: 'timestamp',
      hasEvidenceSource: true,
      expectedParameters: ['co2_injected'],
    });

    expect(result).toHaveProperty('gatePassed');
    expect(result).toHaveProperty('readinessScore');
    expect(result).toHaveProperty('dimensionScores');
    expect(result).toHaveProperty('highViolationCount');
    expect(result).toHaveProperty('criticalViolationCount');
    expect(result).toHaveProperty('totalViolations');
    expect(Array.isArray(result.violations)).toBe(true);

    for (const dim of DIMENSIONS) {
      expect(typeof result.dimensionScores[dim]).toBe('number');
      expect(result.dimensionScores[dim]).toBeGreaterThanOrEqual(0);
      expect(result.dimensionScores[dim]).toBeLessThanOrEqual(1);
    }
  });

  it('passes the gate on a clean series with evidence attached', () => {
    const result = evaluateReadings(cleanReadings(), {
      ...PERIOD,
      timestampColumn: 'timestamp',
      hasEvidenceSource: true,
      expectedParameters: ['co2_injected'],
    });
    expect(result.gatePassed).toBe(true);
    expect(result.criticalViolationCount).toBe(0);
    expect(result.highViolationCount).toBe(0);
    expect(result.readinessScore).toBeGreaterThan(0.9);
  });

  it('fails the gate with no readings at all', () => {
    const result = evaluateReadings([], PERIOD);
    expect(result.gatePassed).toBe(false);
    expect(result.criticalViolationCount).toBe(1);
    expect(ruleIds(result)).toContain('no_readings');
    expect(result.readinessScore).toBe(0);
  });
});

describe('localDqEngine — golden defective fixture', () => {
  /**
   * One series carrying every defect the plan calls out:
   * a duplicate timestamp, a null run, an out-of-period block and an outlier.
   */
  function defective() {
    const rows = cleanReadings({ hours: 200 });

    // Duplicate timestamp — same parameter, same instant, different row.
    rows.push({
      ...rows[10],
      rowNumber: 900,
      value: 105,
    });

    // Null run of 6 consecutive readings.
    for (let i = 20; i < 26; i += 1) {
      rows[i] = { ...rows[i], value: null, raw: { cell: '' } };
    }

    // Out-of-period block, two days before the period starts.
    const before = Date.UTC(2025, 11, 30, 0, 0, 0);
    for (let i = 0; i < 12; i += 1) {
      rows.push({
        parameter: 'co2_injected',
        measuredAt: new Date(before + i * 3600_000),
        value: 100,
        unit: 'kg',
        qualityFlag: 'OK',
        rowNumber: 1000 + i,
        inPeriod: false,
        raw: { cell: '100' },
      });
    }

    // A single extreme outlier.
    rows[50] = { ...rows[50], value: 500000 };

    return rows;
  }

  const result = evaluateReadings(defective(), {
    ...PERIOD,
    periodPolicy: 'exclude',
    timestampColumn: 'timestamp',
    hasEvidenceSource: true,
    expectedParameters: ['co2_injected'],
  });

  it('detects the duplicate timestamp', () => {
    const v = findRule(result, 'duplicate_timestamps');
    expect(v).toBeDefined();
    expect(v.record_count).toBe(1);
    expect(v.dimension).toBe('uniqueness');
    expect(result.dimensionScores.uniqueness).toBeLessThan(1);
  });

  it('detects the null run', () => {
    const v = findRule(result, 'null_values');
    expect(v).toBeDefined();
    expect(v.record_count).toBe(6);
    expect(v.dimension).toBe('completeness');
    expect(v.row_numbers.length).toBe(6);
  });

  it('detects the out-of-period block and keeps it out of the totals', () => {
    const v = findRule(result, 'outside_period');
    expect(v).toBeDefined();
    expect(v.record_count).toBe(12);
    expect(v.dimension).toBe('timeliness');
    expect(v.severity).toBe('medium');
    expect(v.violation_detail.periodPolicy).toBe('exclude');
  });

  it('detects the outlier', () => {
    const v = findRule(result, 'outliers');
    expect(v).toBeDefined();
    expect(v.dimension).toBe('plausibility');
    expect(v.row_numbers).toContain(52);
    expect(result.dimensionScores.plausibility).toBeLessThan(1);
  });

  it('escalates the out-of-period block to high when the policy includes it', () => {
    const included = evaluateReadings(defective(), {
      ...PERIOD,
      periodPolicy: 'include',
      timestampColumn: 'timestamp',
      hasEvidenceSource: true,
      expectedParameters: ['co2_injected'],
    });
    const v = findRule(included, 'outside_period');
    expect(v.severity).toBe('high');
    expect(included.gatePassed).toBe(false);
  });
});

describe('localDqEngine — individual rules', () => {
  const base = {
    ...PERIOD,
    timestampColumn: 'timestamp',
    hasEvidenceSource: true,
    expectedParameters: ['co2_injected'],
  };

  it('flags mixed units as critical and blocks the gate', () => {
    const rows = cleanReadings({ hours: 40 });
    rows[20] = { ...rows[20], unit: 't' };
    const result = evaluateReadings(rows, base);
    const v = findRule(result, 'unit_drift');
    expect(v.severity).toBe('critical');
    expect(result.gatePassed).toBe(false);
    expect(result.dimensionScores.consistency).toBeLessThanOrEqual(0.5);
  });

  it('flags values that could not be parsed as numbers', () => {
    const rows = cleanReadings({ hours: 40 });
    rows[5] = { ...rows[5], value: null, raw: { cell: 'sensor error' } };
    const result = evaluateReadings(rows, base);
    const v = findRule(result, 'non_numeric');
    expect(v).toBeDefined();
    expect(v.severity).toBe('high');
    expect(v.record_count).toBe(1);
  });

  it('flags a missing timestamp column', () => {
    const result = evaluateReadings(cleanReadings({ hours: 40 }), {
      ...base,
      timestampColumn: null,
    });
    const v = findRule(result, 'no_timestamp_column');
    expect(v.severity).toBe('high');
    expect(result.dimensionScores.timeliness).toBeLessThan(0.7);
  });

  it('flags a missing evidence source as a medium warning that does not block', () => {
    const result = evaluateReadings(cleanReadings(), {
      ...base,
      hasEvidenceSource: false,
    });
    const v = findRule(result, 'no_evidence_source');
    expect(v.severity).toBe('medium');
    expect(result.gatePassed).toBe(true);
  });

  it('flags a mapped input that produced no readings', () => {
    const result = evaluateReadings(cleanReadings(), {
      ...base,
      expectedParameters: ['co2_injected', 'grid_energy'],
    });
    const v = findRule(result, 'missing_parameters');
    expect(v.severity).toBe('high');
    expect(v.violation_detail.parameters).toEqual(['grid_energy']);
    expect(result.gatePassed).toBe(false);
  });

  it('flags a stuck sensor that never changes', () => {
    const rows = cleanReadings({ hours: 40 }).map((r) => ({ ...r, value: 42 }));
    const result = evaluateReadings(rows, base);
    expect(ruleIds(result)).toContain('constant_series');
  });

  it('flags a cumulative series that resets', () => {
    const rows = cleanReadings({ hours: 40 }).map((r, i) => ({ ...r, value: i * 10 }));
    rows[30] = { ...rows[30], value: 5 };
    const result = evaluateReadings(rows, base);
    const v = findRule(result, 'totalizer_reset');
    expect(v).toBeDefined();
    expect(v.severity).toBe('high');
  });

  it('flags sampling gaps far beyond the usual interval', () => {
    const rows = cleanReadings({ hours: 40 });
    // Push everything after index 20 forward by 5 days, opening one large gap.
    for (let i = 20; i < rows.length; i += 1) {
      rows[i] = {
        ...rows[i],
        measuredAt: new Date(rows[i].measuredAt.getTime() + 5 * 86400_000),
      };
    }
    const result = evaluateReadings(rows, base);
    expect(ruleIds(result)).toContain('sampling_gaps');
  });

  it('flags non-OK quality flags', () => {
    const rows = cleanReadings({ hours: 40 });
    rows[3] = { ...rows[3], qualityFlag: 'SUSPECT' };
    const result = evaluateReadings(rows, base);
    const v = findRule(result, 'quality_flagged');
    expect(v).toBeDefined();
    expect(v.violation_detail.flags).toContain('SUSPECT');
  });

  it('sorts violations with the most severe first', () => {
    const rows = cleanReadings({ hours: 40 });
    rows[20] = { ...rows[20], unit: 't' };
    rows[3] = { ...rows[3], qualityFlag: 'SUSPECT' };
    const result = evaluateReadings(rows, base);
    expect(result.violations[0].severity).toBe('critical');
  });
});
