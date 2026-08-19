/**
 * ============================================================
 * YAML Unit Correction Service
 * ============================================================
 * Automatically corrects units and data types from YAML schema
 * during CSV upload to ensure data quality.
 * ============================================================
 */

import { loadMethodologySchema } from './methodologyLoader.js';
import logger from '../logger.js';

/**
 * Get parameter schema from YAML by parameter name
 */
export const getParameterSchema = (methodologyCode, parameterName) => {
  try {
    const schema = loadMethodologySchema(methodologyCode);
    if (!schema) {
      console.warn(`⚠️ No schema found for methodology: ${methodologyCode}`);
      return null;
    }

    // Search in required_data sections
    if (schema.required_data) {
      for (const category in schema.required_data) {
        const parameters = schema.required_data[category];
        if (Array.isArray(parameters)) {
          const param = parameters.find(p => p.parameter === parameterName);
          if (param) {
            return param;
          }
        }
      }
    }

    return null;
  } catch (error) {
    console.error(`❌ Error getting parameter schema:`, error);
    return null;
  }
};

/**
 * Correct units and data types for a single measurement
 */
export const correctMeasurementFromYAML = (measurement, methodologyCode) => {
  try {
    const { parameter, value, unit, data_type } = measurement;
    
    if (!parameter) {
      return measurement; // Can't correct without parameter name
    }

    // Get the schema for this parameter from YAML
    const paramSchema = getParameterSchema(methodologyCode, parameter);
    
    if (!paramSchema) {
      console.warn(`⚠️ No YAML schema found for parameter: ${parameter}`);
      return measurement; // Return as-is if no schema found
    }

    // Create corrected measurement
    const corrected = { ...measurement };
    let corrections = [];

    // CORRECTION 1: Unit from YAML
    if (paramSchema.unit && paramSchema.unit !== unit) {
      corrections.push(`unit: "${unit}" → "${paramSchema.unit}"`);
      corrected.unit = paramSchema.unit;
    }

    // CORRECTION 2: Data type from YAML
    if (paramSchema.data_type && paramSchema.data_type !== data_type) {
      corrections.push(`data_type: "${data_type}" → "${paramSchema.data_type}"`);
      corrected.data_type = paramSchema.data_type;
    }

    // CORRECTION 3: Auto-correct common unit errors
    // (e.g., if YAML says "tCO2e" but CSV has numeric value in unit column)
    if (paramSchema.unit && !isNaN(parseFloat(unit)) && isNaN(parseFloat(value))) {
      // Unit contains a number, value doesn't - they're probably swapped!
      corrections.push(`SWAPPED: value="${value}" ↔ unit="${unit}"`);
      corrected.value = unit;
      corrected.unit = paramSchema.unit;
    }

    // CORRECTION 4: Frequency from YAML (if available)
    if (paramSchema.frequency && !measurement.frequency) {
      corrected.frequency = paramSchema.frequency;
      corrections.push(`frequency: added "${paramSchema.frequency}"`);
    }

    // CORRECTION 5: Description from YAML (if missing)
    if (paramSchema.description && !measurement.description) {
      corrected.description = paramSchema.description;
    }

    // CORRECTION 6: Validation rules from YAML
    if (paramSchema.validation && !measurement.validation_rules) {
      const rules = JSON.stringify(paramSchema.validation);
      corrected.validation_rules = rules;
    }

    // Log corrections
    if (corrections.length > 0) {
      console.log(`✅ AUTO-CORRECTED ${parameter}:`, corrections.join(', '));
      logger.info(`Auto-corrected parameter ${parameter}`, { corrections });
    }

    return corrected;

  } catch (error) {
    console.error(`❌ Error correcting measurement:`, error);
    return measurement; // Return original on error
  }
};

/**
 * Correct units and data types for an array of measurements
 */
export const correctMeasurementsFromYAML = (measurements, methodologyCode) => {
  try {
    console.log(`🔧 AUTO-CORRECTING ${measurements.length} measurements using YAML schema...`);
    
    if (!methodologyCode) {
      console.warn('⚠️ No methodology code provided, skipping auto-correction');
      return measurements;
    }

    const corrected = measurements.map(m => correctMeasurementFromYAML(m, methodologyCode));
    
    console.log(`✅ Auto-correction complete`);
    return corrected;

  } catch (error) {
    console.error(`❌ Error in bulk correction:`, error);
    return measurements; // Return original on error
  }
};

/**
 * Get all parameters from YAML with their units and types
 * (useful for frontend validation)
 */
export const getAllParameterSchemas = (methodologyCode) => {
  try {
    const schema = loadMethodologySchema(methodologyCode);
    if (!schema?.required_data) {
      return {};
    }

    const paramMap = {};

    for (const category in schema.required_data) {
      const parameters = schema.required_data[category];
      if (Array.isArray(parameters)) {
        parameters.forEach(param => {
          if (param.parameter) {
            paramMap[param.parameter] = {
              unit: param.unit,
              data_type: param.data_type,
              frequency: param.frequency,
              description: param.description,
              validation: param.validation,
              category: category
            };
          }
        });
      }
    }

    return paramMap;

  } catch (error) {
    console.error(`❌ Error getting all parameter schemas:`, error);
    return {};
  }
};

export default {
  getParameterSchema,
  correctMeasurementFromYAML,
  correctMeasurementsFromYAML,
  getAllParameterSchemas
};

