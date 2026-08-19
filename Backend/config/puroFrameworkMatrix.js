/**
 * Puro dMRV Connect — methodology → frameworks / models matrix
 * @see https://docs.api.puro.earth/dmrv/frameworks
 *
 * Framework / model names are matched against Puro catalog labels (case-insensitive contains).
 */

/** @typedef {{ frameworks: string[]; models: string[] }} MethodologySetup */

/** @type {Record<string, MethodologySetup>} */
export const PURO_FRAMEWORK_MATRIX = {
  // Official codes from Puro frameworks docs
  C03000000: {
    frameworks: ['Facility', 'Output'],
    models: ['LCA', 'CORC'],
  },
  C03202501: {
    frameworks: ['Facility', 'Output', 'Preliminary Assessment'],
    models: ['LCA', 'CORC'],
  },
  C06000000: {
    frameworks: ['Facility', 'Output', 'Preliminary Assessment'],
    models: ['LCA', 'CORC'],
  },
  C09000000: {
    frameworks: ['Facility', 'Output', 'Preliminary Assessment'],
    models: ['LCA', 'CORC'],
  },
  M03202501: {
    frameworks: ['Facility'],
    models: ['LCA', 'CORC'],
  },
  // MinRV pilot default — Geologically Stored Carbon (Backend/schemas/puro.yml)
  GSC2024: {
    frameworks: ['Facility', 'Output', 'Preliminary Assessment'],
    models: ['LCA', 'CORC'],
  },
  GSC: {
    frameworks: ['Facility', 'Output', 'Preliminary Assessment'],
    models: ['LCA', 'CORC'],
  },
};

export const DEFAULT_METHODOLOGY_CODE = 'GSC2024';

/**
 * @param {string} [methodologyCode]
 * @returns {MethodologySetup}
 */
export function getSetupForMethodology(methodologyCode) {
  const code = String(methodologyCode || DEFAULT_METHODOLOGY_CODE).trim();
  if (PURO_FRAMEWORK_MATRIX[code]) return PURO_FRAMEWORK_MATRIX[code];
  const upper = code.toUpperCase();
  for (const [key, value] of Object.entries(PURO_FRAMEWORK_MATRIX)) {
    if (key.toUpperCase() === upper) return value;
  }
  return PURO_FRAMEWORK_MATRIX[DEFAULT_METHODOLOGY_CODE];
}

/**
 * Match a catalog item by label / name / type containing needle.
 * @param {Array<Record<string, unknown>>} items
 * @param {string} needle
 */
export function findCatalogMatch(items, needle) {
  const n = String(needle).toLowerCase();
  return (
    items.find((item) => {
      const hay = [
        item.label,
        item.name,
        item.title,
        item.type,
        item.code,
        item.id,
      ]
        .filter(Boolean)
        .map((v) => String(v).toLowerCase())
        .join(' ');
      return hay.includes(n) || n.split(/\s+/).every((part) => hay.includes(part));
    }) || null
  );
}
