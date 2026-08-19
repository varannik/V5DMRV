/**
 * Dynamic Calculation Engine
 * Calculates parameters directly from fetched CSV data
 * 
 * For Puro.earth methodology, dynamically calculates:
 * 1. m_fluid (Mass Flow Rate) - from CO2 Flowrate
 * 2. F_CO2_mass_frac (CO2 Mass Fraction) - from CO2_Purity_percentage
 * 3. E_injection (Injection Energy Emissions) - LEAVE EMPTY (user input)
 * 4. measurement_frequency (Measurement Frequency) - from Datetime analysis
 */

import logger from '../logger.js';

/**
 * Main function to calculate all dynamic parameters
 */
export const calculateDynamicParameters = (csvData, methodology, registry, projectDetails = {}) => {
  try {
    logger.info(`🧮 Starting dynamic calculation for ${registry}/${methodology}`);
    
    if (!csvData || csvData.length === 0) {
      logger.warn('No CSV data available for calculation');
      return [];
    }
    
    const results = [];
    
    // Route to registry-specific calculation
    if (registry === 'Puro.earth' || methodology === 'C03000000') {
      const puroResults = calculatePuroParameters(csvData, projectDetails);
      results.push(...puroResults);
    } else if (registry === 'Isometric' || methodology === 'ISO000000') {
      const isometricResults = calculateIsometricParameters(csvData, projectDetails);
      results.push(...isometricResults);
    }
    
    logger.info(`✅ Calculated ${results.length} dynamic parameters`);
    return results;
    
  } catch (error) {
    logger.error(`❌ Error in calculateDynamicParameters: ${error.message}`);
    return [];
  }
};

/**
 * Calculate Puro.earth specific parameters
 */
const calculatePuroParameters = (csvData, projectDetails = {}) => {
  const results = [];
  
  try {
    // Parameter 1: m_fluid (Mass Flow Rate)
    // Direct from: CO2 Flowrate (kg/hr)
    const m_fluid = calculateMassFlowRate(csvData, projectDetails);
    if (m_fluid !== null) {
      results.push({
        parameter: 'm_fluid',
        category: 'fluid_data',
        value: m_fluid.value,
        unit: 'tonnes',
        source: 'dynamic',
        confidence: m_fluid.confidence,
        calculationMethod: 'Direct mapping from CO2 Flowrate (kg/hr)',
        sourceColumn: 'CO2 Flowrate (kg/hr)',
        dataPoints: m_fluid.dataPoints,
        // 🔥 FIX: Include totals for reporting
        totalMass: m_fluid.totalMass,
        timeSpanHours: m_fluid.timeSpanHours
      });
    }
    
    // Parameter 2: F_CO2_mass_frac (CO2 Mass Fraction)
    // From: CO2_Purity_percentage ÷ 100
    const F_CO2_mass_frac = calculateCO2MassFraction(csvData);
    if (F_CO2_mass_frac !== null) {
      results.push({
        parameter: 'F_CO2_mass_frac',
        category: 'fluid_data',
        value: F_CO2_mass_frac.value,
        unit: 'fraction',
        source: 'dynamic',
        confidence: F_CO2_mass_frac.confidence,
        calculationMethod: 'CO2_Purity_percentage ÷ 100',
        sourceColumn: 'CO2_Purity_percentage',
        dataPoints: F_CO2_mass_frac.dataPoints
      });
    }
    
    // Parameter 3: E_injection (Injection Energy Emissions)
    // Calculate using default grid emission factor (can be overridden by user)
    const E_injection = calculateInjectionEmissions(csvData);
    if (E_injection !== null) {
      results.push({
        parameter: 'E_injection',
        category: 'energy_emissions',
        value: E_injection.value,
        unit: 'tCO2e',
        source: 'dynamic',
        confidence: E_injection.confidence,
        calculationMethod: 'Total Energy × Grid Emission Factor (0.60 kgCO2e/kWh - UAE default) × 0.001',
        sourceColumn: 'Total Energy (KWh)',
        dataPoints: E_injection.dataPoints,
        note: 'Using default UAE grid emission factor (0.60). Update if needed.',
        // 🔥 FIX: Include energy breakdown for reporting
        totalEnergy: E_injection.totalEnergy,
        avgEnergy: E_injection.avgEnergy,
        emissionFactorUsed: E_injection.emissionFactorUsed,
        totalEmissionsKg: E_injection.totalEmissionsKg
      });
    }
    
    // Parameter 4: measurement_frequency (Measurement Frequency)
    // From: Datetime interval analysis
    const measurement_frequency = calculateMeasurementFrequency(csvData);
    if (measurement_frequency !== null) {
      results.push({
        parameter: 'measurement_frequency',
        category: 'quality_control',
        value: measurement_frequency.value,
        unit: 'text',
        source: 'dynamic',
        confidence: measurement_frequency.confidence,
        calculationMethod: 'Statistical analysis of Datetime intervals',
        sourceColumn: 'Datetime',
        dataPoints: measurement_frequency.dataPoints
      });
    }
    
  } catch (error) {
    logger.error(`Error in calculatePuroParameters: ${error.message}`);
  }
  
  return results;
};

/**
 * Calculate Isometric specific parameters (placeholder)
 */
const calculateIsometricParameters = (csvData, projectDetails = {}) => {
  const results = [];
  // TODO: Implement Isometric-specific calculations
  logger.info('Isometric calculations not yet implemented');
  return results;
};

/**
 * Calculate m_fluid (Mass Flow Rate)
 * Direct mapping from CO2 Flowrate (kg/hr)
 * 🔥 ENHANCED: Now also calculates total mass over the monitoring period
 */
const calculateMassFlowRate = (csvData, projectDetails = {}) => {
  try {
    // Try multiple possible column names
    const possibleColumns = [
      'CO2 Flowrate (kg/hr)',
      'CO2_Flowrate',
      'co2_flowrate',
      'flowrate',
      'CO2 Flowrate'
    ];
    
    let columnName = null;
    for (const col of possibleColumns) {
      if (csvData[0] && csvData[0][col] !== undefined) {
        columnName = col;
        break;
      }
    }
    
    if (!columnName) {
      logger.warn('CO2 Flowrate column not found in CSV data');
      return null;
    }
    
    // Extract all valid flow rate values
    const flowRates = csvData
      .map(row => parseFloat(row[columnName]))
      .filter(val => !isNaN(val) && val > 0);
    
    if (flowRates.length === 0) {
      logger.warn('No valid CO2 Flowrate values found');
      return null;
    }
    
    // Calculate average flow rate (for rate-based calculations)
    const avgFlowRate = flowRates.reduce((sum, val) => sum + val, 0) / flowRates.length;
    
    // 🔥 FIX: Use record count from frontend localStorage, fallback to cached, then csvData.length
    logger.info(`🔍 DEBUG: Determining timeSpanHours from:`);
    logger.info(`   📦 projectDetails.recordCount: ${projectDetails.recordCount} (type: ${typeof projectDetails.recordCount})`);
    logger.info(`   📦 projectDetails.cachedRecordCount: ${projectDetails.cachedRecordCount} (type: ${typeof projectDetails.cachedRecordCount})`);
    logger.info(`   📦 csvData.length: ${csvData.length} (type: ${typeof csvData.length})`);
    
    const timeSpanHours = projectDetails.recordCount || projectDetails.cachedRecordCount || csvData.length;
    const totalMass = avgFlowRate * timeSpanHours;
    
    logger.info(`📊 Monitoring Period: ${timeSpanHours} hours`);
    logger.info(`   🔍 Source: ${projectDetails.recordCount ? 'frontend recordCount' : projectDetails.cachedRecordCount ? 'cache' : 'csvData.length'}`);
    logger.info(`   ✅ Final timeSpanHours: ${timeSpanHours}`);
    
    // Calculate confidence based on data consistency
    const stdDev = calculateStdDev(flowRates);
    const coefficientOfVariation = stdDev / avgFlowRate;
    const confidence = Math.max(0.5, Math.min(1.0, 1 - coefficientOfVariation));
    
    logger.info(`✅ m_fluid calculated: ${avgFlowRate.toFixed(2)} kg/hr (average rate)`);
    logger.info(`✅ Total mass: ${totalMass.toFixed(2)} kg over ${timeSpanHours.toFixed(2)} hours`);
    logger.info(`   Confidence: ${(confidence * 100).toFixed(0)}%`);
    
    // 🔥 FIX: Return TOTAL MASS in TONNES as the main value for m_fluid
    const totalMassTonnes = totalMass / 1000;
    
    return {
      value: totalMassTonnes.toFixed(4),
      confidence: confidence,
      dataPoints: flowRates.length,
      totalMass: totalMass.toFixed(2), 
      timeSpanHours: timeSpanHours.toFixed(2),
      avgFlowRate: avgFlowRate.toFixed(2)
    };
    
  } catch (error) {
    logger.error(`Error calculating m_fluid: ${error.message}`);
    return null;
  }
};

/**
 * Calculate F_CO2_mass_frac (CO2 Mass Fraction)
 * Formula: CO2_Purity_percentage ÷ 100
 */
const calculateCO2MassFraction = (csvData) => {
  try {
    // Try multiple possible column names
    const possibleColumns = [
      'CO2_Purity_percentage',
      'CO2_Purity',
      'co2_purity',
      'purity',
      'CO2 Purity'
    ];
    
    let columnName = null;
    for (const col of possibleColumns) {
      if (csvData[0] && csvData[0][col] !== undefined) {
        columnName = col;
        break;
      }
    }
    
    if (!columnName) {
      logger.warn('CO2 Purity column not found in CSV data');
      return null;
    }
    
    // Extract all valid purity values
    const purityValues = csvData
      .map(row => parseFloat(row[columnName]))
      .filter(val => !isNaN(val) && val > 0 && val <= 100);
    
    if (purityValues.length === 0) {
      logger.warn('No valid CO2 Purity values found');
      return null;
    }
    
    // Calculate average purity percentage
    const avgPurity = purityValues.reduce((sum, val) => sum + val, 0) / purityValues.length;
    
    // Convert to fraction (divide by 100)
    const massFraction = avgPurity / 100;
    
    // Calculate confidence based on data consistency
    const stdDev = calculateStdDev(purityValues);
    const coefficientOfVariation = stdDev / avgPurity;
    const confidence = Math.max(0.7, Math.min(1.0, 1 - coefficientOfVariation));
    
    logger.info(`✅ F_CO2_mass_frac calculated: ${massFraction.toFixed(4)} (confidence: ${(confidence * 100).toFixed(0)}%)`);
    
    return {
      value: massFraction.toFixed(4),
      confidence: confidence,
      dataPoints: purityValues.length
    };
    
  } catch (error) {
    logger.error(`Error calculating F_CO2_mass_frac: ${error.message}`);
    return null;
  }
};

/**
 * Calculate E_injection (Injection Energy Emissions)
 * Formula: Total Energy (KWh) × Grid Emission Factor × 0.001
 * Using default UAE grid emission factor: 0.60 kgCO2e/kWh
 * 🔥 ENHANCED: Now provides detailed breakdown of total emissions
 */
const calculateInjectionEmissions = (csvData) => {
  try {
    // Default grid emission factor for UAE (can be made configurable)
    const GRID_EMISSION_FACTOR = 0.60; // kgCO2e/kWh
    const KG_TO_TONNES = 0.001;
    
    // Try multiple possible column names
    const possibleColumns = [
      'Total Energy (KWh)',
      'Total_Energy',
      'total_energy',
      'energy',
      'Total Energy'
    ];
    
    let columnName = null;
    for (const col of possibleColumns) {
      if (csvData[0] && csvData[0][col] !== undefined) {
        columnName = col;
        break;
      }
    }
    
    if (!columnName) {
      logger.warn('Total Energy column not found in CSV data');
      return null;
    }
    
    // Extract all valid energy values
    const energyValues = csvData
      .map(row => parseFloat(row[columnName]))
      .filter(val => !isNaN(val) && val >= 0);
    
    if (energyValues.length === 0) {
      logger.warn('No valid Total Energy values found');
      return null;
    }
    
    // 🔥 Calculate total energy consumption across all data points
    const totalEnergy = energyValues.reduce((sum, val) => sum + val, 0);
    
    // 🔥 Calculate average energy consumption per measurement
    const avgEnergy = totalEnergy / energyValues.length;
    
    // 🔥 Calculate E_injection (total emissions in tonnes CO2e)
    const E_injection = totalEnergy * GRID_EMISSION_FACTOR * KG_TO_TONNES;
    
    // 🔥 Calculate emissions in kg for reference
    const E_injection_kg = totalEnergy * GRID_EMISSION_FACTOR;
    
    // Confidence is moderate since we're using a default emission factor
    const confidence = 0.75; // 75% confidence due to using default factor
    
    logger.info(`✅ E_injection calculated:`);
    logger.info(`   Total Energy: ${totalEnergy.toFixed(2)} KWh over ${energyValues.length} measurements`);
    logger.info(`   Average Energy: ${avgEnergy.toFixed(2)} KWh per measurement`);
    logger.info(`   Grid Factor: ${GRID_EMISSION_FACTOR} kgCO2e/kWh (UAE default)`);
    logger.info(`   E_injection: ${E_injection.toFixed(4)} tCO2e (${E_injection_kg.toFixed(2)} kg)`);
    logger.info(`   Confidence: ${(confidence * 100).toFixed(0)}%`);
    
    return {
      value: E_injection.toFixed(4),
      confidence: confidence,
      dataPoints: energyValues.length,
      totalEnergy: totalEnergy.toFixed(2), // 🔥 NEW: Total energy consumption (KWh)
      avgEnergy: avgEnergy.toFixed(2), // 🔥 NEW: Average energy per measurement
      emissionFactorUsed: GRID_EMISSION_FACTOR, // 🔥 NEW: Grid factor used
      totalEmissionsKg: E_injection_kg.toFixed(2) // 🔥 NEW: Total emissions in kg
    };
    
  } catch (error) {
    logger.error(`Error calculating E_injection: ${error.message}`);
    return null;
  }
};

/**
 * Calculate measurement_frequency (Measurement Frequency)
 * Analyzes Datetime intervals to determine frequency
 */
const calculateMeasurementFrequency = (csvData) => {
  try {
    // Try multiple possible column names
    const possibleColumns = [
      'Datetime',
      'datetime',
      'timestamp',
      'Timestamp',
      'date_time',
      'DateTime'
    ];
    
    let columnName = null;
    for (const col of possibleColumns) {
      if (csvData[0] && csvData[0][col] !== undefined) {
        columnName = col;
        break;
      }
    }
    
    if (!columnName) {
      logger.warn('Datetime column not found in CSV data');
      return null;
    }
    
    // Extract and parse all timestamps
    const timestamps = csvData
      .map(row => {
        const dateStr = row[columnName];
        const date = new Date(dateStr);
        return date.getTime();
      })
      .filter(ts => !isNaN(ts))
      .sort((a, b) => a - b);
    
    if (timestamps.length < 2) {
      logger.warn('Not enough valid timestamps to calculate frequency');
      return null;
    }
    
    // Calculate intervals between consecutive timestamps (in milliseconds)
    const intervals = [];
    for (let i = 1; i < timestamps.length; i++) {
      intervals.push(timestamps[i] - timestamps[i - 1]);
    }
    
    // Calculate average interval
    const avgInterval = intervals.reduce((sum, val) => sum + val, 0) / intervals.length;
    
    // 🔍 DEBUG: Log interval details
    const avgIntervalHours = avgInterval / (1000 * 60 * 60);
    logger.info(`🔍 Timestamp analysis: ${intervals.length} intervals`);
    logger.info(`   Average interval: ${avgIntervalHours.toFixed(2)} hours`);
    logger.info(`   Min interval: ${(Math.min(...intervals) / (1000 * 60 * 60)).toFixed(2)} hours`);
    logger.info(`   Max interval: ${(Math.max(...intervals) / (1000 * 60 * 60)).toFixed(2)} hours`);
    
    // Determine frequency description
    const frequencyText = determineFrequencyText(avgInterval);
    
    // Calculate confidence based on interval consistency
    const stdDev = calculateStdDev(intervals);
    const coefficientOfVariation = stdDev / avgInterval;
    const confidence = Math.max(0.6, Math.min(1.0, 1 - coefficientOfVariation * 0.5));
    
    logger.info(`✅ measurement_frequency calculated: ${frequencyText} (confidence: ${(confidence * 100).toFixed(0)}%)`);
    
    return {
      value: frequencyText,
      confidence: confidence,
      dataPoints: intervals.length
    };
    
  } catch (error) {
    logger.error(`Error calculating measurement_frequency: ${error.message}`);
    return null;
  }
};

/**
 * Determine frequency text from average interval (in milliseconds)
 * 🔥 FIX 3: MUST match YAML validation categories exactly:
 * ["continuous", "hourly", "daily", "weekly", "monthly", "quarterly", "annual"]
 */
const determineFrequencyText = (avgIntervalMs) => {
  const seconds = avgIntervalMs / 1000;
  const minutes = seconds / 60;
  const hours = minutes / 60;
  const days = hours / 24;
  const weeks = days / 7;
  const months = days / 30.44; // Average month length
  
  // Map to YAML-compliant categories ONLY
  if (seconds < 120) {
    return 'continuous'; // Less than 2 minutes = continuous
  }
  if (hours < 1.5) {
    return 'hourly'; // Up to 1.5 hours = hourly
  }
  if (days < 1.5) {
    return 'daily'; // Up to 1.5 days = daily
  }
  if (weeks < 1.5) {
    return 'weekly'; // Up to 1.5 weeks = weekly
  }
  if (months < 1.5) {
    return 'monthly'; // Up to 1.5 months = monthly
  }
  if (months < 4.5) {
    return 'quarterly'; // Up to 4.5 months = quarterly
  }
  return 'annual'; // Anything longer = annual
};

/**
 * Calculate standard deviation
 */
const calculateStdDev = (values) => {
  if (values.length < 2) return 0;
  
  const avg = values.reduce((sum, val) => sum + val, 0) / values.length;
  const squaredDiffs = values.map(val => Math.pow(val - avg, 2));
  const variance = squaredDiffs.reduce((sum, val) => sum + val, 0) / values.length;
  
  return Math.sqrt(variance);
};

export default {
  calculateDynamicParameters
};

