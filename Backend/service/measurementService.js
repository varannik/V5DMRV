import { CSVTemplateGenerator } from "../service/csvTemplateService.js";
import { loadMethodologySchema } from "../service/methodologyLoader.js";
import logger from "../logger.js";

export const getMeasurementsFlat = async (
  db,
  { projectId, subprojectId, methodologyCode, tenantContext }
) => {
  logger.info("getMeasurementsFlat called with:", {
    projectId,
    subprojectId,
    methodologyCode,
  });

  // ✅ FIX: Query BOTH measurements and file_upload_measurements tables
  const query = `
    SELECT 
      m.measurement_id,
      m.subproject_id,
      m."timestamp",  
      m.parameter,
      m.value,
      m.unit,
      m.uncertainty,
      m.metadata,
      sp.project_id,
      sp.name as subproject_name,
      p.name as project_name,
      'measurements' as source_table
    FROM measurements m
    JOIN subprojects sp ON m.subproject_id = sp.subproject_id
    JOIN projects p ON sp.project_id = p.project_id
    WHERE m.subproject_id = $1
      AND sp.project_id = $2
    
    UNION ALL
    
    SELECT 
      f.measurement_id,
      f.subproject_id,
      f."timestamp",  
      f.parameter,
      f.value,
      f.unit,
      f.uncertainty,
      f.metadata,
      sp.project_id,
      sp.name as subproject_name,
      p.name as project_name,
      'file_upload_measurements' as source_table
    FROM file_upload_measurements f
    JOIN subprojects sp ON f.subproject_id = sp.subproject_id
    JOIN projects p ON sp.project_id = p.project_id
    WHERE f.subproject_id = $1
      AND sp.project_id = $2
    
    ORDER BY "timestamp" ASC
  `;

  const result = await db.query(query, [subprojectId, projectId]);

  logger.info(`Query returned ${result.rows.length} rows (from measurements and file_upload_measurements)`);

  const generator = new CSVTemplateGenerator(db);
  logger.info(`Loading methodology schema for ${methodologyCode}`);
  const schema = loadMethodologySchema(methodologyCode);

  logger.info(`Loading methodology schema for ${schema.methodology_code}`);

  const parametersByName = {};
  const paramCategories = generator.getMethodologyParameters(schema);
  for (const [category, params] of Object.entries(paramCategories)) {
    for (const param of params) {
      parametersByName[param.parameter] = { ...param, category };
    }
  }

  const flatRows = result.rows.map((row) => {
    const schemaParam = parametersByName[row.parameter] || {};
    return {
      timestamp: row.timestamp,
      tenant_id: tenantContext?.tenant_id,
      tenant_name: tenantContext?.tenant_name,
      project_id: row.project_id,
      project_name: row.project_name,
      subproject_id: row.subproject_id,
      subproject_name: row.subproject_name,
      methodology_code: schema.methodology.code,
      data_category: schemaParam.category || null,
      parameter: row.parameter,
      description: schemaParam.description || null,
      value: row.value,
      unit: row.unit,
      data_type: schemaParam.data_type || null,
      frequency: schemaParam.frequency || null,
      measurement_method: (schemaParam.measurement_methods || []).join("|"),
      validation_rules: generator.formatValidationRules(schemaParam.validation),
      uncertainty: row.uncertainty,
      metadata: {
        ...schemaParam.metadata,
        ...row.metadata,
      },
      source_table: row.source_table  // ✅ Include source for debugging
    };
  });

  return flatRows;
};
