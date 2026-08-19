// import { v4 as uuidv4 } from "uuid";
// import logger from "../logger.js";
// import * as math from "mathjs";
// import { loadMethodologySchema } from "./methodologyLoader.js";

// export class MethodologyJSONValidator {
//   constructor(tenantId, db, methodologiesPath = "schemas") {
//     this.tenantId = tenantId;
//     this.db = db;
//     this.methodologiesPath = methodologiesPath;
//   }

//   async validateMethodologyMeasurementsJSON(measurements, methodologyCode) {
//     if (!methodologyCode && measurements.length > 0) {
//       methodologyCode = measurements[0].methodology_code;
//     }
//     if (!methodologyCode) {
//       throw new Error("methodology_code is required");
//     }

//     const schema = loadMethodologySchema(methodologyCode);
//     if (!schema) {
//       throw new Error(`Missing schema for methodology_code ${methodologyCode}`);
//     }

//     const paramDefs = this._buildParameterDefinitionMap(schema);

//     const result = {
//       isValid: true,
//       errors: [],
//       warnings: [],
//       validRows: [],
//       invalidRows: [],
//       summary: {
//         totalRows: measurements.length,
//         validRows: 0,
//         invalidRows: 0,
//         errorCount: 0,
//         warningCount: 0,
//       },
//       schemaValidations: {
//         assetRequirements: [],
//         qualityAssurance: [],
//         eligibilityCriteria: [],
//         performanceBenchmarks: [],
//         calculationEquations: [],
//       },
//     };

//     // Validate each measurement
//     for (const measurement of measurements) {
//       const rowErrors = [];
//       const rowWarnings = [];

//       await this.validateSingleMeasurement(
//         measurement,
//         paramDefs,
//         schema,
//         rowErrors,
//         rowWarnings
//       );

//       if (rowErrors.length > 0) {
//         result.invalidRows.push({
//           data: measurement,
//           errors: rowErrors,
//         });
//         result.errors.push(...rowErrors);
//         result.summary.invalidRows += 1;
//       } else {
//         if (!measurement.measurement_id) {
//           measurement.measurement_id = uuidv4();
//         }
//         result.validRows.push(measurement);
//         result.summary.validRows += 1;
//       }

//       if (rowWarnings.length > 0) {
//         result.warnings.push(...rowWarnings);
//         result.summary.warningCount += rowWarnings.length;
//       }
//     }

//     // Perform aggregate validations dynamically
//     if (result.validRows.length > 0) {
//       await this._validateDynamicSection(
//         result.validRows,
//         schema,
//         "asset_requirements",
//         result.schemaValidations.assetRequirements,
//         result.errors,
//         result.warnings
//       );

//       await this._validateDynamicSection(
//         result.validRows,
//         schema,
//         "quality_assurance",
//         result.schemaValidations.qualityAssurance,
//         result.errors,
//         result.warnings
//       );

//       await this._validateDynamicSection(
//         result.validRows,
//         schema,
//         "eligibility_criteria",
//         result.schemaValidations.eligibilityCriteria,
//         result.errors,
//         result.warnings
//       );

//       await this._validateDynamicSection(
//         result.validRows,
//         schema,
//         "performance_benchmarks",
//         result.schemaValidations.performanceBenchmarks,
//         result.errors,
//         result.warnings
//       );

//       await this._validateCalculationEquationsDynamic(
//         result.validRows,
//         schema,
//         result.schemaValidations.calculationEquations,
//         result.errors,
//         result.warnings
//       );
//     }

//     // ✅ ENHANCED FIX: Build comprehensive scope from all available data
// if (result.validRows.length > 0) {
//   const totals = this._calculateTotals(result.validRows);
//   const scope = { ...totals };
  
//   // Add constants from schema
//   if (schema.constants) {
//     Object.entries(schema.constants).forEach(([name, def]) => {
//       scope[name] = def.value;
//       logger.debug(`Added constant: ${name} = ${def.value}`);
//     });
//   }
  
//   // Add calculated equation results
//   if (result.schemaValidations.calculationEquations) {
//     result.schemaValidations.calculationEquations.forEach(eq => {
//       if (eq.calculated_value !== undefined) {
//         scope[eq.equation_name] = eq.calculated_value;
//         logger.debug(`Added equation result: ${eq.equation_name} = ${eq.calculated_value}`);
//       }
//     });
//   }
  
//   // ✅ CRITICAL: Also add all parameters from valid rows for direct access
//   result.validRows.forEach(row => {
//     if (row.parameter && row.value !== undefined && row.value !== null) {
//       const paramName = row.parameter;
//       let paramValue = row.value;
      
//       // Parse numeric values if they're strings
//       if (typeof paramValue === 'string' && !isNaN(Number(paramValue))) {
//         paramValue = Number(paramValue);
//       }
      
//       // If parameter already exists in scope (from totals), keep it
//       // Otherwise, add the individual value
//       if (scope[paramName] === undefined) {
//         scope[paramName] = paramValue;
//         logger.debug(`Added parameter from row: ${paramName} = ${paramValue}`);
//       }
//     }
//   });
  
//   result.scope = scope;
  
//   logger.info(`✅ Scope built with ${Object.keys(scope).length} parameters`);
//   logger.info(`📋 Available parameters: ${Object.keys(scope).join(', ')}`);
//   logger.info(`📊 Scope contents: ${JSON.stringify(scope, null, 2)}`);
// }

// result.summary.errorCount = result.errors.length;
// result.summary.isValid = result.errors.length === 0;

// return result;
//   }

//   _buildParameterDefinitionMap(schema) {
//     const paramDefs = new Map();

//     if (schema.required_data) {
//       for (const [sectionName, paramsArray] of Object.entries(
//         schema.required_data
//       )) {
//         if (Array.isArray(paramsArray)) {
//           for (const p of paramsArray) {
//             if (p.parameter) {
//               paramDefs.set(p.parameter, {
//                 ...p,
//                 _section: sectionName,
//               });
//             }
//           }
//         }
//       }
//     }

//     if (schema.calculation_equations) {
//       paramDefs._calculationEquations = schema.calculation_equations;
//     }

//     return paramDefs;
//   }

//   async validateSingleMeasurement(
//     measurement,
//     paramDefs,
//     schema,
//     errors,
//     warnings
//   ) {
//     const baseInfo = {
//       parameter: measurement.parameter,
//       timestamp: measurement.timestamp,
//       subproject_id: measurement.subproject_id,
//     };

//     // Basic required field checks
//     if (
//       !measurement.subproject_id ||
//       measurement.subproject_id.toString().trim() === ""
//     ) {
//       errors.push({
//         ...baseInfo,
//         column: "subproject_id",
//         value: measurement.subproject_id,
//         message: "subproject_id is required",
//         severity: "error",
//       });
//     }

//     if (!measurement.timestamp) {
//       errors.push({
//         ...baseInfo,
//         column: "timestamp",
//         value: measurement.timestamp,
//         message: "timestamp is required",
//         severity: "error",
//       });
//     } else if (!this.isValidDate(measurement.timestamp)) {
//       errors.push({
//         ...baseInfo,
//         column: "timestamp",
//         value: measurement.timestamp,
//         message: "timestamp must be a valid date (ISO 8601)",
//         severity: "error",
//       });
//     }

//     if (!measurement.parameter) {
//       errors.push({
//         ...baseInfo,
//         column: "parameter",
//         value: measurement.parameter,
//         message: "parameter is required",
//         severity: "error",
//       });
//       return;
//     }

//     const paramDef = paramDefs.get(measurement.parameter);
//     if (!paramDef) {
//       errors.push({
//         ...baseInfo,
//         column: "parameter",
//         value: measurement.parameter,
//         message: `Parameter '${measurement.parameter}' not defined in schema`,
//         severity: "error",
//       });
//       return;
//     }

//     // Unit validation
//     if (measurement.unit != null && paramDef.unit != null) {
//       if (measurement.unit !== paramDef.unit) {
//         errors.push({
//           ...baseInfo,
//           column: "unit",
//           value: measurement.unit,
//           message: `Expected unit '${paramDef.unit}' for parameter '${measurement.parameter}', got '${measurement.unit}'`,
//           severity: "error",
//         });
//       }
//     }

//     // Value existence check
//     if (
//       measurement.value === undefined ||
//       measurement.value === null ||
//       measurement.value === ""
//     ) {
//       errors.push({
//         ...baseInfo,
//         column: "value",
//         value: measurement.value,
//         message: "value is required",
//         severity: "error",
//       });
//       return;
//     }

//     // Data type validation - FULLY DYNAMIC
//     const typeValidation = this.validateDataTypeDynamic(
//       measurement.value,
//       paramDef.data_type
//     );
//     if (!typeValidation.isValid) {
//       errors.push({
//         ...baseInfo,
//         column: "value",
//         value: measurement.value,
//         message: `Invalid data type for 'value': expected '${paramDef.data_type}'. ${typeValidation.message}`,
//         severity: "error",
//       });
//       return;
//     }

//     // FULLY DYNAMIC constraint validation
//     this._validateParameterConstraintsDynamic(
//       measurement,
//       paramDef,
//       errors,
//       warnings
//     );

//     // Validate all additional properties dynamically
//     this._validateAdditionalPropertiesDynamic(
//       measurement,
//       paramDef,
//       errors,
//       warnings
//     );
//   }

//   _validateParameterConstraintsDynamic(
//     measurement,
//     paramDef,
//     errors,
//     warnings
//   ) {
//     const baseInfo = {
//       parameter: measurement.parameter,
//       timestamp: measurement.timestamp,
//       subproject_id: measurement.subproject_id,
//     };

//     const validation = paramDef.validation;
//     if (!validation) return;

//     const rawVal = measurement.value;
//     const numVal = parseFloat(rawVal);
//     const strVal = String(rawVal);

//     // DYNAMIC: Iterate through ALL validation properties
//     for (const [validationKey, validationValue] of Object.entries(validation)) {
//       try {
//         // Handle numeric comparisons
//         if (validationKey.includes("min") && validationKey.includes("value")) {
//           if (!isNaN(numVal) && numVal < validationValue) {
//             errors.push({
//               ...baseInfo,
//               column: "value",
//               value: rawVal,
//               message: `Value ${numVal} is less than ${validationKey.replace(
//                 /_/g,
//                 " "
//               )} ${validationValue}`,
//               severity: "error",
//             });
//           }
//         } else if (
//           validationKey.includes("max") &&
//           validationKey.includes("value")
//         ) {
//           if (!isNaN(numVal) && numVal > validationValue) {
//             errors.push({
//               ...baseInfo,
//               column: "value",
//               value: rawVal,
//               message: `Value ${numVal} exceeds ${validationKey.replace(
//                 /_/g,
//                 " "
//               )} ${validationValue}`,
//               severity: "error",
//             });
//           }
//         }
//         // Handle range validations (arrays)
//         else if (
//           validationKey.includes("range") &&
//           Array.isArray(validationValue)
//         ) {
//           const [min, max] = validationValue;
//           if (!isNaN(numVal) && (numVal < min || numVal > max)) {
//             const severity =
//               validationKey.includes("optimal") ||
//               validationKey.includes("typical")
//                 ? "warning"
//                 : "error";

//             const targetArray = severity === "error" ? errors : warnings;
//             targetArray.push({
//               ...baseInfo,
//               column: "value",
//               value: rawVal,
//               message: `Value ${numVal} is outside ${validationKey.replace(
//                 /_/g,
//                 " "
//               )} [${min}, ${max}]`,
//               severity,
//             });
//           }
//         }
//         // Handle threshold validations
//         else if (validationKey.includes("threshold")) {
//           if (!isNaN(numVal) && numVal > validationValue) {
//             warnings.push({
//               ...baseInfo,
//               column: "value",
//               value: rawVal,
//               message: `Value ${numVal} exceeds ${validationKey.replace(
//                 /_/g,
//                 " "
//               )} ${validationValue}`,
//               severity: "warning",
//             });
//           }
//         }
//         // Handle categories/enums
//         else if (
//           validationKey === "categories" &&
//           Array.isArray(validationValue)
//         ) {
//           let normalizedValue = rawVal;
//           if (paramDef.data_type === "boolean") {
//             normalizedValue = this._normalizeBoolean(rawVal);
//           }

//           const allowedValues = validationValue.map((cat) =>
//             paramDef.data_type === "boolean" ? this._normalizeBoolean(cat) : cat
//           );

//           if (!allowedValues.includes(normalizedValue)) {
//             errors.push({
//               ...baseInfo,
//               column: "value",
//               value: rawVal,
//               message: `Value '${rawVal}' not in allowed categories: ${validationValue.join(
//                 ", "
//               )}`,
//               severity: "error",
//             });
//           }
//         }
//         // Handle length validations
//         else if (validationKey.includes("length")) {
//           if (
//             validationKey.includes("min") &&
//             strVal.length < validationValue
//           ) {
//             errors.push({
//               ...baseInfo,
//               column: "value",
//               value: rawVal,
//               message: `Text length ${
//                 strVal.length
//               } is less than ${validationKey.replace(
//                 /_/g,
//                 " "
//               )} ${validationValue}`,
//               severity: "error",
//             });
//           } else if (
//             validationKey.includes("max") &&
//             strVal.length > validationValue
//           ) {
//             errors.push({
//               ...baseInfo,
//               column: "value",
//               value: rawVal,
//               message: `Text length ${
//                 strVal.length
//               } exceeds ${validationKey.replace(/_/g, " ")} ${validationValue}`,
//               severity: "error",
//             });
//           }
//         }
//         // Handle format validation
//         else if (validationKey === "format") {
//           const isValid = this._validateFormatDynamic(strVal, validationValue);
//           if (!isValid) {
//             errors.push({
//               ...baseInfo,
//               column: "value",
//               value: rawVal,
//               message: `Value does not match required format: ${validationValue}`,
//               severity: "error",
//             });
//           }
//         }
//         // Handle required validation
//         else if (validationKey === "required" && validationValue === true) {
//           if (!rawVal || (typeof rawVal === "string" && rawVal.trim() === "")) {
//             errors.push({
//               ...baseInfo,
//               column: "value",
//               value: rawVal,
//               message: `Value is required for parameter '${measurement.parameter}'`,
//               severity: "error",
//             });
//           }
//         }
//         // Handle unique validation
//         else if (validationKey === "unique" && validationValue === true) {
//           warnings.push({
//             ...baseInfo,
//             column: "value",
//             value: rawVal,
//             message: `Uniqueness check required for parameter '${measurement.parameter}' (requires database verification)`,
//             severity: "warning",
//           });
//         }
//         // Handle ANY other validation key dynamically
//         else {
//           logger.debug(
//             `Validation rule '${validationKey}' = '${JSON.stringify(
//               validationValue
//             )}' detected for parameter '${measurement.parameter}'`
//           );
//         }
//       } catch (err) {
//         logger.error(
//           `Error validating '${validationKey}' for parameter '${measurement.parameter}':`,
//           err
//         );
//       }
//     }
//   }

//   _validateAdditionalPropertiesDynamic(
//     measurement,
//     paramDef,
//     errors,
//     warnings
//   ) {
//     const baseInfo = {
//       parameter: measurement.parameter,
//       timestamp: measurement.timestamp,
//       subproject_id: measurement.subproject_id,
//     };

//     // DYNAMIC: Check ALL properties in paramDef
//     for (const [propKey, propValue] of Object.entries(paramDef)) {
//       // Skip internal properties and already validated ones
//       if (
//         propKey.startsWith("_") ||
//         [
//           "parameter",
//           "description",
//           "unit",
//           "data_type",
//           "frequency",
//           "validation",
//         ].includes(propKey)
//       ) {
//         continue;
//       }

//       // If property ends with "_required" and is true
//       if (propKey.endsWith("_required") && propValue === true) {
//         warnings.push({
//           ...baseInfo,
//           message: `Parameter '${
//             measurement.parameter
//           }' requires ${propKey.replace(/_/g, " ")}`,
//           severity: "warning",
//           checkType: propKey,
//         });
//       }

//       // If property is "required_elements" and is an array
//       if (propKey === "required_elements" && Array.isArray(propValue)) {
//         warnings.push({
//           ...baseInfo,
//           message: `Parameter '${
//             measurement.parameter
//           }' must include elements: ${propValue.join(", ")}`,
//           severity: "warning",
//           checkType: "required_elements",
//         });
//       }

//       // Log any other properties for transparency
//       if (
//         typeof propValue === "string" ||
//         typeof propValue === "number" ||
//         typeof propValue === "boolean"
//       ) {
//         logger.debug(
//           `Additional property '${propKey}' = '${propValue}' found for parameter '${measurement.parameter}'`
//         );
//       }
//     }
//   }

//   async _validateDynamicSection(
//     measurements,
//     schema,
//     sectionName,
//     validationResults,
//     errors,
//     warnings
//   ) {
//     const section = schema[sectionName];
//     if (!section || typeof section !== "object") return;

//     await this._processObjectDynamically(
//       section,
//       measurements,
//       sectionName,
//       [],
//       validationResults,
//       errors,
//       warnings
//     );
//   }

//   async _processObjectDynamically(
//     obj,
//     measurements,
//     contextName,
//     path,
//     validationResults,
//     errors,
//     warnings
//   ) {
//     for (const [key, value] of Object.entries(obj)) {
//       const currentPath = [...path, key];
//       const pathString = currentPath.join(".");

//       try {
//         if (Array.isArray(value)) {
//           for (let i = 0; i < value.length; i++) {
//             if (typeof value[i] === "object" && value[i] !== null) {
//               await this._processObjectDynamically(
//                 value[i],
//                 measurements,
//                 contextName,
//                 [...currentPath, i],
//                 validationResults,
//                 errors,
//                 warnings
//               );
//             }
//           }
//         } else if (typeof value === "object" && value !== null) {
//           await this._processObjectDynamically(
//             value,
//             measurements,
//             contextName,
//             currentPath,
//             validationResults,
//             errors,
//             warnings
//           );
//         } else {
//           if (
//             (key.includes("min") ||
//               key.includes("max") ||
//               key.includes("required") ||
//               key.includes("threshold")) &&
//             typeof value !== "undefined"
//           ) {
//             validationResults.push({
//               context: contextName,
//               path: pathString,
//               rule: key,
//               value: value,
//               status: "detected",
//               message: `Rule '${key}' with value '${value}' found in ${contextName}`,
//             });
//           }
//         }
//       } catch (err) {
//         logger.error(`Error processing ${pathString} in ${contextName}:`, err);
//       }
//     }
//   }

//   // ✅ FIXED METHOD: Proper scope management for sequential calculations
//   async _validateCalculationEquationsDynamic(
//     measurements,
//     schema,
//     validationResults,
//     errors,
//     warnings
//   ) {
//     if (!schema.calculation_equations) return;

//     const totals = this._calculateTotals(measurements);
//     const scope = { ...totals };
    
//     // Load all constants from schema dynamically
//     if (schema.constants) {
//       Object.entries(schema.constants).forEach(([name, def]) => {
//         scope[name] = def.value;
//         logger.debug(`Added constant from schema: ${name} = ${def.value}`);
//       });
//     } else {
//       logger.warn('No constants section found in schema, using fallback');
//       scope.conversion_factor = 0.001;
//     }

//     // Log initial scope
//     logger.info(`Initial validation scope: ${JSON.stringify(Object.keys(scope))}`);

//     for (const equation of schema.calculation_equations) {
//       const result = {
//         equation_name: equation.name,
//         formula: equation.formula,
//         parameters: equation.parameters,
//         validation: equation.validation,
//         status: "pending",
//       };

//       try {
//         // Log scope before calculation
//         logger.debug(`Calculating equation '${equation.name}' with scope keys: ${Object.keys(scope).join(', ')}`);

//         const calculatedValue = this._evaluateFormulaDynamic(
//           equation.formula,
//           scope,
//           equation.parameters
//         );

//         if (calculatedValue === null || calculatedValue === undefined) {
//           throw new Error(`Formula evaluation returned null/undefined`);
//         }

//         result.calculated_value = calculatedValue;
//         result.status = "calculated";

//         // ✅ FIX: Add result to scope using EQUATION NAME (not LHS extraction)
//         // This allows subsequent equations to reference previous results
//         scope[equation.name] = calculatedValue;
        
//         logger.info(`✅ Calculated ${equation.name} = ${calculatedValue}, added to scope`);

//         // Also try to extract variable name from formula for compatibility
//         const variableName = this._extractVariableName(equation.formula);
//         if (variableName && variableName !== equation.name) {
//           scope[variableName] = calculatedValue;
//           logger.debug(`Also added as '${variableName}' to scope`);
//         }

//         // Validate the calculated result
//         if (equation.validation) {
//           for (const [validationKey, validationValue] of Object.entries(
//             equation.validation
//           )) {
//             const validationResult = this._applyDynamicValidation(
//               validationKey,
//               validationValue,
//               calculatedValue,
//               scope,
//               equation.name
//             );

//             if (validationResult) {
//               if (validationResult.severity === "error") {
//                 errors.push(validationResult);
//                 result.status = "failed";
//               } else if (validationResult.severity === "warning") {
//                 warnings.push(validationResult);
//               }
//             }
//           }

//           if (result.status !== "failed") {
//             result.status = "passed";
//           }
//         }
//       } catch (err) {
//         result.status = "error";
//         result.error = err.message;
//         logger.error(`❌ Error evaluating equation '${equation.name}': ${err.message}`);
//         logger.error(`Formula: ${equation.formula}`);
//         logger.error(`Available scope variables: ${Object.keys(scope).join(', ')}`);
//       }

//       validationResults.push(result);
//     }

//     // Log final scope
//     logger.info(`Final validation scope after all calculations: ${JSON.stringify(Object.keys(scope))}`);
//   }

//   _applyDynamicValidation(
//     validationKey,
//     validationValue,
//     calculatedValue,
//     scope,
//     equationName
//   ) {
//     try {
//       const referencedVars = this._extractReferencedVariables(
//         validationKey,
//         scope
//       );

//       const comparison = this._parseValidationKey(validationKey);

//       let valueToCompare = calculatedValue;
//       let referenceInfo = null;

//       if (referencedVars.length > 0) {
//         const referenceVar = referencedVars[0];
//         const referenceValue = scope[referenceVar];

//         if (referenceValue && referenceValue !== 0) {
//           if (this._isRatioValidation(validationKey)) {
//             valueToCompare = calculatedValue / referenceValue;
//             referenceInfo = {
//               variable: referenceVar,
//               value: referenceValue,
//               ratio: valueToCompare,
//               percentage: valueToCompare * 100,
//             };
//           }
//         }
//       }

//       const failed = this._compareValues(
//         valueToCompare,
//         validationValue,
//         comparison.operator
//       );

//       if (failed) {
//         const severity = this._determineSeverity(validationKey);
//         return {
//           equation: equationName,
//           calculated: calculatedValue,
//           ...(referenceInfo && {
//             reference: referenceInfo.value,
//             ratio: referenceInfo.ratio,
//             percentage: referenceInfo.percentage.toFixed(2) + "%",
//           }),
//           rule: validationKey,
//           threshold: validationValue,
//           message: this._buildValidationMessage(
//             equationName,
//             validationKey,
//             calculatedValue,
//             validationValue,
//             referenceInfo,
//             comparison
//           ),
//           severity: severity,
//         };
//       }

//       return null;
//     } catch (err) {
//       logger.warn(`Error applying validation '${validationKey}':`, err);
//       return null;
//     }
//   }

//   _buildValidationMessage(
//     equationName,
//     validationKey,
//     calculatedValue,
//     threshold,
//     referenceInfo,
//     comparison
//   ) {
//     const keyReadable = validationKey.replace(/_/g, " ");

//     let message = `Equation '${equationName}': `;

//     if (referenceInfo) {
//       message += `calculated value ${calculatedValue} is ${referenceInfo.percentage}% of ${referenceInfo.variable} (${referenceInfo.value}), `;
//     } else {
//       message += `calculated value ${calculatedValue} `;
//     }

//     if (comparison.operator === "<=") {
//       message += `exceeds ${keyReadable} ${
//         referenceInfo ? threshold * 100 + "%" : threshold
//       }`;
//     } else if (comparison.operator === ">=") {
//       message += `is below ${keyReadable} ${
//         referenceInfo ? threshold * 100 + "%" : threshold
//       }`;
//     } else {
//       message += `fails ${keyReadable} check (threshold: ${threshold})`;
//     }

//     return message;
//   }

//   _extractReferencedVariables(validationKey, scope) {
//     const referencedVars = [];
//     const allScopeVars = Object.keys(scope);

//     const keyLower = validationKey.toLowerCase();

//     const patterns = [
//       { pattern: /gross[_]?removal/, vars: ["gross_co2_capture", "Gross_CO2_removed"] },
//       { pattern: /gross[_]?captured/, vars: ["gross_co2_capture", "Gross_CO2_removed", "co2_captured"] },
//       { pattern: /captured/, vars: ["gross_co2_capture", "co2_captured", "Gross_CO2_removed"] },
//       { pattern: /stored/, vars: ["co2_stored"] },
//       { pattern: /removed/, vars: ["net_co2_removal", "NCR", "Gross_CO2_removed"] },
//     ];

//     for (const { pattern, vars } of patterns) {
//       if (pattern.test(keyLower)) {
//         for (const varName of vars) {
//           if (
//             scope[varName] !== undefined &&
//             !referencedVars.includes(varName)
//           ) {
//             referencedVars.push(varName);
//             break;
//           }
//         }
//         if (referencedVars.length > 0) break;
//       }
//     }

//     if (referencedVars.length === 0) {
//       for (const varName of allScopeVars) {
//         const varLower = varName.toLowerCase();
//         const varSnake = varName.replace(/([A-Z])/g, "_$1").toLowerCase();

//         if (keyLower.includes(varLower) || keyLower.includes(varSnake)) {
//           referencedVars.push(varName);
//           break;
//         }
//       }
//     }

//     return referencedVars;
//   }

//   _isRatioValidation(validationKey) {
//     const ratioKeywords = [
//       "percentage",
//       "percent",
//       "ratio",
//       "proportion",
//       "fraction",
//       "of_",
//       "relative",
//       "normalized",
//     ];

//     const keyLower = validationKey.toLowerCase();
//     return ratioKeywords.some((keyword) => keyLower.includes(keyword));
//   }

//   _parseValidationKey(validationKey) {
//     const keyLower = validationKey.toLowerCase();

//     let operator = "==";
//     if (keyLower.includes("min")) operator = ">=";
//     if (keyLower.includes("max")) operator = "<=";
//     if (keyLower.includes("equal")) operator = "==";
//     if (keyLower.includes("not")) operator = "!=";
//     if (keyLower.includes("greater")) operator = ">";
//     if (keyLower.includes("less")) operator = "<";
//     if (keyLower.includes("target") || keyLower.includes("threshold"))
//       operator = ">=";

//     return { operator, key: validationKey };
//   }

//   _compareValues(value, threshold, operator) {
//     switch (operator) {
//       case ">":
//         return value <= threshold;
//       case "<":
//         return value >= threshold;
//       case ">=":
//         return value < threshold;
//       case "<=":
//         return value > threshold;
//       case "==":
//         return value !== threshold;
//       case "!=":
//         return value === threshold;
//       default:
//         return false;
//     }
//   }

//   _determineSeverity(validationKey) {
//     const keyLower = validationKey.toLowerCase();

//     if (
//       keyLower.includes("target") ||
//       keyLower.includes("optimal") ||
//       keyLower.includes("recommended") ||
//       (keyLower.includes("threshold") && !keyLower.includes("critical"))
//     ) {
//       return "warning";
//     }

//     return "error";
//   }

//   _extractVariableName(formula) {
//     const match = formula.match(/^\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*=/);
//     return match ? match[1] : null;
//   }

//   _evaluateFormulaDynamic(formula, scope, parameters) {
//     try {
//       const result = math.evaluate(formula, scope);
//       return result;
//     } catch (err) {
//       logger.error(`Formula evaluation failed: ${formula}`);
//       logger.error(`Error: ${err.message}`);
//       logger.error(`Available variables: ${Object.keys(scope).join(', ')}`);
//       throw err;
//     }
//   }

//   _calculateTotals(measurements) {
//     const totals = {};

//     const paramGroups = {};
//     measurements.forEach((m) => {
//       if (!paramGroups[m.parameter]) {
//         paramGroups[m.parameter] = [];
//       }
//       paramGroups[m.parameter].push(m);
//     });

//     for (const [param, records] of Object.entries(paramGroups)) {
//       const numericValues = records
//         .map((r) => parseFloat(r.value))
//         .filter((v) => !isNaN(v));

//       if (numericValues.length > 0) {
//         totals[param] = numericValues.reduce((sum, val) => sum + val, 0);
//       }
//     }

//     return totals;
//   }

//   /**
//  * Build a case-insensitive parameter name mapping
//  * Creates multiple key variations for each parameter
//  */
// _buildParameterNameMap(scope) {
//   const parameterMap = {};
  
//   Object.keys(scope).forEach(key => {
//     // Original key
//     parameterMap[key] = key;
    
//     // Lowercase version
//     parameterMap[key.toLowerCase()] = key;
    
//     // Uppercase version
//     parameterMap[key.toUpperCase()] = key;
    
//     // Snake_case variations
//     const snakeCase = key.replace(/([A-Z])/g, '_$1').toLowerCase();
//     parameterMap[snakeCase] = key;
    
//     // Remove underscores
//     const noUnderscore = key.replace(/_/g, '');
//     parameterMap[noUnderscore.toLowerCase()] = key;
//     parameterMap[noUnderscore.toUpperCase()] = key;
//   });
  
//   return parameterMap;
// }

//   _normalizeBoolean(value) {
//     if (typeof value === "boolean") return value;
//     if (typeof value === "string") {
//       const lower = value.toLowerCase().trim();
//       if (["true", "1", "yes", "y"].includes(lower)) return true;
//       if (["false", "0", "no", "n"].includes(lower)) return false;
//     }
//     if (typeof value === "number") {
//       return value === 1 ? true : value === 0 ? false : value;
//     }
//     return value;
//   }

//   _validateFormatDynamic(value, format) {
//     const formats = {
//       alphanumeric: /^[a-zA-Z0-9-]+$/, 
//       alphanumeric_with_spaces: /^[a-zA-Z0-9\s]+$/,
//       alphanumeric_with_hyphens: /^[a-zA-Z0-9-]+$/,
//       email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
//       url: /^https?:\/\/.+/,
//       uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
//     };

//     if (formats[format]) {
//       return formats[format].test(value);
//     }

//     try {
//       const regex = new RegExp(format);
//       return regex.test(value);
//     } catch (err) {
//       logger.warn(`Format '${format}' is not a valid regex pattern`);
//       return true;
//     }
//   }

//   isValidDate(dateString) {
//     const d = new Date(dateString);
//     return d instanceof Date && !isNaN(d.getTime());
//   }

//   validateDataTypeDynamic(value, type) {
//     if (value === undefined || value === null) {
//       return { isValid: false, message: "Value is null or undefined" };
//     }

//     switch (type?.toLowerCase()) {
//       case "numeric":
//       case "number":
//       case "float":
//       case "double":
//         const isNumeric = !isNaN(parseFloat(value)) && isFinite(value);
//         return {
//           isValid: isNumeric,
//           message: isNumeric ? "" : "Value must be a valid number",
//         };

//       case "integer":
//       case "int":
//         const num = Number(value);
//         const isInteger = Number.isInteger(num);
//         return {
//           isValid: isInteger,
//           message: isInteger ? "" : "Value must be an integer",
//         };

//       case "boolean":
//       case "bool":
//         const normalized = this._normalizeBoolean(value);
//         const isBoolean = typeof normalized === "boolean";
//         return {
//           isValid: isBoolean,
//           message: isBoolean
//             ? ""
//             : "Value must be a boolean (true/false, 1/0, yes/no)",
//         };

//       case "string":
//       case "text":
//       case "categorical":
//       case "chemical_analysis":
//         const isValidText =
//           typeof value === "string" ||
//           typeof value === "number" ||
//           typeof value === "boolean";
//         return {
//           isValid: isValidText,
//           message: isValidText ? "" : "Value must be text, number, or boolean",
//         };

//       case "geographic":
//       case "geometry":
//         const isValidGeo = /^SRID=\d+;POINT\(.+\)$/.test(String(value));
//         return {
//           isValid: isValidGeo,
//           message: isValidGeo
//             ? ""
//             : "Value must match geographic format: SRID=XXXX;POINT(...)",
//         };

//       case "date":
//       case "datetime":
//       case "timestamp":
//         const isValidDate = this.isValidDate(value);
//         return {
//           isValid: isValidDate,
//           message: isValidDate ? "" : "Value must be a valid date/time",
//         };

//       case "array":
//       case "list":
//         const isArray = Array.isArray(value);
//         return {
//           isValid: isArray,
//           message: isArray ? "" : "Value must be an array",
//         };

//       case "object":
//       case "json":
//         const isObject = typeof value === "object" && value !== null;
//         return {
//           isValid: isObject,
//           message: isObject ? "" : "Value must be an object",
//         };

//       default:
//         logger.warn(`Unknown data type: ${type}, accepting by default`);
//         return { isValid: true, message: "" };
//     }
//   }
// }






import { v4 as uuidv4 } from "uuid";
import logger from "../logger.js";
import * as math from "mathjs";
import { loadMethodologySchema, clearSchemaCache } from "./methodologyLoader.js";

export class MethodologyJSONValidator {
  constructor(tenantId, db, methodologiesPath = "schemas") {
    this.tenantId = tenantId;
    this.db = db;
    this.methodologiesPath = methodologiesPath;
    this._currentSchema = null;
  }

  async validateMethodologyMeasurementsJSON(measurements, methodologyCode, options = {}) {
    // ✅ Option to force reload schema (bypass cache)
    const forceReload = options.forceReload || false;
    
    if (forceReload) {
      logger.info(`🔄 Force reloading schema for ${methodologyCode}`);
      clearSchemaCache(methodologyCode);
    }

    if (!methodologyCode && measurements.length > 0) {
      methodologyCode = measurements[0].methodology_code;
    }
    if (!methodologyCode) {
      throw new Error("methodology_code is required");
    }

    const schema = loadMethodologySchema(methodologyCode, forceReload);
    if (!schema) {
      throw new Error(`Missing schema for methodology_code ${methodologyCode}`);
    }

    // ✅ Store schema for validation methods
    this._currentSchema = schema;

    // ✅ DEBUG: Log equation validations
    logger.info('\n🔍 ========== SCHEMA DEBUG ==========');
    if (schema.calculation_equations) {
      schema.calculation_equations.forEach(eq => {
        logger.info(`\n📐 Equation: ${eq.name}`);
        logger.info(`   Formula: ${eq.formula}`);
        logger.info(`   Unit: ${eq.unit}`);
        logger.info(`   Output Type: ${eq.output_type}`);
        if (eq.validation) {
          logger.info(`   Validation Rules:`);
          Object.entries(eq.validation).forEach(([key, value]) => {
            logger.info(`     - ${key}: ${value}`);
          });
        } else {
          logger.info(`   Validation Rules: None`);
        }
      });
    }
    logger.info('🔍 ====================================\n');

    const paramDefs = this._buildParameterDefinitionMap(schema);

    const result = {
      isValid: true,
      errors: [],
      warnings: [],
      validRows: [],
      invalidRows: [],
      summary: {
        totalRows: measurements.length,
        validRows: 0,
        invalidRows: 0,
        errorCount: 0,
        warningCount: 0,
      },
      schemaValidations: {
        assetRequirements: [],
        qualityAssurance: [],
        eligibilityCriteria: [],
        performanceBenchmarks: [],
        calculationEquations: [],
      },
    };

    // Validate each measurement
    logger.info(`\n🔍 ========== INDIVIDUAL PARAMETER VALIDATION ==========`);
    logger.info(`Validating ${measurements.length} measurements...`);
    
    for (const measurement of measurements) {
      const rowErrors = [];
      const rowWarnings = [];
      
      // 🔥 DEBUG: Log credit parameters being validated
      if (measurement.parameter && (
        measurement.parameter === 'CORCs_net_removal' ||
        measurement.parameter === 'CORCs_issuable' ||
        measurement.parameter === 'buffer_withholding' ||
        measurement.parameter === 'buffer_pool_contribution' ||
        measurement.parameter === 'CORCs_issuable_final'
      )) {
        logger.info(`📊 Validating credit parameter: ${measurement.parameter} = ${measurement.value}`);
      }

      await this.validateSingleMeasurement(
        measurement,
        paramDefs,
        schema,
        rowErrors,
        rowWarnings
      );

      if (rowErrors.length > 0) {
        result.invalidRows.push({
          data: measurement,
          errors: rowErrors,
        });
        result.errors.push(...rowErrors);
        result.summary.invalidRows += 1;
        
        // 🔥 DEBUG: Log errors for credit parameters
        if (measurement.parameter && (
          measurement.parameter === 'CORCs_net_removal' ||
          measurement.parameter === 'CORCs_issuable' ||
          measurement.parameter === 'buffer_withholding' ||
          measurement.parameter === 'buffer_pool_contribution' ||
          measurement.parameter === 'CORCs_issuable_final'
        )) {
          logger.error(`❌ ${measurement.parameter} FAILED validation:`, rowErrors);
        }
      } else {
        if (!measurement.measurement_id) {
          measurement.measurement_id = uuidv4();
        }
        result.validRows.push(measurement);
        result.summary.validRows += 1;
      }

      if (rowWarnings.length > 0) {
        result.warnings.push(...rowWarnings);
        result.summary.warningCount += rowWarnings.length;
      }
    }

    // Perform aggregate validations dynamically
    if (result.validRows.length > 0) {
      await this._validateDynamicSection(
        result.validRows,
        schema,
        "asset_requirements",
        result.schemaValidations.assetRequirements,
        result.errors,
        result.warnings
      );

      await this._validateDynamicSection(
        result.validRows,
        schema,
        "quality_assurance",
        result.schemaValidations.qualityAssurance,
        result.errors,
        result.warnings
      );

      await this._validateDynamicSection(
        result.validRows,
        schema,
        "eligibility_criteria",
        result.schemaValidations.eligibilityCriteria,
        result.errors,
        result.warnings
      );

      await this._validateDynamicSection(
        result.validRows,
        schema,
        "performance_benchmarks",
        result.schemaValidations.performanceBenchmarks,
        result.errors,
        result.warnings
      );

      await this._validateCalculationEquationsDynamic(
        result.validRows,
        schema,
        result.schemaValidations.calculationEquations,
        result.errors,
        result.warnings
      );
    }

    // Build comprehensive scope from all available data
    // ⚠️ IMPORTANT: This must happen BEFORE cross-parameter validation!
    if (result.validRows.length > 0) {
      // 🔍 DEBUG: Log all valid rows being used for calculation
      logger.info(`\n🔍🔍🔍 BUILDING CALCULATION SCOPE FROM ${result.validRows.length} VALID ROWS`);
      result.validRows.forEach((row, idx) => {
        if (idx < 5 || row.parameter === 'E_injection' || row.parameter === 'm_fluid') {
          logger.info(`  [${idx}] ${row.parameter} = ${row.value} (timestamp: ${row.timestamp})`);
        }
      });
      
      const totals = this._calculateTotals(result.validRows);
      const scope = { ...totals };
      
      // 🔥 CRITICAL FIX: Calculate m_fluid total from rate × monitoring hours
      // BUT ONLY if m_fluid is actually a rate (check METADATA)
      if (scope.m_fluid && scope.m_fluid < 10000) {
        // Check if m_fluid has already been converted by intelligentParameterService
        const m_fluid_row = result.validRows.find(r => r.parameter === 'm_fluid');
        let skipConversion = false;
        
        if (m_fluid_row && m_fluid_row.metadata) {
          try {
            const metadata = typeof m_fluid_row.metadata === 'string' 
              ? JSON.parse(m_fluid_row.metadata) 
              : m_fluid_row.metadata;
            
            // If METADATA has totalMass, it means this is already a converted total, not a rate!
            if (metadata.totalMass || metadata.isTotalMass) {
              logger.info(`✅ m_fluid is already a TOTAL (${scope.m_fluid} tonnes), skipping rate conversion`);
              skipConversion = true;
            }
          } catch (e) {
            logger.warn('Failed to parse m_fluid metadata:', e.message);
          }
        }
        
        if (!skipConversion) {
          // If m_fluid looks like a rate (small value), multiply by monitoring hours
          let monitoringHours = 1; // Default fallback
          
          // Try to get monitoring hours from metadata
          if (m_fluid_row && m_fluid_row.metadata) {
            try {
              const metadata = typeof m_fluid_row.metadata === 'string' 
                ? JSON.parse(m_fluid_row.metadata) 
                : m_fluid_row.metadata;
              
              if (metadata.timeSpanHours) {
                monitoringHours = parseFloat(metadata.timeSpanHours);
                logger.info(`✅ Found monitoring hours in m_fluid metadata: ${monitoringHours} hours`);
              }
            } catch (e) {
              logger.warn('Failed to parse m_fluid metadata:', e.message);
            }
          }
          
          // If still no monitoring hours, try to find it as a separate parameter
          if (monitoringHours === 1) {
            const monitoringParam = result.validRows.find(r => 
              r.parameter === 'monitoring_period' || 
              r.parameter === 'monitoring_hours' ||
              r.parameter === 'duration'
            );
            if (monitoringParam && monitoringParam.value) {
              monitoringHours = parseFloat(monitoringParam.value);
              logger.info(`✅ Found monitoring hours as parameter: ${monitoringHours} hours`);
            }
          }
          
          // Calculate total mass flow
          const m_fluid_rate = scope.m_fluid;
          const m_fluid_total = m_fluid_rate * monitoringHours;
          
          logger.info(`\n🔥🔥🔥 CRITICAL FIX: Converting m_fluid rate to total`);
          logger.info(`   m_fluid (rate) = ${m_fluid_rate} kg/hr`);
          logger.info(`   monitoring_hours = ${monitoringHours} hours`);
          logger.info(`   m_fluid (TOTAL) = ${m_fluid_total} kg`);
          
          // REPLACE m_fluid in scope with the total
          scope.m_fluid = m_fluid_total;
        }
      }
      
      // 🔍 DEBUG: Log calculated totals
      logger.info(`\n📊 CALCULATED TOTALS FOR SCOPE:`);
      Object.entries(totals).forEach(([key, value]) => {
        logger.info(`  ${key} = ${value}`);
      });
      logger.info(`\n📊 FINAL SCOPE (after m_fluid conversion):`);
      logger.info(`  m_fluid = ${scope.m_fluid} kg (TOTAL)`);
      
      // Add constants from schema
      if (schema.constants) {
        Object.entries(schema.constants).forEach(([name, def]) => {
          scope[name] = def.value;
          logger.debug(`Added constant: ${name} = ${def.value}`);
        });
      }
      
      // Add calculated equation results
      if (result.schemaValidations.calculationEquations) {
        result.schemaValidations.calculationEquations.forEach(eq => {
          if (eq.calculated_value !== undefined) {
            scope[eq.equation_name] = eq.calculated_value;
            logger.debug(`Added equation result: ${eq.equation_name} = ${eq.calculated_value}`);
          }
        });
      }
      
      // Add all parameters from valid rows for direct access
      result.validRows.forEach(row => {
        if (row.parameter && row.value !== undefined && row.value !== null) {
          const paramName = row.parameter;
          let paramValue = row.value;
          let isDateParameter = false;
          
          // ✅ SPECIAL HANDLING: Convert date strings to timestamps for comparison
          if ((paramName.includes('date') || paramName.includes('period') || paramName.includes('time')) && 
              typeof paramValue === 'string' && 
              (paramValue.includes('-') || paramValue.includes('T') || paramValue.includes(':'))) {
            try {
              const dateObj = new Date(paramValue);
              if (!isNaN(dateObj.getTime())) {
                paramValue = dateObj.getTime(); // Convert to Unix timestamp (milliseconds)
                isDateParameter = true;
                logger.debug(`📅 Converted date parameter ${paramName}: ${row.value} → ${paramValue} (timestamp)`);
              }
            } catch (e) {
              logger.debug(`Failed to parse date for ${paramName}: ${paramValue}`);
            }
          }
          // Parse numeric values if they're strings
          else if (typeof paramValue === 'string' && !isNaN(Number(paramValue))) {
            paramValue = Number(paramValue);
          }
          
          // ✅ CRITICAL: For date parameters, ALWAYS overwrite (they might be added as year numbers from totals)
          // For other parameters, only add if not already in scope (from totals)
          if (isDateParameter || scope[paramName] === undefined) {
            scope[paramName] = paramValue;
            logger.debug(`${isDateParameter ? '📅 Overwriting' : 'Added'} parameter from row: ${paramName} = ${paramValue}`);
          }
        }
      });
      
      result.scope = scope;
      
      logger.info(`✅ Scope built with ${Object.keys(scope).length} parameters`);
      logger.info(`📋 Available parameters: ${Object.keys(scope).join(', ')}`);
      
      // ✅ NEW: Cross-Parameter Validation (runs AFTER scope is built)
      await this._validateCrossParameterRules(
        result.validRows,
        schema,
        scope,
        result.errors,
        result.warnings
      );
    }

    result.summary.errorCount = result.errors.length;
    result.summary.isValid = result.errors.length === 0;

    return result;
  }

  _buildParameterDefinitionMap(schema) {
    const paramDefs = new Map();

    if (schema.required_data) {
      for (const [sectionName, paramsArray] of Object.entries(
        schema.required_data
      )) {
        if (Array.isArray(paramsArray)) {
          for (const p of paramsArray) {
            if (p.parameter) {
              paramDefs.set(p.parameter, {
                ...p,
                _section: sectionName,
              });
            }
          }
        }
      }
    }

    // 🔥 FIX: Also add calculation_equations as valid parameters
    if (schema.calculation_equations) {
      paramDefs._calculationEquations = schema.calculation_equations;
      
      // Add each equation output as a valid parameter
      for (const eq of schema.calculation_equations) {
        if (eq.name) {
          paramDefs.set(eq.name, {
            parameter: eq.name,
            description: eq.description || `Calculated value: ${eq.formula}`,
            unit: eq.unit || '',
            data_type: eq.output_type || 'numeric',
            frequency: 'calculated',
            validation: eq.validation || {},
            _section: 'calculation_equations',
            _isCalculated: true
          });
        }
      }
    }
    
    // 🔥 FIX: Add dynamic_parameters section if exists
    if (schema.dynamic_parameters) {
      for (const [sectionName, paramsArray] of Object.entries(schema.dynamic_parameters)) {
        if (Array.isArray(paramsArray)) {
          for (const p of paramsArray) {
            if (p.parameter && !paramDefs.has(p.parameter)) {
              paramDefs.set(p.parameter, {
                ...p,
                _section: `dynamic_parameters.${sectionName}`,
                _isDynamic: true
              });
            }
          }
        }
      }
    }
    
    // 🔥 FIX: Add intelligent_parameters section if exists
    if (schema.intelligent_parameters) {
      for (const [sectionName, paramsArray] of Object.entries(schema.intelligent_parameters)) {
        if (Array.isArray(paramsArray)) {
          for (const p of paramsArray) {
            if (p.parameter && !paramDefs.has(p.parameter)) {
              paramDefs.set(p.parameter, {
                ...p,
                _section: `intelligent_parameters.${sectionName}`,
                _isIntelligent: true
              });
            }
          }
        }
      }
    }
    
    // 🔥 CRITICAL FIX: Add common dynamically calculated parameters that may not be in schema
    // These are standard parameters used in carbon credit calculations
    const dynamicParams = [
      { parameter: 'm_fluid', description: 'Total mass of CO2-containing fluid injected', unit: 'tonnes', data_type: 'numeric' },
      { parameter: 'F_CO2', description: 'Mass fraction of CO2 in injected fluid', unit: 'fraction', data_type: 'numeric' },
      { parameter: 'F_supplier', description: 'Fraction of total gross injected CO2 attributed to supplier', unit: 'fraction', data_type: 'numeric' },
      { parameter: 'F_eligible_source', description: 'Mass fraction of CO2 from eligible sources', unit: 'fraction', data_type: 'numeric' },
      { parameter: 'F_eligible_biomass', description: 'Mass fraction of eligible biomass feedstock', unit: 'fraction', data_type: 'numeric' },
      { parameter: 'E_released', description: 'GHGs released from injection system', unit: 'tCO2e', data_type: 'numeric' },
      { parameter: 'E_capture', description: 'Life cycle emissions from capture', unit: 'tCO2e', data_type: 'numeric' },
      { parameter: 'E_transport', description: 'Life cycle emissions from transport', unit: 'tCO2e', data_type: 'numeric' },
      { parameter: 'E_injection', description: 'Life cycle emissions from injection', unit: 'tCO2e', data_type: 'numeric' },
      { parameter: 'E_ECO', description: 'Emissions from equipment and construction', unit: 'tCO2e', data_type: 'numeric' },
      { parameter: 'E_MA', description: 'Emissions from maintenance activities', unit: 'tCO2e', data_type: 'numeric' },
      { parameter: 'E_reversal', description: 'Emissions from storage reversal', unit: 'tCO2e', data_type: 'numeric' },
      { parameter: 'E_leakage', description: 'Leakage emissions', unit: 'tCO2e', data_type: 'numeric' },
      { parameter: 'E_project', description: 'Total project emissions', unit: 'tCO2e', data_type: 'numeric' },
      { parameter: 'C_injected', description: 'Total CO2 injected', unit: 'tCO2', data_type: 'numeric' },
      { parameter: 'C_stored', description: 'CO2 stored in geological formation', unit: 'tCO2', data_type: 'numeric' },
      { parameter: 'CORCs_net_removal', description: 'Net CO2 removal credits', unit: 'tCO2', data_type: 'numeric' },
      { parameter: 'CORCs_issuable', description: 'Issuable CO2 removal credits', unit: 'tCO2', data_type: 'numeric' },
      { parameter: 'buffer_withholding', description: 'Buffer pool withholding', unit: 'tCO2', data_type: 'numeric' },
      { parameter: 'buffer_pool_contribution', description: 'Buffer pool contribution', unit: 'tCO2', data_type: 'numeric' },
      { parameter: 'monitoring_period_start', description: 'Start of monitoring period', unit: 'datetime', data_type: 'datetime' },
      { parameter: 'monitoring_period_end', description: 'End of monitoring period', unit: 'datetime', data_type: 'datetime' },
      { parameter: 'V_fluid', description: 'Total volume of fluid injected', unit: 'm3', data_type: 'numeric' },
      { parameter: 'Q_CO2', description: 'Volume fraction of CO2', unit: 'fraction', data_type: 'numeric' },
      { parameter: 'rho_CO2', description: 'Density of CO2 at reference conditions', unit: 'tCO2/m3', data_type: 'numeric' },
      { parameter: 'T_ref', description: 'Reference temperature', unit: 'celsius', data_type: 'numeric' },
      { parameter: 'p_ref', description: 'Reference pressure', unit: 'kPa', data_type: 'numeric' },
      { parameter: 'reversal_events', description: 'Number of reversal events', unit: 'count', data_type: 'numeric' },
      { parameter: 'storage_type', description: 'Type of geological storage', unit: 'text', data_type: 'text' },
      { parameter: 'storage_permit_number', description: 'Storage site permit number', unit: 'text', data_type: 'text' },
      { parameter: 'storage_monitoring_system_operational', description: 'Storage monitoring system status', unit: 'boolean', data_type: 'boolean' },
      { parameter: 'material_uncertainty_sources', description: 'Sources of material uncertainty', unit: 'text', data_type: 'text' },
      { parameter: 'overall_uncertainty', description: 'Overall measurement uncertainty', unit: 'percent', data_type: 'numeric' },
      { parameter: 'total_lifecycle_emissions', description: 'Total lifecycle emissions', unit: 'tCO2e', data_type: 'numeric' },
      { parameter: 'net_co2_removal', description: 'Net CO2 removal', unit: 'tCO2', data_type: 'numeric' },
      { parameter: 'gross_co2_capture', description: 'Gross CO2 capture', unit: 'tCO2', data_type: 'numeric' },
    ];
    
    for (const p of dynamicParams) {
      if (!paramDefs.has(p.parameter)) {
        paramDefs.set(p.parameter, {
          ...p,
          _section: 'dynamic_standard',
          _isDynamic: true,
          frequency: 'calculated',
          validation: { required: false }
        });
      }
    }

    return paramDefs;
  }

  async validateSingleMeasurement(
    measurement,
    paramDefs,
    schema,
    errors,
    warnings
  ) {
    const baseInfo = {
      parameter: measurement.parameter,
      timestamp: measurement.timestamp,
      subproject_id: measurement.subproject_id,
    };

    // Basic required field checks
    if (
      !measurement.subproject_id ||
      measurement.subproject_id.toString().trim() === ""
    ) {
      errors.push({
        ...baseInfo,
        column: "subproject_id",
        value: measurement.subproject_id,
        message: "subproject_id is required",
        severity: "error",
      });
    }

    if (!measurement.timestamp) {
      errors.push({
        ...baseInfo,
        column: "timestamp",
        value: measurement.timestamp,
        message: "timestamp is required",
        severity: "error",
      });
    } else if (!this.isValidDate(measurement.timestamp)) {
      errors.push({
        ...baseInfo,
        column: "timestamp",
        value: measurement.timestamp,
        message: "timestamp must be a valid date (ISO 8601)",
        severity: "error",
      });
    }

    if (!measurement.parameter) {
      errors.push({
        ...baseInfo,
        column: "parameter",
        value: measurement.parameter,
        message: "parameter is required",
        severity: "error",
      });
      return;
    }

    const paramDef = paramDefs.get(measurement.parameter);
    if (!paramDef) {
      // 🔥 FIX: Changed from error to warning - allow dynamically calculated parameters
      // that may not be explicitly defined in the schema
      warnings.push({
        ...baseInfo,
        column: "parameter",
        value: measurement.parameter,
        message: `Parameter '${measurement.parameter}' not explicitly defined in schema (allowed as dynamic parameter)`,
        severity: "warning",
      });
      // Don't return - allow the measurement to pass validation
      // Create a temporary definition for basic validation
      return; // Skip further validation for unknown params - they're allowed
    }

    // Unit validation - LENIENT: Allow similar units (e.g., 'text' for 'categorical')
    if (measurement.unit != null && paramDef.unit != null) {
      const unitMappings = {
        'categorical': ['text', 'categorical', 'string'],
        'text': ['text', 'categorical', 'string'],
        'celsius': ['celsius', 'celsius_or_kelvin', 'C', 'degC'],
        'kPa': ['kPa', 'kPa_or_atm', 'Pa', 'atm'],
        'count': ['count', 'numeric', 'integer'],
        'boolean': ['boolean', 'text', 'bool'],
        'datetime': ['datetime', 'date', 'timestamp'],
        'date': ['date', 'datetime', 'timestamp'],
      };
      
      const expectedUnits = unitMappings[paramDef.unit] || [paramDef.unit];
      const isValidUnit = expectedUnits.some(u => 
        u.toLowerCase() === measurement.unit.toLowerCase() || 
        measurement.unit.toLowerCase().includes(u.toLowerCase())
      );
      
      if (!isValidUnit) {
        // Downgrade to warning for unit mismatches
        warnings.push({
          ...baseInfo,
          column: "unit",
          value: measurement.unit,
          message: `Expected unit '${paramDef.unit}' for parameter '${measurement.parameter}', got '${measurement.unit}'`,
          severity: "warning",
        });
      }
    }

    // Value existence check - LENIENT: Allow "0" and "false" as valid values
    const hasValidValue = measurement.value !== undefined && 
                          measurement.value !== null && 
                          measurement.value !== "" &&
                          measurement.value !== "null" &&
                          measurement.value !== "undefined";
    
    if (!hasValidValue) {
      errors.push({
        ...baseInfo,
        column: "value",
        value: measurement.value,
        message: "value is required",
        severity: "error",
      });
      return;
    }

    // Data type validation - FULLY DYNAMIC
    const typeValidation = this.validateDataTypeDynamic(
      measurement.value,
      paramDef.data_type
    );
    if (!typeValidation.isValid) {
      errors.push({
        ...baseInfo,
        column: "value",
        value: measurement.value,
        message: `Invalid data type for 'value': expected '${paramDef.data_type}'. ${typeValidation.message}`,
        severity: "error",
      });
      return;
    }

    // FULLY DYNAMIC constraint validation
    this._validateParameterConstraintsDynamic(
      measurement,
      paramDef,
      errors,
      warnings
    );

    // Validate all additional properties dynamically
    this._validateAdditionalPropertiesDynamic(
      measurement,
      paramDef,
      errors,
      warnings
    );
  }

  _validateParameterConstraintsDynamic(
    measurement,
    paramDef,
    errors,
    warnings
  ) {
    const baseInfo = {
      parameter: measurement.parameter,
      timestamp: measurement.timestamp,
      subproject_id: measurement.subproject_id,
    };

    const validation = paramDef.validation;
    if (!validation) return;

    const rawVal = measurement.value;
    const numVal = parseFloat(rawVal);
    const strVal = String(rawVal);

    // DYNAMIC: Iterate through ALL validation properties
    for (const [validationKey, validationValue] of Object.entries(validation)) {
      try {
        // Handle numeric comparisons
        if (validationKey.includes("min") && validationKey.includes("value")) {
          if (!isNaN(numVal) && numVal < validationValue) {
            errors.push({
              ...baseInfo,
              column: "value",
              value: rawVal,
              message: `Value ${numVal} is less than ${validationKey.replace(
                /_/g,
                " "
              )} ${validationValue}`,
              severity: "error",
            });
          }
        } else if (
          validationKey.includes("max") &&
          validationKey.includes("value")
        ) {
          if (!isNaN(numVal) && numVal > validationValue) {
            errors.push({
              ...baseInfo,
              column: "value",
              value: rawVal,
              message: `Value ${numVal} exceeds ${validationKey.replace(
                /_/g,
                " "
              )} ${validationValue}`,
              severity: "error",
            });
          }
        }
        // Handle range validations (arrays)
        else if (
          validationKey.includes("range") &&
          Array.isArray(validationValue)
        ) {
          const [min, max] = validationValue;
          if (!isNaN(numVal) && (numVal < min || numVal > max)) {
            const severity =
              validationKey.includes("optimal") ||
              validationKey.includes("typical")
                ? "warning"
                : "error";

            const targetArray = severity === "error" ? errors : warnings;
            targetArray.push({
              ...baseInfo,
              column: "value",
              value: rawVal,
              message: `Value ${numVal} is outside ${validationKey.replace(
                /_/g,
                " "
              )} [${min}, ${max}]`,
              severity,
            });
          }
        }
        // Handle threshold validations
        else if (validationKey.includes("threshold")) {
          if (!isNaN(numVal) && numVal > validationValue) {
            warnings.push({
              ...baseInfo,
              column: "value",
              value: rawVal,
              message: `Value ${numVal} exceeds ${validationKey.replace(
                /_/g,
                " "
              )} ${validationValue}`,
              severity: "warning",
            });
          }
        }
        // Handle categories/enums
        else if (
          validationKey === "categories" &&
          Array.isArray(validationValue)
        ) {
          let normalizedValue = rawVal;
          if (paramDef.data_type === "boolean") {
            normalizedValue = this._normalizeBoolean(rawVal);
          }

          const allowedValues = validationValue.map((cat) =>
            paramDef.data_type === "boolean" ? this._normalizeBoolean(cat) : cat
          );

          if (!allowedValues.includes(normalizedValue)) {
            errors.push({
              ...baseInfo,
              column: "value",
              value: rawVal,
              message: `Value '${rawVal}' not in allowed categories: ${validationValue.join(
                ", "
              )}`,
              severity: "error",
            });
          }
        }
        // Handle length validations
        else if (validationKey.includes("length")) {
          if (
            validationKey.includes("min") &&
            strVal.length < validationValue
          ) {
            errors.push({
              ...baseInfo,
              column: "value",
              value: rawVal,
              message: `Text length ${
                strVal.length
              } is less than ${validationKey.replace(
                /_/g,
                " "
              )} ${validationValue}`,
              severity: "error",
            });
          } else if (
            validationKey.includes("max") &&
            strVal.length > validationValue
          ) {
            errors.push({
              ...baseInfo,
              column: "value",
              value: rawVal,
              message: `Text length ${
                strVal.length
              } exceeds ${validationKey.replace(/_/g, " ")} ${validationValue}`,
              severity: "error",
            });
          }
        }
        // Handle format validation
        else if (validationKey === "format") {
          const isValid = this._validateFormatDynamic(strVal, validationValue);
          if (!isValid) {
            errors.push({
              ...baseInfo,
              column: "value",
              value: rawVal,
              message: `Value does not match required format: ${validationValue}`,
              severity: "error",
            });
          }
        }
        // Handle required validation
        else if (validationKey === "required" && validationValue === true) {
          // 🔥 FIX: 0 is a valid value! Arrays/objects as JSON strings are also valid
          // For array_of_objects/structured_data, check if it's a valid JSON array
          let isEmpty = false;
          
          if (rawVal === undefined || rawVal === null) {
            isEmpty = true;
          } else if (typeof rawVal === "string") {
            const trimmed = rawVal.trim();
            if (trimmed === "") {
              isEmpty = true;
            }
            // Don't reject JSON strings like "[]" or "{}" - they're valid structured data
          }
          
          if (isEmpty) {
            errors.push({
              ...baseInfo,
              column: "value",
              value: rawVal,
              message: `Value is required for parameter '${measurement.parameter}'`,
              severity: "error",
            });
          }
        }
        // Handle unique validation
        else if (validationKey === "unique" && validationValue === true) {
          warnings.push({
            ...baseInfo,
            column: "value",
            value: rawVal,
            message: `Uniqueness check required for parameter '${measurement.parameter}' (requires database verification)`,
            severity: "warning",
          });
        }
        // Handle ANY other validation key dynamically
        else {
          logger.debug(
            `Validation rule '${validationKey}' = '${JSON.stringify(
              validationValue
            )}' detected for parameter '${measurement.parameter}'`
          );
        }
      } catch (err) {
        logger.error(
          `Error validating '${validationKey}' for parameter '${measurement.parameter}':`,
          err
        );
      }
    }
  }

  _validateAdditionalPropertiesDynamic(
    measurement,
    paramDef,
    errors,
    warnings
  ) {
    const baseInfo = {
      parameter: measurement.parameter,
      timestamp: measurement.timestamp,
      subproject_id: measurement.subproject_id,
    };

    // DYNAMIC: Check ALL properties in paramDef
    for (const [propKey, propValue] of Object.entries(paramDef)) {
      // Skip internal properties and already validated ones
      if (
        propKey.startsWith("_") ||
        [
          "parameter",
          "description",
          "unit",
          "data_type",
          "frequency",
          "validation",
        ].includes(propKey)
      ) {
        continue;
      }

      // If property ends with "_required" and is true
      if (propKey.endsWith("_required") && propValue === true) {
        warnings.push({
          ...baseInfo,
          message: `Parameter '${
            measurement.parameter
          }' requires ${propKey.replace(/_/g, " ")}`,
          severity: "warning",
          checkType: propKey,
        });
      }

      // If property is "required_elements" and is an array
      if (propKey === "required_elements" && Array.isArray(propValue)) {
        warnings.push({
          ...baseInfo,
          message: `Parameter '${
            measurement.parameter
          }' must include elements: ${propValue.join(", ")}`,
          severity: "warning",
          checkType: "required_elements",
        });
      }

      // Log any other properties for transparency
      if (
        typeof propValue === "string" ||
        typeof propValue === "number" ||
        typeof propValue === "boolean"
      ) {
        logger.debug(
          `Additional property '${propKey}' = '${propValue}' found for parameter '${measurement.parameter}'`
        );
      }
    }
  }

  async _validateDynamicSection(
    measurements,
    schema,
    sectionName,
    validationResults,
    errors,
    warnings
  ) {
    const section = schema[sectionName];
    if (!section || typeof section !== "object") return;

    await this._processObjectDynamically(
      section,
      measurements,
      sectionName,
      [],
      validationResults,
      errors,
      warnings
    );
  }

  async _processObjectDynamically(
    obj,
    measurements,
    contextName,
    path,
    validationResults,
    errors,
    warnings
  ) {
    for (const [key, value] of Object.entries(obj)) {
      const currentPath = [...path, key];
      const pathString = currentPath.join(".");

      try {
        if (Array.isArray(value)) {
          for (let i = 0; i < value.length; i++) {
            if (typeof value[i] === "object" && value[i] !== null) {
              await this._processObjectDynamically(
                value[i],
                measurements,
                contextName,
                [...currentPath, i],
                validationResults,
                errors,
                warnings
              );
            }
          }
        } else if (typeof value === "object" && value !== null) {
          await this._processObjectDynamically(
            value,
            measurements,
            contextName,
            currentPath,
            validationResults,
            errors,
            warnings
          );
        } else {
          if (
            (key.includes("min") ||
              key.includes("max") ||
              key.includes("required") ||
              key.includes("threshold")) &&
            typeof value !== "undefined"
          ) {
            validationResults.push({
              context: contextName,
              path: pathString,
              rule: key,
              value: value,
              status: "detected",
              message: `Rule '${key}' with value '${value}' found in ${contextName}`,
            });
          }
        }
      } catch (err) {
        logger.error(`Error processing ${pathString} in ${contextName}:`, err);
      }
    }
  }

  // ✅ ENHANCED: Sequential calculation with proper scope management
  async _validateCalculationEquationsDynamic(
    measurements,
    schema,
    validationResults,
    errors,
    warnings
  ) {
    if (!schema.calculation_equations) return;

    const totals = this._calculateTotals(measurements);
    const scope = { ...totals };
    
    // 🔥🔥🔥 CRITICAL FIX: Convert m_fluid rate to total BEFORE calculations!
    // This MUST happen before any formulas are evaluated!
    if (scope.m_fluid && scope.m_fluid < 10000) {
      let monitoringHours = 1;
      
      const m_fluid_row = measurements.find(r => r.parameter === 'm_fluid');
      if (m_fluid_row && m_fluid_row.metadata) {
        try {
          const metadata = typeof m_fluid_row.metadata === 'string' 
            ? JSON.parse(m_fluid_row.metadata) 
            : m_fluid_row.metadata;
          
          if (metadata.timeSpanHours) {
            monitoringHours = parseFloat(metadata.timeSpanHours);
          }
        } catch (e) {
          logger.warn('Failed to parse m_fluid metadata in equations:', e.message);
        }
      }
      
      if (monitoringHours === 1) {
        const monitoringParam = measurements.find(r => 
          r.parameter === 'monitoring_period' || 
          r.parameter === 'monitoring_hours' ||
          r.parameter === 'duration'
        );
        if (monitoringParam && monitoringParam.value) {
          monitoringHours = parseFloat(monitoringParam.value);
        }
      }
      
      const m_fluid_rate = scope.m_fluid;
      const m_fluid_total = m_fluid_rate * monitoringHours;
      
      logger.info(`\n🔥🔥🔥 EQUATIONS: Converting m_fluid rate to total`);
      logger.info(`   m_fluid (rate) = ${m_fluid_rate} kg/hr`);
      logger.info(`   monitoring_hours = ${monitoringHours} hours`);
      logger.info(`   m_fluid (TOTAL) = ${m_fluid_total} kg`);
      
      scope.m_fluid = m_fluid_total;
    }
    
    // Load all constants from schema dynamically
    if (schema.constants) {
      Object.entries(schema.constants).forEach(([name, def]) => {
        scope[name] = def.value;
        logger.debug(`Added constant from schema: ${name} = ${def.value}`);
      });
    } else {
      logger.warn('No constants section found in schema, using fallback');
      scope.conversion_factor = 0.001;
    }

    // Log initial scope
    logger.info(`\n📊 Initial calculation scope (with m_fluid corrected): ${Object.keys(scope).join(', ')}`);

    for (const equation of schema.calculation_equations) {
      const result = {
        equation_name: equation.name,
        formula: equation.formula,
        parameters: equation.parameters,
        validation: equation.validation,
        output_type: equation.output_type, // ✅ Include output type
        unit: equation.unit, // ✅ Include unit
        status: "pending",
      };

      try {
        // Log scope before calculation
        logger.debug(`\n🔢 Calculating equation '${equation.name}'`);
        logger.debug(`   Formula: ${equation.formula}`);
        logger.debug(`   Output Type: ${equation.output_type}`);
        logger.debug(`   Unit: ${equation.unit}`);
        logger.debug(`   Available variables: ${Object.keys(scope).join(', ')}`);

        const calculatedValue = this._evaluateFormulaDynamic(
          equation.formula,
          scope,
          equation.parameters
        );

        if (calculatedValue === null || calculatedValue === undefined) {
          throw new Error(`Formula evaluation returned null/undefined`);
        }

        result.calculated_value = calculatedValue;
        result.status = "calculated";

        // ✅ Add result to scope for subsequent calculations
        scope[equation.name] = calculatedValue;
        
        // 🔍 DEBUG: Log calculation result for key equations
        if (equation.name === 'gross_co2_capture' || 
            equation.name === 'total_lifecycle_emissions' ||
            equation.name === 'net_co2_removal' || 
            equation.name === 'net_removal_efficiency') {
          logger.info(`\n✅✅✅ CALCULATED: ${equation.name} = ${calculatedValue} ${equation.unit || ''}`);
          logger.info(`   Formula: ${equation.formula}`);
          logger.info(`   Input values used:`);
          const formulaVars = equation.formula.match(/[a-zA-Z_][a-zA-Z0-9_]*/g) || [];
          const uniqueVars = [...new Set(formulaVars)].filter(v => scope[v] !== undefined);
          uniqueVars.forEach(v => {
            logger.info(`     ${v} = ${scope[v]}`);
          });
        }
        
        logger.info(`   ✅ Result: ${equation.name} = ${calculatedValue} ${equation.unit}`);

        // Also try to extract variable name from formula for compatibility
        const variableName = this._extractVariableName(equation.formula);
        if (variableName && variableName !== equation.name) {
          scope[variableName] = calculatedValue;
          logger.debug(`   Also added as '${variableName}' to scope`);
        }

        // ✅ CRITICAL: Validate with type-awareness
        if (equation.validation) {
          for (const [validationKey, validationValue] of Object.entries(
            equation.validation
          )) {
            // ✅ Skip efficiency validations on non-efficiency outputs
            if (this._isEfficiencyValidation(validationKey) && 
                !this._isEfficiencyOutput(equation)) {
              logger.warn(
                `⚠️ Skipping efficiency validation '${validationKey}' on ${equation.output_type} equation '${equation.name}'`
              );
              continue;
            }

            const validationResult = this._applyDynamicValidation(
              validationKey,
              validationValue,
              calculatedValue,
              scope,
              equation.name,
              equation // ✅ Pass full equation for context
            );

            if (validationResult) {
              if (validationResult.severity === "error") {
                // 🔍🔍🔍 DEBUG: Log error details
                logger.error(`\n❌❌❌ VALIDATION ERROR BEING ADDED:`);
                logger.error(`   Equation: ${equation.name}`);
                logger.error(`   Calculated Value: ${calculatedValue}`);
                logger.error(`   Validation Failed: ${validationKey} = ${validationValue}`);
                logger.error(`   Error Message: ${validationResult.message}`);
                logger.error(`   Current m_fluid in scope: ${scope.m_fluid}`);
                
                errors.push(validationResult);
                result.status = "failed";
              } else if (validationResult.severity === "warning") {
                warnings.push(validationResult);
              }
            }
          }

          if (result.status !== "failed") {
            result.status = "passed";
          }
        }
      } catch (err) {
        result.status = "error";
        result.error = err.message;
        logger.error(`❌ Error evaluating equation '${equation.name}': ${err.message}`);
        logger.error(`   Formula: ${equation.formula}`);
        logger.error(`   Available scope: ${Object.keys(scope).join(', ')}`);
      }

      validationResults.push(result);
    }

    // Log final scope
    logger.info(`\n📊 Final scope after all calculations: ${Object.keys(scope).join(', ')}\n`);
  }

  // ✅ NEW: Check if validation is for efficiency
  _isEfficiencyValidation(validationKey) {
    const efficiencyKeywords = [
      'efficiency',
      'ratio',
      'percentage',
      'percent',
      'proportion',
      'fraction'
    ];
    
    const keyLower = validationKey.toLowerCase();
    return efficiencyKeywords.some(keyword => keyLower.includes(keyword));
  }

  // ✅ NEW: Check if equation output is efficiency type
  _isEfficiencyOutput(equation) {
    if (!equation) return false;
    
    const outputType = equation.output_type?.toLowerCase();
    const unit = equation.unit?.toLowerCase();
    const name = equation.name?.toLowerCase();
    
    // Check output_type
    if (outputType && ['efficiency', 'ratio', 'percentage'].includes(outputType)) {
      return true;
    }
    
    // Check unit
    if (unit && ['ratio', 'percent', 'percentage', 'fraction'].includes(unit)) {
      return true;
    }
    
    // Check equation name
    if (name && (name.includes('efficiency') || name.includes('ratio') || name.includes('percentage'))) {
      return true;
    }
    
    return false;
  }

  // ✅ ENHANCED: Include equation context
  _applyDynamicValidation(
    validationKey,
    validationValue,
    calculatedValue,
    scope,
    equationName,
    equation = null // ✅ Optional equation context
  ) {
    try {
      const referencedVars = this._extractReferencedVariables(
        validationKey,
        scope
      );

      const comparison = this._parseValidationKey(validationKey);

      let valueToCompare = calculatedValue;
      let referenceInfo = null;
      let thresholdToCompare = validationValue;

      // ✅ SPECIAL HANDLING: For must_be_positive, compare against 0, not the boolean value
      if (comparison.isPositiveCheck) {
        thresholdToCompare = 0;
        logger.debug(`✅ Positive check for ${equationName}: ${calculatedValue} > 0 ?`);
      }

      if (referencedVars.length > 0) {
        const referenceVar = referencedVars[0];
        const referenceValue = scope[referenceVar];

        if (referenceValue && referenceValue !== 0) {
          if (this._isRatioValidation(validationKey)) {
            valueToCompare = calculatedValue / referenceValue;
            referenceInfo = {
              variable: referenceVar,
              value: referenceValue,
              ratio: valueToCompare,
              percentage: valueToCompare * 100,
            };
          }
        }
      }

      const failed = this._compareValues(
        valueToCompare,
        thresholdToCompare,
        comparison.operator
      );

      if (failed) {
        const severity = this._determineSeverity(validationKey);
        return {
          equation: equationName,
          calculated: calculatedValue,
          ...(referenceInfo && {
            reference: referenceInfo.value,
            ratio: referenceInfo.ratio,
            percentage: referenceInfo.percentage.toFixed(2) + "%",
          }),
          rule: validationKey,
          threshold: validationValue,
          message: this._buildValidationMessage(
            equationName,
            validationKey,
            calculatedValue,
            validationValue,
            referenceInfo,
            comparison
          ),
          severity: severity,
        };
      }

      return null;
    } catch (err) {
      logger.warn(`Error applying validation '${validationKey}':`, err);
      return null;
    }
  }

  _buildValidationMessage(
    equationName,
    validationKey,
    calculatedValue,
    threshold,
    referenceInfo,
    comparison
  ) {
    const keyReadable = validationKey.replace(/_/g, " ");

    let message = `Equation '${equationName}': `;

    if (referenceInfo) {
      message += `calculated value ${calculatedValue} is ${referenceInfo.percentage}% of ${referenceInfo.variable} (${referenceInfo.value}), `;
    } else {
      message += `calculated value ${calculatedValue} `;
    }

    if (comparison.operator === "<=") {
      message += `exceeds ${keyReadable} ${
        referenceInfo ? threshold * 100 + "%" : threshold
      }`;
    } else if (comparison.operator === ">=") {
      message += `is below ${keyReadable} ${
        referenceInfo ? threshold * 100 + "%" : threshold
      }`;
    } else {
      message += `fails ${keyReadable} check (threshold: ${threshold})`;
    }

    return message;
  }

  _extractReferencedVariables(validationKey, scope) {
    const referencedVars = [];
    const allScopeVars = Object.keys(scope);

    const keyLower = validationKey.toLowerCase();

    const patterns = [
      { pattern: /gross[_]?removal/, vars: ["gross_co2_capture", "Gross_CO2_removed"] },
      { pattern: /gross[_]?captured/, vars: ["gross_co2_capture", "co2_captured", "Gross_CO2_removed"] },
      { pattern: /captured/, vars: ["gross_co2_capture", "co2_captured", "Gross_CO2_removed"] },
      { pattern: /stored/, vars: ["co2_stored"] },
      { pattern: /removed/, vars: ["net_co2_removal", "NCR", "Gross_CO2_removed"] },
    ];

    for (const { pattern, vars } of patterns) {
      if (pattern.test(keyLower)) {
        for (const varName of vars) {
          if (
            scope[varName] !== undefined &&
            !referencedVars.includes(varName)
          ) {
            referencedVars.push(varName);
            break;
          }
        }
        if (referencedVars.length > 0) break;
      }
    }

    if (referencedVars.length === 0) {
      for (const varName of allScopeVars) {
        const varLower = varName.toLowerCase();
        const varSnake = varName.replace(/([A-Z])/g, "_$1").toLowerCase();

        if (keyLower.includes(varLower) || keyLower.includes(varSnake)) {
          referencedVars.push(varName);
          break;
        }
      }
    }

    return referencedVars;
  }

  _isRatioValidation(validationKey) {
    const ratioKeywords = [
      "percentage",
      "percent",
      "ratio",
      "proportion",
      "fraction",
      "of_",
      "relative",
      "normalized",
    ];

    const keyLower = validationKey.toLowerCase();
    return ratioKeywords.some((keyword) => keyLower.includes(keyword));
  }

  _parseValidationKey(validationKey) {
    const keyLower = validationKey.toLowerCase();

    let operator = "==";
    
    // ✅ SPECIAL HANDLING: must_be_positive is a boolean flag, not a comparison
    if (keyLower === "must_be_positive" || keyLower === "must_positive") {
      operator = ">";
      return { operator, key: validationKey, isPositiveCheck: true };
    }
    
    if (keyLower.includes("min")) operator = ">=";
    if (keyLower.includes("max")) operator = "<=";
    if (keyLower.includes("equal")) operator = "==";
    if (keyLower.includes("not")) operator = "!=";
    if (keyLower.includes("greater")) operator = ">";
    if (keyLower.includes("less")) operator = "<";
    if (keyLower.includes("target") || keyLower.includes("threshold"))
      operator = ">=";

    return { operator, key: validationKey };
  }

  _compareValues(value, threshold, operator) {
    switch (operator) {
      case ">":
        return value <= threshold;
      case "<":
        return value >= threshold;
      case ">=":
        return value < threshold;
      case "<=":
        return value > threshold;
      case "==":
        return value !== threshold;
      case "!=":
        return value === threshold;
      default:
        return false;
    }
  }

  _determineSeverity(validationKey) {
    const keyLower = validationKey.toLowerCase();

    if (
      keyLower.includes("target") ||
      keyLower.includes("optimal") ||
      keyLower.includes("recommended") ||
      (keyLower.includes("threshold") && !keyLower.includes("critical"))
    ) {
      return "warning";
    }

    return "error";
  }

  _extractVariableName(formula) {
    const match = formula.match(/^\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*=/);
    return match ? match[1] : null;
  }

  _evaluateFormulaDynamic(formula, scope, parameters) {
    try {
      const result = math.evaluate(formula, scope);
      return result;
    } catch (err) {
      logger.error(`Formula evaluation failed: ${formula}`);
      logger.error(`Error: ${err.message}`);
      logger.error(`Available variables: ${Object.keys(scope).join(', ')}`);
      throw err;
    }
  }

  _calculateTotals(measurements) {
    const totals = {};

    // Group measurements by parameter
    const paramGroups = {};
    measurements.forEach((m) => {
      if (!paramGroups[m.parameter]) {
        paramGroups[m.parameter] = [];
      }
      paramGroups[m.parameter].push(m);
    });

    logger.info(`📊 _calculateTotals: Processing ${Object.keys(paramGroups).length} unique parameters from ${measurements.length} measurements`);

    for (const [param, records] of Object.entries(paramGroups)) {
      const numericValues = records
        .map((r) => parseFloat(r.value))
        .filter((v) => !isNaN(v));

      if (numericValues.length === 0) continue;

      // 🔥 DYNAMIC FIX: Detect if data is aggregated or time-series
      if (records.length === 1) {
        // ✅ Single record = Aggregated total (e.g., from S3 metadata)
        // Use value as-is, do NOT sum
        totals[param] = numericValues[0];
        logger.debug(`  ${param}: Single record (aggregated) = ${totals[param]}`);
      } else {
        // Multiple records = Time-series data
        // Check if all timestamps are unique (true time-series) or duplicates (should use latest)
        const uniqueTimestamps = new Set(records.map(r => r.timestamp?.toString() || ''));
        
        if (uniqueTimestamps.size === records.length) {
          // ✅ All unique timestamps = True time-series, SUM is appropriate
          totals[param] = numericValues.reduce((sum, val) => sum + val, 0);
          logger.debug(`  ${param}: Time-series (${records.length} unique timestamps) = ${totals[param]} (summed)`);
        } else {
          // ⚠️ Duplicate timestamps = Multiple entries with same time, use LATEST
          // Sort by timestamp descending and take the first (latest)
          records.sort((a, b) => {
            const dateA = a.timestamp ? new Date(a.timestamp).getTime() : 0;
            const dateB = b.timestamp ? new Date(b.timestamp).getTime() : 0;
            return dateB - dateA;
          });
          totals[param] = parseFloat(records[0].value);
          logger.debug(`  ${param}: Duplicate timestamps (${records.length} records) = ${totals[param]} (latest)`);
        }
      }
    }

    logger.info(`✅ _calculateTotals: Calculated ${Object.keys(totals).length} parameter totals`);
    logger.debug(`📋 Totals: ${JSON.stringify(totals, null, 2)}`);

    return totals;
  }

  _normalizeBoolean(value) {
    if (typeof value === "boolean") return value;
    if (typeof value === "string") {
      const lower = value.toLowerCase().trim();
      if (["true", "1", "yes", "y"].includes(lower)) return true;
      if (["false", "0", "no", "n"].includes(lower)) return false;
    }
    if (typeof value === "number") {
      return value === 1 ? true : value === 0 ? false : value;
    }
    return value;
  }

  _validateFormatDynamic(value, format) {
    const formats = {
      alphanumeric: /^[a-zA-Z0-9-]+$/, 
      alphanumeric_with_spaces: /^[a-zA-Z0-9\s]+$/,
      alphanumeric_with_hyphens: /^[a-zA-Z0-9-]+$/,
      email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
      url: /^https?:\/\/.+/,
      uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
      // 🔥 NEW: Date format validation (YYYY-MM-DD)
      // Matches: 2025-10-01, 2025-11-05
      date: /^\d{4}-\d{2}-\d{2}$/,
      // 🔥 NEW: ISO8601 date/time format validation
      // Matches: 2025-10-01T00:00:00Z, 2025-10-01T00:00:00.000Z, 2025-10-01T00:00:00+00:00
      ISO8601: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?(Z|[+-]\d{2}:\d{2})?$/
    };

    if (formats[format]) {
      return formats[format].test(value);
    }

    try {
      const regex = new RegExp(format);
      return regex.test(value);
    } catch (err) {
      logger.warn(`Format '${format}' is not a valid regex pattern`);
      return true;
    }
  }

  isValidDate(dateString) {
    const d = new Date(dateString);
    return d instanceof Date && !isNaN(d.getTime());
  }

  validateDataTypeDynamic(value, type) {
    if (value === undefined || value === null) {
      return { isValid: false, message: "Value is null or undefined" };
    }

    switch (type?.toLowerCase()) {
      case "numeric":
      case "number":
      case "float":
      case "double":
        const isNumeric = !isNaN(parseFloat(value)) && isFinite(value);
        return {
          isValid: isNumeric,
          message: isNumeric ? "" : "Value must be a valid number",
        };

      case "integer":
      case "int":
        const num = Number(value);
        const isInteger = Number.isInteger(num);
        return {
          isValid: isInteger,
          message: isInteger ? "" : "Value must be an integer",
        };

      case "boolean":
      case "bool":
        const normalized = this._normalizeBoolean(value);
        const isBoolean = typeof normalized === "boolean";
        return {
          isValid: isBoolean,
          message: isBoolean
            ? ""
            : "Value must be a boolean (true/false, 1/0, yes/no)",
        };

      case "string":
      case "text":
      case "categorical":
      case "chemical_analysis":
        const isValidText =
          typeof value === "string" ||
          typeof value === "number" ||
          typeof value === "boolean";
        return {
          isValid: isValidText,
          message: isValidText ? "" : "Value must be text, number, or boolean",
        };

      case "geographic":
      case "geometry":
        const isValidGeo = /^SRID=\d+;POINT\(.+\)$/.test(String(value));
        return {
          isValid: isValidGeo,
          message: isValidGeo
            ? ""
            : "Value must match geographic format: SRID=XXXX;POINT(...)",
        };

      case "date":
      case "datetime":
      case "timestamp":
        const isValidDate = this.isValidDate(value);
        return {
          isValid: isValidDate,
          message: isValidDate ? "" : "Value must be a valid date/time",
        };

      case "array":
      case "list":
        const isArray = Array.isArray(value);
        return {
          isValid: isArray,
          message: isArray ? "" : "Value must be an array",
        };

      case "object":
      case "json":
        const isObject = typeof value === "object" && value !== null;
        return {
          isValid: isObject,
          message: isObject ? "" : "Value must be an object",
        };

      default:
        logger.warn(`Unknown data type: ${type}, accepting by default`);
        return { isValid: true, message: "" };
    }
  }

  /**
   * ✅ NEW: Cross-Parameter Validation
   * Validates logical relationships between multiple parameters
   * Uses mathjs for safe formula evaluation
   */
  async _validateCrossParameterRules(measurements, schema, scope, errors, warnings) {
    if (!schema.cross_parameter_validation || !Array.isArray(schema.cross_parameter_validation)) {
      logger.debug('No cross-parameter validation rules found in schema');
      return;
    }

    logger.info(`\n🔍 ========== CROSS-PARAMETER VALIDATION ==========`);
    logger.info(`Found ${schema.cross_parameter_validation.length} cross-parameter rules to validate`);
    logger.info(`Current scope has ${Object.keys(scope).length} parameters`);

    for (const rule of schema.cross_parameter_validation) {
      try {
        // ✅ STEP 1: Check if all required parameters exist in scope
        const missingParams = [];
        const applies_to = rule.applies_to || [];
        
        for (const param of applies_to) {
          if (scope[param] === undefined || scope[param] === null) {
            missingParams.push(param);
          }
        }

        // ✅ STEP 2: If any parameters are missing, SKIP this rule gracefully
        if (missingParams.length > 0) {
          logger.debug(`⏩ Skipping rule '${rule.name}': missing parameters [${missingParams.join(', ')}]`);
          continue;
        }

        // ✅ STEP 3: Check if parameters have valid numeric values (not NaN)
        const invalidParams = [];
        for (const param of applies_to) {
          const value = scope[param];
          if (typeof value === 'number' && isNaN(value)) {
            invalidParams.push(param);
          }
        }

        if (invalidParams.length > 0) {
          logger.debug(`⏩ Skipping rule '${rule.name}': invalid (NaN) values for [${invalidParams.join(', ')}]`);
          continue;
        }

        // ✅ STEP 4: Prepare scope for evaluation (with defensive copies)
        const evalScope = {};
        for (const param of applies_to) {
          evalScope[param] = scope[param];
        }

        // ✅ STEP 5: Evaluate the rule using mathjs (SAFE!)
        logger.debug(`\n🔢 Evaluating cross-parameter rule: ${rule.name}`);
        logger.debug(`   Rule: ${rule.rule}`);
        logger.debug(`   Scope values: ${JSON.stringify(evalScope)}`);

        let ruleResult;
        try {
          ruleResult = math.evaluate(rule.rule, evalScope);
        } catch (evalError) {
          logger.error(`❌ Failed to evaluate rule '${rule.name}': ${evalError.message}`);
          logger.error(`   Formula: ${rule.rule}`);
          logger.error(`   Scope: ${JSON.stringify(evalScope)}`);
          continue; // Skip this rule if evaluation fails
        }

        logger.debug(`   Result: ${ruleResult} (expected: true)`);

        // ✅ STEP 6: Check if rule passed or failed
        if (ruleResult === true) {
          logger.debug(`   ✅ PASSED`);
          continue; // Rule passed, move to next rule
        }

        // ✅ STEP 7: Rule failed - build error/warning message
        const severity = rule.severity || 'error';
        
        // Replace {parameter} placeholders in error message with actual values
        let errorMessage = rule.error_message || `Cross-parameter validation failed: ${rule.rule}`;
        for (const param of applies_to) {
          const placeholder = new RegExp(`\\{${param}\\}`, 'g');
          let displayValue = scope[param];
          
          // ✅ Format timestamps back to human-readable dates in error messages
          if (typeof displayValue === 'number' && displayValue > 1000000000000) {
            // Looks like a Unix timestamp (milliseconds)
            try {
              displayValue = new Date(displayValue).toISOString().split('T')[0]; // YYYY-MM-DD format
            } catch (e) {
              // If formatting fails, keep the number
            }
          }
          
          errorMessage = errorMessage.replace(placeholder, displayValue);
        }

        const validationError = {
          type: 'cross_parameter_validation',
          rule_name: rule.name,
          rule: rule.rule,
          applies_to: applies_to,
          values: evalScope,
          message: errorMessage,
          severity: severity,
          methodology_reference: rule.methodology_reference || 'Cross-Parameter Validation',
          description: rule.description || ''
        };

        // ✅ STEP 8: Add to errors or warnings based on severity
        if (severity === 'error') {
          logger.error(`\n❌ CROSS-PARAMETER VALIDATION ERROR:`);
          logger.error(`   Rule: ${rule.name}`);
          logger.error(`   Formula: ${rule.rule}`);
          logger.error(`   Message: ${errorMessage}`);
          logger.error(`   Parameters: ${JSON.stringify(evalScope)}`);
          errors.push(validationError);
        } else if (severity === 'warning') {
          logger.warn(`\n⚠️ CROSS-PARAMETER VALIDATION WARNING:`);
          logger.warn(`   Rule: ${rule.name}`);
          logger.warn(`   Formula: ${rule.rule}`);
          logger.warn(`   Message: ${errorMessage}`);
          warnings.push(validationError);
        } else if (severity === 'info') {
          logger.info(`\n ℹ️ CROSS-PARAMETER VALIDATION INFO:`);
          logger.info(`   Rule: ${rule.name}`);
          logger.info(`   Message: ${errorMessage}`);
          // Info messages don't block validation, just log them
        }

      } catch (err) {
        logger.error(`❌ Error processing cross-parameter rule '${rule.name}': ${err.message}`);
        logger.error(`   Stack: ${err.stack}`);
        // Don't throw - continue with other rules
      }
    }

    logger.info(`\n🔍 ========== CROSS-PARAMETER VALIDATION COMPLETE ==========\n`);
  }
}