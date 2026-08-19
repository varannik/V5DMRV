/**
 * Protocol Catalog Controller
 *
 * Serves the static `Backend/data/isometric-catalog.json` mirror of the
 * Isometric Certify "Create new project" wizard catalog. The frontend's 4-step
 * wizard renders entirely from this payload (pathways → protocols → modules
 * → countries), so the JSON is treated as code and PR-reviewed when Isometric
 * ships new protocols.
 *
 * Cached in module scope after first read — the file is tiny and never changes
 * at runtime. Cache resets when the Node process restarts.
 */

import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import logger from '../logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CATALOG_PATH = path.resolve(__dirname, '..', 'data', 'isometric-catalog.json');

let cachedCatalog = null;
let cachedAt = 0;

const loadCatalog = async () => {
  if (cachedCatalog) return cachedCatalog;
  const raw = await fs.readFile(CATALOG_PATH, 'utf8');
  cachedCatalog = JSON.parse(raw);
  cachedAt = Date.now();
  return cachedCatalog;
};

/**
 * GET /api/parity/protocol-catalog
 * Returns: { success, data: { version, pathways, protocols, countries, deepLink } }
 */
export const getProtocolCatalog = async (_req, res) => {
  try {
    const catalog = await loadCatalog();
    res.json({ success: true, data: catalog, cachedAt });
  } catch (err) {
    logger.error(`Failed to load protocol catalog: ${err.stack || err.message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to load protocol catalog',
      error: err.message,
    });
  }
};

/** Internal accessor used by the create-with-certify handler. */
export const readCatalog = loadCatalog;

export default { getProtocolCatalog, readCatalog };
