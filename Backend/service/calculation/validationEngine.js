import logger from "../../logger.js";

export class ValidationEngine {
    constructor(schemaParser) {
        this.schemaParser = schemaParser;
        this.validationConfig = this.extractValidationConfig();
        this.formatPatterns = this.extractFormatPatterns();
    }

    extractValidationConfig() {
        const validationConfig = this.schemaParser.parsedSchema.validationConfig;

        // This is now guaranteed to exist due to schemaParser defaults
        logger.info('Validation configuration loaded', {
            criticalCategories: validationConfig.critical_categories,
            nonCriticalCategories: validationConfig.non_critical_categories,
            strictMode: validationConfig.strict_mode || false,
            failOnWarnings: validationConfig.fail_on_warnings || false
        });

        return validationConfig;
    }

    extractFormatPatterns() {
        const rawFormatPatterns = this.schemaParser.parsedSchema.rawSchema.format_patterns;

        if (!rawFormatPatterns) {
            logger.info('No format_patterns section in YAML - using built-in patterns');
            return this.getDefaultFormatPatterns();
        }

        const formatPatterns = new Map();

        for (const [formatName, formatDef] of Object.entries(rawFormatPatterns)) {
            try {
                const regex = new RegExp(
                    formatDef.regex, 
                    formatDef.case_insensitive ? 'i' : ''
                );
                
                formatPatterns.set(formatName, {
                    regex: regex,
                    description: formatDef.description || formatName,
                    caseInsensitive: formatDef.case_insensitive || false
                });

                logger.debug(`Loaded format pattern: ${formatName}`, {
                    regex: formatDef.regex,
                    description: formatDef.description
                });
            } catch (error) {
                logger.error(`Invalid regex pattern for format '${formatName}'`, {
                    regex: formatDef.regex,
                    error: error.message
                });
            }
        }

        logger.info(`Loaded ${formatPatterns.size} format patterns from YAML`);
        return formatPatterns;
    }

    getDefaultFormatPatterns() {
        const defaultPatterns = new Map();
        
        const patterns = {
            alphanumeric: {
                regex: /^[a-zA-Z0-9]+$/,
                description: 'Letters and numbers only'
            },
            alphanumeric_with_spaces: {
                regex: /^[a-zA-Z0-9\s]+$/,
                description: 'Letters, numbers, and spaces'
            },
            alphanumeric_with_hyphens: {
                regex: /^[a-zA-Z0-9-]+$/,
                description: 'Letters, numbers, and hyphens'
            },
            email: {
                regex: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
                description: 'Valid email address'
            },
            url: {
                regex: /^https?:\/\/.+/,
                description: 'Valid URL starting with http:// or https://'
            },
            uuid: {
                regex: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
                description: 'UUID v4 format',
                caseInsensitive: true
            }
        };

        for (const [name, config] of Object.entries(patterns)) {
            defaultPatterns.set(name, config);
        }

        logger.debug(`Using ${defaultPatterns.size} default format patterns`);
        return defaultPatterns;
    }

    validateScope(scope, strict = null) {
        const useStrict = strict !== null ? strict : (this.validationConfig.strict_mode || false);
        
        const results = {
            valid: true,
            errors: [],
            warnings: [],
            validatedParameters: []
        };

        const parameterMap = this.schemaParser.parsedSchema.requiredData;
        const nonCriticalCategories = this.validationConfig.non_critical_categories;
        const criticalCategories = this.validationConfig.critical_categories;

        parameterMap.forEach((paramDef, paramName) => {
            const value = scope[paramName];
            
            // Skip validation for optional non-critical parameters
            if (nonCriticalCategories.includes(paramDef.category) && 
                (value === undefined || value === null)) {
                logger.debug(`Skipping optional non-critical parameter: ${paramName}`);
                return;
            }
            
            const validation = this.validateParameter(paramName, value, paramDef);

            if (!validation.valid) {
                const isRequired = paramDef.validation?.required === true;
                const isCritical = criticalCategories.includes(paramDef.category);
                
                if (isCritical && isRequired) {
                    results.valid = false;
                    results.errors.push(...validation.errors);
                    logger.error(`Critical validation failure: ${paramName}`, {
                        category: paramDef.category,
                        errors: validation.errors
                    });
                } else {
                    results.warnings.push(...validation.errors);
                    logger.warn(`Non-critical validation issue: ${paramName}`, {
                        category: paramDef.category,
                        issues: validation.errors
                    });
                }
            }

            results.warnings.push(...validation.warnings);
            
            if (validation.valid || !useStrict) {
                results.validatedParameters.push(paramName);
            }
        });

        if (this.validationConfig.fail_on_warnings && results.warnings.length > 0) {
            results.valid = false;
            logger.error('Validation failed due to warnings', {
                warningCount: results.warnings.length
            });
        }

        logger.info(`Validation complete: ${results.valid ? 'PASSED' : 'FAILED'}`, {
            errors: results.errors.length,
            warnings: results.warnings.length,
            validatedParameters: results.validatedParameters.length
        });

        return results;
    }

    validateParameter(paramName, value, paramDef) {
        const result = {
            valid: true,
            errors: [],
            warnings: []
        };

        const validation = paramDef.validation || {};

        if (validation.required && (value === undefined || value === null)) {
            result.valid = false;
            result.errors.push(`Required parameter missing: ${paramName} (${paramDef.category})`);
            return result;
        }

        if (value === undefined || value === null) {
            return result;
        }

        switch (paramDef.data_type) {
            case 'numeric':
                this.validateNumeric(paramName, value, validation, result, paramDef.category);
                break;
            case 'boolean':
                this.validateBoolean(paramName, value, validation, result, paramDef.category);
                break;
            case 'categorical':
                this.validateCategorical(paramName, value, validation, result, paramDef.category);
                break;
            case 'text':
                this.validateText(paramName, value, validation, result, paramDef.category);
                break;
            default:
                logger.debug(`Unknown data_type: ${paramDef.data_type} for ${paramName}`);
        }

        return result;
    }

    validateNumeric(paramName, value, validation, result, category) {
        if (typeof value !== 'number' || isNaN(value)) {
            result.valid = false;
            result.errors.push(`${paramName} must be a valid number, got: ${typeof value}`);
            return;
        }

        if (validation.min_value !== undefined && value < validation.min_value) {
            result.valid = false;
            result.errors.push(`${paramName} (${value}) below minimum: ${validation.min_value}`);
        }

        if (validation.max_value !== undefined && value > validation.max_value) {
            result.valid = false;
            result.errors.push(`${paramName} (${value}) above maximum: ${validation.max_value}`);
        }

        if (validation.warning_threshold !== undefined && value > validation.warning_threshold) {
            result.warnings.push(`${paramName} (${value}) exceeds warning threshold: ${validation.warning_threshold}`);
        }

        if (validation.optimal_range && Array.isArray(validation.optimal_range)) {
            const [min, max] = validation.optimal_range;
            if (value < min || value > max) {
                result.warnings.push(`${paramName} (${value}) outside optimal range: [${min}, ${max}]`);
            }
        }

        if (validation.typical_range && Array.isArray(validation.typical_range)) {
            const [min, max] = validation.typical_range;
            if (value < min || value > max) {
                result.warnings.push(`${paramName} (${value}) outside typical range: [${min}, ${max}]`);
            }
        }
    }

    validateBoolean(paramName, value, validation, result, category) {
        if (typeof value !== 'boolean') {
            result.valid = false;
            result.errors.push(`${paramName} must be a boolean value, got: ${typeof value}`);
        }

        if (validation.categories && !validation.categories.includes(value)) {
            result.valid = false;
            result.errors.push(`${paramName} value not in allowed categories: ${validation.categories.join(', ')}`);
        }
    }

    validateCategorical(paramName, value, validation, result, category) {
        if (validation.categories && Array.isArray(validation.categories)) {
            if (!validation.categories.includes(value)) {
                result.valid = false;
                result.errors.push(`${paramName} value '${value}' not in allowed categories: ${validation.categories.join(', ')}`);
            }
        } else {
            logger.debug(`Parameter ${paramName} is categorical but no categories defined`);
        }
    }

    validateText(paramName, value, validation, result, category) {
        const strValue = String(value);

        if (validation.min_length && strValue.length < validation.min_length) {
            result.warnings.push(`${paramName} length (${strValue.length}) below recommended minimum: ${validation.min_length}`);
        }

        if (validation.max_length && strValue.length > validation.max_length) {
            result.valid = false;
            result.errors.push(`${paramName} length (${strValue.length}) above maximum: ${validation.max_length}`);
        }

        if (validation.format) {
            const formatValidation = this.getFormatValidation(validation.format);
            
            if (formatValidation) {
                const { regex, description } = formatValidation;
                
                if (!regex.test(strValue)) {
                    result.warnings.push(`${paramName} should match format '${validation.format}': ${description}`);
                }
            } else {
                logger.debug(`Format pattern '${validation.format}' not found for ${paramName}`);
            }
        }

        if (validation.required_elements && Array.isArray(validation.required_elements)) {
            const missingElements = validation.required_elements.filter(element => 
                !strValue.toLowerCase().includes(element.toLowerCase())
            );
            
            if (missingElements.length > 0) {
                result.warnings.push(`${paramName} missing required elements: ${missingElements.join(', ')}`);
            }
        }
    }

    getFormatValidation(format) {
        if (!this.formatPatterns.has(format)) {
            logger.debug(`Format pattern '${format}' not available`, {
                availablePatterns: Array.from(this.formatPatterns.keys())
            });
            return null;
        }

        return this.formatPatterns.get(format);
    }

    validateCalculationResults(results, scope) {
        const validation = {
            valid: true,
            errors: [],
            warnings: []
        };

        const calculations = this.schemaParser.parsedSchema.calculations;

        if (!calculations || calculations.length === 0) {
            logger.warn('No calculation equations found in schema');
            return validation;
        }

        calculations.forEach(calc => {
            const calcValidation = calc.validation || {};
            const result = results.find(r => r.calculation_step === calc.name);

            if (!result) {
                validation.warnings.push(`No result found for calculation: ${calc.name}`);
                return;
            }

            if (calcValidation.minimum_net_removal !== undefined) {
                if (result.calculated_value < calcValidation.minimum_net_removal) {
                    validation.valid = false;
                    validation.errors.push(`${calc.name} (${result.calculated_value}) below minimum: ${calcValidation.minimum_net_removal}`);
                }
            }

            if (calcValidation.min_value !== undefined) {
                if (result.calculated_value < calcValidation.min_value) {
                    validation.valid = false;
                    validation.errors.push(`${calc.name} (${result.calculated_value}) below minimum: ${calcValidation.min_value}`);
                }
            }

            if (calcValidation.max_value !== undefined) {
                if (result.calculated_value > calcValidation.max_value) {
                    validation.valid = false;
                    validation.errors.push(`${calc.name} (${result.calculated_value}) above maximum: ${calcValidation.max_value}`);
                }
            }

            if (calcValidation.target_value !== undefined) {
                const deviation = Math.abs(result.calculated_value - calcValidation.target_value);
                const percentDeviation = (deviation / calcValidation.target_value) * 100;

                if (percentDeviation > 10) {
                    validation.warnings.push(`${calc.name} deviates ${percentDeviation.toFixed(2)}% from target value ${calcValidation.target_value}`);
                }
            }
        });

        logger.info('Calculation results validation complete', {
            valid: validation.valid,
            errors: validation.errors.length,
            warnings: validation.warnings.length
        });

        return validation;
    }
}