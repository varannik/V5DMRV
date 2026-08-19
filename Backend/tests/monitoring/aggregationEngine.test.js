import { describe, it, expect } from 'vitest';
import {
  aggregateBatch,
  aggregateRule,
  prepareSeries,
  integrateOverTime,
  computationHash,
} from '../../service/monitoring/aggregationEngine.js';

const PERIOD = { periodStart: '2026-01-01', periodEnd: '2026-01-31', periodPolicy: 'exclude' };

/** Build readings at a fixed hourly cadence starting 2026-01-01T00:00Z. */
function hourly(values, { parameter = 'p', unit = 'kg', startHour = 0 } = {}) {
  const base = Date.UTC(2026, 0, 1, 0, 0, 0);
  return values.map((v, i) => ({
    parameter,
    measuredAt: new Date(base + (startHour + i) * 3600_000),
    value: v,
    unit,
    rowNumber: i + 2,
    inPeriod: true,
    raw: { cell: String(v) },
  }));
}

function rule(overrides = {}) {
  return {
    source_column: 'col',
    parameter: 'p',
    source_unit: 'kg',
    component_id: 'cmp_1',
    input_key: 'feedstock_mass',
    target_unit: 'kg',
    aggregation: 'sum',
    weight_column: null,
    ...overrides,
  };
}

function agg(overrides, readings, period = PERIOD) {
  return aggregateRule({ rule: rule(overrides), readings, period });
}

describe('prepareSeries', () => {
  it('drops null and non-numeric values', () => {
    const readings = hourly([1, 2, 3]);
    readings[1] = { ...readings[1], value: null };
    expect(prepareSeries(readings, PERIOD)).toHaveLength(2);
  });

  it('excludes out-of-period readings by default', () => {
    const readings = [
      ...hourly([1, 2]),
      // 2025-12-30, before the period
      {
        parameter: 'p',
        measuredAt: new Date(Date.UTC(2025, 11, 30, 0, 0, 0)),
        value: 99,
        unit: 'kg',
        rowNumber: 50,
        inPeriod: false,
        raw: {},
      },
    ];
    const series = prepareSeries(readings, PERIOD);
    expect(series).toHaveLength(2);
    expect(series.map((p) => p.value)).toEqual([1, 2]);
  });

  it('includes out-of-period readings when the policy says so', () => {
    const readings = [
      ...hourly([1, 2]),
      {
        parameter: 'p',
        measuredAt: new Date(Date.UTC(2025, 11, 30, 0, 0, 0)),
        value: 99,
        unit: 'kg',
        rowNumber: 50,
        inPeriod: false,
        raw: {},
      },
    ];
    const series = prepareSeries(readings, { ...PERIOD, periodPolicy: 'include' });
    expect(series).toHaveLength(3);
  });

  it('clamps out-of-period readings to the period edge', () => {
    const readings = [
      {
        parameter: 'p',
        measuredAt: new Date(Date.UTC(2025, 11, 30, 0, 0, 0)),
        value: 99,
        unit: 'kg',
        rowNumber: 50,
        inPeriod: false,
        raw: {},
      },
    ];
    const series = prepareSeries(readings, { ...PERIOD, periodPolicy: 'clamp' });
    expect(series).toHaveLength(1);
    expect(new Date(series[0].t).toISOString()).toBe('2026-01-01T00:00:00.000Z');
  });

  it('resolves duplicate timestamps latest-wins, matching _calculateTotals', () => {
    const readings = hourly([10, 20]);
    // Same instant as row 2, but a later row in the file.
    readings.push({ ...readings[0], value: 15, rowNumber: 99 });
    const series = prepareSeries(readings, PERIOD);
    expect(series).toHaveLength(2);
    expect(series[0].value).toBe(15);
  });
});

describe('aggregateRule — each rule', () => {
  const readings = hourly([10, 20, 30, 40]);

  it('sum', () => {
    expect(agg({ aggregation: 'sum' }, readings).value).toBe(100);
  });

  it('mean', () => {
    expect(agg({ aggregation: 'mean' }, readings).value).toBe(25);
  });

  it('median with an even count averages the middle two', () => {
    expect(agg({ aggregation: 'median' }, readings).value).toBe(25);
  });

  it('median with an odd count takes the middle', () => {
    expect(agg({ aggregation: 'median' }, hourly([10, 20, 30])).value).toBe(20);
  });

  it('min and max', () => {
    expect(agg({ aggregation: 'min' }, readings).value).toBe(10);
    expect(agg({ aggregation: 'max' }, readings).value).toBe(40);
  });

  it('first and last follow time order, not file order', () => {
    const shuffled = [...readings].reverse();
    expect(agg({ aggregation: 'first' }, shuffled).value).toBe(10);
    expect(agg({ aggregation: 'last' }, shuffled).value).toBe(40);
  });

  it('delta is last minus first', () => {
    expect(agg({ aggregation: 'delta' }, hourly([100, 150, 400])).value).toBe(300);
  });

  it('count ignores the source unit', () => {
    const result = agg({ aggregation: 'count', target_unit: null }, readings);
    expect(result.value).toBe(4);
    expect(result.unit).toBe('count');
  });

  it('weighted_mean uses the weight carried on each row', () => {
    const weighted = hourly([10, 20]).map((r, i) => ({
      ...r,
      raw: { ...r.raw, weight: i === 0 ? 1 : 3 },
    }));
    // (10×1 + 20×3) / 4 = 17.5
    expect(agg({ aggregation: 'weighted_mean', weight_column: 'w' }, weighted).value).toBe(17.5);
  });

  it('weighted_mean errors when no weights are usable', () => {
    const result = agg({ aggregation: 'weighted_mean', weight_column: 'w' }, readings);
    expect(result.status).toBe('error');
    expect(result.message).toMatch(/weight column/i);
  });

  it('reports rowsUsed and min/mean/max alongside the value', () => {
    const result = agg({ aggregation: 'sum' }, readings);
    expect(result.rowsUsed).toBe(4);
    expect(result.min).toBe(10);
    expect(result.max).toBe(40);
    expect(result.mean).toBe(25);
    expect(result.series).toHaveLength(4);
  });
});

describe('aggregateRule — integrate_over_time', () => {
  it('integrates a constant rate: 100 kg/h across 4 hours is 400 kg', () => {
    // Readings at t=0,1,2,3 h all at 100 kg/h → trapezoid over 3 h = 300 kg.
    const result = agg(
      { aggregation: 'integrate_over_time', source_unit: 'kg/h', target_unit: 'kg' },
      hourly([100, 100, 100, 100], { unit: 'kg/h' }),
    );
    expect(result.value).toBeCloseTo(300, 9);
    expect(result.unit).toBe('kg');
  });

  it('integrates a ramp using the trapezoidal rule', () => {
    // Spreadsheet check, readings at 0,1,2,3 h with values 0,10,20,30 kg/h:
    //   (0+10)/2×1 + (10+20)/2×1 + (20+30)/2×1 = 5 + 15 + 25 = 45 kg
    const result = agg(
      { aggregation: 'integrate_over_time', source_unit: 'kg/h', target_unit: 'kg' },
      hourly([0, 10, 20, 30], { unit: 'kg/h' }),
    );
    expect(result.value).toBeCloseTo(45, 9);
  });

  it('honours a per-minute time basis', () => {
    // 5 L/min held over 2 h = 5 × 120 min = 600 L.
    const readings = hourly([5, 5, 5], { unit: 'L/min' });
    const result = agg(
      { aggregation: 'integrate_over_time', source_unit: 'L/min', target_unit: 'L' },
      readings,
    );
    expect(result.value).toBeCloseTo(600, 6);
    expect(result.unit).toBe('L');
  });

  it('converts the integrated quantity into the target unit', () => {
    // 1000 kg/h over 3 h = 3000 kg = 3 t.
    const result = agg(
      { aggregation: 'integrate_over_time', source_unit: 'kg/h', target_unit: 't' },
      hourly([1000, 1000, 1000, 1000], { unit: 'kg/h' }),
    );
    expect(result.value).toBeCloseTo(3, 9);
    expect(result.unit).toBe('t');
  });

  it('returns zero for a single reading, which spans no time', () => {
    const result = agg(
      { aggregation: 'integrate_over_time', source_unit: 'kg/h', target_unit: 'kg' },
      hourly([100], { unit: 'kg/h' }),
    );
    expect(result.value).toBe(0);
  });

  it('integrateOverTime returns null for an empty series', () => {
    expect(integrateOverTime([])).toBeNull();
  });
});

describe('aggregateRule — unit conversion', () => {
  it('applies the conversion factor and reports it', () => {
    const result = agg(
      { aggregation: 'sum', source_unit: 't', target_unit: 'kg' },
      hourly([1, 2], { unit: 't' }),
    );
    expect(result.value).toBeCloseTo(3000, 9);
    expect(result.conversionFactor).toBe(1000);
    expect(result.sourceUnit).toBe('t');
    expect(result.unit).toBe('kg');
  });

  it('reports factor 1 when no conversion was needed', () => {
    const result = agg({ aggregation: 'sum' }, hourly([1, 2]));
    expect(result.conversionFactor).toBe(1);
  });

  it('refuses a cross-dimension conversion instead of producing a number', () => {
    const result = agg(
      { aggregation: 'sum', source_unit: 'kg', target_unit: 'L' },
      hourly([1, 2]),
    );
    expect(result.status).toBe('error');
    expect(result.value).toBeNull();
    expect(result.message).toMatch(/different physical quantities/i);
  });
});

describe('aggregateRule — no data', () => {
  it('flags an empty in-period series as blocking', () => {
    const result = agg({ aggregation: 'sum' }, []);
    expect(result.status).toBe('no_data');
    expect(result.value).toBeNull();
    expect(result.rowsUsed).toBe(0);
    expect(result.message).toMatch(/no readings/i);
  });
});

describe('computationHash', () => {
  const args = { batchId: 'b1', rule: rule(), period: PERIOD, value: 100 };

  it('is stable for identical inputs', () => {
    expect(computationHash(args)).toBe(computationHash({ ...args }));
  });

  it('changes when the value changes', () => {
    expect(computationHash(args)).not.toBe(computationHash({ ...args, value: 101 }));
  });

  it('changes when the rule changes', () => {
    expect(computationHash(args)).not.toBe(
      computationHash({ ...args, rule: rule({ aggregation: 'mean' }) }),
    );
  });

  it('changes when the period changes', () => {
    expect(computationHash(args)).not.toBe(
      computationHash({ ...args, period: { ...PERIOD, periodEnd: '2026-02-28' } }),
    );
  });

  it('changes when the batch changes', () => {
    expect(computationHash(args)).not.toBe(computationHash({ ...args, batchId: 'b2' }));
  });
});

describe('aggregateBatch', () => {
  it('aggregates each rule against its own parameter', () => {
    const readings = [
      ...hourly([10, 20], { parameter: 'mass' }),
      ...hourly([2, 4], { parameter: 'energy', unit: 'kWh' }),
    ];
    const results = aggregateBatch({
      batchId: 'b1',
      rules: [
        rule({ parameter: 'mass', input_key: 'feedstock_mass', aggregation: 'sum' }),
        rule({
          parameter: 'energy',
          input_key: 'grid_energy',
          aggregation: 'sum',
          source_unit: 'kWh',
          target_unit: 'MJ',
        }),
      ],
      readings,
      period: PERIOD,
    });

    expect(results).toHaveLength(2);
    expect(results[0]).toMatchObject({ inputKey: 'feedstock_mass', value: 30, status: 'ready' });
    expect(results[1].inputKey).toBe('grid_energy');
    expect(results[1].value).toBeCloseTo(6 * 3.6, 9);
    expect(results[0].computationHash).toBeTruthy();
    expect(results[0].computationHash).not.toBe(results[1].computationHash);
  });

  it('leaves computationHash null when a rule could not compute', () => {
    const results = aggregateBatch({
      batchId: 'b1',
      rules: [rule({ parameter: 'missing' })],
      readings: [],
      period: PERIOD,
    });
    expect(results[0].status).toBe('no_data');
    expect(results[0].computationHash).toBeNull();
  });
});
