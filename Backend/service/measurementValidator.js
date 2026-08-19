// ============================================================================
// service/measurement/measurementValidator.js - FIXED VERSION
// Path: /service/measurement/measurementValidator.js
// ============================================================================

import { loadMethodologySchema } from '../service/methodologyLoader.js';  // ✅ FIXED PATH
import { SchemaParser } from '../service/calculation/schemaParser.js';
import logger from '../logger.js';

export class MeasurementValidator {
    constructor(methodologyCode) {
        const schema = loadMethodologySchema(methodologyCode);
        this.schemaParser = new SchemaParser(schema);
        this.methodologyCode = methodologyCode;
    }

    /**
     * Validate that measurements contain all required parameters for calculations
     */
    validateMeasurements(measurements) {
        const result = {
            valid: true,
            errors: [],
            warnings: [],
            missingRequired: [],
            invalidValues: [],
            summary: {}
        };

        // Get all required parameters from schema
        const requiredParams = this.getRequiredParameters();
        
        // Get unique parameters in measurements
        const providedParams = new Set(measurements.map(m => m.parameter));
        
        // Check for missing required parameters
        requiredParams.forEach(param => {
            if (!providedParams.has(param.parameter)) {
                result.valid = false;
                result.missingRequired.push({
                    parameter: param.parameter,
                    category: param.category,
                    description: param.description,
                    dataType: param.data_type,
                    unit: param.unit
                });
            }
        });

        // Validate each measurement against schema
        measurements.forEach(measurement => {
            const paramDef = this.schemaParser.parsedSchema.requiredData.get(measurement.parameter);
            
            if (!paramDef) {
                result.warnings.push({
                    parameter: measurement.parameter,
                    message: `Parameter not defined in methodology schema`,
                    value: measurement.value
                });
                return;
            }

            // Validate data type and value ranges
            const validation = this.validateMeasurementValue(
                measurement.parameter,
                measurement.value,
                paramDef
            );

            if (!validation.valid) {
                result.invalidValues.push({
                    parameter: measurement.parameter,
                    value: measurement.value,
                    errors: validation.errors,
                    expected: {
                        dataType: paramDef.data_type,
                        unit: paramDef.unit,
                        constraints: paramDef.validation
                    }
                });
            }
        });

        // Check for calculation dependencies
        const calculationCheck = this.validateCalculationReadiness(measurements);
        if (!calculationCheck.ready) {
            result.valid = false;
            result.errors.push(...calculationCheck.errors);
        }

        // Generate summary
        result.summary = {
            totalMeasurements: measurements.length,
            uniqueParameters: providedParams.size,
            requiredParameters: requiredParams.length,
            missingRequiredCount: result.missingRequired.length,
            invalidValuesCount: result.invalidValues.length,
            calculationReady: calculationCheck.ready
        };

        if (result.missingRequired.length > 0) {
            result.errors.push(
                `Missing ${result.missingRequired.length} required parameters for methodology ${this.methodologyCode}`
            );
        }

        if (result.invalidValues.length > 0) {
            result.errors.push(
                `Found ${result.invalidValues.length} invalid measurement values`
            );
        }

        logger.info('Measurement validation completed', {
            methodology: this.methodologyCode,
            valid: result.valid,
            summary: result.summary
        });

        return result;
    }

    /**
     * Get all required parameters from schema
     */
    getRequiredParameters() {
        const required = [];
        
        this.schemaParser.parsedSchema.requiredData.forEach((paramDef, paramName) => {
            if (paramDef.validation?.required === true) {
                required.push({
                    parameter: paramName,
                    category: paramDef.category,
                    description: paramDef.description,
                    data_type: paramDef.data_type,
                    unit: paramDef.unit
                });
            }
        });

        return required;
    }

    /**
     * Get all parameters needed for calculations (including non-required)
     */
    getCalculationParameters() {
        const params = new Set();
        
        // Get parameters from calculation formulas
        this.schemaParser.parsedSchema.calculations.forEach(calc => {
            calc.dependencies.forEach(dep => params.add(dep));
        });

        return Array.from(params);
    }

    /**
     * Validate individual measurement value
     */
    validateMeasurementValue(paramName, value, paramDef) {
        const result = {
            valid: true,
            errors: []
        };

        const validation = paramDef.validation || {};

        // Type validation
        switch (paramDef.data_type) {
            case 'numeric':
                if (typeof value !== 'number' && isNaN(parseFloat(value))) {
                    result.valid = false;
                    result.errors.push(`Must be numeric, got: ${typeof value}`);
                    return result;
                }
                
                const numValue = typeof value === 'number' ? value : parseFloat(value);
                
                if (validation.min_value !== undefined && numValue < validation.min_value) {
                    result.valid = false;
                    result.errors.push(`Value ${numValue} below minimum ${validation.min_value}`);
                }
                
                if (validation.max_value !== undefined && numValue > validation.max_value) {
                    result.valid = false;
                    result.errors.push(`Value ${numValue} above maximum ${validation.max_value}`);
                }
                break;

            case 'boolean':
                if (typeof value !== 'boolean' && 
                    !['true', 'false', 'TRUE', 'FALSE', '1', '0', 1, 0].includes(value)) {
                    result.valid = false;
                    result.errors.push(`Must be boolean, got: ${value}`);
                }
                break;

            case 'categorical':
                if (validation.categories && !validation.categories.includes(value)) {
                    result.valid = false;
                    result.errors.push(
                        `Value '${value}' not in allowed categories: ${validation.categories.join(', ')}`
                    );
                }
                break;

            case 'text':
                const strValue = String(value);
                if (validation.min_length && strValue.length < validation.min_length) {
                    result.valid = false;
                    result.errors.push(
                        `Length ${strValue.length} below minimum ${validation.min_length}`
                    );
                }
                break;
        }

        return result;
    }

    /**
     * ✅ FIXED: Check if measurements are sufficient for calculations
     * Now intelligently handles calculated outputs vs measured inputs
     */
    validateCalculationReadiness(measurements) {
        const result = {
            ready: true,
            errors: [],
            missingForCalculations: []
        };

        const providedParams = new Set(measurements.map(m => m.parameter));
        
        // ✅ NEW: Get all calculation outputs (these don't need to be measured)
        const calculationOutputs = new Set();
        this.schemaParser.parsedSchema.calculations.forEach(calc => {
            // Add the output variables from formulas
            calc.outputs.forEach(output => calculationOutputs.add(output));
            // Also add the calculation name itself
            calculationOutputs.add(calc.name);
        });

        // ✅ NEW: Constants that don't need to be measured
        const constants = new Set(['conversion_factor']);

        // Check each calculation's dependencies
        this.schemaParser.parsedSchema.calculations.forEach(calc => {
            // ✅ FIXED: Filter out dependencies that are either:
            // 1. Provided as measurements
            // 2. Outputs of other calculations (will be calculated)
            // 3. Constants (hardcoded in formula evaluator)
            const missingDeps = calc.dependencies.filter(dep => {
                // If it's provided as measurement, it's OK
                if (providedParams.has(dep)) return false;
                
                // If it's an output of another calculation, it's OK
                if (calculationOutputs.has(dep)) return false;
                
                // If it's a constant, it's OK
                if (constants.has(dep)) return false;
                
                // Otherwise, it's truly missing
                return true;
            });
            
            if (missingDeps.length > 0) {
                result.ready = false;
                result.missingForCalculations.push({
                    calculation: calc.name,
                    formula: calc.formula,
                    missingParameters: missingDeps
                });
            }
        });

        if (!result.ready) {
            result.errors.push(
                `Cannot perform calculations: Missing parameters for ${result.missingForCalculations.length} calculations`
            );
            
            // ✅ NEW: Add detailed error message
            result.missingForCalculations.forEach(missing => {
                result.errors.push(
                    `Calculation '${missing.calculation}' requires: ${missing.missingParameters.join(', ')}`
                );
            });
        }

        return result;
    }

    /**
     * Generate a complete parameter checklist for UI/documentation
     */
    generateParameterChecklist() {
        const checklist = {
            methodology: this.methodologyCode,
            categories: {}
        };

        this.schemaParser.parsedSchema.requiredData.forEach((paramDef, paramName) => {
            const category = paramDef.category;
            
            if (!checklist.categories[category]) {
                checklist.categories[category] = {
                    parameters: [],
                    requiredCount: 0,
                    optionalCount: 0
                };
            }

            const isRequired = paramDef.validation?.required === true;
            
            checklist.categories[category].parameters.push({
                name: paramName,
                description: paramDef.description,
                unit: paramDef.unit,
                dataType: paramDef.data_type,
                required: isRequired,
                validation: paramDef.validation,
                example: this.generateExampleValue(paramDef)
            });

            if (isRequired) {
                checklist.categories[category].requiredCount++;
            } else {
                checklist.categories[category].optionalCount++;
            }
        });

        return checklist;
    }

    /**
     * Generate example value based on parameter definition
     */
    generateExampleValue(paramDef) {
        switch (paramDef.data_type) {
            case 'numeric':
                if (paramDef.validation?.typical_range) {
                    const [min, max] = paramDef.validation.typical_range;
                    return (min + max) / 2;
                }
                if (paramDef.validation?.min_value !== undefined) {
                    return paramDef.validation.min_value + 100;
                }
                return 1000;

            case 'boolean':
                return true;

            case 'categorical':
                if (paramDef.validation?.categories?.length > 0) {
                    return paramDef.validation.categories[0];
                }
                return 'example_category';

            case 'text':
                return 'Example value';

            default:
                return null;
        }
    }
}

/**
 * Standalone validation function for API use
 */
export async function validateMeasurementsForMethodology(methodologyCode, measurements) {
    try {
        const validator = new MeasurementValidator(methodologyCode);
        return validator.validateMeasurements(measurements);
    } catch (error) {
        logger.error('Measurement validation failed', {
            methodology: methodologyCode,
            error: error.message,
            stack: error.stack
        });
        throw error;
    }
}

/**
 * Get parameter checklist for UI
 */
export function getParameterChecklist(methodologyCode) {
    try {
        const validator = new MeasurementValidator(methodologyCode);
        return validator.generateParameterChecklist();
    } catch (error) {
        logger.error('Failed to generate parameter checklist', {
            methodology: methodologyCode,
            error: error.message
        });
        throw error;
    }
}