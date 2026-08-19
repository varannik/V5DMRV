import fs from "fs";
import path from "path";
import yaml from "js-yaml";
import { fileURLToPath } from "url";
import logger from "../logger.js";
import isometricClient from "./isometricApiClient.js";
import { isometricProvider } from "./isometric/isometricProviderRegistry.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

class RegistryService {
  constructor() {
    this.methodologies = [];
    this.registries = [];
    
    this.registryCredentials = {
      'puro.earth': {
        // dMRV Connect uses Partner Client Secret (pcs_) + Access Token (poa_), not OAuth client credentials
        partnerClientSecret: process.env.PURO_PARTNER_CLIENT_SECRET,
        accessToken: process.env.PURO_ACCESS_TOKEN,
        apiBase: process.env.PURO_API_BASE || 'https://api.portal.puro.earth',
        codePrefix: 'GSC',
      },
      'isometric': {
        clientId: process.env.ISOMETRIC_CLIENT_ID,
        clientSecret: process.env.ISOMETRIC_CLIENT_SECRET,
        apiBase: process.env.ISOMETRIC_API_BASE,
        tokenEndpoint: process.env.ISOMETRIC_TOKEN_ENDPOINT,
        codePrefix: 'ISO'
      },
      'verra': {
        clientId: process.env.VERRA_CLIENT_ID || 'verra.earth',
        clientSecret: process.env.VERRA_CLIENT_SECRET || 'verra-secret-demo',
        apiBase: process.env.VERRA_API_BASE || 'https://registry.verra.org/app/api',
        tokenEndpoint: process.env.VERRA_TOKEN_ENDPOINT || 'https://registry.verra.org/oauth/token',
        codePrefix: 'VCS'
      }
    };
    
    this.loadMethodologies();
  }

  loadMethodologies() {
    const schemasDir = path.resolve(__dirname, "../schemas");
    try {
      const files = fs.readdirSync(schemasDir);
      const yamlFiles = files.filter((file) => file.endsWith(".yml") || file.endsWith(".yaml"));
      const methodologies = yamlFiles.flatMap((file) => {
        try {
          const filePath = path.join(schemasDir, file);
          const fileContent = fs.readFileSync(filePath, "utf8");
          const docs = yaml.loadAll(fileContent);
          return docs.filter((doc) => doc && doc.methodology);
        } catch (error) {
          logger.error(`Error parsing YAML file ${file}: ${error.message}`);
          return [];
        }
      });
      this.methodologies = methodologies;
      this.registries = [...new Set(methodologies.map((m) => m.methodology.standard))].filter(
        (r) => r.toLowerCase() !== "verra"
      );
      logger.info(`Loaded ${this.methodologies.length} methodologies`);
    } catch (error) {
      logger.error(`Failed to load methodologies: ${error.message}`);
    }
  }

  async getRegistries() {
    return this.registries;
  }

  async getMethodologiesByRegistry(registryName) {
    const methodologies = this.methodologies
      .filter((m) => m.methodology.standard.toLowerCase() === registryName.toLowerCase())
      .map((m) => {
        // ✅ Enrich each methodology with release date
        const enriched = { ...m.methodology };
        
        // Priority 1: Check if date is already in methodology object
        if (enriched.date) {
          enriched.releaseDate = enriched.date;
          logger.info(`📅 Using direct date field for ${enriched.code}: ${enriched.date}`);
        }
        // Priority 2: Check version_history
        else if (m.version_history && Array.isArray(m.version_history) && m.version_history.length > 0) {
          const latestVersion = m.version_history[0];
          enriched.releaseDate = latestVersion.date;
          enriched.date = latestVersion.date;
          logger.info(`📅 Using version_history date for ${enriched.code}: ${latestVersion.date}`);
        }
        // Priority 3: Fallback to edition
        else {
          enriched.releaseDate = enriched.edition || 'N/A';
          enriched.date = enriched.edition || 'N/A';
          logger.warn(`⚠️ No date or version_history for ${enriched.code}, using edition: ${enriched.edition}`);
        }
        
        return enriched;
      });
    
    logger.info(`📋 Enriched ${methodologies.length} methodologies for ${registryName} with release dates`);
    return methodologies;
  }

  async getMethodology(registryName, methodologyName) {
    const methodology = this.methodologies.find(
      (m) =>
        m.methodology.standard.toLowerCase() === registryName.toLowerCase() &&
        (m.methodology.code.toLowerCase() === methodologyName.toLowerCase() ||
          m.methodology.name.toLowerCase() === methodologyName.toLowerCase())
    );
    
    if (!methodology) {
      return null;
    }
    
    // ✅ Enrich with release date - check multiple sources
    // Priority 1: Check if date is already in methodology object (e.g., PURO)
    if (methodology.methodology.date) {
      methodology.methodology.releaseDate = methodology.methodology.date;
      logger.info(`📅 Using direct date field for ${methodologyName}: ${methodology.methodology.date}`);
    }
    // Priority 2: Check version_history (e.g., Isometric)
    else if (methodology.version_history && Array.isArray(methodology.version_history) && methodology.version_history.length > 0) {
      const latestVersion = methodology.version_history[0];
      methodology.methodology.releaseDate = latestVersion.date;
      methodology.methodology.date = latestVersion.date;
      logger.info(`📅 Using version_history date for ${methodologyName}: ${latestVersion.date}`);
    }
    // Priority 3: Fallback to edition
    else {
      methodology.methodology.releaseDate = methodology.methodology.edition || 'N/A';
      methodology.methodology.date = methodology.methodology.edition || 'N/A';
      logger.warn(`⚠️ No date or version_history for ${methodologyName}, using edition: ${methodology.methodology.edition}`);
    }
    
    return methodology;
  }

  /**
   * ✅ FIXED: Verify API key matches the SELECTED registry (not just any registry)
   * @param {string} apiKey - The API key to check
   * @param {string} expectedRegistry - The registry name that should match (e.g., 'puro.earth', 'isometric')
   * @returns {Object} { valid: boolean, registry: string, message: string }
   */
  async verifyApiKey(apiKey, expectedRegistry = null) {
    if (!apiKey) {
      return {
        valid: false,
        registry: null,
        message: 'No API key provided'
      };
    }

    // If no expected registry provided, auto-detect (backward compatibility)
    if (!expectedRegistry) {
      logger.warn('⚠️ No expected registry provided, auto-detecting...');
      for (const [registryName, credentials] of Object.entries(this.registryCredentials)) {
        if (!credentials.clientId) {
          continue;
        }
        if (apiKey === credentials.clientId) {
          logger.info(`✅ API key VALID for registry: ${registryName}`);
          return {
            valid: true,
            registry: registryName,
            message: `API key valid for ${registryName}`
          };
        }
      }
      logger.warn(`❌ API key INVALID: ${apiKey}`);
      return {
        valid: false,
        registry: null,
        message: 'Invalid API key - does not match any configured registry'
      };
    }

    // ✅ STRICT MODE: Verify key matches the EXPECTED registry
    // Map frontend registry names to backend credential keys
    const registryKeyMap = {
      'puro': 'puro.earth',
      'puro.earth': 'puro.earth',
      'isometric': 'isometric',
      'isometric.earth': 'isometric',
      'verra': 'verra',
      'verra vcs': 'verra'
    };
    
    const credentialKey = registryKeyMap[expectedRegistry.toLowerCase()];
    
    if (!credentialKey) {
      logger.error(`❌ Unknown registry: ${expectedRegistry} (available: ${Object.keys(registryKeyMap).join(', ')})`);
      return {
        valid: false,
        registry: null,
        message: `Unknown registry: ${expectedRegistry}`
      };
    }
    
    const expectedCredentials = this.registryCredentials[credentialKey];

    if (!expectedCredentials) {
      logger.error(`❌ Registry credentials not found for: ${credentialKey}`);
      return {
        valid: false,
        registry: null,
        message: `Registry ${expectedRegistry} is not configured`
      };
    }

    if (!expectedCredentials.clientId) {
      logger.error(`❌ Registry ${expectedRegistry} is not configured (missing API credentials in .env)`);
      return {
        valid: false,
        registry: null,
        message: `Registry ${expectedRegistry} is not configured`
      };
    }

    // Check if the API key matches the expected registry
    if (apiKey === expectedCredentials.clientId) {
      logger.info(`✅ API key VALID for registry: ${expectedRegistry}`);
      return {
        valid: true,
        registry: expectedRegistry,
        message: `API key valid for ${expectedRegistry}`
      };
    } else {
      logger.warn(`❌ API key does NOT match registry: ${expectedRegistry}`);
      return {
        valid: false,
        registry: null,
        message: `This API key does not belong to ${expectedRegistry}. Please use the correct ${expectedRegistry} API key.`
      };
    }
  }

  /**
   * Verify Isometric credentials by calling the real Isometric API
   * Uses the access token and client secret to call GET /registry/v0/organisation
   * @param {string} accessToken - The Isometric access token (Bearer token)
   * @param {string} clientSecret - The Isometric client secret
   * @returns {Object} { success, organisation, supplier, message }
   */
  async verifyIsometricConnection(accessToken, clientSecret) {
    try {
      logger.info('🔑 Verifying Isometric connection...');

      const result = await isometricProvider.testConnection({
        accessToken,
        clientSecret,
      });

      if (result.success) {
        let supplier = null;
        try {
          supplier = await isometricProvider.getCurrentSupplier({
            accessToken,
            clientSecret,
          });
          logger.info(`✅ Isometric supplier: ${supplier?.id}`);
        } catch (supplierError) {
          logger.info('ℹ️ Not a supplier account (or supplier endpoint not available)');
        }

        return {
          success: true,
          valid: true,
          organisation: result.organisation,
          supplier,
          registry: 'Isometric',
          message: `Connected to Isometric: ${result.organisation.name}`,
        };
      }

      return {
        success: false,
        valid: false,
        organisation: null,
        supplier: null,
        registry: 'Isometric',
        message: result.message || 'Failed to connect to Isometric API',
      };
    } catch (error) {
      logger.error(`❌ Isometric verification error: ${error.message}`);
      return {
        success: false,
        valid: false,
        organisation: null,
        supplier: null,
        registry: 'Isometric',
        message: `Isometric API error: ${error.message}`,
      };
    }
  }
}

export default new RegistryService();
