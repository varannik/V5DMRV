
import { evaluate } from "mathjs";
import { v4 as uuidv4 } from "uuid";
import logger from "../../logger.js";

export class FormulaEvaluator {
    constructor(schemaParser) {
        this.schemaParser = schemaParser;
        this.calculations = schemaParser.parsedSchema.calculations;
        this.bufferConfig = this.extractBufferConfig();
    }

    extractBufferConfig() {
        const rawSchema = this.schemaParser.parsedSchema.rawSchema;
        
        const bufferPercentage = rawSchema.quality_assurance?.buffer_and_permanence?.buffer_pool_contribution;
        
        if (!bufferPercentage) {
            logger.info('No buffer_pool_contribution found in YAML - buffer deductions disabled');
            return {
                enabled: false,
                percentage: 0
            };
        }

        logger.info('Buffer configuration loaded from YAML', {
            enabled: true,
            percentage: bufferPercentage
        });

        return {
            enabled: true,
            percentage: bufferPercentage
        };
    }

    evaluateAll(scope) {
        const results = [];
        const workingScope = { ...scope };

        if (!this.calculations || this.calculations.length === 0) {
            logger.warn('No calculation equations found in schema');
            return results;
        }

        let stepOrder = 1;

        for (const equation of this.calculations) {
            if (!equation || !equation.formula || !equation.name) {
                logger.warn('Invalid equation found in schema', {
                    equation: JSON.stringify(equation)
                });
                continue;
            }

            try {
                logger.debug('Evaluating equation', {
                    name: equation.name,
                    formula: equation.formula,
                    availableVars: Object.keys(workingScope)
                });

                let calculatedValue;
                let formulaUsed = equation.formula;
                let outputVariable = equation.name;

                // Handle equations with '=' assignment
                if (equation.formula.includes('=')) {
                    const [lhs, rhs] = equation.formula.split('=').map(s => s.trim());
                    formulaUsed = rhs;
                    outputVariable = lhs;
                    
                    calculatedValue = evaluate(rhs, workingScope);
                    
                    // Store in scope with both variable name and equation name
                    workingScope[lhs] = calculatedValue;
                    workingScope[equation.name] = calculatedValue;
                } else {
                    calculatedValue = evaluate(equation.formula, workingScope);
                    workingScope[equation.name] = calculatedValue;
                }

                // Validate calculation result
                if (calculatedValue === undefined || calculatedValue === null ||
                    (typeof calculatedValue === 'number' && isNaN(calculatedValue))) {
                    throw new Error(`Calculation resulted in invalid value: ${calculatedValue}`);
                }

                // Apply buffer deduction if configured
                let finalValue = calculatedValue;
                const shouldApplyBuffer = this.shouldApplyBuffer(equation);
                
                if (shouldApplyBuffer && this.bufferConfig.enabled) {
                    const bufferDeduction = calculatedValue * this.bufferConfig.percentage;
                    finalValue = calculatedValue - bufferDeduction;
                    
                    logger.info('Applied buffer pool deduction', {
                        equation: equation.name,
                        grossValue: calculatedValue,
                        bufferPercentage: (this.bufferConfig.percentage * 100).toFixed(2) + '%',
                        bufferAmount: bufferDeduction,
                        netValue: finalValue
                    });
                    
                    // Store both values in scope
                    workingScope[`${equation.name}_before_buffer`] = calculatedValue;
                    workingScope[`${equation.name}_buffer_deduction`] = bufferDeduction;
                    workingScope[`${equation.name}_after_buffer`] = finalValue;
                }

                const unit = this.getUnitForEquation(equation);

                const result = {
                    result_id: uuidv4(),
                    timestamp: null, // Set by caller
                    job_id: null, // Set by caller
                    calculation_step: equation.name,
                    step_order: stepOrder++,
                    formula_used: formulaUsed,
                    output_variable: outputVariable,
                    input_values: this.getInputsForFormula(formulaUsed, workingScope),
                    calculated_value: finalValue,
                    original_value: calculatedValue !== finalValue ? calculatedValue : null,
                    buffer_applied: shouldApplyBuffer && this.bufferConfig.enabled,
                    buffer_percentage: shouldApplyBuffer && this.bufferConfig.enabled ? this.bufferConfig.percentage : null,
                    unit: unit,
                };

                results.push(result);

                logger.info('Successfully evaluated equation', {
                    name: equation.name,
                    value: finalValue,
                    unit: unit,
                    bufferApplied: result.buffer_applied
                });

            } catch (error) {
                logger.error('Failed to evaluate equation', {
                    name: equation.name,
                    formula: equation.formula,
                    error: error.message,
                    availableVars: Object.keys(workingScope)
                });
                
                throw error;
            }
        }

        return results;
    }

    shouldApplyBuffer(equation) {
        // Explicit flag has priority (v3.0 YAML)
        if (equation.apply_buffer === true) {
            logger.debug('Buffer will be applied (explicit YAML flag)', {
                equation: equation.name
            });
            return true;
        }

        if (equation.apply_buffer === false) {
            logger.debug('Buffer will NOT be applied (explicit YAML flag)', {
                equation: equation.name
            });
            return false;
        }

        // For backwards compatibility with v2.1 YAML (no apply_buffer flag),
        // use intelligent detection based on equation name and type
        if (equation.apply_buffer === null || equation.apply_buffer === undefined) {
            const shouldApply = this.inferBufferApplication(equation);
            
            if (shouldApply) {
                logger.debug('Buffer inferred to be applied (backwards compatibility)', {
                    equation: equation.name,
                    reason: 'Name pattern indicates this is a net removal calculation'
                });
            }
            
            return shouldApply;
        }

        return false;
    }

    inferBufferApplication(equation) {
        // Only apply buffer to final net removal calculations
        // This provides backwards compatibility with v2.1 YAML
        const name = equation.name.toLowerCase();
        const outputType = (equation.output_type || '').toLowerCase();
        
        // Apply buffer if this looks like a net removal/final result
        const isNetRemoval = (
            (name.includes('net') && (name.includes('removal') || name.includes('capture'))) ||
            outputType === 'removal'
        );

        // Don't apply to intermediate calculations
        const isIntermediate = (
            name.includes('gross') ||
            name.includes('total') ||
            name.includes('lifecycle') ||
            name.includes('efficiency')
        );

        return isNetRemoval && !isIntermediate;
    }

    getUnitForEquation(equation) {
        // First, check if unit is directly specified in the equation
        if (equation.unit) {
            return equation.unit;
        }

        // Second, check if unit is defined in parameters description
        if (equation.parameters) {
            const paramNames = Object.keys(equation.parameters);
            if (paramNames.length > 0) {
                const firstParamDescription = equation.parameters[paramNames[0]];
                const unitMatch = firstParamDescription.match(/\(([^)]+)\)/);
                if (unitMatch) {
                    return unitMatch[1];
                }
            }
        }

        // Third, try to infer from the equation's output_type
        if (equation.output_type) {
            const outputTypeUnits = {
                'mass': 'tCO2',
                'emissions': 'tCO2e',
                'removal': 'tCO2',
                'efficiency': '%',
                'rate': 'tCO2/hr'
            };
            
            if (outputTypeUnits[equation.output_type]) {
                return outputTypeUnits[equation.output_type];
            }
        }

        // Fourth, try to infer from formula content
        const formulaStr = equation.formula.toLowerCase();
        if (formulaStr.includes('*') && formulaStr.includes('100')) {
            return '%'; // Likely a percentage calculation
        }

        logger.debug('Could not determine unit for equation', {
            equation: equation.name
        });

        return null;
    }

    extractVariablesFromFormula(formula) {
        const variables = formula.match(/[a-zA-Z_][a-zA-Z0-9_]*/g) || [];
        
        const mathFunctions = this.schemaParser.parsedSchema.rawSchema.formula_configuration?.math_functions || 
                             ['sin', 'cos', 'tan', 'log', 'sqrt', 'abs', 'min', 'max', 'pow', 'exp', 'floor', 'ceil', 'round'];
        
        return [...new Set(variables)].filter(v =>
            !mathFunctions.includes(v.toLowerCase()) &&
            isNaN(parseFloat(v))
        );
    }

    getInputsForFormula(formula, scope) {
        const inputs = {};
        const variables = this.extractVariablesFromFormula(formula);

        for (const variable of variables) {
            if (scope[variable] !== undefined) {
                inputs[variable] = scope[variable];
            }
        }

        return inputs;
    }
}