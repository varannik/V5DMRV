import logger from "../../logger.js";

export class SchemaParser {
    constructor(schema) {
        this.schema = schema;
        this.parsedSchema = this.parseSchema();
    }

    parseSchema() {
        return {
            rawSchema: this.schema,
            metadata: this.parseMetadata(),
            constants: this.parseConstants(),
            processingConfig: this.parseProcessingConfig(),
            validationConfig: this.parseValidationConfig(),
            calculationConfig: this.parseCalculationConfig(),
            formulaConfig: this.parseFormulaConfig(),
            requiredData: this.parseRequiredData(),
            calculations: this.parseCalculations(),
            assetRequirements: this.parseAssetRequirements(),
            qualityAssurance: this.parseQualityAssurance(),
            eligibilityCriteria: this.parseEligibilityCriteria(),
            performanceBenchmarks: this.parsePerformanceBenchmarks(),
            reportingRequirements: this.parseReportingRequirements()
        };
    }

    parseMetadata() {
        return {
            code: this.schema.methodology?.code,
            name: this.schema.methodology?.name,
            version: this.schema.methodology?.version,
            standard: this.schema.methodology?.standard,
            category: this.schema.methodology?.category
        };
    }

    parseConstants() {
        const constants = this.schema.constants || {};
        logger.debug(`Parsed ${Object.keys(constants).length} constants from schema`);
        return constants;
    }

    parseProcessingConfig() {
        const config = this.schema.processing_configuration;
        
        if (!config) {
            logger.warn('Missing processing_configuration in YAML - using defaults');
            return {
                measurement_aggregation: {
                    default_bucket_size: 'hour',
                    allowed_bucket_sizes: ['second', 'minute', 'hour', 'day'],
                    duplicate_handling: 'latest',
                    min_measurements_per_bucket: 1,
                    allow_partial_buckets: true
                },
                calculation_mode: 'sequential',
                error_handling: 'continue',
                allowed_error_strategies: ['stop', 'skip', 'continue']
            };
        }

        // Fill in missing sub-sections with defaults
        if (!config.measurement_aggregation) {
            config.measurement_aggregation = {
                default_bucket_size: 'hour',
                allowed_bucket_sizes: ['second', 'minute', 'hour', 'day'],
                duplicate_handling: 'latest',
                min_measurements_per_bucket: 1,
                allow_partial_buckets: true
            };
        } else {
            // Ensure allowed_bucket_sizes exists
            if (!config.measurement_aggregation.allowed_bucket_sizes) {
                config.measurement_aggregation.allowed_bucket_sizes = ['second', 'minute', 'hour', 'day'];
            }
        }

        // Ensure allowed_error_strategies exists
        if (!config.allowed_error_strategies) {
            config.allowed_error_strategies = ['stop', 'skip', 'continue'];
        }
        
        logger.debug('Parsed processing configuration (with defaults where needed)');
        return config;
    }

    parseValidationConfig() {
        const config = this.schema.validation_configuration;
        
        if (!config) {
            logger.warn('Missing validation_configuration in YAML - using defaults');
            return {
                critical_categories: ['fluid_data', 'energy_emissions'],
                non_critical_categories: ['administrative_data', 'quality_control', 'infrastructure_data'],
                strict_mode: false,
                fail_on_warnings: false,
                required_data_completeness: 0.95
            };
        }

        // Ensure critical arrays exist
        if (!config.critical_categories || !Array.isArray(config.critical_categories)) {
            config.critical_categories = ['fluid_data', 'energy_emissions'];
        }

        if (!config.non_critical_categories || !Array.isArray(config.non_critical_categories)) {
            config.non_critical_categories = ['administrative_data', 'quality_control', 'infrastructure_data'];
        }
        
        logger.debug('Parsed validation configuration');
        return config;
    }

    parseCalculationConfig() {
        const config = this.schema.calculation_configuration;
        
        if (!config) {
            logger.warn('Missing calculation_configuration in YAML - using intelligent defaults');
            
            // Try to infer primary result step from calculation equations
            const equations = this.schema.calculation_equations || [];
            let primaryResultStep = 'net_co2_removal'; // Default
            
            // Look for equations with 'net' and 'removal' in the name
            const netRemovalEq = equations.find(eq => 
                eq.name && (
                    eq.name.toLowerCase().includes('net') && 
                    (eq.name.toLowerCase().includes('removal') || eq.name.toLowerCase().includes('capture'))
                )
            );
            
            if (netRemovalEq) {
                primaryResultStep = netRemovalEq.name;
                logger.info(`Inferred primary_result_step: ${primaryResultStep}`);
            }
            
            return {
                primary_result_step: primaryResultStep,
                summary_fields: equations.map(eq => eq.name).slice(0, 4),
                result_aggregation: 'sum',
                time_series_output: true
            };
        }
        
        // Ensure primary_result_step exists
        if (!config.primary_result_step) {
            const equations = this.schema.calculation_equations || [];
            const netRemovalEq = equations.find(eq => 
                eq.name && eq.name.toLowerCase().includes('net')
            );
            config.primary_result_step = netRemovalEq ? netRemovalEq.name : 'net_co2_removal';
            logger.warn(`Inferred primary_result_step: ${config.primary_result_step}`);
        }
        
        logger.debug('Parsed calculation configuration');
        return config;
    }

    parseFormulaConfig() {
        const config = this.schema.formula_configuration;
        
        const defaultConfig = {
            math_functions: [
                'sin', 'cos', 'tan', 'log', 'sqrt', 'abs', 'min', 'max',
                'pow', 'exp', 'floor', 'ceil', 'round'
            ],
            exclude_from_dependency_extraction: []
        };
        
        if (!config) {
            logger.debug('Using default formula configuration');
            return defaultConfig;
        }
        
        // Merge with defaults
        return {
            math_functions: config.math_functions || defaultConfig.math_functions,
            exclude_from_dependency_extraction: config.exclude_from_dependency_extraction || []
        };
    }

    parseRequiredData() {
        const allParameters = new Map();
        const requiredData = this.schema.required_data || {};

        Object.entries(requiredData).forEach(([category, parameters]) => {
            if (Array.isArray(parameters)) {
                parameters.forEach(param => {
                    allParameters.set(param.parameter, {
                        ...param,
                        category: param.category || category, // Use param.category if exists, fallback to parent key
                        dependencies: this.extractDependencies(param)
                    });
                });
            }
        });

        logger.debug(`Parsed ${allParameters.size} parameters from required_data`);
        return allParameters;
    }

    parseCalculations() {
        const equations = this.schema.calculation_equations || [];
        
        return equations.map((eq, index) => ({
            name: eq.name,
            formula: eq.formula,
            unit: eq.unit || null,
            output_type: eq.output_type || null,
            description: eq.description || null,
            parameters: eq.parameters || {},
            validation: eq.validation || {},
            apply_buffer: eq.apply_buffer !== undefined ? eq.apply_buffer : null, // null = not specified
            buffer_source: eq.buffer_source || null,
            order: index,
            dependencies: this.extractFormulaDependencies(eq.formula),
            outputs: this.extractFormulaOutputs(eq.formula)
        }));
    }

    parseAssetRequirements() {
        const assets = this.schema.asset_requirements?.required_asset_types || [];
        return assets.map(asset => ({
            type: asset.asset_type,
            parameters: asset.parameters || [],
            specifications: asset.specifications || {}
        }));
    }

    parseQualityAssurance() {
        const qa = this.schema.quality_assurance || {};
        return {
            enabledChecks: qa.enabled_checks || [
                'measurement_uncertainty', 
                'data_completeness', 
                'data_gaps', 
                'verification_requirements'
            ],
            measurementUncertainty: qa.measurement_uncertainty || {},
            verificationRequirements: qa.verification_requirements || {},
            dataManagement: qa.data_management || {},
            bufferAndPermanence: qa.buffer_and_permanence || {}
        };
    }

    parseEligibilityCriteria() {
        return this.schema.eligibility_criteria || {};
    }

    parsePerformanceBenchmarks() {
        return this.schema.performance_benchmarks || {};
    }

    parseReportingRequirements() {
        return this.schema.reporting_requirements || {};
    }

    extractDependencies(parameter) {
        const deps = [];
        
        if (parameter.calculation_method) {
            deps.push(parameter.calculation_method);
        }
        
        if (parameter.formula) {
            deps.push(...this.extractFormulaDependencies(parameter.formula));
        }
        
        return deps;
    }

    extractFormulaDependencies(formula) {
        if (!formula) return [];
        
        const variables = formula.match(/[a-zA-Z_][a-zA-Z0-9_]*/g) || [];
        
        const formulaConfig = this.parsedSchema?.formulaConfig || this.parseFormulaConfig();
        const mathKeywords = formulaConfig.math_functions || [];
        const excludeList = formulaConfig.exclude_from_dependency_extraction || [];
        
        const allExclusions = [...mathKeywords, ...excludeList];
        
        return [...new Set(variables.filter(v => 
            !allExclusions.includes(v.toLowerCase()) && isNaN(parseFloat(v))
        ))];
    }

    extractFormulaOutputs(formula) {
        if (!formula || !formula.includes('=')) {
            return [];
        }
        
        const [lhs] = formula.split('=').map(s => s.trim());
        return [lhs];
    }

    getParameterDefinition(parameterName) {
        return this.parsedSchema.requiredData.get(parameterName);
    }

    getAllParameters() {
        return Array.from(this.parsedSchema.requiredData.values());
    }

    getCalculationOrder() {
        const calculations = this.parsedSchema.calculations;
        const sorted = [];
        const visited = new Set();
        const visiting = new Set();

        const visit = (calc) => {
            if (visited.has(calc.name)) return;
            if (visiting.has(calc.name)) {
                throw new Error(`Circular dependency detected in calculation: ${calc.name}`);
            }

            visiting.add(calc.name);

            calc.dependencies.forEach(dep => {
                const depCalc = calculations.find(c => 
                    c.outputs.includes(dep) || c.name === dep
                );
                if (depCalc) {
                    visit(depCalc);
                }
            });

            visiting.delete(calc.name);
            visited.add(calc.name);
            sorted.push(calc);
        };

        calculations.forEach(calc => visit(calc));
        return sorted;
    }
}