
export class PerformanceBenchmark {
    constructor(schemaParser) {
        this.schemaParser = schemaParser;
        this.benchmarks = schemaParser.parsedSchema.performanceBenchmarks;
    }

    evaluatePerformance(scope, results) {
        const performance = {
            overall_rating: 'acceptable',
            benchmarks: [],
            recommendations: []
        };

        this.evaluateEnergyIntensity(scope, results, performance);
        this.evaluateNetRemovalEfficiency(results, performance);
        this.evaluateLifecycleEmissionsRatio(results, performance);

        const ratings = performance.benchmarks.map(b => b.rating);
        if (ratings.includes('below_minimum')) {
            performance.overall_rating = 'below_minimum';
        } else if (ratings.includes('acceptable')) {
            performance.overall_rating = 'acceptable';
        } else if (ratings.every(r => r === 'best_practice')) {
            performance.overall_rating = 'best_practice';
        }

        return performance;
    }

    evaluateEnergyIntensity(scope, results, performance) {
        const benchmark = this.benchmarks.energy_intensity;
        if (!benchmark) return;

        const energyConsumption = scope.total_energy_consumption || 0;
        const co2Captured = results.find(r => 
            r.calculation_step.toLowerCase().includes('capture')
        )?.calculated_value || 1;

        const intensity = energyConsumption / co2Captured;

        const rating = this.getRating(intensity, benchmark);

        performance.benchmarks.push({
            metric: 'energy_intensity',
            value: intensity,
            unit: 'kWh/tCO2',
            rating: rating,
            best_practice: benchmark.best_practice,
            acceptable: benchmark.acceptable,
            maximum: benchmark.maximum_eligible
        });

        if (rating === 'below_minimum') {
            performance.recommendations.push(
                `Energy intensity (${intensity.toFixed(2)} kWh/tCO2) exceeds maximum eligible threshold`
            );
        }
    }

    evaluateNetRemovalEfficiency(results, performance) {
        const benchmark = this.benchmarks.net_removal_efficiency;
        if (!benchmark) return;

        const efficiencyResult = results.find(r => 
            r.calculation_step.toLowerCase().includes('efficiency') ||
            r.calculation_step === 'net_removal_efficiency'
        );

        if (efficiencyResult) {
            const efficiency = efficiencyResult.calculated_value / 100;
            const rating = this.getRating(efficiency, benchmark, true);

            performance.benchmarks.push({
                metric: 'net_removal_efficiency',
                value: efficiency,
                unit: 'percent',
                rating: rating,
                best_practice: benchmark.best_practice,
                acceptable: benchmark.acceptable,
                minimum: benchmark.minimum_eligible
            });

            if (rating === 'below_minimum') {
                performance.recommendations.push(
                    `Net removal efficiency (${(efficiency * 100).toFixed(2)}%) below minimum threshold`
                );
            }
        }
    }

    evaluateLifecycleEmissionsRatio(results, performance) {
        const benchmark = this.benchmarks.lifecycle_emissions_ratio;
        if (!benchmark) return;

        const totalEmissions = results.find(r => 
            r.calculation_step.toLowerCase().includes('total') &&
            r.calculation_step.toLowerCase().includes('emission')
        )?.calculated_value || 0;

        const grossRemoval = results.find(r => 
            r.calculation_step.toLowerCase().includes('gross')
        )?.calculated_value || 1;

        const ratio = totalEmissions / grossRemoval;

        const rating = this.getRating(ratio, benchmark);

        performance.benchmarks.push({
            metric: 'lifecycle_emissions_ratio',
            value: ratio,
            unit: 'ratio',
            rating: rating,
            best_practice: benchmark.best_practice,
            acceptable: benchmark.acceptable,
            maximum: benchmark.maximum_eligible
        });

        if (rating === 'below_minimum') {
            performance.recommendations.push(
                `Lifecycle emissions ratio (${(ratio * 100).toFixed(2)}%) exceeds maximum threshold`
            );
        }
    }

    getRating(value, benchmark, higherIsBetter = false) {
        if (higherIsBetter) {
            if (value >= benchmark.best_practice) return 'best_practice';
            if (value >= benchmark.acceptable) return 'acceptable';
            if (value >= benchmark.minimum_eligible) return 'meets_minimum';
            return 'below_minimum';
        } else {
            if (value <= benchmark.best_practice) return 'best_practice';
            if (value <= benchmark.acceptable) return 'acceptable';
            if (value <= benchmark.maximum_eligible) return 'meets_minimum';
            return 'below_minimum';
        }
    }
}
