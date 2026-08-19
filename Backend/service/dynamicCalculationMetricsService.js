/**
 * Dynamic Calculation Metrics Service
 * Generates methodology-specific calculation breakdown dynamically from YAML
 */

import logger from '../logger.js';
import { loadMethodologySchema } from './methodologyLoader.js';

/**
 * Get calculation configuration for frontend diagnostics
 * Includes equations, parameter definitions, unit conversions, and formulas
 * @param {string} methodologyCode - Methodology code
 * @param {string} registry - Registry name
 * @returns {Object} - Complete calculation configuration
 */
export const getCalculationConfig = async (methodologyCode, registry) => {
  try {
    logger.info(`🎯 Generating calculation config for frontend: ${registry}/${methodologyCode}`);
    
    const schema = loadMethodologySchema(methodologyCode);
    
    if (!schema) {
      return {
        success: false,
        error: 'Methodology not found'
      };
    }
    
    // Extract parameter definitions with units
    const parameters = extractParameterDefinitions(schema);
    
    // Extract calculation equations
    const equations = extractCalculationEquations(schema);
    
    // Extract constants and conversion factors
    const constants = schema.constants || {};
    
    // Extract required calculations order
    const calculationOrder = extractCalculationOrder(schema);
    
    // Extract eligibility criteria
    const eligibility = extractEligibilityCriteria(schema);
    
    return {
      success: true,
      methodology: {
        code: methodologyCode,
        name: schema.methodology?.name,
        full_name: schema.methodology?.full_name,
        standard: schema.methodology?.standard || registry,
        edition: schema.methodology?.edition || schema.methodology?.version
      },
      parameters,
      equations,
      constants,
      calculationOrder,
      eligibility
    };
    
  } catch (error) {
    logger.error(`❌ Error generating calculation config: ${error.message}`);
    return {
      success: false,
      error: error.message
    };
  }
};

/**
 * Extract parameter definitions with proper units and data types
 */
const extractParameterDefinitions = (schema) => {
  const params = {};
  
  if (!schema.required_data) return params;
  
  Object.entries(schema.required_data).forEach(([category, paramList]) => {
    if (Array.isArray(paramList)) {
      paramList.forEach(param => {
        params[param.parameter] = {
          name: param.parameter,
          description: param.description,
          unit: param.unit,
          data_type: param.data_type,
          category: category,
          validation: param.validation || {},
          measurement_methods: param.measurement_methods || []
        };
      });
    }
  });
  
  return params;
};

/**
 * Extract calculation equations in executable format
 */
const extractCalculationEquations = (schema) => {
  if (!schema.calculation_equations) return [];
  
  return schema.calculation_equations.map(eq => ({
    name: eq.name,
    formula: eq.formula,
    description: eq.description,
    unit: eq.unit,
    output_type: eq.output_type,
    parameters: eq.parameters || {},
    validation: eq.validation || {},
    equation_number: eq.equation_number,
    section_reference: eq.section_reference,
    priority: eq.priority || 999,
    notes: eq.notes
  })).sort((a, b) => a.priority - b.priority);
};

/**
 * Extract calculation order (which calculations feed into others)
 */
const extractCalculationOrder = (schema) => {
  if (!schema.calculation_equations) return [];
  
  // Sort by priority to get execution order
  const sorted = [...schema.calculation_equations].sort((a, b) => {
    return (a.priority || 999) - (b.priority || 999);
  });
  
  return sorted.map(eq => ({
    step: eq.priority || 999,
    name: eq.name,
    depends_on: extractDependencies(eq.formula),
    output: eq.name
  }));
};

/**
 * Extract parameter dependencies from formula
 */
const extractDependencies = (formula) => {
  if (!formula) return [];
  
  // Extract variable names (simple approach - matches word characters)
  const matches = formula.match(/\b[a-zA-Z_][a-zA-Z0-9_]*\b/g) || [];
  
  // Filter out common math functions
  const mathFunctions = ['sin', 'cos', 'tan', 'log', 'sqrt', 'abs', 'min', 'max', 'pow', 'exp', 'sum'];
  
  return [...new Set(matches)].filter(m => !mathFunctions.includes(m.toLowerCase()));
};

/**
 * Extract eligibility criteria
 */
const extractEligibilityCriteria = (schema) => {
  const criteria = {
    minimum_net_removal: 0,
    minimum_efficiency: 85
  };
  
  // Look for criteria in various places
  if (schema.performance_benchmarks?.net_removal_efficiency) {
    criteria.minimum_efficiency = schema.performance_benchmarks.net_removal_efficiency.minimum_eligible * 100;
  }
  
  if (schema.calculation_equations) {
    const netRemovalEq = schema.calculation_equations.find(eq => 
      eq.name.includes('net_removal') || eq.name.includes('CORCs')
    );
    
    if (netRemovalEq?.validation) {
      criteria.minimum_net_removal = netRemovalEq.validation.minimum_value || 0;
      criteria.minimum_efficiency = netRemovalEq.validation.minimum_net_removal_efficiency 
        ? netRemovalEq.validation.minimum_net_removal_efficiency * 100 
        : criteria.minimum_efficiency;
    }
  }
  
  return criteria;
};

/**
 * Extract calculation steps from methodology YAML
 * @param {string} methodologyCode - Methodology code (e.g., "GSC2024")
 * @param {string} registry - Registry name (e.g., "PURO")
 * @returns {Object} - Structured calculation steps
 */
export const getCalculationMetrics = async (methodologyCode, registry) => {
  try {
    logger.info(`📊 Generating dynamic calculation metrics for ${registry}/${methodologyCode}`);
    
    // Load methodology schema
    const schema = loadMethodologySchema(methodologyCode);
    
    if (!schema || !schema.calculation_equations) {
      logger.warn(`⚠️ No calculation equations found for ${methodologyCode}`);
      return {
        success: false,
        error: 'No calculation equations defined'
      };
    }
    
    // Extract metadata
    const metadata = {
      methodology_name: schema.methodology?.name || methodologyCode,
      methodology_full_name: schema.methodology?.full_name || schema.methodology?.name,
      standard: schema.methodology?.standard || registry,
      category: schema.methodology?.category,
      subcategories: schema.methodology?.subcategories || [],
      edition: schema.methodology?.edition || schema.methodology?.version,
      crediting_period: schema.methodology?.crediting_period,
      permanence_label: schema.methodology?.permanence_label || schema.quality_assurance?.buffer_and_permanence?.corc_label,
      storage_duration: schema.methodology?.storage_duration || schema.project_requirements?.minimum_storage_permanence
    };
    
    // Extract calculation steps
    const steps = [];
    const calculations = schema.calculation_equations;
    
    // Group calculations by priority or sequence
    const sortedCalculations = [...calculations].sort((a, b) => {
      const priorityA = a.priority || 999;
      const priorityB = b.priority || 999;
      return priorityA - priorityB;
    });
    
    // Identify key steps for display
    const keySteps = identifyKeySteps(sortedCalculations, schema);
    
    sortedCalculations.forEach((calc, index) => {
      // Only show key steps in the UI (filter out intermediate calculations)
      if (keySteps.includes(calc.name)) {
        steps.push({
          step_number: steps.length + 1,
          name: calc.name,
          description: calc.description || formatStepName(calc.name),
          formula: calc.formula,
          formula_readable: formatFormulaReadable(calc.formula, calc.parameters),
          unit: calc.unit,
          output_type: calc.output_type,
          parameters: calc.parameters || {},
          validation: calc.validation || {},
          section_reference: calc.section_reference,
          equation_number: calc.equation_number,
          notes: calc.notes,
          priority: calc.priority || (index + 1),
          is_primary_output: calc.output_type === 'credits' || calc.output_type === 'removal' || calc.name.includes('net_removal') || calc.name.includes('CORCs')
        });
      }
    });
    
    // Extract component definitions (what goes into the calculation)
    const components = extractComponents(schema, calculations);
    
    return {
      success: true,
      metadata,
      steps,
      components,
      total_steps: steps.length,
      primary_output: steps.find(s => s.is_primary_output)?.name || steps[steps.length - 1]?.name
    };
    
  } catch (error) {
    logger.error(`❌ Error generating calculation metrics: ${error.message}`);
    return {
      success: false,
      error: error.message
    };
  }
};

/**
 * Identify key calculation steps to show in UI (filter out intermediate/helper calculations)
 */
const identifyKeySteps = (calculations, schema) => {
  const keyStepPatterns = [
    // Main outputs
    'net_removal', 'net_co2_removal', 'corcs', 'gross_co2', 'gross_capture',
    // Storage calculations
    'c_stored', 'co2_stored', 'c_injected',
    // Emission aggregations
    'e_project', 'total_emissions', 'total_lifecycle_emissions', 'e_leakage',
    // Efficiency
    'efficiency', 'net_removal_efficiency',
    // Buffer
    'buffer_pool'
  ];
  
  const keySteps = [];
  
  calculations.forEach(calc => {
    const name = calc.name.toLowerCase();
    
    // Check if it matches key patterns
    const isKey = keyStepPatterns.some(pattern => name.includes(pattern)) ||
                  calc.output_type === 'credits' ||
                  calc.output_type === 'removal' ||
                  calc.priority <= 12; // Priority 1-12 are typically main steps
    
    if (isKey) {
      keySteps.push(calc.name);
    }
  });
  
  return keySteps;
};

/**
 * Extract component definitions from schema
 */
const extractComponents = (schema, calculations) => {
  const components = [];
  
  // Extract from main output calculation
  const mainCalc = calculations.find(c => 
    c.output_type === 'credits' || 
    c.output_type === 'removal' ||
    c.name.includes('net_removal') ||
    c.name.includes('CORCs')
  );
  
  if (mainCalc && mainCalc.parameters) {
    Object.entries(mainCalc.parameters).forEach(([key, description]) => {
      // Find corresponding calculation or parameter
      const calc = calculations.find(c => c.name === key);
      const formula = calc?.formula || key;
      
      components.push({
        name: key,
        description: description,
        formula: formula,
        unit: calc?.unit || extractUnitFromDescription(description)
      });
    });
  }
  
  return components;
};

/**
 * Format step name to readable text
 */
const formatStepName = (name) => {
  return name
    .replace(/_/g, ' ')
    .replace(/\b\w/g, l => l.toUpperCase());
};

/**
 * Format formula to be more readable
 */
const formatFormulaReadable = (formula, parameters) => {
  if (!formula) return '';
  
  let readable = formula;
  
  // Replace parameter names with descriptions
  if (parameters) {
    Object.entries(parameters).forEach(([param, description]) => {
      // Extract just the key term from description
      const shortDesc = description.split('(')[0].trim();
      readable = readable.replace(new RegExp(`\\b${param}\\b`, 'g'), shortDesc);
    });
  }
  
  return readable;
};

/**
 * Extract unit from parameter description
 */
const extractUnitFromDescription = (description) => {
  const match = description.match(/\(([^)]+)\)/);
  return match ? match[1] : '';
};

/**
 * Calculate actual values for metrics based on generated parameters
 * @param {string} methodologyCode - Methodology code
 * @param {Array} generatedParameters - Parameters from intelligent generation
 * @returns {Object} - Calculated metrics with actual values
 */
export const calculateMetricsWithValues = (methodologyCode, generatedParameters) => {
  try {
    logger.info(`🧮 Calculating metric values for ${methodologyCode}`);
    
    // Convert parameters array to object for easy lookup
    const paramValues = {};
    generatedParameters.forEach(param => {
      const key = param.PARAMETER || param.parameter;
      const value = parseFloat(param.VALUE) || 0;
      if (!isNaN(value)) {
        paramValues[key] = value;
      }
    });
    
    // Load schema to get formulas
    const schema = loadMethodologySchema(methodologyCode);
    if (!schema?.calculation_equations) {
      return { success: false, error: 'No calculation equations found' };
    }
    
    const calculations = schema.calculation_equations;
    const results = {};
    
    // Calculate each step
    calculations.forEach(calc => {
      try {
        const value = evaluateFormula(calc.formula, paramValues, results);
        if (value !== null && !isNaN(value)) {
          results[calc.name] = {
            value: value,
            unit: calc.unit,
            formula: calc.formula
          };
        }
      } catch (error) {
        logger.warn(`Could not calculate ${calc.name}: ${error.message}`);
      }
    });
    
    return {
      success: true,
      results,
      paramValues
    };
    
  } catch (error) {
    logger.error(`❌ Error calculating metric values: ${error.message}`);
    return { success: false, error: error.message };
  }
};

/**
 * Simple formula evaluator (for basic arithmetic)
 * For complex formulas, use mathjs
 */
const evaluateFormula = (formula, paramValues, previousResults) => {
  try {
    // Replace parameter names with values
    let expression = formula;
    
    // Replace known parameter values
    Object.entries(paramValues).forEach(([param, value]) => {
      expression = expression.replace(new RegExp(`\\b${param}\\b`, 'g'), value);
    });
    
    // Replace previous calculation results
    Object.entries(previousResults).forEach(([name, result]) => {
      expression = expression.replace(new RegExp(`\\b${name}\\b`, 'g'), result.value);
    });
    
    // Check if all variables are replaced
    if (/[a-zA-Z_]/.test(expression)) {
      // Still has variables - cannot calculate
      return null;
    }
    
    // Evaluate using Function (safer than eval)
    const result = Function('"use strict"; return (' + expression + ')')();
    return result;
    
  } catch (error) {
    return null;
  }
};

export default {
  getCalculationMetrics,
  calculateMetricsWithValues
};

