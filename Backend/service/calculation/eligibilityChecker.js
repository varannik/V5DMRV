
export class EligibilityChecker {
    constructor(schemaParser) {
        this.schemaParser = schemaParser;
        this.criteria = schemaParser.parsedSchema.eligibilityCriteria;
    }

    checkEligibility(scope, results) {
        const eligibility = {
            eligible: true,
            checks: [],
            failures: []
        };

        this.checkSourceEligibility(scope, eligibility);
        this.checkAdditionality(scope, eligibility);
        this.checkStorageSiteRequirements(scope, results, eligibility);

        return eligibility;
    }

    checkSourceEligibility(scope, eligibility) {
        const sourceEligibility = this.criteria.source_eligibility || {};
        
        if (scope.F_eligible_source === false) {
            eligibility.eligible = false;
            eligibility.failures.push({
                criterion: 'source_eligibility',
                message: 'CO2 source is not eligible under methodology'
            });
        }

        if (scope.F_supplier && sourceEligibility.eligible_sources) {
            const check = {
                criterion: 'source_type',
                status: 'pass',
                message: 'Source type verification required'
            };
            eligibility.checks.push(check);
        }
    }

    checkAdditionality(scope, eligibility) {
        const additionality = this.criteria.additionality || {};

        if (additionality.regulatory_additionality) {
            eligibility.checks.push({
                criterion: 'regulatory_additionality',
                status: 'requires_verification',
                message: 'Regulatory additionality must be demonstrated'
            });
        }

        if (additionality.financial_additionality) {
            eligibility.checks.push({
                criterion: 'financial_additionality',
                status: 'requires_verification',
                message: 'Financial additionality must be demonstrated'
            });
        }

        if (additionality.barrier_analysis_required) {
            eligibility.checks.push({
                criterion: 'barrier_analysis',
                status: 'requires_documentation',
                message: 'Barrier analysis documentation required'
            });
        }
    }

    checkStorageSiteRequirements(scope, results, eligibility) {
        const storageReqs = this.criteria.storage_site_requirements || {};

        if (storageReqs.minimum_storage_capacity) {
            const netRemoval = results.find(r => 
                r.calculation_step.toLowerCase().includes('net') &&
                r.calculation_step.toLowerCase().includes('removal')
            );

            if (netRemoval && netRemoval.calculated_value < storageReqs.minimum_storage_capacity) {
                eligibility.failures.push({
                    criterion: 'minimum_storage_capacity',
                    message: `Net removal (${netRemoval.calculated_value}) below minimum capacity (${storageReqs.minimum_storage_capacity})`
                });
                eligibility.eligible = false;
            }
        }

        if (storageReqs.maximum_annual_leakage_rate && scope.E_reversal) {
            const maxLeakage = storageReqs.maximum_annual_leakage_rate;
            eligibility.checks.push({
                criterion: 'leakage_rate',
                status: 'requires_monitoring',
                message: `Annual leakage must not exceed ${(maxLeakage * 100).toFixed(2)}%`
            });
        }
    }
}
