/**
 * 🔥 VERRA SMART DEFAULT VALUES GENERATOR
 * Generates intelligent default values for Verra VCS parameters based on YAML validation rules
 */

const logger = require('../logger');

/**
 * Generate smart default values for Verra parameters
 * @param {string} paramName - Parameter name
 * @param {object} paramDef - Parameter definition from YAML
 * @param {object} existingData - Existing calculated data for context
 * @returns {any} - Smart default value
 */
const generateVerraDefaultValue = (paramName, paramDef, existingData = {}) => {
  const { data_type, validation, default_value, unit } = paramDef;
  
  // 🔥 PRIORITY 1: Use YAML default_value if provided
  if (default_value !== undefined && default_value !== null) {
    logger.info(`✅ Using YAML default for ${paramName}: ${default_value}`);
    return default_value;
  }
  
  // 🔥 PRIORITY 2: Use validation rules to generate smart defaults
  if (validation) {
    // Handle allowed_values (for string enums)
    if (validation.allowed_values && Array.isArray(validation.allowed_values)) {
      const defaultVal = validation.allowed_values[0]; // Use first allowed value
      logger.info(`✅ Using first allowed value for ${paramName}: ${defaultVal}`);
      return defaultVal;
    }
    
    // Handle numeric ranges
    if (data_type === 'float' || data_type === 'number') {
      const min = validation.min_value ?? 0;
      const max = validation.max_value ?? 1000;
      
      // Generate smart default based on range
      let smartDefault;
      
      if (paramName.includes('leakage') || paramName.includes('loss')) {
        // Leakage should be minimal (1% of range or min)
        smartDefault = Math.max(min, (max - min) * 0.01);
      } else if (paramName.includes('efficiency') || paramName.includes('purity')) {
        // Efficiency/purity should be high (95% of range)
        smartDefault = min + (max - min) * 0.95;
      } else if (paramName.includes('pressure')) {
        // Pressure: use middle-high value (70% of range)
        smartDefault = min + (max - min) * 0.7;
      } else if (paramName.includes('temperature')) {
        // Temperature: use middle value
        smartDefault = min + (max - min) * 0.5;
      } else if (paramName.includes('depth')) {
        // Reservoir depth: use typical value (1500m)
        smartDefault = Math.max(min, Math.min(1500, max));
      } else if (paramName.includes('emission_factor') || paramName.includes('grid')) {
        // Grid emission factor: use typical value (0.5 tCO2/MWh)
        smartDefault = Math.max(min, Math.min(0.5, max));
      } else if (paramName.includes('uncertainty')) {
        // Uncertainty: use 2.5%
        smartDefault = Math.max(min, Math.min(2.5, max));
      } else if (paramName.includes('buffer') || paramName.includes('credits')) {
        // Buffer/credits: use 10%
        smartDefault = Math.max(min, Math.min(10, max));
      } else if (paramName.includes('permanence')) {
        // Storage permanence: use 99%
        smartDefault = Math.max(min, Math.min(0.99, max));
      } else if (paramName.includes('baseline')) {
        // Baseline emissions: use 10 tCO2e as placeholder
        smartDefault = Math.max(min, Math.min(10, max));
      } else {
        // Default: use 10% of range above minimum
        smartDefault = min + (max - min) * 0.1;
      }
      
      // Round to 2 decimal places
      smartDefault = Math.round(smartDefault * 100) / 100;
      logger.info(`✅ Generated smart default for ${paramName}: ${smartDefault} (range: ${min}-${max})`);
      return smartDefault;
    }
  }
  
  // 🔥 PRIORITY 3: Type-based defaults
  if (data_type === 'string') {
    // Handle specific string parameters
    if (paramName === 'project_id') {
      const randomId = Math.random().toString(36).substring(2, 10).toUpperCase();
      return `VCS-${randomId}`;
    }
    if (paramName.includes('status')) {
      return 'operational';
    }
    if (paramName.includes('frequency')) {
      return 'hourly';
    }
    if (paramName.includes('type') || paramName.includes('source')) {
      return 'DAC';
    }
    if (paramName.includes('method')) {
      return 'geological_storage';
    }
    if (paramName.includes('formation')) {
      return 'saline_aquifer';
    }
    if (paramName.includes('body')) {
      return 'Third-party verification body';
    }
    if (paramName.includes('assessment')) {
      return 'Project demonstrates additionality per VCS criteria';
    }
    if (paramName.includes('scenario')) {
      return 'No CO2 capture or storage - business as usual emissions';
    }
    if (paramName.includes('plan')) {
      return 'VCS-MONITORING-2024';
    }
    return 'Not specified';
  }
  
  if (data_type === 'date') {
    // Use current date for dates
    return new Date().toISOString().split('T')[0];
  }
  
  if (data_type === 'float' || data_type === 'number') {
    return 0;
  }
  
  if (data_type === 'boolean') {
    return false;
  }
  
  logger.warn(`⚠️ Could not generate smart default for ${paramName}, using empty string`);
  return '';
};

module.exports = { generateVerraDefaultValue };


 * 🔥 VERRA SMART DEFAULT VALUES GENERATOR
 * Generates intelligent default values for Verra VCS parameters based on YAML validation rules
 */

const logger = require('../logger');

/**
 * Generate smart default values for Verra parameters
 * @param {string} paramName - Parameter name
 * @param {object} paramDef - Parameter definition from YAML
 * @param {object} existingData - Existing calculated data for context
 * @returns {any} - Smart default value
 */
const generateVerraDefaultValue = (paramName, paramDef, existingData = {}) => {
  const { data_type, validation, default_value, unit } = paramDef;
  
  // 🔥 PRIORITY 1: Use YAML default_value if provided
  if (default_value !== undefined && default_value !== null) {
    logger.info(`✅ Using YAML default for ${paramName}: ${default_value}`);
    return default_value;
  }
  
  // 🔥 PRIORITY 2: Use validation rules to generate smart defaults
  if (validation) {
    // Handle allowed_values (for string enums)
    if (validation.allowed_values && Array.isArray(validation.allowed_values)) {
      const defaultVal = validation.allowed_values[0]; // Use first allowed value
      logger.info(`✅ Using first allowed value for ${paramName}: ${defaultVal}`);
      return defaultVal;
    }
    
    // Handle numeric ranges
    if (data_type === 'float' || data_type === 'number') {
      const min = validation.min_value ?? 0;
      const max = validation.max_value ?? 1000;
      
      // Generate smart default based on range
      let smartDefault;
      
      if (paramName.includes('leakage') || paramName.includes('loss')) {
        // Leakage should be minimal (1% of range or min)
        smartDefault = Math.max(min, (max - min) * 0.01);
      } else if (paramName.includes('efficiency') || paramName.includes('purity')) {
        // Efficiency/purity should be high (95% of range)
        smartDefault = min + (max - min) * 0.95;
      } else if (paramName.includes('pressure')) {
        // Pressure: use middle-high value (70% of range)
        smartDefault = min + (max - min) * 0.7;
      } else if (paramName.includes('temperature')) {
        // Temperature: use middle value
        smartDefault = min + (max - min) * 0.5;
      } else if (paramName.includes('depth')) {
        // Reservoir depth: use typical value (1500m)
        smartDefault = Math.max(min, Math.min(1500, max));
      } else if (paramName.includes('emission_factor') || paramName.includes('grid')) {
        // Grid emission factor: use typical value (0.5 tCO2/MWh)
        smartDefault = Math.max(min, Math.min(0.5, max));
      } else if (paramName.includes('uncertainty')) {
        // Uncertainty: use 2.5%
        smartDefault = Math.max(min, Math.min(2.5, max));
      } else if (paramName.includes('buffer') || paramName.includes('credits')) {
        // Buffer/credits: use 10%
        smartDefault = Math.max(min, Math.min(10, max));
      } else if (paramName.includes('permanence')) {
        // Storage permanence: use 99%
        smartDefault = Math.max(min, Math.min(0.99, max));
      } else if (paramName.includes('baseline')) {
        // Baseline emissions: use 10 tCO2e as placeholder
        smartDefault = Math.max(min, Math.min(10, max));
      } else {
        // Default: use 10% of range above minimum
        smartDefault = min + (max - min) * 0.1;
      }
      
      // Round to 2 decimal places
      smartDefault = Math.round(smartDefault * 100) / 100;
      logger.info(`✅ Generated smart default for ${paramName}: ${smartDefault} (range: ${min}-${max})`);
      return smartDefault;
    }
  }
  
  // 🔥 PRIORITY 3: Type-based defaults
  if (data_type === 'string') {
    // Handle specific string parameters
    if (paramName === 'project_id') {
      const randomId = Math.random().toString(36).substring(2, 10).toUpperCase();
      return `VCS-${randomId}`;
    }
    if (paramName.includes('status')) {
      return 'operational';
    }
    if (paramName.includes('frequency')) {
      return 'hourly';
    }
    if (paramName.includes('type') || paramName.includes('source')) {
      return 'DAC';
    }
    if (paramName.includes('method')) {
      return 'geological_storage';
    }
    if (paramName.includes('formation')) {
      return 'saline_aquifer';
    }
    if (paramName.includes('body')) {
      return 'Third-party verification body';
    }
    if (paramName.includes('assessment')) {
      return 'Project demonstrates additionality per VCS criteria';
    }
    if (paramName.includes('scenario')) {
      return 'No CO2 capture or storage - business as usual emissions';
    }
    if (paramName.includes('plan')) {
      return 'VCS-MONITORING-2024';
    }
    return 'Not specified';
  }
  
  if (data_type === 'date') {
    // Use current date for dates
    return new Date().toISOString().split('T')[0];
  }
  
  if (data_type === 'float' || data_type === 'number') {
    return 0;
  }
  
  if (data_type === 'boolean') {
    return false;
  }
  
  logger.warn(`⚠️ Could not generate smart default for ${paramName}, using empty string`);
  return '';
};

module.exports = { generateVerraDefaultValue };

