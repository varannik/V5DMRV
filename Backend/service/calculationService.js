// import { evaluate } from "mathjs";
// import { v4 as uuidv4 } from "uuid";
// import { loadMethodologySchema } from "./methodologyLoader.js";
// import { fetchMeasurements, saveCalculationTransaction } from "./database.js";
// import logger from "../logger.js";

// export class CalculationEngine {
//     constructor(methodologyCode, subprojectId, startTime, endTime) {
//         this.schema = loadMethodologySchema(methodologyCode);
//         this.subprojectId = subprojectId;
//         this.startTime = startTime;
//         this.endTime = endTime;
//         this.jobId = uuidv4();
//     }

//     async runCalculation() {
//         logger.info("Starting calculation", {
//             jobId: this.jobId,
//             subprojectId: this.subprojectId,
//             methodology: this.schema.methodology.code,
//         });

//         const allMeasurements = await fetchMeasurements(
//             this.subprojectId,
//             this.startTime,
//             this.endTime
//         );

//         if (allMeasurements.length === 0) {
//             logger.warn("No measurements found", { jobId: this.jobId });
//             return {
//                 jobId: this.jobId,
//                 message:
//                     "Calculation job created, but no measurements were found in the specified range.",
//             };
//         }

//         const groupedMeasurements =
//             this.groupMeasurementsByTimestamp(allMeasurements);

//         const allResults = [];
//         for (const [timestamp, measurements] of Object.entries(
//             groupedMeasurements
//         )) {
//             logger.info("Processing timestamp", { jobId: this.jobId, timestamp });
//             const scope = this.createScope(measurements);

//             // Log the scope for debugging
//             logger.debug("Created scope for timestamp", {
//                 jobId: this.jobId,
//                 timestamp,
//                 scope: JSON.stringify(scope, null, 2)
//             });

//             let timestampResults = [];
//             try {
//                 timestampResults = this.evaluateAllFormulas(scope);
//             } catch (e) {
//                 logger.error("Failed to evaluate formulas", {
//                     jobId: this.jobId,
//                     timestamp,
//                     error: e.message,
//                     stack: e.stack
//                 });
//                 continue;
//             }

//             allResults.push(...timestampResults);
//         }

//         if (allResults.length === 0) {
//             logger.warn("No calculation results generated", { jobId: this.jobId });
//             return {
//                 jobId: this.jobId,
//                 message: "Calculation completed but no results were generated.",
//             };
//         }

//         const dataSource = {
//             source_id: uuidv4(),
//             job_id: this.jobId,
//             source_type: "TABLE",
//             source_reference: "measurements",
//             filters_applied: {
//                 subprojectId: this.subprojectId,
//                 startTime: this.startTime,
//                 endTime: this.endTime,
//             },
//             record_count: allMeasurements.length,
//         };

//         const job = {
//             job_id: this.jobId,
//             subproject_id: this.subprojectId,
//             methodology_code: this.schema.methodology.code,
//             time_range_start: this.startTime,
//             time_range_end: this.endTime,
//             status: "running",
//             input_parameters: {},
//         };

//         await saveCalculationTransaction(job, dataSource, allResults);

//         logger.info("Calculation completed successfully", { jobId: this.jobId });
//         return {
//             jobId: this.jobId,
//             message: "Calculation completed and results saved successfully.",
//         };
//     }

//     groupMeasurementsByTimestamp(measurements) {
//         return measurements.reduce((acc, m) => {
//             const timestamp = m.timestamp.toISOString();
//             if (!acc[timestamp]) {
//                 acc[timestamp] = [];
//             }
//             acc[timestamp].push(m);
//             return acc;
//         }, {});
//     }

//     createScope(measurements) {
//         const scope = {};

//         for (const m of measurements) {

//             let value = m.value;
//             if (typeof value === 'string' && !isNaN(parseFloat(value))) {
//                 value = parseFloat(value);
//             }
//             scope[m.parameter] = value;
//         }


//         if (!scope.air_density) {
//             scope.air_density = 1.225;
//         }


//         if (scope.storage_efficiency !== undefined && scope.storage_efficiency !== null) {

//             if (scope.storage_efficiency > 1) {
//                 scope.storage_efficiency = scope.storage_efficiency / 100;
//             }
//         } else {
//             logger.warn("storage_efficiency missing; setting to default 98%", { jobId: this.jobId });
//             scope.storage_efficiency = 0.98;
//         }


//         if (scope.lifecycle_emissions === undefined || scope.lifecycle_emissions === null) {
//             logger.warn("lifecycle_emissions missing; setting to 0", { jobId: this.jobId });
//             scope.lifecycle_emissions = 0;
//         }


//         if ((scope.co2_capture_rate === undefined || scope.co2_capture_rate === null) &&
//             this.hasRequiredCaptureRateInputs(scope)) {

//             logger.info("Calculating missing co2_capture_rate from available inputs", {
//                 jobId: this.jobId
//             });

//             scope.co2_capture_rate = this.calculateCaptureRate(scope);
//         }

//         this.validateScope(scope);

//         return scope;
//     }

//     hasRequiredCaptureRateInputs(scope) {
//         return scope.air_flow_rate !== undefined &&
//             scope.inlet_co2_concentration !== undefined &&
//             scope.outlet_co2_concentration !== undefined &&
//             scope.air_density !== undefined;
//     }

//     calculateCaptureRate(scope) {

//         const captureRate = scope.air_flow_rate *
//             (scope.inlet_co2_concentration - scope.outlet_co2_concentration) *
//             scope.air_density *
//             44 / 1000000;

//         logger.debug("Calculated capture rate", {
//             jobId: this.jobId,
//             air_flow_rate: scope.air_flow_rate,
//             inlet_co2: scope.inlet_co2_concentration,
//             outlet_co2: scope.outlet_co2_concentration,
//             air_density: scope.air_density,
//             calculated_rate: captureRate
//         });

//         return captureRate;
//     }

//     validateScope(scope) {
//         const requiredForNetRemoval = ['co2_capture_rate', 'storage_efficiency', 'lifecycle_emissions'];
//         const missing = requiredForNetRemoval.filter(param =>
//             scope[param] === undefined || scope[param] === null
//         );

//         if (missing.length > 0) {
//             logger.warn("Missing required parameters for calculations", {
//                 jobId: this.jobId,
//                 missing: missing,
//                 availableParams: Object.keys(scope)
//             });
//         }
//     }

//     evaluateAllFormulas(scope) {
//         const results = [];
//         const workingScope = { ...scope };
//         const equations = this.schema.calculation_equations || [];

//         if (!equations || equations.length === 0) {
//             logger.warn("No calculation equations found in methodology", { jobId: this.jobId });
//             return results;
//         }

//         let stepOrder = 1;

//         for (const eq of equations) {
//             if (!eq || !eq.formula || !eq.name) {
//                 logger.warn("Invalid equation found", {
//                     jobId: this.jobId,
//                     equation: JSON.stringify(eq)
//                 });
//                 continue;
//             }

//             try {
//                 logger.debug("Evaluating equation", {
//                     jobId: this.jobId,
//                     name: eq.name,
//                     formula: eq.formula,
//                     availableVars: Object.keys(workingScope)
//                 });

//                 let calculatedValue;
//                 let formulaUsed = eq.formula;

//                 if (eq.formula.includes('=')) {

//                     const [lhs, rhs] = eq.formula.split('=').map(s => s.trim());
//                     calculatedValue = evaluate(rhs, workingScope);
//                     formulaUsed = rhs;

//                     workingScope[lhs] = calculatedValue;
//                     workingScope[eq.name] = calculatedValue;
//                 } else {

//                     calculatedValue = evaluate(eq.formula, workingScope);
//                     workingScope[eq.name] = calculatedValue;
//                 }


//                 if (calculatedValue === undefined || calculatedValue === null ||
//                     (typeof calculatedValue === 'number' && isNaN(calculatedValue))) {
//                     throw new Error(`Calculation resulted in invalid value: ${calculatedValue}`);
//                 }

//                 const result = {
//                     result_id: uuidv4(),
//                     job_id: this.jobId,
//                     calculation_step: eq.name,
//                     step_order: stepOrder++,
//                     formula_used: formulaUsed,
//                     input_values: this.getInputsForFormula(formulaUsed, workingScope),
//                     calculated_value: calculatedValue,
//                     unit: this.getUnitForEquation(eq) || null,
//                 };

//                 results.push(result);

//                 logger.info("Successfully evaluated equation", {
//                     jobId: this.jobId,
//                     name: eq.name,
//                     value: calculatedValue,
//                     unit: result.unit
//                 });

//             } catch (error) {
//                 logger.error("Failed to evaluate equation", {
//                     jobId: this.jobId,
//                     name: eq.name,
//                     formula: eq.formula,
//                     error: error.message,
//                     availableVars: Object.keys(workingScope),
//                     scopeValues: workingScope
//                 });

//                 continue;
//             }
//         }

//         return results;
//     }

//     getUnitForEquation(equation) {
//         if (equation.parameters) {
//             const paramNames = Object.keys(equation.parameters);
//             if (paramNames.length > 0) {
//                 const firstParam = paramNames[0];

//                 return this.findParameterUnit(firstParam);
//             }
//         }


//         if (equation.name.toLowerCase().includes('capture_rate')) {
//             return 'tCO2/hr';
//         } else if (equation.name.toLowerCase().includes('removal')) {
//             return 'tCO2';
//         }

//         return null;
//     }

//     findParameterUnit(parameterName) {

//         const allParams = [
//             ...(this.schema.required_data?.capture_data || []),
//             ...(this.schema.required_data?.energy_consumption || []),
//             ...(this.schema.required_data?.compression_data || []),
//             ...(this.schema.required_data?.transport_data || []),
//             ...(this.schema.required_data?.storage_data || []),
//             ...(this.schema.required_data?.monitoring_data || [])
//         ];

//         const param = allParams.find(p => p.parameter === parameterName);
//         return param ? param.unit : null;
//     }

//     getInputsForFormula(formula, scope) {
//         const inputs = {};

//         const variables = formula.match(/[a-zA-Z_][a-zA-Z0-9_]*/g) || [];

//         const mathFunctions = ['sin', 'cos', 'tan', 'log', 'sqrt', 'abs', 'min', 'max', 'pow'];
//         const validVariables = variables.filter(v =>
//             !mathFunctions.includes(v.toLowerCase()) &&
//             isNaN(parseFloat(v))
//         );

//         for (const variable of validVariables) {
//             if (scope[variable] !== undefined) {
//                 inputs[variable] = scope[variable];
//             }
//         }

//         return inputs;
//     }
// }

import { evaluate } from "mathjs";
import { v4 as uuidv4 } from "uuid";
import { loadMethodologySchema } from "./methodologyLoader.js";
import { fetchMeasurements, saveCalculationTransaction } from "./database.js";
import logger from "../logger.js";

export class CalculationEngine {
    constructor(methodologyCode, subprojectId, startTime, endTime) {
        this.schema = loadMethodologySchema(methodologyCode);
        this.subprojectId = subprojectId;
        this.startTime = startTime;
        this.endTime = endTime;
        this.jobId = uuidv4();
    }

    async runCalculation() {
        logger.info("Starting calculation", {
            jobId: this.jobId,
            subprojectId: this.subprojectId,
            methodology: this.schema.methodology.code,
        });

        const allMeasurements = await fetchMeasurements(
            this.subprojectId,
            this.startTime,
            this.endTime
        );

        if (allMeasurements.length === 0) {
            logger.warn("No measurements found", { jobId: this.jobId });
            return {
                jobId: this.jobId,
                message: "Calculation job created, but no measurements were found in the specified range.",
            };
        }

        const groupedMeasurements = this.groupMeasurementsByTimestamp(allMeasurements);

        const allResults = [];
        for (const [timestamp, measurements] of Object.entries(groupedMeasurements)) {
            logger.info("Processing timestamp", { jobId: this.jobId, timestamp });
            const scope = this.createScope(measurements, timestamp);

            logger.debug("Created scope for timestamp", {
                jobId: this.jobId,
                timestamp,
                scope: JSON.stringify(scope, null, 2)
            });

            let timestampResults = [];
            try {
                timestampResults = this.evaluateAllFormulas(scope, timestamp);
            } catch (e) {
                logger.error("Failed to evaluate formulas", {
                    jobId: this.jobId,
                    timestamp,
                    error: e.message,
                    stack: e.stack
                });
                continue;
            }

            allResults.push(...timestampResults);
        }

        if (allResults.length === 0) {
            logger.warn("No calculation results generated", { jobId: this.jobId });
            return {
                jobId: this.jobId,
                message: "Calculation completed but no results were generated.",
            };
        }

        const dataSource = {
            source_id: uuidv4(),
            job_id: this.jobId,
            source_type: "TABLE",
            source_reference: "measurements",
            filters_applied: {
                subprojectId: this.subprojectId,
                startTime: this.startTime,
                endTime: this.endTime,
            },
            record_count: allMeasurements.length,
        };

        const job = {
            job_id: this.jobId,
            subproject_id: this.subprojectId,
            methodology_code: this.schema.methodology.code,
            time_range_start: this.startTime,
            time_range_end: this.endTime,
            status: "completed",
            input_parameters: {},
        };

        await saveCalculationTransaction(job, dataSource, allResults);

        logger.info("Calculation completed successfully", { jobId: this.jobId });
        return {
            jobId: this.jobId,
            message: "Calculation completed and results saved successfully.",
            results: allResults
        };
    }

    groupMeasurementsByTimestamp(measurements) {
        return measurements.reduce((acc, m) => {
            const timestamp = m.timestamp.toISOString();
            if (!acc[timestamp]) {
                acc[timestamp] = [];
            }
            acc[timestamp].push(m);
            return acc;
        }, {});
    }

    createScope(measurements, timestamp) {
        const scope = {};

        // Parse all measurements into scope
        for (const m of measurements) {
            let value = m.value;
            
            // Convert string numbers to numeric
            if (typeof value === 'string' && !isNaN(parseFloat(value))) {
                value = parseFloat(value);
            }
            
            // Convert boolean strings
            if (value === 'true' || value === 'TRUE') value = true;
            if (value === 'false' || value === 'FALSE') value = false;
            
            scope[m.parameter] = value;
        }

        // Set default constants from YAML if not provided
        if (scope.conversion_factor === undefined) {
            scope.conversion_factor = 0.001; // kg to tonnes (from YAML)
            logger.debug("Setting default conversion_factor", { jobId: this.jobId });
        }

        // Set buffer pool percentage from YAML
        if (scope.buffer_pool_percentage === undefined) {
            scope.buffer_pool_percentage = 0.10; // 10% buffer for PURO (from YAML)
            logger.debug("Setting default buffer_pool_percentage", { jobId: this.jobId });
        }

        // Set default emission values to 0 if not provided
        const emissionParams = [
            'E_released', 'E_capture', 'E_transport', 
            'E_injection', 'E_ECO', 'E_MA', 'E_reversal'
        ];
        
        for (const param of emissionParams) {
            if (scope[param] === undefined) {
                scope[param] = 0;
                logger.debug(`Setting default ${param} to 0`, { jobId: this.jobId });
            }
        }

        // Calculate Gross_CO2_removed according to YAML formula
        // YAML: m_fluid * F_CO2_mass_frac * conversion_factor
        // Note: m_fluid is in kg/hr, so this represents the hourly gross removal
        if (scope.Gross_CO2_removed === undefined &&
            scope.m_fluid !== undefined &&
            scope.F_CO2_mass_frac !== undefined) {
            
            scope.Gross_CO2_removed = 
                scope.m_fluid * scope.F_CO2_mass_frac * scope.conversion_factor;
            
            logger.debug("Calculated Gross_CO2_removed per YAML formula", {
                jobId: this.jobId,
                m_fluid: scope.m_fluid,
                F_CO2_mass_frac: scope.F_CO2_mass_frac,
                conversion_factor: scope.conversion_factor,
                result: scope.Gross_CO2_removed
            });
        }

        // Validate critical parameters per YAML requirements
        this.validateScope(scope);

        return scope;
    }

    validateScope(scope) {
        // Required parameters for gross removal calculation (from YAML)
        const requiredForGrossRemoval = ['m_fluid', 'F_CO2_mass_frac'];
        
        const missingGross = requiredForGrossRemoval.filter(param =>
            scope[param] === undefined || scope[param] === null
        );

        if (missingGross.length > 0) {
            logger.error("Missing critical parameters for gross removal calculation", {
                jobId: this.jobId,
                missing: missingGross,
                availableParams: Object.keys(scope)
            });
            throw new Error(`Missing required parameters: ${missingGross.join(', ')}`);
        }

        // Validate ranges per YAML standards
        if (scope.m_fluid !== undefined) {
            if (scope.m_fluid < 100 || scope.m_fluid > 500000) {
                logger.error("m_fluid out of valid range per YAML", {
                    jobId: this.jobId,
                    value: scope.m_fluid,
                    validRange: "100-500000 kg/hr",
                    status: "INVALID"
                });
                throw new Error(`m_fluid value ${scope.m_fluid} is outside valid range [100, 500000] kg/hr`);
            }
            
            // Check optimal range
            if (scope.m_fluid < 1000 || scope.m_fluid > 100000) {
                logger.warn("m_fluid outside optimal range", {
                    jobId: this.jobId,
                    value: scope.m_fluid,
                    optimalRange: "1000-100000 kg/hr"
                });
            }
        }

        if (scope.F_CO2_mass_frac !== undefined) {
            if (scope.F_CO2_mass_frac < 0.0001 || scope.F_CO2_mass_frac > 1.0) {
                logger.error("F_CO2_mass_frac out of valid range per YAML", {
                    jobId: this.jobId,
                    value: scope.F_CO2_mass_frac,
                    validRange: "0.0001-1.0",
                    status: "INVALID"
                });
                throw new Error(`F_CO2_mass_frac value ${scope.F_CO2_mass_frac} is outside valid range [0.0001, 1.0]`);
            }
        }

        // Validate emission parameters are non-negative
        const emissionParams = [
            'E_released', 'E_capture', 'E_transport', 
            'E_injection', 'E_ECO', 'E_MA', 'E_reversal'
        ];
        
        for (const param of emissionParams) {
            if (scope[param] !== undefined && scope[param] < 0) {
                logger.error(`${param} cannot be negative`, {
                    jobId: this.jobId,
                    value: scope[param],
                    status: "INVALID"
                });
                throw new Error(`${param} must be non-negative, got ${scope[param]}`);
            }
        }

        // Validate reversal rate per YAML (max 0.5% of stored CO2)
        if (scope.E_reversal !== undefined && scope.Gross_CO2_removed !== undefined) {
            const maxReversal = scope.Gross_CO2_removed * 0.005; // 0.5%
            if (scope.E_reversal > maxReversal) {
                logger.error("E_reversal exceeds maximum allowed per YAML", {
                    jobId: this.jobId,
                    value: scope.E_reversal,
                    maximum: maxReversal,
                    maxPercentage: "0.5%",
                    status: "INVALID"
                });
                throw new Error(`E_reversal ${scope.E_reversal} exceeds 0.5% of stored CO2`);
            }
        }
    }

    evaluateAllFormulas(scope, timestamp) {
        const results = [];
        const workingScope = { ...scope };
        const equations = this.schema.calculation_equations || [];

        if (!equations || equations.length === 0) {
            logger.warn("No calculation equations found in methodology", { jobId: this.jobId });
            return results;
        }

        let stepOrder = 1;

        for (const eq of equations) {
            if (!eq || !eq.formula || !eq.name) {
                logger.warn("Invalid equation found", {
                    jobId: this.jobId,
                    equation: JSON.stringify(eq)
                });
                continue;
            }

            try {
                logger.debug("Evaluating equation", {
                    jobId: this.jobId,
                    name: eq.name,
                    formula: eq.formula,
                    availableVars: Object.keys(workingScope)
                });

                let calculatedValue;
                let formulaUsed = eq.formula;
                let outputVariable = eq.name;

                // Handle equations with '=' assignment
                if (eq.formula.includes('=')) {
                    const [lhs, rhs] = eq.formula.split('=').map(s => s.trim());
                    formulaUsed = rhs;
                    outputVariable = lhs;
                    
                    calculatedValue = evaluate(rhs, workingScope);
                    
                    // Store in scope with both variable name and equation name
                    workingScope[lhs] = calculatedValue;
                    workingScope[eq.name] = calculatedValue;
                } else {
                    calculatedValue = evaluate(eq.formula, workingScope);
                    workingScope[eq.name] = calculatedValue;
                }

                // Validate calculation result
                if (calculatedValue === undefined || calculatedValue === null ||
                    (typeof calculatedValue === 'number' && isNaN(calculatedValue))) {
                    throw new Error(`Calculation resulted in invalid value: ${calculatedValue}`);
                }

                // Perform YAML validation checks
                this.validateCalculationResult(eq.name, calculatedValue, eq.validation, workingScope);

                // Apply buffer pool deduction for net_co2_removal per YAML
                let finalValue = calculatedValue;
                if (eq.name === 'net_co2_removal' && calculatedValue > 0) {
                    const bufferDeduction = calculatedValue * workingScope.buffer_pool_percentage;
                    finalValue = calculatedValue - bufferDeduction;
                    
                    logger.info("Applied buffer pool deduction per YAML", {
                        jobId: this.jobId,
                        grossCredits: calculatedValue,
                        bufferPercentage: workingScope.buffer_pool_percentage * 100,
                        bufferAmount: bufferDeduction,
                        netCredits: finalValue
                    });
                    
                    // Store both values in scope
                    workingScope['net_co2_removal_before_buffer'] = calculatedValue;
                    workingScope['buffer_deduction'] = bufferDeduction;
                    workingScope['net_co2_removal_after_buffer'] = finalValue;
                }

                const result = {
                    result_id: uuidv4(),
                    job_id: this.jobId,
                    timestamp: timestamp,
                    calculation_step: eq.name,
                    step_order: stepOrder++,
                    formula_used: formulaUsed,
                    output_variable: outputVariable,
                    input_values: this.getInputsForFormula(formulaUsed, workingScope),
                    calculated_value: finalValue,
                    original_value: calculatedValue !== finalValue ? calculatedValue : null,
                    unit: this.getUnitForEquation(eq) || null,
                };

                results.push(result);

                logger.info("Successfully evaluated equation", {
                    jobId: this.jobId,
                    name: eq.name,
                    value: finalValue,
                    unit: result.unit
                });

            } catch (error) {
                logger.error("Failed to evaluate equation", {
                    jobId: this.jobId,
                    name: eq.name,
                    formula: eq.formula,
                    error: error.message,
                    availableVars: Object.keys(workingScope),
                    scopeValues: JSON.stringify(workingScope, null, 2)
                });
                
                // Re-throw error for critical validation failures
                if (error.message.includes("INVALID") || error.message.includes("NOT_ELIGIBLE")) {
                    throw error;
                }
                
                // Continue with other equations for non-critical errors
                continue;
            }
        }

        return results;
    }

    validateCalculationResult(calculationName, value, validation, workingScope) {
        if (!validation) return;

        // Check minimum net removal (YAML line 618)
        if (validation.minimum_net_removal !== undefined && 
            value < validation.minimum_net_removal) {
            logger.error("Calculation result below minimum threshold per YAML", {
                jobId: this.jobId,
                calculation: calculationName,
                value: value,
                minimum: validation.minimum_net_removal,
                status: "NOT_ELIGIBLE"
            });
            throw new Error(`${calculationName} value ${value} is below minimum threshold ${validation.minimum_net_removal}`);
        }

        // Check net removal efficiency (YAML line 619)
        if (validation.minimum_net_removal_efficiency !== undefined &&
            calculationName === 'net_removal_efficiency') {
            const minEfficiencyPercent = validation.minimum_net_removal_efficiency * 100;
            if (value < minEfficiencyPercent) {
                logger.error("Net removal efficiency below PURO eligibility threshold per YAML", {
                    jobId: this.jobId,
                    value: value,
                    minimum: minEfficiencyPercent,
                    status: "NOT_ELIGIBLE"
                });
                throw new Error(`Net removal efficiency ${value}% is below minimum ${minEfficiencyPercent}% - NOT ELIGIBLE for credits`);
            }
        }

        // Check lifecycle emissions percentage (YAML line 624)
        if (validation.max_percentage_of_gross_removal !== undefined &&
            calculationName === 'total_lifecycle_emissions') {
            
            if (workingScope.Gross_CO2_removed !== undefined && workingScope.Gross_CO2_removed > 0) {
                const emissionsPercentage = (value / workingScope.Gross_CO2_removed) * 100;
                const maxAllowed = validation.max_percentage_of_gross_removal * 100;
                
                if (emissionsPercentage > maxAllowed) {
                    logger.error("Lifecycle emissions exceed maximum allowed per YAML", {
                        jobId: this.jobId,
                        totalEmissions: value,
                        grossRemoval: workingScope.Gross_CO2_removed,
                        percentage: emissionsPercentage,
                        maxAllowed: maxAllowed,
                        status: "NOT_ELIGIBLE"
                    });
                    throw new Error(`Lifecycle emissions ${emissionsPercentage.toFixed(2)}% exceed maximum ${maxAllowed}% of gross removal - NOT ELIGIBLE`);
                }
                
                logger.info("Lifecycle emissions check passed per YAML", {
                    jobId: this.jobId,
                    percentage: emissionsPercentage.toFixed(2),
                    maxAllowed: maxAllowed,
                    status: "PASS"
                });
            }
        }

        // Check net removal efficiency range (YAML lines 630-632)
        if (calculationName === 'net_removal_efficiency') {
            if (validation.min_value !== undefined && value < validation.min_value) {
                logger.error("Net removal efficiency below minimum per YAML", {
                    jobId: this.jobId,
                    value: value,
                    minimum: validation.min_value,
                    status: "NOT_ELIGIBLE"
                });
                throw new Error(`Net removal efficiency ${value}% is below minimum ${validation.min_value}%`);
            }
            
            if (validation.max_value !== undefined && value > validation.max_value) {
                logger.warn("Net removal efficiency exceeds expected maximum per YAML", {
                    jobId: this.jobId,
                    value: value,
                    maximum: validation.max_value,
                    status: "VERIFY"
                });
            }
        }
    }

    getUnitForEquation(equation) {
        // Check if unit is defined in parameters
        if (equation.parameters) {
            const paramNames = Object.keys(equation.parameters);
            if (paramNames.length > 0) {
                const firstParamDescription = equation.parameters[paramNames[0]];
                // Extract unit from description (e.g., "Net CO2 removal (tCO2)")
                const unitMatch = firstParamDescription.match(/\(([^)]+)\)/);
                if (unitMatch) {
                    return unitMatch[1];
                }
            }
        }

        // Infer unit from equation name based on YAML
        const nameUnitMap = {
            'net_co2_removal': 'tCO2',
            'gross_co2_removed': 'tCO2',
            'total_lifecycle_emissions': 'tCO2e',
            'net_removal_efficiency': '%',
            'capture_rate': 'tCO2/hr',
        };

        for (const [key, unit] of Object.entries(nameUnitMap)) {
            if (equation.name.toLowerCase().includes(key)) {
                return unit;
            }
        }

        return null;
    }

    getInputsForFormula(formula, scope) {
        const inputs = {};

        // Extract variable names from formula
        const variables = formula.match(/[a-zA-Z_][a-zA-Z0-9_]*/g) || [];

        // Filter out math functions
        const mathFunctions = ['sin', 'cos', 'tan', 'log', 'sqrt', 'abs', 'min', 'max', 'pow', 'exp'];
        const validVariables = variables.filter(v =>
            !mathFunctions.includes(v.toLowerCase()) &&
            isNaN(parseFloat(v))
        );

        // Get unique variables
        const uniqueVars = [...new Set(validVariables)];

        for (const variable of uniqueVars) {
            if (scope[variable] !== undefined) {
                inputs[variable] = scope[variable];
            }
        }

        return inputs;
    }
}