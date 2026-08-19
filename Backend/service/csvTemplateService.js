import yaml from "js-yaml";
import fs from "fs";
import path from "path";
import logger from "../logger.js";
import { loadMethodologySchema } from "./methodologyLoader.js";

export class CSVTemplateGenerator {
  constructor(database, methodologiesPath = "./schemas") {
    this.db = database;
    this.methodologiesPath = methodologiesPath;
  }


  /**
 * Generate CSV template for a methodology
 */
  async generateMethodologyMeasurementsTemplate(
    tenantContext,
    methodologyCode,
    subprojectId = null,
    startDate = null,  // ✅ NEW: Accept start_date from frontend
    endDate = null     // ✅ NEW: Accept end_date from frontend
  ) {
    try {
      console.log(
        `Generating CSV template for methodology: ${methodologyCode}, tenant: ${tenantContext.tenant_id}`
      );
      console.log(`📅 Using dates from parameters: start=${startDate}, end=${endDate}`);

      const methodologySchema = loadMethodologySchema(methodologyCode);
      if (!methodologySchema) {
        throw new Error(
          `Schema not found for methodology code: ${methodologyCode}`
        );
      }

      const headers = this.generateCSVHeaders(methodologySchema);
      console.log(`Generated ${headers.length} header lines`);

      let projectsData = [];
      try {
        projectsData = await this.getProjectsWithSubprojectsForMethodology(
          tenantContext.tenant_id,
          methodologySchema,
          subprojectId
        );
        console.log(
          `Fetched ${projectsData.length} projects for tenant ${tenantContext.tenant_id}`
        );
      } catch (error) {
        console.warn(
          `No projects found or error fetching projects: ${error.message}`
        );
      }

      // ✅ PASS DATES TO ROW GENERATOR
      const rows = this.generateCSVRows(
        projectsData,
        methodologySchema,
        tenantContext,
        startDate,  // ✅ Pass to row generator
        endDate     // ✅ Pass to row generator
      );
      console.log(`Generated ${rows.length} CSV data rows`);

      const csvContent = headers.join("\n") + "\n" + rows.join("\n");
      console.log(
        `CSV template generation complete. Total size: ${csvContent.length} characters`
      );

      return csvContent;
    } catch (error) {
      console.error(
        "Error generating methodology measurements template:",
        error
      );
      throw error;
    }
  }

  /**
   * Generate CSV headers with methodology information
   */
  generateCSVHeaders(methodologySchema) {
    const headers = [
      `# MRV Measurements Import Template - ${methodologySchema.methodology.name}`,
      `# Methodology: ${methodologySchema.methodology.code} v${methodologySchema.methodology.version}`,
      `# Standard: ${methodologySchema.methodology.standard}`,
      `# Description: ${methodologySchema.methodology.description}`,
      "#",
      "# Instructions: Fill in the measurement data below. Do NOT modify the pre-filled context columns.",
      "# This template is customized for the specific data requirements of your methodology.",
      "#",
      "# Required data categories for this methodology:",
    ];

    if (methodologySchema.required_data) {
      Object.entries(methodologySchema.required_data).forEach(
        ([category, categoryData]) => {
          let description = "No description";
          if (
            typeof categoryData === "object" &&
            !Array.isArray(categoryData)
          ) {
            if (categoryData.description) {
              description = categoryData.description;
            } else if (Array.isArray(categoryData)) {
              description = `${categoryData.length} parameters`;
            } else {
              description = `Data category for ${category.replace("_", " ")}`;
            }
          } else if (Array.isArray(categoryData)) {
            description = `${categoryData.length} parameters`;
          }
          headers.push(`#   - ${category}: ${description}`);
        }
      );
    }

    headers.push("#");
    headers.push(
      "timestamp,tenant_id,tenant_name,project_id,project_name,subproject_id,subproject_name,methodology_code,data_category,parameter,description,value,unit,data_type,frequency,measurement_method,validation_rules,uncertainty,metadata"
    );

    return headers;
  }

  /**
   * Generate CSV rows based on methodology schema
   */
  generateCSVRows(projectsData, methodologySchema, tenantContext, startDate = null, endDate = null) {
    const rows = [];

    if (!projectsData || projectsData.length === 0) {
      console.log("No projects found, generating sample template rows");
      return this.generateSampleTemplateRows(methodologySchema, tenantContext, startDate);
    }

    try {
      for (const project of projectsData) {
        console.log(
          `Processing project: ${project.project_name} (${project.project_id})`
        );

        const subprojectsToProcess =
          project.subprojects && project.subprojects.length > 0
            ? project.subprojects
            : [
              {
                subproject_id: project.project_id + "_main",
                subproject_name: "Main Project",
                subproject_type: project.project_type,
              },
            ];

        for (const subproject of subprojectsToProcess) {
          console.log(`  Processing subproject: ${subproject.subproject_name}`);

          const relevantParameters =
            this.getMethodologyParameters(methodologySchema);
          console.log(
            `  Found ${Object.keys(relevantParameters).length
            } parameter categories`
          );

          for (const [category, parameters] of Object.entries(
            relevantParameters
          )) {
            console.log(
              `    Category: ${category}, Parameters: ${parameters?.length || 0
              }`
            );

            // ✅ 100% DYNAMIC FIX: Use dates in this priority order:
            // 1. Dates from query params (from frontend localStorage)
            // 2. Dates from project database
            // 3. Current date as fallback
            let currentTimestamp;
            if (startDate) {
              // Frontend passed dates - USE THEM!
              currentTimestamp = new Date(startDate).toISOString();
              console.log(`    Using timestamp from query param: ${currentTimestamp} (startDate: ${startDate})`);
            } else if (project.start_date) {
              // Project has dates in database
              currentTimestamp = new Date(project.start_date).toISOString();
              console.log(`    Using timestamp from project DB: ${currentTimestamp} (project.start_date: ${project.start_date})`);
            } else {
              // Fallback to current date
              currentTimestamp = new Date().toISOString();
              console.log(`    Using current timestamp (fallback): ${currentTimestamp}`);
            }

            if (parameters && Array.isArray(parameters)) {
              for (const param of parameters) {
                try {
                  const baseRow = [
                    currentTimestamp,
                    tenantContext.tenant_id || "",
                    tenantContext.tenant_name || "Fetro Organization",
                    project.project_id || "",
                    project.project_name || "",
                    subproject.subproject_id || "",
                    subproject.subproject_name || "",
                    methodologySchema.methodology.code || "",
                    category || "",
                    param.parameter || "",
                    param.description || "",
                    "",
                    param.unit || "",
                    param.data_type || "numeric",
                    param.frequency || "monthly",
                    this.extractFieldValue(param, "measurement_methods"),
                    this.formatValidationRules(param.validation),
                    "",
                    this.formatMetadataTemplate(param),
                  ];
                  rows.push(
                    baseRow.map((field) => this.escapeCsvField(field)).join(",")
                  );
                } catch (paramError) {
                  console.error(
                    `Error processing parameter ${param.parameter}:`,
                    paramError
                  );
                  continue;
                }
              }
            }
          }
        }
      }
    } catch (error) {
      console.error("Error in generateCSVRows:", error);
      return this.generateSampleTemplateRows(methodologySchema, tenantContext);
    }

    console.log(`Generated ${rows.length} total CSV rows`);
    return rows;
  }

  /**
   * Generate sample template rows when no projects exist
   */
  generateSampleTemplateRows(methodologySchema, tenantContext, startDate = null) {
    const rows = [];
    const relevantParameters = this.getMethodologyParameters(methodologySchema);
    
    // ✅ Use startDate if provided, otherwise use placeholder
    const currentTimestamp = startDate 
      ? new Date(startDate).toISOString()
      : "2025-01-01T00:00:00.000Z";

    console.log(
      "Generating sample template with parameter categories:",
      Object.keys(relevantParameters)
    );
    console.log(`  Using sample timestamp: ${currentTimestamp} ${startDate ? '(from query param)' : '(placeholder)'}`);

    for (const [category, parameters] of Object.entries(relevantParameters)) {
      if (parameters && Array.isArray(parameters)) {
        for (const param of parameters) {
          try {
            const sampleRow = [
              currentTimestamp,
              tenantContext.tenant_id || "[YOUR_TENANT_ID]",
              tenantContext.tenant_name || "[YOUR_ORGANIZATION]",
              "[PROJECT_ID]",
              "[PROJECT_NAME]",
              "[SUBPROJECT_ID]",
              "[SUBPROJECT_NAME]",
              methodologySchema.methodology.code,
              category,
              param.parameter || "",
              param.description || "",
              "",
              param.unit || "",
              param.data_type || "numeric",
              param.frequency || "monthly",
              this.extractFieldValue(param, "measurement_methods"),
              this.formatValidationRules(param.validation),
              "",
              this.formatMetadataTemplate(param),
            ];
            rows.push(
              sampleRow.map((field) => this.escapeCsvField(field)).join(",")
            );
          } catch (paramError) {
            console.error(
              `Error processing sample parameter ${param.parameter}:`,
              paramError
            );
            continue;
          }
        }
      }
    }

    console.log(`Generated ${rows.length} sample template rows`);
    return rows;
  }

  /**
   * Extract methodology parameters from YML schema - Fully Dynamic
   */
  getMethodologyParameters(methodologySchema) {
    const relevantParameters = {};

    if (!methodologySchema.required_data) {
      logger.info("No required_data found in methodology schema");
      return relevantParameters;
    }

    logger.info(
      "Processing required_data categories:",
      Object.keys(methodologySchema.required_data)
    );

    Object.entries(methodologySchema.required_data).forEach(
      ([category, categoryData]) => {
        logger.info(`Processing category: ${category}`);

        if (Array.isArray(categoryData)) {
          relevantParameters[category] = categoryData;
          logger.info(`  Added ${categoryData.length} parameters from array`);
        } else if (categoryData && typeof categoryData === "object") {
          if (
            categoryData.parameters &&
            Array.isArray(categoryData.parameters)
          ) {
            relevantParameters[category] = categoryData.parameters;
            logger.info(
              `  Added ${categoryData.parameters.length} parameters from nested structure`
            );
          } else {
            const paramArray = [];
            Object.entries(categoryData).forEach(([key, value]) => {
              if (
                value &&
                typeof value === "object" &&
                (value.unit || value.description || value.data_type)
              ) {
                paramArray.push({
                  parameter: key,
                  ...value,
                });
              }
            });
            if (paramArray.length > 0) {
              relevantParameters[category] = paramArray;
              logger.info(
                `  Added ${paramArray.length} parameters from object properties`
              );
            }
          }
        } else {
          logger.info(
            `  Skipped category ${category} - unexpected data structure`
          );
        }
      }
    );

    logger.info(
      `Total parameter categories processed: ${Object.keys(relevantParameters).length
      }`
    );
    return relevantParameters;
  }

  /**
   * Fetch projects + subprojects filtered by methodology
   */
  async getProjectsWithSubprojectsForMethodology(
    tenantId,
    methodologySchema,
    subprojectId = null
  ) {
    console.log(
      `Fetching projects for tenant: ${tenantId}, subprojectId: ${subprojectId || "ALL"
      }`
    );

    let query = `
    SELECT 
      p.project_id, p.name as project_name, p.project_type,
      p.start_date, p.end_date,
      sp.subproject_id, sp.name as subproject_name, sp.subproject_type
    FROM projects p
    LEFT JOIN subprojects sp ON p.project_id = sp.project_id
    WHERE p.tenant_id = $1
  `;

    const params = [tenantId];

    if (
      methodologySchema.project_requirements &&
      methodologySchema.project_requirements.project_types &&
      methodologySchema.project_requirements.project_types.length > 0
    ) {
      query += ` AND p.project_type = ANY($${params.length + 1})`;
      params.push(methodologySchema.project_requirements.project_types);
      console.log(
        `Filtering projects by types: ${params[params.length - 1].join(", ")}`
      );
    }

    if (subprojectId) {
      query += ` AND sp.subproject_id = $${params.length + 1}`;
      params.push(subprojectId);
      console.log(`Filtering by subprojectId: ${subprojectId}`);
    }

    query += ` ORDER BY p.name, sp.name`;

    console.log(`Executing project query: ${query}`);
    const result = await this.db.query(query, params);

    console.log(`Retrieved ${result.rows.length} rows from database`);
    return this.groupProjectData(result.rows);
  }

  /**
   * Group project/subproject data
   */
  groupProjectData(rows) {
    const projectsMap = new Map();

    for (const row of rows) {
      if (!projectsMap.has(row.project_id)) {
        console.log(`Creating project group: ${row.project_name}`);
        projectsMap.set(row.project_id, {
          project_id: row.project_id,
          project_name: row.project_name,
          project_type: row.project_type,
          subprojects: [],
        });
      }

      const project = projectsMap.get(row.project_id);

      if (row.subproject_id) {
        let subproject = project.subprojects.find(
          (sp) => sp.subproject_id === row.subproject_id
        );
        if (!subproject) {
          console.log(`  Adding subproject: ${row.subproject_name}`);
          subproject = {
            subproject_id: row.subproject_id,
            subproject_name: row.subproject_name,
            subproject_type: row.subproject_type,
          };
          project.subprojects.push(subproject);
        }
      }
    }

    return Array.from(projectsMap.values());
  }

  /**
   * FULLY DYNAMIC: Extract any field value from parameter
   * Handles arrays, objects, and primitives
   */
  extractFieldValue(param, fieldName) {
    if (!param || !param[fieldName]) return "";

    const value = param[fieldName];

    if (Array.isArray(value)) {
      return value.join("|");
    } else if (typeof value === "object") {
      return JSON.stringify(value);
    } else {
      return String(value);
    }
  }

  /**
   * FULLY DYNAMIC: Format validation rules from any YAML structure
   * Captures ALL validation properties without hardcoding
   */
  formatValidationRules(validation) {
    if (!validation || typeof validation !== "object") return "";

    const rules = [];

    try {
      // Dynamically process all validation properties
      for (const [key, value] of Object.entries(validation)) {
        if (value === null || value === undefined) continue;

        if (Array.isArray(value)) {
          // Arrays: join elements with pipe
          rules.push(`${key}:${value.join("|")}`);
        } else if (typeof value === "object") {
          // Nested objects: convert to compact JSON
          rules.push(`${key}:${JSON.stringify(value)}`);
        } else if (typeof value === "boolean") {
          // Booleans: add key only if true
          if (value === true) {
            rules.push(key);
          }
        } else {
          // Primitives (string, number): key:value format
          rules.push(`${key}:${value}`);
        }
      }
    } catch (error) {
      console.error("Error formatting validation rules:", error);
    }

    return rules.join(";");
  }

  /**
   * FULLY DYNAMIC: Format metadata from all parameter properties
   * Excludes only core CSV column fields, includes everything else
   */
  formatMetadataTemplate(parameter) {
    if (!parameter || typeof parameter !== "object") return "";

    // Core fields that have dedicated CSV columns (exclude from metadata)
    const coreFields = new Set([
      "parameter",
      "description",
      "unit",
      "data_type",
      "frequency",
      "measurement_methods",
      "validation",
    ]);

    const metadata = {};

    try {
      // Dynamically capture ALL other fields
      for (const [key, value] of Object.entries(parameter)) {
        // Skip core fields and null/undefined values
        if (coreFields.has(key) || value === null || value === undefined) {
          continue;
        }

        // Include everything else in metadata
        metadata[key] = value;
      }

      return Object.keys(metadata).length > 0 ? JSON.stringify(metadata) : "";
    } catch (error) {
      console.error("Error formatting metadata:", error);
      return "";
    }
  }

  /**
   * Escape CSV field for proper formatting
   */
  escapeCsvField(field) {
    if (field == null || field === undefined) return "";
    const str = String(field);
    if (
      str.includes(",") ||
      str.includes('"') ||
      str.includes("\n") ||
      str.includes("\r")
    ) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  /**
   * Dynamically get available methodologies from schema folder
   */
  getAvailableMethodologies() {
    try {
      const schemaDir = path.resolve(this.methodologiesPath || "schemas");

      logger.info(`Scanning schema directory: ${schemaDir}`);

      const files = fs
        .readdirSync(schemaDir)
        .filter((file) => file.endsWith(".yml") || file.endsWith(".yaml"));

      logger.info(`Found ${files.length} YAML files.`);

      const methodologies = [];

      for (const file of files) {
        const filePath = path.join(schemaDir, file);
        logger.info(`Reading file: ${file}`);

        try {
          const content = fs.readFileSync(filePath, "utf8");
          const parsed = yaml.load(content);
          const m = parsed?.methodology;

          if (m?.code && m?.name && m?.standard) {
            logger.info(`Loaded methodology: ${m.code} - ${m.name}`);
            methodologies.push({
              code: m.code,
              name: m.name,
              standard: m.standard,
            });
          } else {
            logger.warn(`Skipping invalid schema in file: ${file}`);
          }
        } catch (err) {
          logger.error(`Error parsing ${file}: ${err.message}`);
        }
      }

      logger.info(`Loaded ${methodologies.length} valid methodologies`);
      return methodologies;
    } catch (error) {
      logger.error("Error loading methodologies:", error);
      return [];
    }
  }

  /**
   * Debug method to check methodology structure
   */
  debugMethodologyStructure(methodologyCode) {
    try {
      const schema = this.loadMethodologySchema(methodologyCode);
      console.log("=== METHODOLOGY STRUCTURE DEBUG ===");
      console.log("Schema keys:", Object.keys(schema));
      console.log(
        "Required data keys:",
        Object.keys(schema.required_data || {})
      );

      if (schema.required_data) {
        Object.entries(schema.required_data).forEach(([category, data]) => {
          console.log(
            `Category ${category}:`,
            typeof data,
            Array.isArray(data) ? `Array[${data.length}]` : "Object"
          );
          if (Array.isArray(data) && data.length > 0) {
            console.log(
              `  First parameter:`,
              data[0].parameter || "No parameter field"
            );
          }
        });
      }

      return schema;
    } catch (error) {
      console.error("Debug error:", error);
      return null;
    }
  }
}
