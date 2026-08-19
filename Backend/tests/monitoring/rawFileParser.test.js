import { describe, it, expect } from 'vitest';
import {
  parseUploadedFile,
  detectTimestampColumn,
  profileColumns,
  dataRange,
  inferUnitFromName,
  toNumber,
  toDate,
} from '../../service/monitoring/rawFileParser.js';

const SENSOR_CSV = `timestamp,co2_flowrate_kg_hr,water_flowrate_m3_hr,site,note
2026-01-01T00:00:00Z,120.5,3.2,SITE-A,
2026-01-01T01:00:00Z,118.0,3.1,SITE-A,ok
2026-01-01T02:00:00Z,"1,200.75",3.4,SITE-A,
2026-01-01T03:00:00Z,,3.0,SITE-A,gap
`;

function buf(text) {
  return Buffer.from(text, 'utf8');
}

describe('toNumber', () => {
  it('strips thousands separators', () => {
    expect(toNumber('1,200.75')).toBe(1200.75);
  });

  it('treats common null tokens as null', () => {
    for (const v of ['', '  ', 'NA', 'n/a', 'NULL', 'NaN', '-', '--']) {
      expect(toNumber(v)).toBeNull();
    }
  });

  it('passes finite numbers through and rejects non-finite', () => {
    expect(toNumber(42)).toBe(42);
    expect(toNumber(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe('toDate', () => {
  it('parses ISO timestamps', () => {
    expect(toDate('2026-01-01T02:00:00Z').toISOString()).toBe('2026-01-01T02:00:00.000Z');
  });

  it('reads DD/MM/YYYY as day-first', () => {
    expect(toDate('03/02/2026').toISOString().slice(0, 10)).toBe('2026-02-03');
  });

  it('parses Excel serial numbers in a plausible range', () => {
    expect(toDate('45658').toISOString().slice(0, 10)).toBe('2025-01-01');
  });

  it('rejects text and bare small numbers', () => {
    expect(toDate('SITE-A')).toBeNull();
    expect(toDate('120.5')).toBeNull();
  });
});

describe('inferUnitFromName', () => {
  it('prefers an explicit trailing parenthetical', () => {
    expect(inferUnitFromName('CO2 injected (kg)')).toBe('kg');
  });

  it('reads compound rate units before bare units', () => {
    expect(inferUnitFromName('co2_flowrate_kg_hr')).toBe('kg/h');
    expect(inferUnitFromName('water_flowrate_m3_hr')).toBe('m3/h');
  });

  it('reads simple mass and energy suffixes', () => {
    expect(inferUnitFromName('feedstock_mass_kg')).toBe('kg');
    expect(inferUnitFromName('grid_energy_kwh')).toBe('kWh');
    expect(inferUnitFromName('feedstock_tonnes')).toBe('t');
  });

  it('returns null when nothing matches', () => {
    expect(inferUnitFromName('site')).toBeNull();
  });
});

describe('parseUploadedFile + profiling', () => {
  it('parses a wide sensor CSV into headers and rows', async () => {
    const { headers, rows } = await parseUploadedFile({
      buffer: buf(SENSOR_CSV),
      filename: 'sensor.csv',
    });
    expect(headers).toEqual([
      'timestamp',
      'co2_flowrate_kg_hr',
      'water_flowrate_m3_hr',
      'site',
      'note',
    ]);
    expect(rows).toHaveLength(4);
  });

  it('detects the timestamp column by name and parseability', async () => {
    const { headers, rows } = await parseUploadedFile({
      buffer: buf(SENSOR_CSV),
      filename: 'sensor.csv',
    });
    expect(detectTimestampColumn(headers, rows)).toBe('timestamp');
  });

  it('detects a timestamp column named DATETIME', async () => {
    const csv = 'DATETIME,value\n2026-03-01 10:00:00,5\n2026-03-01 11:00:00,6\n';
    const { headers, rows } = await parseUploadedFile({ buffer: buf(csv), filename: 'a.csv' });
    expect(detectTimestampColumn(headers, rows)).toBe('DATETIME');
  });

  it('profiles column types, units and statistics', async () => {
    const { headers, rows } = await parseUploadedFile({
      buffer: buf(SENSOR_CSV),
      filename: 'sensor.csv',
    });
    const profile = profileColumns(headers, rows, 'timestamp');
    const byName = Object.fromEntries(profile.map((c) => [c.name, c]));

    expect(byName.timestamp.type).toBe('timestamp');

    const co2 = byName.co2_flowrate_kg_hr;
    expect(co2.type).toBe('numeric');
    expect(co2.inferredUnit).toBe('kg/h');
    expect(co2.nullCount).toBe(1);
    expect(co2.filledCount).toBe(3);
    expect(co2.min).toBe(118);
    expect(co2.max).toBe(1200.75);
    expect(co2.mean).toBeCloseTo((120.5 + 118 + 1200.75) / 3, 6);

    expect(byName.site.type).toBe('text');
    expect(byName.site.distinctCount).toBe(1);
  });

  it('reports the data range from the timestamp column', async () => {
    const { headers, rows } = await parseUploadedFile({
      buffer: buf(SENSOR_CSV),
      filename: 'sensor.csv',
    });
    const { start, end } = dataRange(headers, rows, 'timestamp');
    expect(start.toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(end.toISOString()).toBe('2026-01-01T03:00:00.000Z');
  });

  it('names blank headers positionally', async () => {
    const csv = 'timestamp,,value\n2026-01-01T00:00:00Z,x,1\n';
    const { headers } = await parseUploadedFile({ buffer: buf(csv), filename: 'a.csv' });
    expect(headers[1]).toBe('column_2');
  });

  it('rejects an empty file', async () => {
    await expect(parseUploadedFile({ buffer: buf(''), filename: 'a.csv' })).rejects.toThrow(
      /no rows/i,
    );
  });
});
