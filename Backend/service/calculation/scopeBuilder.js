
import { evaluate } from 'mathjs';
import logger from '../../logger.js';

export class ScopeBuilder {
    constructor(schemaParser) {
        this.schemaParser = schemaParser;
    }

    buildScope(measurements, bucketStartTime, bucketEndTime) {
        const scope = {};
        const parameterMap = this.schemaParser.parsedSchema.requiredData;

        logger.debug(`Building scope with ${measurements.length} measurements`);

        // Load constants from schema
        const constants = this.schemaParser.parsedSchema.constants || {};
        Object.entries(constants).forEach(([name, def]) => {
            scope[name] = def.value;
            logger.debug(`Added constant from schema: ${name} = ${def.value}`);
        });

        // Group measurements by parameter to handle duplicates
        const measurementsByParam = measurements.reduce((acc, m) => {
            if (!acc[m.parameter]) {
                acc[m.parameter] = [];
            }
            acc[m.parameter].push(m);
            return acc;
        }, {});

        logger.debug(`Grouped measurements into ${Object.keys(measurementsByParam).length} unique parameters`);

        // Process each parameter (taking latest measurement if multiple exist)
        Object.entries(measurementsByParam).forEach(([parameter, paramMeasurements]) => {
            try {
                paramMeasurements.sort((a, b) => {
                    const dateA = new Date(a.timestamp);
                    const dateB = new Date(b.timestamp);
                    return dateB - dateA;
                });
                
                const latestMeasurement = paramMeasurements[0];
                
                if (paramMeasurements.length > 1) {
                    logger.warn(`Multiple measurements for ${parameter} in same time bucket. Using latest from ${latestMeasurement.timestamp}. Total count: ${paramMeasurements.length}`);
                }
                
                const paramDef = parameterMap.get(parameter);
                
                if (!paramDef) {
                    logger.debug(`Parameter not in schema: ${parameter} = ${latestMeasurement.value}`);
                    scope[parameter] = this.parseValue(latestMeasurement.value);
                    return;
                }

                const parsedValue = this.parseValueByType(
                    latestMeasurement.value,
                    paramDef.data_type
                );
                
                scope[parameter] = parsedValue;
                logger.debug(`Parsed: ${parameter} = ${parsedValue} (${paramDef.data_type})`);

            } catch (error) {
                logger.error(`ERROR parsing ${parameter}: ${error.message}. Value was: "${paramMeasurements[0].value}"`);
            }
        });

        logger.info(`Initial scope built with ${Object.keys(scope).length} parameters: ${Object.keys(scope).join(', ')}`);

        this.applyDefaults(scope, parameterMap);
        this.calculateDerivedParameters(scope, parameterMap);

        // Normalize time periods if bucket times provided
        if (bucketStartTime && bucketEndTime) {
            this.normalizeTimePeriods(scope, parameterMap, bucketStartTime, bucketEndTime);
        } else {
            logger.debug('No time bucket provided - skipping time period normalization');
        }

        logger.info(`Final scope has ${Object.keys(scope).length} parameters`);
        logger.debug(`Final scope values:`, scope);

        return scope;
    }

    normalizeTimePeriods(scope, parameterMap, startTime, endTime) {
        const periodHours = this.calculatePeriodHours(startTime, endTime);
        logger.info(`Normalizing measurements to hourly rates (period: ${periodHours.toFixed(2)} hours)`);

        let normalizedCount = 0;

        parameterMap.forEach((paramDef, paramName) => {
            if (scope[paramName] === undefined || scope[paramName] === null) return;
            if (paramDef.data_type !== 'numeric') return;

            const isRate = this.isRateParameter(paramName, paramDef);
            const originalValue = scope[paramName];

            if (!isRate && this.shouldNormalize(paramDef)) {
                // Convert total to hourly rate
                scope[paramName] = originalValue / periodHours;
                normalizedCount++;
                logger.info(`✓ Normalized ${paramName}: ${originalValue} (total) → ${scope[paramName].toFixed(4)}/hr (rate)`);
            } else if (isRate) {
                logger.debug(`✓ Kept ${paramName} as rate: ${originalValue}/hr`);
            }
        });

        if (normalizedCount > 0) {
            logger.info(`Time normalization complete: ${normalizedCount} parameters converted to hourly rates`);
        } else {
            logger.info('No time normalization needed - all parameters already in correct format');
        }
    }

    isRateParameter(paramName, paramDef) {
        const unit = paramDef.unit?.toLowerCase() || '';
        
        const rateIndicators = [
            '/hr', '/h', 'per hour', '/hour',
            '/day', '/d', 'per day',
            '/year', '/yr', 'per year',
            '/min', '/minute', 'per minute',
            '/sec', '/second', 'per second'
        ];
        
        const isRate = rateIndicators.some(indicator => unit.includes(indicator));
        
        if (isRate) {
            logger.debug(`${paramName} identified as RATE (unit: ${unit})`);
        }
        
        return isRate;
    }

    shouldNormalize(paramDef) {
        const shouldNorm = paramDef.frequency === 'continuous' || 
                          paramDef.frequency === 'hourly' ||
                          paramDef.frequency === 'monthly' ||
                          paramDef.frequency === 'annual';
        
        const dontNormalize = paramDef.frequency === 'constant' || 
                             paramDef.frequency === 'calculated';
        
        return shouldNorm && !dontNormalize;
    }

    calculatePeriodHours(startTime, endTime) {
        let start, end;

        if (typeof startTime === 'string') {
            start = new Date(startTime);
        } else if (startTime instanceof Date) {
            start = startTime;
        } else {
            logger.error(`Invalid startTime type: ${typeof startTime}`);
            return 1;
        }

        if (typeof endTime === 'string') {
            end = new Date(endTime);
        } else if (endTime instanceof Date) {
            end = endTime;
        } else {
            logger.error(`Invalid endTime type: ${typeof endTime}`);
            return 1;
        }

        const hours = (end - start) / (1000 * 60 * 60);
        
        if (hours <= 0) {
            logger.error(`Invalid time period: ${hours} hours (start: ${start}, end: ${end})`);
            return 1;
        }

        return hours;
    }

    parseValue(value) {
        if (value === null || value === undefined) return null;
        
        if (typeof value === 'string') {
            const trimmed = value.trim();
            
            if (!isNaN(parseFloat(trimmed)) && isFinite(trimmed)) {
                return parseFloat(trimmed);
            }
            
            return trimmed;
        }
        
        if (typeof value === 'number') return value;
        
        return value;
    }

    parseValueByType(value, dataType) {
        if (value === null || value === undefined) return null;

        switch (dataType) {
            case 'numeric':
                return this.parseNumeric(value);
            case 'boolean':
                return this.parseBoolean(value);
            case 'categorical':
            case 'text':
                return String(value);
            default:
                return this.parseValue(value);
        }
    }

    parseNumeric(value) {
        if (typeof value === 'number') return value;
        
        if (typeof value === 'string') {
            const trimmed = value.trim();
            const parsed = parseFloat(trimmed);
            
            if (isNaN(parsed)) {
                throw new Error(`Cannot parse numeric value: ${value}`);
            }
            
            return parsed;
        }
        
        throw new Error(`Cannot parse numeric value of type ${typeof value}: ${value}`);
    }

    parseBoolean(value) {
        if (typeof value === 'boolean') return value;
        
        if (typeof value === 'string') {
            const lower = value.trim().toLowerCase();
            if (lower === 'true' || lower === '1') return true;
            if (lower === 'false' || lower === '0') return false;
        }
        
        if (value === 1 || value === '1') return true;
        if (value === 0 || value === '0') return false;
        
        throw new Error(`Cannot parse boolean value: ${value}`);
    }

    applyDefaults(scope, parameterMap) {
        let defaultsApplied = 0;
        
        parameterMap.forEach((paramDef, paramName) => {
            if (scope[paramName] !== undefined && scope[paramName] !== null) {
                return;
            }

            const defaultValue = paramDef.validation?.default_value;
            if (defaultValue !== undefined) {
                scope[paramName] = defaultValue;
                defaultsApplied++;
                logger.info(`Applied default: ${paramName} = ${defaultValue}`);
            }
        });

        if (defaultsApplied > 0) {
            logger.info(`Applied ${defaultsApplied} default values`);
        }
    }

    calculateDerivedParameters(scope, parameterMap) {
        let derivedCalculated = 0;
        
        parameterMap.forEach((paramDef, paramName) => {
            if (scope[paramName] !== undefined && scope[paramName] !== null) {
                return;
            }

            if (paramDef.derivation_formula) {
                try {
                    const value = this.evaluateDerivation(
                        paramDef.derivation_formula,
                        scope
                    );
                    scope[paramName] = value;
                    derivedCalculated++;
                    logger.info(`Calculated derived: ${paramName} = ${value} using formula: ${paramDef.derivation_formula}`);
                } catch (error) {
                    logger.warn(`Failed to derive ${paramName}: ${error.message}`);
                }
            }
        });

        if (derivedCalculated > 0) {
            logger.info(`Calculated ${derivedCalculated} derived parameters`);
        }
    }

    evaluateDerivation(formula, scope) {
        return evaluate(formula, scope);
    }
}