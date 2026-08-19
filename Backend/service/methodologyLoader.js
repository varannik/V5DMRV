// ============================================================================
// FILE: service/methodologyLoader.js
// Version: 2.0 - Enhanced with Caching and Better Error Handling
// Compatible with: Puro.Earth (GSC000000) and Isometric (ISO000000)
// ============================================================================
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import yaml from 'js-yaml';
import pool from '../config/db.js';
import logger from '../logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMAS_DIR = path.join(__dirname, '..', 'schemas');

function loadMethodologyFromYaml(methodologyCode) {
    const exactPath = path.join(SCHEMAS_DIR, `${methodologyCode}.yml`);
    if (fs.existsSync(exactPath)) {
        return yaml.load(fs.readFileSync(exactPath, 'utf8'));
    }

    if (!fs.existsSync(SCHEMAS_DIR)) return null;

    for (const file of fs.readdirSync(SCHEMAS_DIR).filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'))) {
        try {
            const parsed = yaml.load(fs.readFileSync(path.join(SCHEMAS_DIR, file), 'utf8'));
            const code = parsed?.methodology?.code || path.basename(file, path.extname(file));
            if (code === methodologyCode) return parsed;
        } catch {
            /* skip invalid files */
        }
    }
    return null;
}

// ✅ In-memory cache for parsed schemas
const schemaCache = new Map();
let cacheEnabled = true;

/**
 * Load a methodology schema by code from Database
 */
export async function loadMethodologySchema(methodologyCode) {
    if (!methodologyCode || methodologyCode === 'null') {
        logger.warn('loadMethodologySchema called with null methodologyCode');
        return null;
    }

    // ✅ Check cache first
    if (cacheEnabled && schemaCache.has(methodologyCode)) {
        logger.debug('Loaded methodology from cache', { code: methodologyCode });
        return schemaCache.get(methodologyCode);
    }

    try {
        const result = await pool.query(
          'SELECT schema_data FROM methodology_schemas WHERE name = $1 OR (schema_data->\'methodology\'->>\'code\') = $1',
          [methodologyCode]
        );

        let parsed;
        if (result.rows.length === 0) {
            parsed = loadMethodologyFromYaml(methodologyCode);
            if (!parsed) {
                logger.warn(`Methodology not found in DB or schemas: ${methodologyCode}`);
                return null;
            }
            logger.info('Loaded methodology schema from YAML fallback', {
                code: methodologyCode,
                name: parsed.methodology?.name || parsed.name,
            });
        } else {
            parsed = result.rows[0].schema_data;
            logger.info('Loaded methodology schema from DB', {
                code: methodologyCode,
                name: parsed.methodology?.name || parsed.name,
            });
        }

        // ✅ Cache the parsed schema
        if (cacheEnabled) {
            schemaCache.set(methodologyCode, parsed);
        }

        return parsed;
    } catch (err) {
        const parsed = loadMethodologyFromYaml(methodologyCode);
        if (parsed) {
            logger.warn('Loaded methodology from YAML after DB error', {
                code: methodologyCode,
                error: err.message,
            });
            if (cacheEnabled) schemaCache.set(methodologyCode, parsed);
            return parsed;
        }
        logger.error('Error loading methodology schema from DB', {
            code: methodologyCode,
            error: err.message
        });
        throw err;
    }
}

/**
 * List all available methodology codes from DB
 */
export async function listAvailableMethodologies() {
    try {
        const result = await pool.query('SELECT name FROM methodology_schemas');
        return result.rows.map(row => row.name);
    } catch (error) {
        logger.error('Failed to list methodologies from DB', { error: error.message });
        return [];
    }
}

/**
 * Get all methodology details from DB
 */
export async function listAvailableMethodologiesWithDetails() {
    try {
        const result = await pool.query('SELECT name, registry, schema_data, version FROM methodology_schemas');
        
        return result.rows.map(row => ({
            code: row.schema_data.methodology?.code || row.name,
            name: row.schema_data.methodology?.name || row.name,
            version: row.version,
            standard: row.schema_data.methodology?.standard || row.registry,
            category: row.schema_data.methodology?.category,
            description: row.schema_data.methodology?.description,
            registry: row.registry
        }));
    } catch (error) {
        logger.error('Failed to list methodologies with details from DB', { error: error.message });
        return [];
    }
}

/**
 * Set cache enabled/disabled
 */
export function setCacheEnabled(enabled) {
    cacheEnabled = enabled;
}

/**
 * Clear the schema cache
 */
export function clearSchemaCache() {
    schemaCache.clear();
}

// Default export for convenience
export default {
    loadMethodologySchema,
    listAvailableMethodologies,
    listAvailableMethodologiesWithDetails,
    setCacheEnabled,
    clearSchemaCache
};
