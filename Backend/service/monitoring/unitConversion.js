/**
 * Explicit unit conversion for raw monitoring values.
 *
 * Deliberately conservative: every factor is enumerated, and cross-dimension
 * requests throw rather than guessing. A silent wrong factor here would corrupt
 * a registry submission, so an error the operator must resolve is the safer
 * failure mode.
 */

/** Canonical unit key per dimension, with factors expressed in that base. */
const DIMENSIONS = {
  mass: {
    base: 'kg',
    units: {
      kg: 1,
      g: 0.001,
      mg: 0.000001,
      t: 1000,
      tonne: 1000,
      tonnes: 1000,
      ton: 1000,
      mt: 1000,
      kt: 1000000,
      lb: 0.45359237,
      lbs: 0.45359237,
      oz: 0.0283495231,
    },
  },
  co2e: {
    base: 'kgco2e',
    units: {
      kgco2e: 1,
      kgco2: 1,
      gco2e: 0.001,
      gco2: 0.001,
      tco2e: 1000,
      tco2: 1000,
      tonneco2e: 1000,
      ktco2e: 1000000,
    },
  },
  volume: {
    base: 'm3',
    units: {
      m3: 1,
      l: 0.001,
      litre: 0.001,
      litres: 0.001,
      liter: 0.001,
      liters: 0.001,
      ml: 0.000001,
      cm3: 0.000001,
      dm3: 0.001,
      ft3: 0.0283168466,
      gal: 0.00378541178,
    },
  },
  energy: {
    base: 'mj',
    units: {
      mj: 1,
      kj: 0.001,
      j: 0.000001,
      gj: 1000,
      tj: 1000000,
      kwh: 3.6,
      mwh: 3600,
      gwh: 3600000,
      wh: 0.0036,
      btu: 0.00105505585,
      therm: 105.505585,
    },
  },
  length: {
    base: 'm',
    units: {
      m: 1,
      km: 1000,
      cm: 0.01,
      mm: 0.001,
      mi: 1609.344,
      ft: 0.3048,
      yd: 0.9144,
    },
  },
  time: {
    base: 'h',
    units: {
      h: 1,
      hr: 1,
      hrs: 1,
      hour: 1,
      hours: 1,
      min: 1 / 60,
      minute: 1 / 60,
      minutes: 1 / 60,
      s: 1 / 3600,
      sec: 1 / 3600,
      second: 1 / 3600,
      seconds: 1 / 3600,
      d: 24,
      day: 24,
      days: 24,
    },
  },
  area: {
    base: 'm2',
    units: {
      m2: 1,
      km2: 1000000,
      ha: 10000,
      hectare: 10000,
      acre: 4046.8564224,
      ft2: 0.09290304,
    },
  },
  ratio: {
    base: 'fraction',
    units: {
      fraction: 1,
      ratio: 1,
      '%': 0.01,
      pct: 0.01,
      percent: 0.01,
      ppm: 0.000001,
    },
  },
};

/** Rate units are a numerator dimension over a time dimension. */
const RATE_SEPARATORS = /[/]|\bper\b/i;

export function normalizeUnit(unit) {
  if (unit === null || unit === undefined) return null;
  const raw = String(unit).trim();
  if (!raw) return null;
  return raw
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/co₂/g, 'co2')
    .replace(/[·⋅]/g, '')
    .replace(/³/g, '3')
    .replace(/²/g, '2');
}

function findDimension(normalized) {
  for (const [name, spec] of Object.entries(DIMENSIONS)) {
    if (Object.prototype.hasOwnProperty.call(spec.units, normalized)) {
      return { dimension: name, factor: spec.units[normalized] };
    }
  }
  return null;
}

/**
 * Describe a unit as either a scalar dimension or a rate (numerator/time).
 * @returns {{kind:'scalar'|'rate', dimension:string, factor:number,
 *            timeDimension?:string, timeFactor?:number} | null}
 */
export function describeUnit(unit) {
  const normalized = normalizeUnit(unit);
  if (!normalized) return null;

  const scalar = findDimension(normalized);
  if (scalar) {
    return { kind: 'scalar', dimension: scalar.dimension, factor: scalar.factor };
  }

  const parts = normalized.split(RATE_SEPARATORS).filter(Boolean);
  if (parts.length === 2) {
    const num = findDimension(parts[0]);
    const den = findDimension(parts[1]);
    if (num && den && den.dimension === 'time') {
      return {
        kind: 'rate',
        dimension: num.dimension,
        factor: num.factor,
        timeDimension: 'time',
        timeFactor: den.factor,
      };
    }
  }
  return null;
}

export class UnitConversionError extends Error {
  constructor(message, { from, to } = {}) {
    super(message);
    this.name = 'UnitConversionError';
    this.from = from;
    this.to = to;
  }
}

/**
 * Multiplicative factor to convert `from` into `to`.
 * Returns 1 when either side is unknown-but-identical, and throws when the
 * dimensions differ or a unit is unrecognized.
 */
export function conversionFactor(from, to) {
  const nf = normalizeUnit(from);
  const nt = normalizeUnit(to);

  if (!nf || !nt) return 1;
  if (nf === nt) return 1;

  const df = describeUnit(nf);
  const dt = describeUnit(nt);

  if (!df || !dt) {
    throw new UnitConversionError(
      `Cannot convert "${from}" to "${to}" — unit not recognized. Set the target unit to match the source, or convert the column before uploading.`,
      { from, to },
    );
  }
  if (df.kind !== dt.kind) {
    throw new UnitConversionError(
      `Cannot convert "${from}" to "${to}" — one is a rate and the other is not.`,
      { from, to },
    );
  }
  if (df.dimension !== dt.dimension) {
    throw new UnitConversionError(
      `Cannot convert "${from}" (${df.dimension}) to "${to}" (${dt.dimension}) — different physical quantities.`,
      { from, to },
    );
  }

  if (df.kind === 'rate') {
    // (num_from/time_from) → (num_to/time_to)
    return (df.factor / dt.factor) * (dt.timeFactor / df.timeFactor);
  }
  return df.factor / dt.factor;
}

export function convertValue(value, from, to) {
  if (value === null || value === undefined) return null;
  return Number(value) * conversionFactor(from, to);
}

/** True when both units belong to the same dimension and kind. */
export function areUnitsCompatible(from, to) {
  try {
    conversionFactor(from, to);
    return true;
  } catch {
    return false;
  }
}

/** The numerator unit a rate integrates into, e.g. `kg/h` → `kg`. */
export function integratedUnit(rateUnit) {
  const d = describeUnit(rateUnit);
  if (!d || d.kind !== 'rate') return null;
  const spec = DIMENSIONS[d.dimension];
  if (!spec) return null;
  const match = Object.entries(spec.units).find(([, f]) => f === d.factor);
  return match ? match[0] : spec.base;
}

export default {
  normalizeUnit,
  describeUnit,
  conversionFactor,
  convertValue,
  areUnitsCompatible,
  integratedUnit,
  UnitConversionError,
};
