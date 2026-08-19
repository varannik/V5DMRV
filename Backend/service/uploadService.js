import { parse } from "csv-parse";
import yaml from "js-yaml";
import fs from "fs";
import path from "path";
import { v4 as uuidv4 } from "uuid";
import db from "../config/db.js";
import logger from "../logger.js";
import { loadMethodologySchema } from "./methodologyLoader.js";


// // 1. Load the correct methodology YAML
//  function loadMethodologySchema(methodologyCode) {
//   try {
//     const schemaDir = path.resolve("schemas");

//     const files = fs
//       .readdirSync(schemaDir)
//       .filter((file) => file.endsWith(".yml") || file.endsWith(".yaml"));

//     for (const file of files) {
//       const filePath = path.join(schemaDir, file);
//       const content = fs.readFileSync(filePath, "utf8");
//       const parsed = yaml.load(content);

//       if (parsed?.methodology?.code === methodologyCode) {
//         logger.info(
//           `Loaded schema for methodology code: ${methodologyCode} from file: ${file}`
//         );
//         return parsed;
//       }
//     }

//     logger.warn(
//       `No matching schema found for methodology code: ${methodologyCode}`
//     );
//     return null;
//   } catch (err) {
//     logger.error(`Error loading YAML for ${methodologyCode}:`, err);
//     return null;
//   }
// }

// 2. Main function to parse CSV and insert
export const upsertCSVToMeasurementsWithMethodologyCheck = async (
  csvContent,
  methodologyCode
) => {
  const schema = loadMethodologySchema(methodologyCode);
  if (!schema) {
    throw new Error(
      `Invalid or missing schema for methodology: ${methodologyCode}`
    );
  }

  const rows = await parseCSV(csvContent);

  if (!rows.length) throw new Error("CSV is empty");

  // Optional: ensure methodology_code matches
  const mismatched = rows.find(
    (row) => row.methodology_code !== schema.methodology.code
  );
  if (mismatched) {
    throw new Error(
      `CSV contains row with incorrect methodology_code: ${mismatched.methodology_code}`
    );
  }

  const columns = [
    "measurement_id",
    "subproject_id",
    "timestamp",
    "parameter",
    "value",
    "unit",
    "uncertainty",
    "metadata",
  ];

  const values = [];
  const placeholders = rows.map((row, i) => {
    const baseIndex = i * columns.length;

    const valArray = [
      uuidv4(),
      row.subproject_id,
      new Date(row.timestamp),
      row.parameter,
      row.value || null,
      row.unit || null,
      row.uncertainty === "" ? null : parseFloat(row.uncertainty),
      row.metadata ? tryParseJSON(row.metadata) : null,
    ];

    values.push(...valArray);

    return `(${columns.map((_, idx) => `$${baseIndex + idx + 1}`).join(", ")})`;
  });

  const query = `
  INSERT INTO measurements (${columns.map((c) => `"${c}"`).join(", ")})
  VALUES ${placeholders.join(", ")}
  ON CONFLICT (subproject_id, parameter, "timestamp")
  DO UPDATE SET
    value = EXCLUDED.value,
    unit = EXCLUDED.unit,
    uncertainty = EXCLUDED.uncertainty,
    metadata = EXCLUDED.metadata,
    updated_at = CURRENT_TIMESTAMP
`;

  const result = await db.query(query, values);
  return result;
};

function tryParseJSON(val) {
  try {
    return JSON.parse(val);
  } catch {
    return null;
  }
}

async function parseCSV(content) {
  return new Promise((resolve, reject) => {
    const rows = [];

    const clean = content
      .split("\n")
      .filter((line) => !line.trim().startsWith("#"))
      .join("\n");

    let delimiter = ",";
    const sample = clean.split("\n").slice(0, 3).join("");
    if (sample.split("\t").length > sample.split(",").length) delimiter = "\t";

    parse(clean, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
      delimiter,
    })
      .on("readable", function () {
        let record;
        while ((record = this.read())) rows.push(record);
      })
      .on("error", reject)
      .on("end", () => resolve(rows));
  });
}


/**
 * Insert JSON measurement data into the database — no parsing, no filtering.
 */
export const upsertMeasurementsFromJSON = async (measurements) => {
  try {
    if (!measurements || measurements.length === 0) {
      return { rowCount: 0 };
    }

    // ✅ CRITICAL FIX 1: De-duplicate measurements by (subproject_id, parameter, timestamp)
    // Keep only the LAST occurrence of each unique key (most recent value)
    const measurementMap = new Map();
    
    measurements.forEach(m => {
      const timestamp = m.timestamp ? new Date(m.timestamp).toISOString() : new Date().toISOString();
      const key = `${m.subproject_id}|${m.parameter}|${timestamp}`;
      measurementMap.set(key, m); // Last one wins
    });
    
    const uniqueMeasurements = Array.from(measurementMap.values());
    
    if (uniqueMeasurements.length < measurements.length) {
      logger.warn(`⚠️  Removed ${measurements.length - uniqueMeasurements.length} duplicate measurements (same subproject_id + parameter + timestamp)`);
    }
    
    logger.info(`📊 Processing ${uniqueMeasurements.length} unique measurements (from ${measurements.length} total)`);

    // ✅ CRITICAL FIX 2: Group measurements by subproject and DELETE old data before inserting new
    // This ensures we always have the LATEST data without timestamp conflicts
    // 🔥 BUT preserve compliance parameters entered via Compliance module!
    const subprojectIds = [...new Set(uniqueMeasurements.map(m => m.subproject_id))];
    
    // Parameters to preserve (from Compliance module - tracked by metadata.source)
    const complianceSources = [
      'PERMIT_TRACKER', 'REVERSAL_EVENTS', 'BIOMASS_SUSTAINABILITY',
      'RADIOCARBON_14C', 'UNCERTAINTY_ASSESSMENT', 'EMBODIED_EMISSIONS'
    ];
    
    for (const subprojectId of subprojectIds) {
      // Delete existing measurements EXCEPT compliance parameters
      const deleteResult = await db.query(
        `DELETE FROM measurements 
         WHERE subproject_id = $1 
         AND (metadata->>'source' IS NULL OR metadata->>'source' NOT IN ($2, $3, $4, $5, $6, $7))`,
        [subprojectId, ...complianceSources]
      );
      logger.info(`🗑️  Deleted ${deleteResult.rowCount} old measurements for subproject: ${subprojectId} (preserved compliance entries)`);
    }
    
    // Also skip inserting measurements that would override compliance values
    const parametersToInsert = uniqueMeasurements.map(m => m.parameter);
    const existingCompliance = await db.query(
      `SELECT parameter FROM measurements 
       WHERE subproject_id = ANY($1) 
       AND metadata->>'source' IN ($2, $3, $4, $5, $6, $7)`,
      [subprojectIds, ...complianceSources]
    );
    const complianceParams = new Set(existingCompliance.rows.map(r => r.parameter));
    
    // Filter out measurements that would override compliance data
    const uniqueMeasurementsFiltered = uniqueMeasurements.filter(m => {
      if (complianceParams.has(m.parameter)) {
        logger.info(`⏭️  Skipping ${m.parameter} - protected by Compliance module`);
        return false;
      }
      return true;
    });
    
    // Use filtered list for insert
    const measurementsToInsert = uniqueMeasurementsFiltered;
    if (measurementsToInsert.length === 0) {
      logger.info(`✅ No new measurements to insert (all protected)`);
      return { insertedCount: 0, uniqueCount: 0 };
    }
    
    const columns = [
      "measurement_id",
      "subproject_id",
      "timestamp",
      "parameter",
      "value",
      "unit",
      "uncertainty",
      "metadata",
    ];

    const values = [];
    const placeholders = measurementsToInsert.map((m, i) => {
      const baseIndex = i * columns.length;

      const valArray = [
        m.measurement_id || uuidv4(),
        m.subproject_id,
        m.timestamp ? new Date(m.timestamp) : new Date(),
        m.parameter,
        m.value ?? null,
        m.unit ?? 'unitless', // ✅ FIX: Provide default unit to satisfy NOT NULL constraint
        m.uncertainty ?? null,
        m.metadata ?? null,
      ];

      values.push(...valArray);

      return `(${columns.map((_, idx) => `$${baseIndex + idx + 1}`).join(", ")})`;
    });

    const query = `
      INSERT INTO measurements (${columns.map((c) => `"${c}"`).join(", ")})
      VALUES ${placeholders.join(", ")}
      ON CONFLICT (subproject_id, parameter, "timestamp")
      DO UPDATE SET
        value = EXCLUDED.value,
        unit = EXCLUDED.unit,
        uncertainty = EXCLUDED.uncertainty,
        metadata = EXCLUDED.metadata,
        updated_at = CURRENT_TIMESTAMP
    `;

    const result = await db.query(query, values);
    logger.info(`✅ Upserted ${measurementsToInsert.length} unique measurements (preserved ${complianceParams.size} compliance entries)`);
    return result;
  } catch (err) {
    logger.error("❌ Error upserting JSON measurements:", err);
    throw err;
  }
};


/**
 * Manual Input template generation
 */
export class ManualInputTemplateGenerator {
  constructor(database) {
    this.db = database;
  }

  /**
   * ✅ NEW: Load saved measurements from database with methodology enrichment
   */
  async loadSavedMeasurements(tenantContext, methodologyCode, subProjectId) {
    try {
      logger.info(`Loading saved measurements for subproject: ${subProjectId}, methodology: ${methodologyCode}`);
      
      const methodologySchema = loadMethodologySchema(methodologyCode);
      if (!methodologySchema) {
        throw new Error(`Schema not found for methodology: ${methodologyCode}`);
      }

      // ✅ FIX: Get LATEST measurement for each parameter (not all historical data)
      const query = `
        SELECT DISTINCT ON (m.parameter)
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
          p.name as project_name
        FROM measurements m
        JOIN subprojects sp ON m.subproject_id = sp.subproject_id
        JOIN projects p ON sp.project_id = p.project_id
        WHERE m.subproject_id = $1
        ORDER BY m.parameter, m.updated_at DESC NULLS LAST, m."timestamp" DESC
      `;
      
      const result = await this.db.query(query, [subProjectId]);
      logger.info(`Found ${result.rows.length} LATEST measurements (one per parameter) in database`);
      
      // Get parameter definitions from methodology
      const parametersByName = {};
      const paramCategories = this.getMethodologyParameters(methodologySchema);
      for (const [category, params] of Object.entries(paramCategories)) {
        for (const param of params) {
          parametersByName[param.parameter] = { ...param, category };
        }
      }
      
      // Enrich saved measurements with methodology metadata
      const enrichedData = result.rows.map(row => {
        const schemaParam = parametersByName[row.parameter] || {};
        return {
          timestamp: row.timestamp,
          tenant_id: tenantContext.tenant_id,
          tenant_name: tenantContext.tenant_name,
          project_id: row.project_id,
          project_name: row.project_name,
          subproject_id: row.subproject_id,
          subproject_name: row.subproject_name,
          methodology_code: methodologySchema.methodology.code,
          data_category: schemaParam.category || null,
          parameter: row.parameter,
          description: schemaParam.description || null,
          value: row.value,
          unit: row.unit,
          data_type: schemaParam.data_type || null,
          frequency: schemaParam.frequency || null,
          measurement_method: this.extractFieldValue(schemaParam, "measurement_methods"),
          validation_rules: this.formatValidationRules(schemaParam.validation),
          uncertainty: row.uncertainty,
          metadata: {
            ...this.formatMetadataTemplate(schemaParam),
            ...row.metadata,
          },
        };
      });
      
      logger.info(`Returning ${enrichedData.length} enriched measurements (latest values only)`);
      return enrichedData;
    } catch (err) {
      logger.error("Error loading saved measurements:", err);
      throw err;
    }
  }

  async generateMethodologyMeasurementsJSON(tenantContext, methodologyCode, subProjectId = null) {
  try {
    const methodologySchema = loadMethodologySchema(methodologyCode);
    if (!methodologySchema) {
      throw new Error(`Schema not found for methodology: ${methodologyCode}`);
    }

    const projectsData = await this.getProjectsWithSubprojectsForMethodology(
      tenantContext.tenant_id,
      methodologySchema,
      subProjectId
    );

    const data = this.generateJSONRows(projectsData, methodologySchema, tenantContext);
    return data;
  } catch (err) {
    logger.error("Error generating methodology JSON:", err);
    throw err;
  }
}

async getProjectsWithSubprojectsForMethodology(tenantId, methodologySchema, subProjectId = null) {
  let query = `
    SELECT 
      p.project_id, p.name as project_name, p.project_type,
      sp.subproject_id, sp.name as subproject_name, sp.subproject_type
    FROM projects p
    LEFT JOIN subprojects sp ON p.project_id = sp.project_id
    WHERE p.tenant_id = $1
  `;
  const params = [tenantId];

  if (subProjectId) {
    query += ` AND sp.subproject_id = $2`;
    params.push(subProjectId);
  }

  const result = await this.db.query(query, params);
  return this.groupProjectData(result.rows);
 }

  groupProjectData(rows) {
    const map = new Map();
    for (const row of rows) {
      if (!map.has(row.project_id)) {
        map.set(row.project_id, {
          project_id: row.project_id,
          project_name: row.project_name,
          project_type: row.project_type,
          subprojects: [],
        });
      }
      const project = map.get(row.project_id);
      if (row.subproject_id) {
        project.subprojects.push({
          subproject_id: row.subproject_id,
          subproject_name: row.subproject_name,
          subproject_type: row.subproject_type,
        });
      }
    }
    return Array.from(map.values());
  }

  generateJSONRows(projectsData, methodologySchema, tenantContext) {
    const allRows = [];
    const parameters = this.getMethodologyParameters(methodologySchema);
    const timestamp = new Date().toISOString();

    for (const project of projectsData) {
      const subprojects =
        project.subprojects.length > 0
          ? project.subprojects
          : [{ subproject_id: project.project_id + "_main", subproject_name: "Main Project" }];

      for (const sub of subprojects) {
        for (const [category, params] of Object.entries(parameters)) {
          for (const param of params) {
            allRows.push({
              timestamp,
              tenant_id: tenantContext.tenant_id,
              tenant_name: tenantContext.tenant_name,
              project_id: project.project_id,
              project_name: project.project_name,
              subproject_id: sub.subproject_id,
              subproject_name: sub.subproject_name,
              methodology_code: methodologySchema.methodology.code,
              data_category: category,
              parameter: param.parameter || "",
              description: param.description || "",
              value: "",
              unit: param.unit || "",
              data_type: param.data_type || "numeric",
              frequency: param.frequency || "monthly",
              measurement_method: this.extractFieldValue(param, "measurement_methods"),
              validation_rules: this.formatValidationRules(param.validation),
              uncertainty: null,
              metadata: this.formatMetadataTemplate(param),
            });
          }
        }
      }
    }

    return allRows;
  }

  getMethodologyParameters(schema) {
    const relevant = {};
    if (!schema.required_data) return relevant;

    Object.entries(schema.required_data).forEach(([category, data]) => {
      if (Array.isArray(data)) {
        relevant[category] = data;
      } else if (data && typeof data === "object" && data.parameters) {
        relevant[category] = data.parameters;
      }
    });

    return relevant;
  }

  extractFieldValue(param, fieldName) {
    const value = param[fieldName];
    if (!value) return "";
    return Array.isArray(value) ? value.join("|") : String(value);
  }

  formatValidationRules(validation) {
    if (!validation) return "";
    const rules = [];
    for (const [key, value] of Object.entries(validation)) {
      if (value === null || value === undefined) continue;
      if (Array.isArray(value)) rules.push(`${key}:${value.join("|")}`);
      else if (typeof value === "object") rules.push(`${key}:${JSON.stringify(value)}`);
      else rules.push(`${key}:${value}`);
    }
    return rules.join(";");
  }

  formatMetadataTemplate(param) {
    const coreFields = new Set([
      "parameter",
      "description",
      "unit",
      "data_type",
      "frequency",
      "measurement_methods",
      "validation",
    ]);

    const meta = {};
    for (const [key, value] of Object.entries(param)) {
      if (!coreFields.has(key) && value !== null && value !== undefined) {
        meta[key] = value;
      }
    }
    return meta;
  }
}