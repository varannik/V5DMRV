import { CSVTemplateGenerator } from '../service/csvTemplateService.js';
import { loadMethodologySchema } from '../service/methodologyLoader.js';
import db from '../config/db.js';

const templateGenerator = new CSVTemplateGenerator(db);

/**
 * Generate and download methodology-specific CSV template
 */
export const generateMethodologyTemplate = async (req, res) => {
  try {

    console.log("==== Incoming Request ====");
    console.log("Full URL:", req.originalUrl);
    console.log("Method:", req.method);
    console.log("Params:", req.params);
    console.log("Query:", req.query);

    const { tenantId, subprojectId, methodologyCode } = req.params;
    
    // ✅ GET DATES FROM QUERY PARAMETERS (sent from frontend)
    const { start_date, end_date } = req.query;
    console.log("📅 Dates from query params:", { start_date, end_date });

    console.log(`➡ Extracted tenantId: ${tenantId}`);
    console.log(`➡ Extracted methodologyCode: ${methodologyCode}`);
    console.log(`➡ Extracted subprojectId: ${subprojectId}`);

    console.log(`Generating CSV template for methodology: ${methodologyCode}`);

    const availableMethodologies = templateGenerator.getAvailableMethodologies();
    const methodology = availableMethodologies.find(m => m.code === methodologyCode);

    if (!methodology) {
      return res.status(400).json({
        message: 'Invalid methodology code',
        availableMethodologies: availableMethodologies.map(m => m.code)
      });
    }

    const tenantContext = {
      tenant_id: tenantId || req.user?.tenant_id || req.headers["x-tenant-id"] || "75ca6ffa-c781-4012-95b4-9e2cf22eb8cb",
      tenant_name: req.user?.tenant_name || req.headers["x-tenant-name"] || "Fetro Organization",
    };

    console.log('DEBUG - Tenant Context:', tenantContext);

    // ✅ PASS DATES TO TEMPLATE GENERATOR
    const csvContent = await templateGenerator.generateMethodologyMeasurementsTemplate(
      tenantContext,
      methodologyCode,
      subprojectId || null,
      start_date,  // ✅ NEW: Pass start_date
      end_date     // ✅ NEW: Pass end_date
    );

    const currentDate = new Date().toISOString().split('T')[0];
    const safeMethodologyCode = methodologyCode.replace(/[^a-zA-Z0-9]/g, '_');
    const filename = `measurements_${safeMethodologyCode}_template.csv`;

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    const BOM = '\uFEFF';

    return res.send(BOM + csvContent);
  } catch (error) {
    console.error('Error generating CSV template:', error);
    return res.status(500).json({
      message: 'Failed to generate template',
      error: error.message
    });
  }
};

/**
 * Get list of available methodologies
 */
export const getAvailableMethodologies = async (req, res) => {
  try {
    const methodologies = templateGenerator.getAvailableMethodologies();
    res.json({
      success: true,
      data: methodologies
    });
  } catch (error) {
    console.error('Error fetching available methodologies:', error);
    res.status(500).json({
      message: 'Failed to fetch methodologies',
      error: error.message
    });
  }
};

/**
 * Get methodology details from YML file
 */
export const getMethodologyDetails = async (req, res) => {
  try {
    const { methodologyCode } = req.params;

    const methodologySchema = await loadMethodologySchema(methodologyCode);

    if (!methodologySchema) {
      return res.status(404).json({
        message: 'Methodology not found',
        methodologyCode
      });
    }
    res.json({
      success: true,
      data: {
        methodology: methodologySchema.methodology,
        required_data: methodologySchema.required_data,
        project_requirements: methodologySchema.project_requirements
      }
    });
  } catch (error) {
    console.error('Error fetching methodology details:', error);
    res.status(500).json({
      message: 'Failed to fetch methodology details',
      error: error.message
    });
  }
};