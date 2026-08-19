import registryService from "../service/registryService.js";
import logger from "../logger.js";

const getRegistries = async (req, res, next) => {
    try {
        const registries = await registryService.getRegistries();
        logger.info("Fetched registries successfully");
        res.json({ success: true, data: registries });
    } catch (error) {
        next(error);
    }
};

const getMethodologiesByRegistry = async (req, res, next) => {
    try {
        const { registryName } = req.params;
        const methodologies = await registryService.getMethodologiesByRegistry(registryName);
        if (!methodologies.length) {
            logger.warn(`No methodologies found for registry: ${registryName}`);
            return res.status(404).json({
                success: false,
                message: `No methodologies found for registry: ${registryName}`,
            });
        }
        logger.info(`Fetched methodologies for registry: ${registryName}`);
        res.json({ success: true, data: methodologies });
    } catch (error) {
        next(error);
    }
};

const getMethodology = async (req, res, next) => {
    try {
        const { registryName, methodologyName } = req.params;
        const methodology = await registryService.getMethodology(registryName, methodologyName);
        if (!methodology) {
            logger.warn(`Methodology '${methodologyName}' not found for registry '${registryName}'`);
            return res.status(404).json({
                success: false,
                message: `Methodology '${methodologyName}' not found for registry '${registryName}'`,
            });
        }
        logger.info(`Fetched methodology: ${methodologyName} from ${registryName}`);
        res.json({ success: true, data: methodology });
    } catch (error) {
        next(error);
    }
};

// ✅ FIXED: Verify API key matches the SELECTED registry (strict validation)
// For Isometric: also supports real API verification via accessToken + clientSecret
const verifyApiKey = async (req, res, next) => {
    try {
        const apiKey = req.headers["x-api-key"];
        const expectedRegistry = req.query.registry; // Get from query string
        const useRealApi = req.query.realApi === 'true'; // opt-in for real API verification
        
        logger.info(`🔑 API Key Verification Request:`, {
            apiKeyProvided: !!apiKey,
            apiKeyLastChars: apiKey ? `***${apiKey.slice(-4)}` : 'missing',
            expectedRegistry: expectedRegistry || 'none (auto-detect mode)',
            useRealApi,
        });
        
        if (!apiKey) {
            logger.warn("API Key missing in request");
            return res.status(400).json({
                success: false,
                message: "API key is required in 'x-api-key' header",
            });
        }

        if (!expectedRegistry) {
            logger.warn("⚠️ Registry not specified in request - this should not happen!");
            return res.status(400).json({
                success: false,
                message: "Registry parameter is required",
            });
        }

        // For Isometric with real API mode, use actual API verification
        if (useRealApi && expectedRegistry.toLowerCase() === 'isometric') {
            const clientSecret = req.headers["x-client-secret"] || req.query.clientSecret;
            logger.info('🔗 Using real Isometric API verification...');
            const result = await registryService.verifyIsometricConnection(apiKey, clientSecret);
            
            if (result.success) {
                logger.info(`✅ Real Isometric API verification SUCCESS: ${result.organisation?.name}`);
                return res.json({
                    success: true,
                    valid: true,
                    registry: 'isometric',
                    organisation: result.organisation,
                    supplier: result.supplier,
                    message: result.message,
                });
            } else {
                logger.warn(`❌ Real Isometric API verification FAILED: ${result.message}`);
                return res.status(401).json({
                    success: false,
                    valid: false,
                    message: result.message,
                });
            }
        }

        // ✅ Default: Verify API key matches the EXPECTED registry (local comparison)
        const result = await registryService.verifyApiKey(apiKey, expectedRegistry);
        
        if (result.valid) {
            logger.info(`✅ API Key verification SUCCESS for registry: ${result.registry}`);
            return res.json({ 
                success: true, 
                valid: true,
                registry: result.registry,
                message: result.message
            });
        } else {
            logger.warn(`❌ API Key verification FAILED: ${result.message}`);
            return res.status(401).json({ 
                success: false, 
                valid: false,
                message: result.message
            });
        }
    } catch (error) {
        logger.error(`Error in API key verification: ${error.message}`);
        next(error);
    }
};

export { getRegistries, getMethodologiesByRegistry, getMethodology, verifyApiKey };