import { describe, it, expect } from 'vitest';
import {
  conversionFactor,
  convertValue,
  areUnitsCompatible,
  describeUnit,
  integratedUnit,
  normalizeUnit,
  UnitConversionError,
} from '../../service/monitoring/unitConversion.js';

describe('normalizeUnit', () => {
  it('folds case, spacing and unicode variants', () => {
    expect(normalizeUnit(' KG ')).toBe('kg');
    expect(normalizeUnit('m³')).toBe('m3');
    expect(normalizeUnit('tCO₂e')).toBe('tco2e');
  });
});

describe('describeUnit', () => {
  it('recognizes scalar units', () => {
    expect(describeUnit('kg')).toMatchObject({ kind: 'scalar', dimension: 'mass' });
  });

  it('recognizes rate units', () => {
    expect(describeUnit('kg/h')).toMatchObject({
      kind: 'rate',
      dimension: 'mass',
      timeDimension: 'time',
    });
    expect(describeUnit('L/min')).toMatchObject({ kind: 'rate', dimension: 'volume' });
  });

  it('returns null for gibberish', () => {
    expect(describeUnit('widgets')).toBeNull();
  });
});

describe('conversionFactor — within a dimension', () => {
  it('converts mass', () => {
    expect(conversionFactor('t', 'kg')).toBe(1000);
    expect(conversionFactor('kg', 't')).toBeCloseTo(0.001, 12);
    expect(conversionFactor('g', 'kg')).toBeCloseTo(0.001, 12);
    expect(conversionFactor('lb', 'kg')).toBeCloseTo(0.45359237, 10);
  });

  it('converts CO2e', () => {
    expect(conversionFactor('tCO2e', 'kgCO2e')).toBe(1000);
  });

  it('converts volume', () => {
    expect(conversionFactor('L', 'm3')).toBeCloseTo(0.001, 12);
    expect(conversionFactor('m3', 'L')).toBeCloseTo(1000, 9);
  });

  it('converts energy', () => {
    expect(conversionFactor('kWh', 'MJ')).toBeCloseTo(3.6, 10);
    expect(conversionFactor('MWh', 'kWh')).toBeCloseTo(1000, 9);
    expect(conversionFactor('GJ', 'MJ')).toBeCloseTo(1000, 9);
  });

  it('converts percent to fraction', () => {
    expect(conversionFactor('%', 'fraction')).toBeCloseTo(0.01, 12);
  });

  it('is the identity for equal or absent units', () => {
    expect(conversionFactor('kg', 'kg')).toBe(1);
    expect(conversionFactor(null, 'kg')).toBe(1);
    expect(conversionFactor('kg', null)).toBe(1);
  });
});

describe('conversionFactor — rates', () => {
  it('converts between rate units', () => {
    expect(conversionFactor('kg/h', 't/h')).toBeCloseTo(0.001, 12);
    // 1 kg/h = 1/60 kg/min
    expect(conversionFactor('kg/h', 'kg/min')).toBeCloseTo(1 / 60, 12);
    // 1 L/min = 60 L/h
    expect(conversionFactor('L/min', 'L/h')).toBeCloseTo(60, 10);
  });

  it('refuses a rate ↔ scalar pair', () => {
    expect(() => conversionFactor('kg/h', 'kg')).toThrow(UnitConversionError);
    expect(() => conversionFactor('kg/h', 'kg')).toThrow(/rate/i);
  });
});

describe('conversionFactor — refusals', () => {
  it('refuses cross-dimension conversion rather than guessing', () => {
    expect(() => conversionFactor('kg', 'L')).toThrow(UnitConversionError);
    expect(() => conversionFactor('kg', 'L')).toThrow(/different physical quantities/i);
    expect(() => conversionFactor('kWh', 'kg')).toThrow(/different physical quantities/i);
    expect(() => conversionFactor('m', 'kg')).toThrow(UnitConversionError);
  });

  it('refuses unrecognized units', () => {
    expect(() => conversionFactor('widgets', 'kg')).toThrow(/not recognized/i);
  });

  it('reports incompatibility without throwing', () => {
    expect(areUnitsCompatible('kg', 't')).toBe(true);
    expect(areUnitsCompatible('kg', 'L')).toBe(false);
    expect(areUnitsCompatible('kg/h', 'kg')).toBe(false);
  });
});

describe('convertValue', () => {
  it('applies the factor', () => {
    expect(convertValue(2.5, 't', 'kg')).toBeCloseTo(2500, 9);
  });

  it('passes null through', () => {
    expect(convertValue(null, 't', 'kg')).toBeNull();
  });
});

describe('integratedUnit', () => {
  it('drops the time dimension from a rate', () => {
    expect(integratedUnit('kg/h')).toBe('kg');
    expect(integratedUnit('m3/h')).toBe('m3');
    expect(integratedUnit('L/min')).toBe('l');
  });

  it('returns null for a scalar', () => {
    expect(integratedUnit('kg')).toBeNull();
  });
});
