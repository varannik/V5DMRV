import { v4 as uuidv4 } from "uuid";
import { loadMethodologySchema } from "../methodologyLoader.js";
import { fetchMeasurements, saveCalculationTransaction } from "../database.js";
import logger from "../../logger.js";

import { SchemaParser } from "./schemaParser.js";
import { ScopeBuilder } from "./scopeBuilder.js";
import { ValidationEngine } from "./validationEngine.js";
import { FormulaEvaluator } from "./formulaEvaluator.js";
import { QualityAssurance } from "./qualityAssurance.js";
import { EligibilityChecker } from "./eligibilityChecker.js";
import { PerformanceBenchmark } from "./performanceBenchmark.js";

export class CalculationEngine {
    constructor(methodologyCode, subprojectId, startTime, endTime) {
        const rawSchema = loadMethodologySchema(methodologyCode);
        this.schemaParser = new SchemaParser(rawSchema);
        
        this.scopeBuilder = new ScopeBuilder(this.schemaParser);
        this.validationEngine = new ValidationEngine(this.schemaParser);
        this.formulaEvaluator = new FormulaEvaluator(this.schemaParser);
        this.qualityAssurance = new QualityAssurance(this.schemaParser);
        this.eligibilityChecker = new EligibilityChecker(this.schemaParser);
        this.performanceBenchmark = new PerformanceBenchmark(this.schemaParser);
        
        this.subprojectId = subprojectId;
        this.startTime = startTime;
        this.endTime = endTime;
        this.jobId = uuidv4();
        this.metadata = this.schemaParser.parsedSchema.metadata;
        
        // Configuration is now guaranteed to exist due to schemaParser defaults
        this.processingConfig = this.schemaParser.parsedSchema.processingConfig;
        this.calculationConfig = this.schemaParser.parsedSchema.calculationConfig;
        
        logger.info('CalculationEngine initialized', {
            jobId: this.jobId,
            methodology: this.metadata.code,
            version: this.metadata.version,
            bucketSize: this.processingConfig.measurement_aggregation.default_bucket_size,
            primaryResultStep: this.calculationConfig.primary_result_step
        });
    }

    async runCalculation() {
        logger.info(`Starting calculation`, {
            jobId: this.jobId,
            methodology: this.metadata.code,
            version: this.metadata.version,
            subprojectId: this.subprojectId
        });

        try {
            const allMeasurements = await fetchMeasurements(
                this.subprojectId,
                this.startTime,
                this.endTime
            );

            if (allMeasurements.length === 0) {
                return this.handleNoMeasurements();
            }

            const uniqueParams = [...new Set(allMeasurements.map(m => m.parameter))];
            logger.info(`Received ${allMeasurements.length} measurements`, {
                parameters: uniqueParams,
                timeRange: `${this.startTime} to ${this.endTime}`
            });

            const bucketSize = this.processingConfig.measurement_aggregation.default_bucket_size;
            const groupedMeasurements = this.groupMeasurementsByTimeBucket(allMeasurements, bucketSize);
            
            logger.info(`Grouped measurements by time bucket`, {
                bucketSize: bucketSize,
                bucketCount: Object.keys(groupedMeasurements).length
            });

            const allResults = [];
            const allValidations = [];
            const allQualityChecks = [];
            const allEligibilityChecks = [];
            const allPerformanceEvaluations = [];

            for (const [timeBucket, measurements] of Object.entries(groupedMeasurements)) {
                logger.info(`Processing time bucket: ${timeBucket}`, {
                    measurementCount: measurements.length,
                    uniqueParameters: [...new Set(measurements.map(m => m.parameter))]
                });

                try {
                    const bucketStartTime = new Date(timeBucket);
                    const bucketEndTime = this.calculateBucketEndTime(bucketStartTime, bucketSize);

                    const timestampResults = await this.processTimestamp(
                        timeBucket,
                        measurements,
                        bucketStartTime,
                        bucketEndTime
                    );

                    allResults.push(...timestampResults.results);
                    allValidations.push(timestampResults.validation);
                    allQualityChecks.push(timestampResults.qualityCheck);
                    allEligibilityChecks.push(timestampResults.eligibility);
                    allPerformanceEvaluations.push(timestampResults.performance);

                    logger.info(`✓ Processed time bucket ${timeBucket}`, {
                        resultsGenerated: timestampResults.results.length
                    });

                } catch (error) {
                    logger.error(`✗ Failed processing time bucket ${timeBucket}`, {
                        error: error.message,
                        stack: error.stack
                    });
                    
                    const errorHandling = this.processingConfig.error_handling;
                    
                    if (errorHandling === 'stop') {
                        logger.error('Error handling strategy is "stop" - terminating calculation');
                        throw error;
                    } else if (errorHandling === 'skip') {
                        logger.warn('Error handling strategy is "skip" - skipping this bucket');
                        continue;
                    } else {
                        logger.warn('Error handling strategy is "continue" - continuing with next bucket');
                        continue;
                    }
                }
            }

            if (allResults.length === 0) {
                logger.error(`NO RESULTS GENERATED!`, {
                    totalBuckets: Object.keys(groupedMeasurements).length,
                    allBucketsFailed: true
                });
                return this.handleNoResults();
            }

            await this.saveTransaction(allMeasurements, allResults, {
                validations: allValidations,
                qualityChecks: allQualityChecks,
                eligibilityChecks: allEligibilityChecks,
                performanceEvaluations: allPerformanceEvaluations
            });

            logger.info(`✓ Calculation completed successfully`, {
                jobId: this.jobId,
                resultsCount: allResults.length,
                bucketsProcessed: Object.keys(groupedMeasurements).length
            });

            return {
                jobId: this.jobId,
                message: "Calculation completed and results saved successfully.",
                summary: this.generateSummary(allResults, allValidations, allQualityChecks)
            };

        } catch (error) {
            logger.error(`CALCULATION FAILED`, {
                jobId: this.jobId,
                error: error.message,
                stack: error.stack
            });
            throw error;
        }
    }

    calculateBucketEndTime(startTime, bucketSize) {
        const endTime = new Date(startTime);
        
        switch(bucketSize) {
            case 'hour':
                endTime.setHours(endTime.getHours() + 1);
                break;
            case 'day':
                endTime.setDate(endTime.getDate() + 1);
                break;
            case 'minute':
                endTime.setMinutes(endTime.getMinutes() + 1);
                break;
            case 'second':
                endTime.setSeconds(endTime.getSeconds() + 1);
                break;
            default:
                endTime.setHours(endTime.getHours() + 1); // Default to hour
        }
        
        return endTime;
    }

    async processTimestamp(timestamp, measurements, bucketStartTime, bucketEndTime) {
        try {
            const scope = this.scopeBuilder.buildScope(measurements, bucketStartTime, bucketEndTime);

            logger.debug(`Built scope for timestamp ${timestamp}`, {
                scopeKeys: Object.keys(scope),
                scopeSize: Object.keys(scope).length
            });

            const validation = this.validationEngine.validateScope(scope, false);
            
            if (!validation.valid) {
                const errorMsg = validation.errors.join('; ');
                logger.error(`✗ Validation failed for timestamp ${timestamp}`, {
                    errors: validation.errors,
                    warnings: validation.warnings
                });
                throw new Error(`Validation failed: ${errorMsg}`);
            }

            if (validation.warnings.length > 0) {
                logger.warn(`Validation warnings for timestamp ${timestamp}`, {
                    warnings: validation.warnings
                });
            }

            logger.info(`Evaluating formulas for timestamp ${timestamp}`);
            const results = this.formulaEvaluator.evaluateAll(scope);

            logger.info(`✓ Formula evaluation completed for timestamp ${timestamp}`, {
                resultsCount: results.length
            });

            results.forEach(result => {
                result.job_id = this.jobId;
                result.result_id = uuidv4();
                result.timestamp = timestamp;
            });

            const resultValidation = this.validationEngine.validateCalculationResults(results, scope);

            if (!resultValidation.valid) {
                logger.warn(`Result validation warnings for timestamp ${timestamp}`, {
                    warnings: resultValidation.errors
                });
            }

            const qualityCheck = this.qualityAssurance.performQualityChecks(
                scope,
                results,
                measurements
            );

            const eligibility = this.eligibilityChecker.checkEligibility(scope, results);

            const performance = this.performanceBenchmark.evaluatePerformance(scope, results);

            return {
                results,
                validation: {
                    ...validation,
                    resultValidation
                },
                qualityCheck,
                eligibility,
                performance
            };

        } catch (error) {
            logger.error(`ERROR in processTimestamp for ${timestamp}`, {
                error: error.message,
                stack: error.stack
            });
            throw error;
        }
    }

    groupMeasurementsByTimeBucket(measurements, bucketSize) {
        return measurements.reduce((acc, m) => {
            let date;
            
            try {
                if (m.timestamp instanceof Date) {
                    date = new Date(m.timestamp);
                } else if (typeof m.timestamp === 'string') {
                    date = new Date(m.timestamp);
                    if (isNaN(date.getTime())) {
                        logger.error(`Invalid timestamp: ${m.timestamp}`, {
                            parameter: m.parameter
                        });
                        return acc;
                    }
                } else {
                    logger.error(`Unexpected timestamp type: ${typeof m.timestamp}`, {
                        parameter: m.parameter
                    });
                    return acc;
                }
                
                // Standard time bucketing operations
                switch(bucketSize) {
                    case 'hour':
                        date.setMinutes(0, 0, 0);
                        break;
                    case 'day':
                        date.setHours(0, 0, 0, 0);
                        break;
                    case 'minute':
                        date.setSeconds(0, 0);
                        break;
                    case 'second':
                        date.setMilliseconds(0);
                        break;
                    default:
                        logger.warn(`Unknown bucket size '${bucketSize}', using hour`);
                        date.setMinutes(0, 0, 0);
                }
                
                const bucketKey = date.toISOString();
                
                if (!acc[bucketKey]) {
                    acc[bucketKey] = [];
                }
                acc[bucketKey].push(m);
                
                logger.debug(`Bucketed measurement`, {
                    parameter: m.parameter,
                    originalTimestamp: m.timestamp,
                    bucketKey: bucketKey,
                    bucketSize: bucketSize
                });
                
            } catch (error) {
                logger.error(`Error bucketing measurement`, {
                    error: error.message,
                    parameter: m.parameter,
                    timestamp: m.timestamp
                });
            }
            
            return acc;
        }, {});
    }

    async saveTransaction(measurements, results, additionalData) {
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
            record_count: measurements.length,
        };

        const job = {
            job_id: this.jobId,
            subproject_id: this.subprojectId,
            methodology_code: this.metadata.code,
            methodology_version: this.metadata.version,
            time_range_start: this.startTime,
            time_range_end: this.endTime,
            status: "completed",
            input_parameters: {},
            validation_summary: this.summarizeValidations(additionalData.validations),
            quality_summary: this.summarizeQualityChecks(additionalData.qualityChecks),
            eligibility_summary: this.summarizeEligibility(additionalData.eligibilityChecks),
            performance_summary: this.summarizePerformance(additionalData.performanceEvaluations)
        };

        await saveCalculationTransaction(job, dataSource, results);
        
        logger.info('Transaction saved to database', {
            jobId: this.jobId,
            resultsCount: results.length,
            measurementsCount: measurements.length
        });
    }

    handleNoMeasurements() {
        logger.warn("No measurements found in specified time range", {
            jobId: this.jobId,
            subprojectId: this.subprojectId,
            timeRange: `${this.startTime} to ${this.endTime}`
        });
        return {
            jobId: this.jobId,
            message: "Calculation job created, but no measurements were found in the specified range.",
        };
    }

    handleNoResults() {
        logger.warn("No calculation results generated", {
            jobId: this.jobId
        });
        return {
            jobId: this.jobId,
            message: "Calculation completed but no results were generated.",
        };
    }

    generateSummary(results, validations, qualityChecks) {
        const primaryResultStep = this.calculationConfig.primary_result_step;
        const primaryResult = results.find(r => r.calculation_step === primaryResultStep);

        if (!primaryResult) {
            logger.warn(`Primary result step '${primaryResultStep}' not found in results`, {
                availableSteps: results.map(r => r.calculation_step)
            });
        }

        const summaryFields = this.calculationConfig.summary_fields || [];
        
        const summary = {
            total_calculations: results.length,
            primary_result: {
                step: primaryResultStep,
                value: primaryResult?.calculated_value || 0,
                unit: primaryResult?.unit || null
            },
            validation_passed: validations.every(v => v.valid),
            quality_passed: qualityChecks.every(q => q.passed)
        };

        if (summaryFields.length > 0) {
            summary.additional_fields = {};
            
            for (const field of summaryFields) {
                const fieldResult = results.find(r => r.calculation_step === field);
                if (fieldResult) {
                    summary.additional_fields[field] = {
                        value: fieldResult.calculated_value,
                        unit: fieldResult.unit
                    };
                }
            }
        }

        return summary;
    }

    summarizeValidations(validations) {
        return {
            total_checks: validations.length,
            passed: validations.filter(v => v.valid).length,
            failed: validations.filter(v => !v.valid).length,
            warnings: validations.reduce((sum, v) => sum + (v.warnings?.length || 0), 0)
        };
    }

    summarizeQualityChecks(qualityChecks) {
        return {
            total_checks: qualityChecks.length,
            passed: qualityChecks.filter(q => q.passed).length,
            failed: qualityChecks.filter(q => !q.passed).length
        };
    }

    summarizeEligibility(eligibilityChecks) {
        return {
            eligible: eligibilityChecks.every(e => e.eligible),
            failures: eligibilityChecks.reduce((sum, e) => sum + (e.failures?.length || 0), 0)
        };
    }

    summarizePerformance(performanceEvaluations) {
        const ratings = performanceEvaluations.map(p => p.overall_rating);
        const bestPractice = ratings.filter(r => r === 'best_practice').length;
        const acceptable = ratings.filter(r => r === 'acceptable').length;
        
        return {
            total_evaluations: performanceEvaluations.length,
            best_practice_count: bestPractice,
            acceptable_count: acceptable,
            below_minimum_count: ratings.filter(r => r === 'below_minimum').length
        };
    }
}