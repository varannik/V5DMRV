
export class QualityAssurance {
    constructor(schemaParser) {
        this.schemaParser = schemaParser;
        this.qa = schemaParser.parsedSchema.qualityAssurance;
    }

    performQualityChecks(scope, results, measurements) {
        const checks = {
            passed: true,
            results: [],
            recommendations: []
        };

        // ✅ Use enabled_checks from schema
        const enabledChecks = this.qa.enabledChecks || [
            'measurement_uncertainty',
            'data_completeness',
            'data_gaps',
            'verification_requirements'
        ];

        if (enabledChecks.includes('measurement_uncertainty')) {
            this.checkMeasurementUncertainty(scope, checks);
        }
        
        if (enabledChecks.includes('data_completeness')) {
            this.checkDataCompleteness(measurements, checks);
        }
        
        if (enabledChecks.includes('data_gaps')) {
            this.checkDataManagement(measurements, checks);
        }
        
        if (enabledChecks.includes('verification_requirements')) {
            this.checkVerificationRequirements(checks);
        }

        return checks;
    }

    checkMeasurementUncertainty(scope, checks) {
        const uncertainty = this.qa.measurementUncertainty || {};

        Object.entries(uncertainty).forEach(([param, requirements]) => {
            const value = scope[param];
            if (value === undefined) return;

            const check = {
                parameter: param,
                type: 'measurement_uncertainty',
                status: 'pass'
            };

            if (requirements.maximum_acceptable) {
                const threshold = this.parsePercentage(requirements.maximum_acceptable);
                check.threshold = threshold;
                check.message = `Uncertainty should not exceed ${requirements.maximum_acceptable}`;
            }

            checks.results.push(check);
        });
    }

    checkDataCompleteness(measurements, checks) {
        const dataManagement = this.qa.dataManagement || {};
        const requiredCompleteness = dataManagement.data_completeness_threshold || 0.95;

        const parameterCounts = new Map();
        measurements.forEach(m => {
            parameterCounts.set(
                m.parameter,
                (parameterCounts.get(m.parameter) || 0) + 1
            );
        });

        const totalExpectedMeasurements = measurements.length;
        const actualMeasurements = measurements.filter(m => 
            m.value !== null && m.value !== undefined
        ).length;

        const completeness = actualMeasurements / totalExpectedMeasurements;

        const check = {
            type: 'data_completeness',
            completeness: completeness,
            required: requiredCompleteness,
            status: completeness >= requiredCompleteness ? 'pass' : 'fail'
        };

        if (check.status === 'fail') {
            checks.passed = false;
            check.message = `Data completeness (${(completeness * 100).toFixed(2)}%) below required threshold (${(requiredCompleteness * 100).toFixed(2)}%)`;
        }

        checks.results.push(check);
    }

    checkDataManagement(measurements, checks) {
        const dataManagement = this.qa.dataManagement || {};

        if (dataManagement.maximum_acceptable_data_gap) {
            const sorted = [...measurements].sort((a, b) => 
                a.timestamp.getTime() - b.timestamp.getTime()
            );

            let maxGap = 0;
            for (let i = 1; i < sorted.length; i++) {
                const gap = (sorted[i].timestamp.getTime() - sorted[i-1].timestamp.getTime()) / (1000 * 60 * 60);
                maxGap = Math.max(maxGap, gap);
            }

            const check = {
                type: 'data_gaps',
                max_gap_hours: maxGap,
                allowed_gap_hours: dataManagement.maximum_acceptable_data_gap,
                status: maxGap <= dataManagement.maximum_acceptable_data_gap ? 'pass' : 'fail'
            };

            if (check.status === 'fail') {
                checks.passed = false;
                check.message = `Maximum data gap (${maxGap.toFixed(2)}h) exceeds allowed gap (${dataManagement.maximum_acceptable_data_gap}h)`;
            }

            checks.results.push(check);
        }
    }

    checkVerificationRequirements(checks) {
        const verification = this.qa.verificationRequirements || {};

        if (verification.third_party_verification) {
            checks.recommendations.push({
                type: 'verification',
                message: 'Third-party verification required',
                requirement: verification.minimum_verifier_accreditation || 'ISO_14065_or_equivalent'
            });
        }

        if (verification.verification_frequency) {
            checks.recommendations.push({
                type: 'verification_frequency',
                message: `Verification required: ${verification.verification_frequency}`,
                frequency: verification.verification_frequency
            });
        }
    }

    parsePercentage(value) {
        if (typeof value === 'string' && value.includes('%')) {
            return parseFloat(value.replace('%', '')) / 100;
        }
        if (typeof value === 'number' && value > 1) {
            return value / 100;
        }
        return value;
    }
}