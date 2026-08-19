
import { CalculationEngine } from "../service/calculation/calculationEngine.js";
import { loadMethodologySchema, listAvailableMethodologies } from "../service/methodologyLoader.js"; 
import { SchemaParser } from "../service/calculation/schemaParser.js"; 
import { getCalculationJob, getCalculationResults } from "../service/database.js";
import logger from "../logger.js";

const calculate = async (req, res) => {
    const { subprojectId, methodologyCode, startTime, endTime, options = {} } = req.body;
  
    try {
        const startDate = new Date(startTime);
        const endDate = new Date(endTime);

        if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
            logger.warn("Invalid date format", { startTime, endTime });
            return res.status(400).json({ 
                error: "Invalid date format for startTime or endTime." 
            });
        }

        try {
            const engine = new CalculationEngine(
                methodologyCode,
                subprojectId,
                startDate,
                endDate
            );
            logger.info("Detected methodology code :",{methodologyCode});

            engine.runCalculation()
                .then((result) => {
                    logger.info(`Calculation job finished`, {
                        jobId: result.jobId,
                        message: result.message,
                        summary: result.summary
                    });
                })
                .catch((error) => {
                    logger.error(`Background calculation job failed`, {
                        jobId: engine.jobId,
                        error: error.message,
                        stack: error.stack
                    });
                });

            res.status(202).json({
                message: "Calculation job accepted and is running in the background.",
                jobId: engine.jobId,
                methodology: engine.metadata,
                estimatedCompletionTime: "2-3 minutes"
            });

        } catch (error) {
            logger.error("Failed to initialize calculation engine", {
                error: error.message,
                stack: error.stack
            });
            return res.status(400).json({ 
                error: error.message,
                details: "Invalid methodology code or configuration error"
            });
        }
    } catch (error) {
        logger.error("Unexpected error in /api/calculate endpoint", {
            error: error.message,
            stack: error.stack
        });
        res.status(500).json({ 
            error: "An internal server error occurred.",
            message: error.message
        });
    }
};

const getJobStatus = async (req, res) => {
    const { jobId } = req.params;

    try {
        const job = await getCalculationJob(jobId);
        
        if (!job) {
            return res.status(404).json({ error: "Job not found" });
        }

        res.json({
            jobId: job.job_id,
            status: job.status,
            methodology: job.methodology_mapping_id,
            timeRange: {
                start: job.time_range_start,
                end: job.time_range_end
            },
            inputParameters: job.input_parameters
        });

    } catch (error) {
        logger.error("Error fetching job status", {
            jobId,
            error: error.message
        });
        res.status(500).json({ error: "Failed to fetch job status" });
    }
};

const getResults = async (req, res) => {
    const { jobId } = req.params;
    const { page = 1, limit = 100 } = req.query;

    try {
        const results = await getCalculationResults(jobId, {
            page: parseInt(page),
            limit: parseInt(limit)
        });

        res.json({
            jobId,
            page: parseInt(page),
            limit: parseInt(limit),
            total: results.total,
            results: results.data
        });

    } catch (error) {
        logger.error("Error fetching results", {
            jobId,
            error: error.message
        });
        res.status(500).json({ error: "Failed to fetch results" });
    }
};

const listMethodologies = async (req, res) => {
    try {
        const methodologies = listAvailableMethodologies();
        
        const details = methodologies.map(code => {
            try {
                const schema = loadMethodologySchema(code);
                return {
                    code: schema.methodology.code,
                    name: schema.methodology.name,
                    version: schema.methodology.version,
                    category: schema.methodology.category,
                    standard: schema.methodology.standard
                };
            } catch (error) {
                logger.warn(`Failed to load methodology ${code}`, { error: error.message });
                return null;
            }
        }).filter(Boolean);

        res.json({
            count: details.length,
            methodologies: details
        });

    } catch (error) {
        logger.error('Failed to list methodologies', { error: error.message });
        res.status(500).json({ error: 'Failed to list methodologies' });
    }
};

const getMethodologyDetails = async (req, res) => {
    const { code } = req.params;

    try {
        const schema = loadMethodologySchema(code);
        const parser = new SchemaParser(schema);
        const parsedSchema = parser.parsedSchema;

        res.json({
            metadata: parsedSchema.metadata,
            parameterCount: parsedSchema.requiredData.size,
            parameters: Array.from(parsedSchema.requiredData.values()).map(p => ({
                name: p.parameter,
                description: p.description,
                unit: p.unit,
                dataType: p.data_type,
                category: p.category,
                required: p.validation?.required || false
            })),
            calculationCount: parsedSchema.calculations.length,
            calculations: parsedSchema.calculations.map(c => ({
                name: c.name,
                formula: c.formula,
                unit: c.unit,
                dependencies: c.dependencies,
                outputs: c.outputs
            })),
            assetRequirements: parsedSchema.assetRequirements.map(a => ({
                type: a.type,
                parameters: a.parameters
            })),
            qualityAssurance: {
                verificationRequired: parsedSchema.qualityAssurance.verificationRequirements?.third_party_verification,
                minimumDataCompleteness: parsedSchema.qualityAssurance.dataManagement?.data_completeness_threshold
            },
            performanceBenchmarks: Object.keys(parsedSchema.performanceBenchmarks)
        });

    } catch (error) {
        logger.error(`Failed to get methodology details: ${code}`, { error: error.message });
        res.status(404).json({ 
            error: 'Methodology not found',
            code 
        });
    }
};

export const calculationController = {
    calculate,
    getJobStatus,
    getResults,
    listMethodologies,
    getMethodologyDetails
};