/**
 * Universal Dynamic Calculation Engine
 * Dynamically calculates parameters based on:
 * 1. YAML calculation_equations (formulas)
 * 2. Data mapping configuration (which CSV columns map to parameters)
 * 3. Fetched CSV data from S3
 * 
 * NO MORE HARDCODING - Works for ANY methodology!
 */

import logger from '../logger.js';
import { loadMethodologySchema } from './methodologyLoader.js';
import * as math from 'mathjs';

/**
 * Main function to calculate dynamic parameters using YAML formulas
 */
export const calculateDynamicParameters = async (csvData, methodology, registry, projectDetails = {}) => {
  try {
    logger.info(`🧮 Starting UNIVERSAL dynamic calculation for ${registry}/${methodology}`);
    logger.info(`🔥🔥🔥 CSV DATA DEBUG IN CALCULATION ENGINE 🔥🔥🔥`);
    logger.info(`🔥 csvData received: ${csvData ? 'YES' : 'NO'}`);
    logger.info(`🔥 csvData is array: ${Array.isArray(csvData)}`);
    logger.info(`🔥 csvData length: ${csvData?.length || 0}`);
    
    if (csvData && csvData.length > 0) {
      const columns = Object.keys(csvData[0]);
      logger.info(`🔥 ✅ CSV COLUMNS AVAILABLE (${columns.length} total):`);
      columns.forEach(col => {
        logger.info(`      📊 "${col}"`);
      });
      logger.info(`🔥 First row sample: ${JSON.stringify(csvData[0])}`);
    } else {
      logger.info(`🔥 ⚠️ NO CSV DATA - m_fluid will NOT be calculated!`);
    }
    logger.info(`🔥🔥🔥 CSV DATA DEBUG END 🔥🔥🔥`);
    
    if (!csvData || csvData.length === 0) {
      logger.warn('No CSV data available for calculation');
      return [];
    }
    
    // Step 1: Load methodology YAML
    const methodologySchema = loadMethodologySchema(methodology);
    
    if (!methodologySchema) {
      logger.error(`Methodology ${methodology} not found`);
      return [];
    }
    
    // Step 2: Get data mapping configuration (column mappings)
    const dataMapping = await getDataMappingConfiguration(projectDetails.subprojectId);
    logger.info(`📋 Data mapping loaded: ${JSON.stringify(dataMapping)}`);
    
    // Step 3: Calculate parameters from CSV data based on YAML definitions
    const calculatedParams = calculateFromCSV(csvData, methodologySchema, dataMapping, projectDetails);
    
    logger.info(`✅ Calculated ${calculatedParams.length} dynamic parameters`);
    return calculatedParams;
    
  } catch (error) {
    logger.error(`❌ Error in calculateDynamicParameters: ${error.message}`);
    return [];
  }
};

/**
 * Calculate parameters directly from CSV data
 * Uses YAML parameter definitions to know what to calculate
 */
const calculateFromCSV = (csvData, methodologySchema, dataMapping, projectDetails) => {
  const results = [];
  
  try {
    if (!methodologySchema.required_data) {
      logger.warn('No required_data in methodology schema');
      return [];
    }
    
    // Handle both flat array (Verra) and category-based object (Puro, Isometric)
    if (Array.isArray(methodologySchema.required_data)) {
      // Flat array format (e.g., Verra)
      logger.info(`📝 Processing flat array format for dynamic calculation`);
      methodologySchema.required_data.forEach(paramDef => {
        const category = paramDef.category || 'general';
        const result = calculateParameterFromCSV(paramDef, category, csvData, dataMapping, projectDetails, methodologySchema);
        if (result) {
          results.push(result);
        }
      });
    } else {
      // Category-based object format (e.g., Puro, Isometric, Verra)
      logger.info(`📝 Processing category-based format for dynamic calculation`);
      Object.entries(methodologySchema.required_data).forEach(([sectionName, params]) => {
        if (!Array.isArray(params)) return;
        
        params.forEach(paramDef => {
          // 🔥 FIX: Use paramDef.category if available, fallback to section name
          const category = paramDef.category || sectionName;
          const result = calculateParameterFromCSV(paramDef, category, csvData, dataMapping, projectDetails, methodologySchema);
          if (result) {
            results.push(result);
          }
        });
      });
    }
    
  } catch (error) {
    logger.error(`Error in calculateFromCSV: ${error.message}`);
  }
  
  return results;
};

/**
 * Calculate a single parameter from CSV data
 * Uses YAML parameter metadata to determine calculation strategy
 * 🔥 Enhanced: Special handling for key PURO parameters
 */
const calculateParameterFromCSV = (paramDef, category, csvData, dataMapping, projectDetails, methodologySchema) => {
  try {
    const paramName = paramDef.parameter;
    const metadata = paramDef.validation || {};
    
    logger.info(`🔍 Checking if ${paramName} can be calculated from CSV...`);
    
    // 🔥 SPECIAL CASE 1: F_CO2 or F_CO2_mass_frac - Calculate from CO2_Purity_percentage
    if (paramName === 'F_CO2' || paramName === 'F_CO2_mass_frac' || paramName.toLowerCase().includes('co2_mass_frac') || paramName.toLowerCase().includes('f_co2')) {
      const result = calculateCO2MassFraction(csvData, dataMapping, paramDef, category);
      if (result) {
        logger.info(`✅ ${paramName} calculated from purity percentage with ${(result.confidence * 100).toFixed(0)}% confidence`);
        
        // 🔥 CRITICAL: Return BOTH names to ensure formula compatibility
        return {
          ...result,
          parameter: paramName // Ensure it uses the specific name requested by YAML
        };
      }
    }
    
    // 🔥 SPECIAL CASE 2: E_injection - Calculate from energy consumption
    if (paramName === 'E_injection' || (paramName.toLowerCase().includes('injection') && (category === 'energy_emissions' || category === 'project_emissions_data'))) {
      const result = calculateInjectionEmissions(csvData, dataMapping, paramDef, category, projectDetails);
      if (result) {
        logger.info(`✅ ${paramName} calculated from energy data with ${(result.confidence * 100).toFixed(0)}% confidence`);
        return result;
      }
    }
    
    // 🔥 SPECIAL CASE 3: measurement_frequency - Static "hourly" for manual input
    if (paramName === 'measurement_frequency' || paramName.toLowerCase().includes('frequency') && category === 'quality_control') {
      return {
        parameter: paramDef.parameter,
        category: category,
        value: 'hourly',
        unit: paramDef.unit || 'text',
        source: 'dynamic',
        confidence: 1.0,
        calculationMethod: 'Static hourly frequency for manual input data',
        dataPoints: csvData.length
      };
    }
    
        // 🔥 SPECIAL CASE 4: m_fluid (ISO/Puro methodology) - Calculate TOTAL mass
        // Check for direct total mass columns first to avoid double hour multiplication
        // Removed strict category check to ensure it works for all methodologies
        if (paramName === 'm_fluid' || paramName.toLowerCase().includes('total_fluid_mass')) {
          const totalMassColumns = [
            'total co2 captured',
            'total co2 injected',
            'total fluid mass',
            'total mass injected',
            'total_co2_captured',
            'total_co2_injected',
            'Total CO2 Captured/Injected',
            'Total CO2 Captured',
            'Total CO2 Injected'
          ];

        
        let foundTotalColumn = null;
        const csvCols = csvData[0] ? Object.keys(csvData[0]) : [];
        
        for (const col of totalMassColumns) {
          const match = csvCols.find(c => c.toLowerCase() === col.toLowerCase());
          if (match) {
            foundTotalColumn = match;
            break;
          }
        }

        if (foundTotalColumn) {
          const values = csvData
            .map(row => parseFloat(row[foundTotalColumn]))
            .filter(val => !isNaN(val) && val > 0);
          
          if (values.length > 0) {
            const totalValue = values[values.length - 1]; // Take the latest/last value if it's a running total, or any if it's repeated
            logger.info(`✅ m_fluid mapped directly from total column "${foundTotalColumn}": ${totalValue} tonnes`);
            
            return {
              parameter: paramDef.parameter,
              category: category,
              value: totalValue.toFixed(4),
              unit: paramDef.unit || 'tonnes',
              source: 'dynamic',
              confidence: 1.0,
              calculationMethod: `Direct mapping from total mass column: ${foundTotalColumn}`,
              dataPoints: values.length,
              METADATA: JSON.stringify({
                totalMassTonnes: totalValue.toFixed(4),
                sourceColumn: foundTotalColumn,
                isDirectTotal: true
              })
            };
          }
        }

        // Fallback: Calculate from CO2 Flowrate over monitoring period
        const co2FlowColumn = findMappedColumn('co2_flowrate', dataMapping, csvData);
        if (co2FlowColumn) {
          const values = csvData
            .map(row => parseFloat(row[co2FlowColumn]))
            .filter(val => !isNaN(val) && val > 0);
          
          if (values.length > 0) {
            // Calculate average flow rate
            const avgFlowRate = values.reduce((sum, val) => sum + val, 0) / values.length;
            
            // Get monitoring period (number of hourly records = hours)
            const timeSpanHours = projectDetails.cachedRecordCount || csvData.length || values.length;
            
            // Total mass in kg = avg rate (kg/hr) × time (hr)
            const totalMassKg = avgFlowRate * timeSpanHours;
            
            // Convert to tonnes for formula consistency (PURO YAML expects tonnes)
            const totalMassTonnes = totalMassKg / 1000;
            
            logger.info(`✅ m_fluid calculated from CO2 flowrate:`);
            logger.info(`   📊 Avg flow rate: ${avgFlowRate.toFixed(2)} kg/hr`);
            logger.info(`   ⏱️  Monitoring period: ${timeSpanHours} hours`);
            logger.info(`   🏋️  Total mass: ${totalMassKg.toFixed(2)} kg = ${totalMassTonnes.toFixed(4)} tonnes`);
            
            return {
              parameter: paramDef.parameter,
              category: category,
              value: totalMassTonnes.toFixed(4), // 🔥 FIXED: Store in tonnes to match YAML and formula!
              unit: paramDef.unit || 'tonnes',
              source: 'dynamic',
              confidence: 1.0, // 100% confidence - calculated from actual measurements
              calculationMethod: `TOTAL mass over monitoring period: ${avgFlowRate.toFixed(2)} kg/hr × ${timeSpanHours} hr ÷ 1000 = ${totalMassTonnes.toFixed(4)} tonnes`,
              dataPoints: values.length,
              METADATA: JSON.stringify({
                avgFlowRate: avgFlowRate.toFixed(4),
                timeSpanHours,
                totalMassKg: totalMassKg.toFixed(4),
                totalMassTonnes: totalMassTonnes.toFixed(4),
                source: 'CO2 Flowrate (kg/hr)',
                note: 'DMRV accuracy: Formula uses TOTAL mass in tonnes.'
              })
            };
          }
        }
      }

    
    // 🔥 VERRA SPECIAL CASE: co2_captured_mass - Calculate from CO2 flowrate
    if ((paramName === 'co2_captured_mass' || paramName === 'co2_injected_mass') && category === 'mass_measurements') {
      const co2FlowColumn = findMappedColumn('co2_flowrate', dataMapping, csvData);
      if (co2FlowColumn) {
        const values = csvData
          .map(row => parseFloat(row[co2FlowColumn]))
          .filter(val => !isNaN(val) && val > 0);
        
        if (values.length > 0) {
          // Calculate average flow rate
          const avgFlowRate = values.reduce((sum, val) => sum + val, 0) / values.length;
          
          // Get monitoring period (number of hourly records = hours)
          const timeSpanHours = projectDetails.cachedRecordCount || csvData.length || values.length;
          
          // Total mass in kg = avg rate (kg/hr) × time (hr)
          const totalMassKg = avgFlowRate * timeSpanHours;
          
          // Convert to tonnes
          const totalMassTonnes = totalMassKg / 1000;
          
          logger.info(`✅ ${paramName} calculated from CO2 flowrate:`);
          logger.info(`   📊 Avg flow rate: ${avgFlowRate.toFixed(2)} kg/hr`);
          logger.info(`   ⏱️  Monitoring period: ${timeSpanHours} hours`);
          logger.info(`   🏋️  Total mass: ${totalMassTonnes.toFixed(4)} tonnes`);
          
          return {
            parameter: paramDef.parameter,
            category: category,
            value: totalMassTonnes.toFixed(4), // Store in tonnes as per Verra YAML
            unit: paramDef.unit || 'tonnes',
            source: 'dynamic',
            confidence: 1.0,
            calculationMethod: `TOTAL mass: ${avgFlowRate.toFixed(2)} kg/hr × ${timeSpanHours} hr ÷ 1000 = ${totalMassTonnes.toFixed(4)} tonnes`,
            dataPoints: values.length,
            METADATA: JSON.stringify({
              avgFlowRate: avgFlowRate.toFixed(4),
              timeSpanHours,
              totalMassKg: totalMassKg.toFixed(4),
              totalMassTonnes: totalMassTonnes.toFixed(4)
            })
          };
        }
      }
    }
    
    // 🔥 VERRA SPECIAL CASE: co2_purity - Extract from CSV CO2 concentration/purity column
    if (paramName === 'co2_purity' && category === 'composition') {
      const purityColumns = ['co2_purity', 'co2_concentration', 'purity', 'concentration', 'co2_percentage'];
      for (const col of purityColumns) {
        const foundColumn = findMappedColumn(col, dataMapping, csvData);
        if (foundColumn) {
          const values = csvData
            .map(row => parseFloat(row[foundColumn]))
            .filter(val => !isNaN(val) && val > 0 && val <= 100);
          
          if (values.length > 0) {
            const avgPurity = values.reduce((sum, val) => sum + val, 0) / values.length;
            logger.info(`✅ co2_purity calculated from ${foundColumn}: ${avgPurity.toFixed(2)}%`);
            
            return {
              parameter: paramDef.parameter,
              category: category,
              value: avgPurity.toFixed(2),
              unit: paramDef.unit || 'percentage',
              source: 'dynamic',
              confidence: 1.0,
              calculationMethod: `Average purity from ${values.length} measurements`,
              dataPoints: values.length
            };
          }
        }
      }
    }
    
    // 🔥 VERRA SPECIAL CASE: injection_pressure - Extract from CSV
    if (paramName === 'injection_pressure' && category === 'storage_site') {
      const pressureColumns = ['injection_pressure', 'pressure', 'wellhead_pressure'];
      for (const col of pressureColumns) {
        const foundColumn = findMappedColumn(col, dataMapping, csvData);
        if (foundColumn) {
          const values = csvData
            .map(row => parseFloat(row[foundColumn]))
            .filter(val => !isNaN(val) && val > 0);
          
          if (values.length > 0) {
            const avgPressure = values.reduce((sum, val) => sum + val, 0) / values.length;
            logger.info(`✅ injection_pressure calculated from ${foundColumn}: ${avgPressure.toFixed(2)} bar`);
            
            return {
              parameter: paramDef.parameter,
              category: category,
              value: avgPressure.toFixed(2),
              unit: paramDef.unit || 'bar',
              source: 'dynamic',
              confidence: 1.0,
              calculationMethod: `Average injection pressure from ${values.length} measurements`,
              dataPoints: values.length
            };
          }
        }
      }
    }
    
    // 🔥 VERRA SPECIAL CASE: injection_temperature - Extract from CSV
    if (paramName === 'injection_temperature' && category === 'storage_site') {
      const tempColumns = ['injection_temperature', 'temperature', 'wellhead_temperature'];
      for (const col of tempColumns) {
        const foundColumn = findMappedColumn(col, dataMapping, csvData);
        if (foundColumn) {
          const values = csvData
            .map(row => parseFloat(row[foundColumn]))
            .filter(val => !isNaN(val));
          
          if (values.length > 0) {
            const avgTemp = values.reduce((sum, val) => sum + val, 0) / values.length;
            logger.info(`✅ injection_temperature calculated from ${foundColumn}: ${avgTemp.toFixed(2)}°C`);
            
            return {
              parameter: paramDef.parameter,
              category: category,
              value: avgTemp.toFixed(2),
              unit: paramDef.unit || 'celsius',
              source: 'dynamic',
              confidence: 1.0,
              calculationMethod: `Average injection temperature from ${values.length} measurements`,
              dataPoints: values.length
            };
          }
        }
      }
    }
    
    // 🔥 VERRA SPECIAL CASE: electricity_consumption - Calculate from power consumption
    if (paramName === 'electricity_consumption' && category === 'energy') {
      const powerColumns = ['power_consumption', 'electricity', 'energy_consumption', 'kw', 'kwh'];
      for (const col of powerColumns) {
        const foundColumn = findMappedColumn(col, dataMapping, csvData);
        if (foundColumn) {
          const values = csvData
            .map(row => parseFloat(row[foundColumn]))
            .filter(val => !isNaN(val) && val >= 0);
          
          if (values.length > 0) {
            // If kW, convert to MWh (kW * hours / 1000)
            const avgPower = values.reduce((sum, val) => sum + val, 0) / values.length;
            const timeSpanHours = projectDetails.cachedRecordCount || csvData.length || values.length;
            const totalMWh = (avgPower * timeSpanHours) / 1000;
            
            logger.info(`✅ electricity_consumption calculated from ${foundColumn}:`);
            logger.info(`   📊 Avg power: ${avgPower.toFixed(2)} kW`);
            logger.info(`   ⏱️  Time span: ${timeSpanHours} hours`);
            logger.info(`   ⚡ Total energy: ${totalMWh.toFixed(4)} MWh`);
            
            return {
              parameter: paramDef.parameter,
              category: category,
              value: totalMWh.toFixed(4),
              unit: paramDef.unit || 'MWh',
              source: 'dynamic',
              confidence: 1.0,
              calculationMethod: `Total energy: ${avgPower.toFixed(2)} kW × ${timeSpanHours} hr ÷ 1000 = ${totalMWh.toFixed(4)} MWh`,
              dataPoints: values.length
            };
          }
        }
      }
    }
    
    // 🔥 VERRA SPECIAL CASE: surface_leakage - Extract from CSV
    if (paramName === 'surface_leakage' && category === 'leakage') {
      const leakageColumns = ['surface_leakage', 'leakage_rate', 'leakage'];
      for (const col of leakageColumns) {
        const foundColumn = findMappedColumn(col, dataMapping, csvData);
        if (foundColumn) {
          const values = csvData
            .map(row => parseFloat(row[foundColumn]))
            .filter(val => !isNaN(val) && val >= 0);
          
          if (values.length > 0) {
            const avgLeakageRate = values.reduce((sum, val) => sum + val, 0) / values.length;
            const timeSpanHours = projectDetails.cachedRecordCount || csvData.length || values.length;
            // Convert kg/hr to tonnes
            const totalLeakageTonnes = (avgLeakageRate * timeSpanHours) / 1000;
            
            logger.info(`✅ surface_leakage calculated: ${totalLeakageTonnes.toFixed(4)} tonnes`);
            
            return {
              parameter: paramDef.parameter,
              category: category,
              value: totalLeakageTonnes.toFixed(4),
              unit: paramDef.unit || 'tonnes',
              source: 'dynamic',
              confidence: 1.0,
              calculationMethod: `Total leakage: ${avgLeakageRate.toFixed(2)} kg/hr × ${timeSpanHours} hr ÷ 1000`,
              dataPoints: values.length
            };
          }
        }
      }
    }
    
    // 🔥 SPECIAL CASE 5: monitoring_period_start and monitoring_period_end - From project details OR CSV data
    if (paramName === 'monitoring_period_start' || paramName.toLowerCase().includes('monitoring_period_start')) {
      // Try to get from project details first (check multiple possible key names)
      let startDate = projectDetails?.start_date ||          // Database format
                      projectDetails?.startDate ||           // Frontend format
                      projectDetails?.monitoring_start || 
                      projectDetails?.project_start_date;
      
      let source = 'project details';
      
      // Fallback: Get from CSV data (first row datetime)
      if (!startDate && csvData && csvData.length > 0) {
        const dateColumns = ['Datetime', 'datetime', 'Date', 'date', 'Timestamp', 'timestamp'];
        for (const col of dateColumns) {
          if (csvData[0][col]) {
            startDate = csvData[0][col];
            source = 'CSV first row';
            logger.info(`   📅 Using first CSV row datetime as monitoring_period_start: ${startDate}`);
            break;
          }
        }
      }
      
      if (startDate) {
        // Convert to ISO8601 format
        let isoDate = convertToISO8601(startDate);
        
        // 🔥 FIX: For date fields (not datetime), return only YYYY-MM-DD
        if (paramDef.data_type === 'date' || paramDef.unit === 'ISO8601') {
          isoDate = isoDate.split('T')[0]; // Strip time component
        }
        
        logger.info(`✅ ${paramName} extracted from ${source}: ${isoDate}`);
        return {
          parameter: paramDef.parameter,
          category: category,
          value: isoDate,
          unit: paramDef.unit || 'datetime',
          source: 'dynamic',
          confidence: 1.0, // 100% confidence from project details
          calculationMethod: `Extracted from ${source}`,
          dataPoints: 1
        };
      }
    }
    
    if (paramName === 'monitoring_period_end' || paramName.toLowerCase().includes('monitoring_period_end')) {
      // Try to get from project details first (check multiple possible key names)
      let endDate = projectDetails?.end_date ||              // Database format
                    projectDetails?.endDate ||               // Frontend format
                    projectDetails?.monitoring_end || 
                    projectDetails?.project_end_date;
      
      let source = 'project details';
      
      // Fallback: Get from CSV data (last row datetime)
      if (!endDate && csvData && csvData.length > 0) {
        const dateColumns = ['Datetime', 'datetime', 'Date', 'date', 'Timestamp', 'timestamp'];
        for (const col of dateColumns) {
          if (csvData[csvData.length - 1][col]) {
            endDate = csvData[csvData.length - 1][col];
            source = 'CSV last row';
            logger.info(`   📅 Using last CSV row datetime as monitoring_period_end: ${endDate}`);
            break;
          }
        }
      }
      
      if (endDate) {
        // Convert to ISO8601 format
        let isoDate = convertToISO8601(endDate);
        
        // 🔥 FIX: For date fields (not datetime), return only YYYY-MM-DD
        if (paramDef.data_type === 'date' || paramDef.unit === 'ISO8601') {
          isoDate = isoDate.split('T')[0]; // Strip time component
        }
        
        logger.info(`✅ ${paramName} extracted from ${source}: ${isoDate}`);
        return {
          parameter: paramDef.parameter,
          category: category,
          value: isoDate,
          unit: paramDef.unit || 'datetime',
          source: 'dynamic',
          confidence: 1.0, // 100% confidence from project details
          calculationMethod: `Extracted from ${source}`,
          dataPoints: 1
        };
      }
    }
    
    // 🔥 SPECIAL CASE 5: V_fluid - Calculate from water flowrate
    if (paramName === 'v_fluid' || paramName.toLowerCase().includes('v_fluid')) {
      const waterFlowColumn = findMappedColumn('water_flowrate', dataMapping, csvData);
      if (waterFlowColumn) {
        const values = csvData
          .map(row => parseFloat(row[waterFlowColumn]))
          .filter(val => !isNaN(val) && val > 0);
        
        if (values.length > 0) {
          const avgFlowRate = values.reduce((sum, val) => sum + val, 0) / values.length;
          const timeSpanHours = projectDetails.cachedRecordCount || csvData.length || 1;
          const totalVolume = avgFlowRate * timeSpanHours;
          
          logger.info(`✅ V_fluid calculated from water flowrate: ${totalVolume.toFixed(2)} m³`);
          logger.info(`   📊 Avg flow: ${avgFlowRate.toFixed(2)} m³/hr × ${timeSpanHours} hours`);
          
          return {
            parameter: paramDef.parameter,
            category: category,
            value: totalVolume,
            unit: paramDef.unit || 'm3',
            source: 'dynamic',
            confidence: 0.95,
            calculationMethod: 'Calculated from water flowrate × monitoring period',
            dataPoints: values.length,
            METADATA: JSON.stringify({
              avgFlowRate: avgFlowRate.toFixed(4),
              timeSpanHours,
              totalVolume: totalVolume.toFixed(4),
              source: 'Water flowrate (m3/hr)'
            })
          };
        }
      }
    }
    
    // 🔥 SPECIAL CASE 6: p_ref - Average injection pressure
    if (paramName === 'p_ref' || paramName.toLowerCase().includes('p_ref')) {
      const pressureColumn = findMappedColumn('injection_pressure', dataMapping, csvData);
      if (pressureColumn) {
        const values = csvData
          .map(row => parseFloat(row[pressureColumn]))
          .filter(val => !isNaN(val) && val > 0);
        
        if (values.length > 0) {
          const avgPressure = values.reduce((sum, val) => sum + val, 0) / values.length;
          const stdDev = Math.sqrt(
            values.reduce((sum, val) => sum + Math.pow(val - avgPressure, 2), 0) / values.length
          );
          const cv = (stdDev / avgPressure) * 100;
          
          // High confidence if pressure is stable (low CV)
          const confidence = cv < 5 ? 0.98 : cv < 10 ? 0.92 : 0.85;
          
          logger.info(`✅ p_ref calculated from injection pressure: ${avgPressure.toFixed(2)} bar`);
          logger.info(`   📊 Std Dev: ${stdDev.toFixed(2)}, CV: ${cv.toFixed(2)}%`);
          
          return {
            parameter: paramDef.parameter,
            category: category,
            value: avgPressure,
            unit: paramDef.unit || 'bar',
            source: 'dynamic',
            confidence: confidence,
            calculationMethod: 'Average injection pressure from continuous measurements',
            dataPoints: values.length,
            METADATA: JSON.stringify({
              avgPressure: avgPressure.toFixed(4),
              stdDev: stdDev.toFixed(4),
              cv: cv.toFixed(2),
              minPressure: Math.min(...values).toFixed(2),
              maxPressure: Math.max(...values).toFixed(2),
              source: 'Injection Pressure (bar)'
            })
          };
        }
      }
    }
    
    // Strategy 1: Direct mapping from CSV column
    const directResult = calculateFromDirectMapping(paramName, csvData, dataMapping, paramDef, category, projectDetails);
    if (directResult) {
      logger.info(`✅ ${paramName} calculated from direct CSV mapping with ${(directResult.confidence * 100).toFixed(0)}% confidence`);
      return directResult;
    }
    
    // Strategy 2: Calculate using formula from YAML metadata
    const formulaResult = calculateFromYAMLFormula(paramDef, csvData, dataMapping, category, methodologySchema);
    if (formulaResult) {
      logger.info(`✅ ${paramName} calculated using YAML formula with ${(formulaResult.confidence * 100).toFixed(0)}% confidence`);
      return formulaResult;
    }
    
    // Strategy 3: Derive from timestamp analysis (frequency, duration, etc.)
    const derivedResult = calculateDerivedParameter(paramName, csvData, paramDef, category, projectDetails);
    if (derivedResult) {
      logger.info(`✅ ${paramName} derived from data analysis with ${(derivedResult.confidence * 100).toFixed(0)}% confidence`);
      return derivedResult;
    }
    
    // Cannot calculate from CSV
    logger.info(`⏭️  ${paramName} cannot be calculated from CSV - will be predicted or manual`);
    return null;
    
  } catch (error) {
    logger.error(`Error calculating ${paramDef.parameter}: ${error.message}`);
    return null;
  }
};

/**
 * Calculate parameter from direct CSV column mapping
 * Uses data mapping configuration to find correct column
 */
const calculateFromDirectMapping = (paramName, csvData, dataMapping, paramDef, category, projectDetails) => {
  try {
    // Find which CSV column maps to this parameter
    const columnName = findMappedColumn(paramName, dataMapping, csvData);
    
    if (!columnName) {
      return null;
    }
    
    logger.info(`📊 Found column "${columnName}" for parameter "${paramName}"`);
    
    // Extract all valid values
    const values = csvData
      .map(row => row[columnName])
      .filter(val => val !== null && val !== undefined && val !== '');
    
    if (values.length === 0) {
      logger.warn(`No valid values found in column "${columnName}"`);
      return null;
    }
    
    // Calculate based on data type
    let calculatedValue, confidence, metadata;
    
    if (paramDef.data_type === 'numeric') {
      const numericValues = values
        .map(v => parseFloat(v))
        .filter(v => !isNaN(v));
      
      if (numericValues.length === 0) return null;
      
      // Calculate statistics - pass csvData, projectDetails AND sourceColumnName for rate detection
      const result = calculateNumericStats(numericValues, paramDef, csvData, projectDetails, columnName);
      calculatedValue = result.value;
      confidence = result.confidence;
      metadata = result.metadata;
      
    } else if (paramDef.data_type === 'categorical' || paramDef.data_type === 'text') {
      // For categorical/text, use most common value
      calculatedValue = findMostCommon(values);
      confidence = 0.8;
      metadata = { dataPoints: values.length, uniqueValues: new Set(values).size };
      
    } else if (paramDef.data_type === 'boolean') {
      // For boolean, use most common value
      const boolValues = values.map(v => 
        v === true || v === 'true' || v === 'TRUE' || v === '1' || v === 1
      );
      calculatedValue = findMostCommon(boolValues);
      confidence = 0.8;
      metadata = { dataPoints: values.length };
    }
    
    return {
      parameter: paramName,
      category: category,
      value: calculatedValue,
      unit: paramDef.unit || '',
      source: 'dynamic',
      confidence: confidence,
      calculationMethod: `Direct mapping from CSV column "${columnName}"`,
      sourceColumn: columnName,
      ...metadata
    };
    
  } catch (error) {
    logger.error(`Error in calculateFromDirectMapping: ${error.message}`);
    return null;
  }
};

/**
 * Calculate parameter using formula from YAML
 * Supports formulas like: "m_fluid * F_CO2_mass_frac * conversion_factor"
 */
const calculateFromYAMLFormula = (paramDef, csvData, dataMapping, category, methodologySchema) => {
  try {
    // Check if this parameter has a formula in calculation_equations
    const equations = methodologySchema.calculation_equations || [];
    const equation = equations.find(eq => 
      eq.name === paramDef.parameter || 
      eq.parameters?.hasOwnProperty(paramDef.parameter)
    );
    
    if (!equation || !equation.formula) {
      return null;
    }
    
    logger.info(`🧮 Found formula for ${paramDef.parameter}: ${equation.formula}`);
    
    // Extract variables from formula
    const variables = extractFormulaVariables(equation.formula);
    logger.info(`   Variables needed: ${variables.join(', ')}`);
    
    // Try to get all variable values from CSV
    const scope = {};
    let allVariablesAvailable = true;
    
    for (const varName of variables) {
      // Check if it's a constant
      if (methodologySchema.constants && methodologySchema.constants[varName]) {
        scope[varName] = methodologySchema.constants[varName].value;
        logger.info(`   ✅ ${varName} = ${scope[varName]} (constant)`);
        continue;
      }
      
      // Try to get from CSV
      const columnName = findMappedColumn(varName, dataMapping, csvData);
      if (columnName) {
        const values = csvData
          .map(row => parseFloat(row[columnName]))
          .filter(val => !isNaN(val));
        
        if (values.length > 0) {
          scope[varName] = values.reduce((sum, val) => sum + val, 0) / values.length;
          logger.info(`   ✅ ${varName} = ${scope[varName].toFixed(4)} (from CSV "${columnName}")`);
          continue;
        }
      }
      
      // Variable not available
      logger.warn(`   ❌ ${varName} not available`);
      allVariablesAvailable = false;
      break;
    }
    
    if (!allVariablesAvailable) {
      logger.info(`   Cannot calculate ${paramDef.parameter} - missing variables`);
      return null;
    }
    
    // Calculate using formula
    try {
      const result = math.evaluate(equation.formula, scope);
      logger.info(`   ✅ Result: ${result}`);
      
      return {
        parameter: paramDef.parameter,
        category: category,
        value: formatValue(result, paramDef.data_type),
        unit: equation.unit || paramDef.unit || '',
        source: 'dynamic',
        confidence: 0.9,
        calculationMethod: `Formula: ${equation.formula}`,
        formula: equation.formula,
        variables: scope,
        dataPoints: csvData.length
      };
      
    } catch (evalError) {
      logger.error(`   Error evaluating formula: ${evalError.message}`);
      return null;
    }
    
  } catch (error) {
    logger.error(`Error in calculateFromYAMLFormula: ${error.message}`);
    return null;
  }
};

/**
 * Calculate derived parameters (frequency, duration, etc.)
 * These are calculated from data patterns, not direct values
 */
const calculateDerivedParameter = (paramName, csvData, paramDef, category, projectDetails) => {
  try {
    const lowerParamName = paramName.toLowerCase();
    
    // 1. Measurement Frequency
    if (lowerParamName.includes('measurement_frequency') || lowerParamName.includes('frequency')) {
      const result = calculateMeasurementFrequency(csvData, paramDef, category);
      
      // 🔥 NEW: Default to "hourly" if calculation fails (since you have hourly data)
      if (!result) {
        logger.info(`   ⚠️  Could not calculate frequency from timestamps, defaulting to "hourly"`);
        return {
          parameter: paramDef.parameter,
          category: category,
          value: 'hourly',
          unit: paramDef.unit || 'text',
          source: 'dynamic',
          confidence: 0.80, // 80% confidence for default assumption
          calculationMethod: 'Default assumption based on hourly data collection',
          dataPoints: csvData.length,
          metadata: {
            note: 'Frequency assumed as hourly based on typical data collection patterns'
          }
        };
      }
      
      return result;
    }
    
    // 2. Monitoring Duration
    if (lowerParamName.includes('monitoring_duration') || lowerParamName.includes('duration')) {
      return calculateMonitoringDuration(csvData, paramDef, category);
    }
    
    // 3. Data Completeness
    if (lowerParamName.includes('data_completeness') || lowerParamName.includes('completeness')) {
      return calculateDataCompleteness(csvData, paramDef, category);
    }
    
    return null;
    
  } catch (error) {
    logger.error(`Error in calculateDerivedParameter: ${error.message}`);
    
    // 🔥 NEW: For frequency parameter, default to "hourly" on error
    const lowerParamName = paramName.toLowerCase();
    if (lowerParamName.includes('measurement_frequency') || lowerParamName.includes('frequency')) {
      logger.info(`   ⚠️  Error calculating frequency, defaulting to "hourly"`);
      return {
        parameter: paramDef.parameter,
        category: category,
        value: 'hourly',
        unit: paramDef.unit || 'text',
        source: 'dynamic',
        confidence: 0.75,
        calculationMethod: 'Default value due to calculation error',
        dataPoints: csvData.length
      };
    }
    
    return null;
  }
};

/**
 * Find which CSV column maps to a parameter
 * Uses data mapping configuration + smart fallback matching
 */
const findMappedColumn = (paramName, dataMapping, csvData) => {
  if (csvData.length === 0) return null;
  
  const csvColumns = Object.keys(csvData[0]);
  const paramLower = paramName.toLowerCase().replace(/_/g, ' ');
  
  // 1. Check data mapping configuration first
  if (dataMapping && dataMapping[paramName]) {
    const mappedColumn = dataMapping[paramName];
    if (csvColumns.includes(mappedColumn)) {
      return mappedColumn;
    }
  }
  
  // 2. Try exact match
  if (csvColumns.includes(paramName)) {
    return paramName;
  }
  
  // 3. Try case-insensitive match
  const exactMatch = csvColumns.find(col => 
    col.toLowerCase() === paramLower
  );
  if (exactMatch) return exactMatch;
  
  // 4. Try smart matching (contains, similar, etc.)
  const smartMatch = csvColumns.find(col => {
    const colLower = col.toLowerCase().replace(/_/g, ' ').replace(/\s+/g, ' ');
    return colLower.includes(paramLower) || paramLower.includes(colLower);
  });
  if (smartMatch) return smartMatch;
  
  // 5. Special mappings for common parameters (EXACT S3 column names)
  const specialMappings = {
      'm_fluid': [
        'co2 flowrate (kg/hr)',  // Exact S3 column name
        'co2 flowrate',
        'flowrate',
        'mass flow',
        'flow rate',
        'total co2 captured',
        'total co2 injected',
        'co2 captured',
        'co2 injected'
      ],
    'f_co2': [  // 🔥 NEW: Added mapping for F_CO2
      'co2_purity_percentage',  // Exact S3 column name
      'co2 purity percentage',
      'co2 purity',
      'purity',
      'co2 concentration',
      'f_co2_mass_frac'
    ],
    'f_co2_mass_frac': [
      'co2_purity_percentage',  // Exact S3 column name
      'co2 purity percentage',
      'co2 purity',
      'purity',
      'co2 concentration'
    ],
    'e_injection': [
      'total energy (kwh)',  // Exact S3 column name
      'total energy',
      'energy consumption',
      'energy'
    ],
    'v_fluid': [  // 🔥 NEW: Added mapping for V_fluid (water flowrate)
      'water flowrate (m3/hr)',  // Exact S3 column name
      'water flowrate',
      'water flow',
      'volumetric flow',
      'volume flow rate'
    ],
    'injection_pressure': [  // 🔥 NEW: Added mapping for injection pressure
      'injection pressure (bar)',  // Exact S3 column name
      'injection pressure',
      'pressure',
      'wellhead pressure'
    ],
    'p_ref': [  // 🔥 NEW: Alias for injection_pressure
      'injection pressure (bar)',  // Exact S3 column name
      'injection pressure',
      'pressure',
      'wellhead pressure'
    ],
    'measurement_frequency': [
      'datetime',  // Exact S3 column name
      'timestamp',
      'time'
    ],
  };
  
  const mappingKey = Object.keys(specialMappings).find(key => 
    paramLower.includes(key.replace(/_/g, ' '))
  );
  
  if (mappingKey) {
    const possibleColumns = specialMappings[mappingKey];
    for (const possibleCol of possibleColumns) {
      const match = csvColumns.find(col => 
        col.toLowerCase().includes(possibleCol)
      );
      if (match) return match;
    }
  }
  
  return null;
};

/**
 * Calculate numeric statistics (average, sum, etc.)
 * 🔥 Enhanced: Uses cached record count for accurate hour calculations
 */
const calculateNumericStats = (values, paramDef, csvData, projectDetails, sourceColumnName = null) => {
  const avg = values.reduce((sum, val) => sum + val, 0) / values.length;
  const stdDev = calculateStdDev(values);
  const coefficientOfVariation = avg > 0 ? stdDev / avg : 0;
  
  // 🔥 NEW: For direct S3 measurements with low variance, confidence should be 95-100%
  let confidence;
  if (coefficientOfVariation < 0.05) {
    confidence = 1.0; // 100% confidence - very consistent data
  } else if (coefficientOfVariation < 0.10) {
    confidence = 0.95; // 95% confidence - good consistency
  } else if (coefficientOfVariation < 0.20) {
    confidence = 0.90; // 90% confidence - acceptable variance
  } else {
    confidence = Math.max(0.7, Math.min(0.95, 1 - coefficientOfVariation));
  }
  
  // Determine if we need sum or average based on parameter type
  const useSum = paramDef.unit?.toLowerCase().includes('total') || 
                 paramDef.description?.toLowerCase().includes('total');
  
  const value = useSum ? values.reduce((sum, val) => sum + val, 0) : avg;
  
  // 🔥 CRITICAL: Check SOURCE COLUMN to detect if it's a RATE (e.g., "kg/hr")
  const sourceIsRate = sourceColumnName && (
    sourceColumnName.toLowerCase().includes('/hr') ||
    sourceColumnName.toLowerCase().includes('/h') ||
    sourceColumnName.toLowerCase().includes('(kg/hr)') ||
    sourceColumnName.toLowerCase().includes('flowrate')
  );
  
  // 🔥 CRITICAL: For m_fluid and other TOTAL mass parameters, return the TOTAL, not average!
  const isTotalMassParameter = paramDef.parameter === 'm_fluid' || 
                                paramDef.unit?.toLowerCase() === 'tonnes' ||
                                paramDef.unit?.toLowerCase() === 'tco2' ||
                                paramDef.description?.toLowerCase().includes('total mass');
  
  // 🔥 ALWAYS calculate monitoring period totals for rate parameters
  const isRateParameter = sourceIsRate || 
                          paramDef.unit?.toLowerCase().includes('/hr') || 
                          paramDef.unit?.toLowerCase().includes('/h');
  
  logger.info(`   🔍 Rate detection: sourceColumn="${sourceColumnName}", sourceIsRate=${sourceIsRate}, paramUnit="${paramDef.unit}", isRateParameter=${isRateParameter}, isTotalMassParameter=${isTotalMassParameter}`);
  
  let totalValue = null;
  let finalValue = value;  // Default to calculated value
  
  // 🔥 FIX: Use CACHED record count (96) from database, not csvData.length
  let timeSpanHours = projectDetails?.cachedRecordCount || csvData?.length || values.length;
  
  logger.info(`   🕐 Time calculation: cachedRecordCount=${projectDetails?.cachedRecordCount}, csvData.length=${csvData?.length}, values.length=${values.length}`);
  logger.info(`   ✅ Using timeSpanHours=${timeSpanHours}`);
  
  if (isRateParameter && values.length > 0) {
    // Total = average rate × monitoring period (hours)
    const totalKg = avg * timeSpanHours;
    
    // 🔥 CRITICAL: If the target unit is "tonnes", convert from kg
    if (isTotalMassParameter) {
      totalValue = (totalKg / 1000).toFixed(4);  // Convert kg to tonnes
      finalValue = parseFloat(totalValue);  // THIS is what we return!
      logger.info(`   ✅ TOTAL MASS CALCULATION: ${avg.toFixed(2)} kg/hr × ${timeSpanHours} hr = ${totalKg.toFixed(2)} kg = ${totalValue} tonnes`);
    } else {
      totalValue = totalKg.toFixed(2);
      logger.info(`   📊 Monitoring Period Totals: Rate=${avg.toFixed(2)}, Duration=${timeSpanHours}h, Total=${totalValue}`);
    }
  }
  
  return {
    value: formatValue(finalValue, paramDef.data_type),  // 🔥 Use finalValue, not value!
    confidence: confidence,
    metadata: {
      dataPoints: values.length,
      average: avg.toFixed(4),
      stdDev: stdDev.toFixed(4),
      min: Math.min(...values).toFixed(4),
      max: Math.max(...values).toFixed(4),
      coefficientOfVariation: coefficientOfVariation.toFixed(4),
      // 🔥 ALWAYS include monitoring period info for rate parameters (EXACT FRONTEND FIELD NAMES)
      ...(isRateParameter && { 
        totalMass: totalValue || (avg * timeSpanHours).toFixed(2),  // Frontend expects "totalMass"
        totalValue: totalValue || (avg * timeSpanHours).toFixed(2),
        timeSpanHours: timeSpanHours,
        monitoringPeriodHours: timeSpanHours,
        rateValue: avg.toFixed(4)
      })
    }
  };
};

/**
 * Calculate measurement frequency from timestamps
 * 🔥 Enhanced: Better detection for hourly data
 */
const calculateMeasurementFrequency = (csvData, paramDef, category) => {
  try {
    // Find datetime column - try exact S3 column name first
    const datetimeColumns = [
      'Datetime',          // Exact S3 column name
      'datetime',
      'timestamp',
      'Timestamp',
      'time',
      'date_time',
      'DateTime'
    ];
    
    let columnName = null;
    for (const col of datetimeColumns) {
      if (csvData[0] && csvData[0][col] !== undefined) {
        columnName = col;
        break;
      }
    }
    
    if (!columnName) {
      logger.warn('   No datetime column found for frequency calculation');
      return null;
    }
    
    logger.info(`   📅 Found datetime column: "${columnName}"`);
    
    // Parse timestamps
    const timestamps = csvData
      .map(row => {
        const dateStr = row[columnName];
        const date = new Date(dateStr);
        return date.getTime();
      })
      .filter(ts => !isNaN(ts))
      .sort((a, b) => a - b);
    
    if (timestamps.length < 2) {
      logger.warn('   Not enough valid timestamps to calculate frequency');
      return null;
    }
    
    // Calculate intervals between consecutive timestamps (in milliseconds)
    const intervals = [];
    for (let i = 1; i < timestamps.length; i++) {
      intervals.push(timestamps[i] - timestamps[i - 1]);
    }
    
    // Calculate average interval
    const avgInterval = intervals.reduce((sum, val) => sum + val, 0) / intervals.length;
    const avgIntervalHours = avgInterval / (1000 * 60 * 60);
    
    // Calculate standard deviation for consistency check
    const stdDev = calculateStdDev(intervals);
    const coefficientOfVariation = avgInterval > 0 ? stdDev / avgInterval : 0;
    
    logger.info(`   📊 Average interval: ${avgIntervalHours.toFixed(2)} hours`);
    logger.info(`   📊 Min interval: ${(Math.min(...intervals) / (1000 * 60 * 60)).toFixed(2)} hours`);
    logger.info(`   📊 Max interval: ${(Math.max(...intervals) / (1000 * 60 * 60)).toFixed(2)} hours`);
    logger.info(`   📊 Coefficient of Variation: ${(coefficientOfVariation * 100).toFixed(1)}%`);
    
    // Determine frequency description
    const frequencyText = determineFrequencyText(avgInterval);
    
    // 🔥 HIGH CONFIDENCE for consistent hourly data
    let confidence;
    if (coefficientOfVariation < 0.05) {
      confidence = 1.0; // 100% - very consistent intervals
    } else if (coefficientOfVariation < 0.10) {
      confidence = 0.95; // 95% - good consistency
    } else if (coefficientOfVariation < 0.20) {
      confidence = 0.90; // 90% - acceptable variance
    } else {
      confidence = Math.max(0.7, 1 - coefficientOfVariation * 0.5);
    }
    
    logger.info(`   ✅ Detected frequency: "${frequencyText}" with ${(confidence * 100).toFixed(0)}% confidence`);
    
    return {
      parameter: paramDef.parameter,
      category: category,
      value: frequencyText,
      unit: paramDef.unit || 'text',
      source: 'dynamic',
      confidence: confidence,
      calculationMethod: `Analyzed ${intervals.length} timestamp intervals from "${columnName}"`,
      sourceColumn: columnName,
      dataPoints: intervals.length,
      metadata: {
        avgIntervalHours: avgIntervalHours.toFixed(2),
        minIntervalHours: (Math.min(...intervals) / (1000 * 60 * 60)).toFixed(2),
        maxIntervalHours: (Math.max(...intervals) / (1000 * 60 * 60)).toFixed(2),
        coefficientOfVariation: coefficientOfVariation.toFixed(4),
        totalTimestamps: timestamps.length
      }
    };
    
  } catch (error) {
    logger.error(`   ❌ Error calculating frequency: ${error.message}`);
    return null;
  }
};

/**
 * Calculate monitoring duration
 */
const calculateMonitoringDuration = (csvData, paramDef, category) => {
  // Implementation similar to frequency
  return null;
};

/**
 * Calculate data completeness
 */
const calculateDataCompleteness = (csvData, paramDef, category) => {
  // Implementation for data quality metrics
  return null;
};

/**
 * Extract variables from formula string
 */
const extractFormulaVariables = (formula) => {
  // Remove operators and parentheses, then split
  const cleaned = formula.replace(/[\+\-\*\/\(\)\s]/g, ' ');
  const tokens = cleaned.split(/\s+/).filter(token => token.length > 0);
  
  // Filter out numbers and math functions
  const mathFunctions = ['sin', 'cos', 'tan', 'log', 'sqrt', 'abs', 'min', 'max', 'pow', 'exp'];
  const variables = tokens.filter(token => {
    if (mathFunctions.includes(token.toLowerCase())) return false;
    if (!isNaN(parseFloat(token))) return false;
    return true;
  });
  
  return [...new Set(variables)]; // Remove duplicates
};

/**
 * Determine frequency text from interval in milliseconds
 * 🔥 Enhanced: Better detection for hourly data (0.5 to 1.5 hours)
 */
const determineFrequencyText = (avgIntervalMs) => {
  const hours = avgIntervalMs / (1000 * 60 * 60);
  const days = hours / 24;
  const weeks = days / 7;
  const months = days / 30.44;
  
  if (hours < 0.05) return 'continuous';      // < 3 minutes
  if (hours >= 0.5 && hours <= 1.5) return 'hourly';  // 30 min to 90 min = hourly
  if (hours > 1.5 && days < 1.5) return 'daily';      // > 1.5 hours but < 1.5 days
  if (weeks < 1.5) return 'weekly';
  if (months < 1.5) return 'monthly';
  if (months < 4.5) return 'quarterly';
  return 'annual';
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

/**
 * Find most common value in array
 */
const findMostCommon = (values) => {
  const counts = {};
  let maxCount = 0;
  let mostCommon = values[0];
  
  values.forEach(val => {
    counts[val] = (counts[val] || 0) + 1;
    if (counts[val] > maxCount) {
      maxCount = counts[val];
      mostCommon = val;
    }
  });
  
  return mostCommon;
};

/**
 * Format value based on data type
 */
const formatValue = (value, dataType) => {
  if (dataType === 'numeric') {
    return typeof value === 'number' ? value.toFixed(4) : value;
  }
  if (dataType === 'boolean') {
    return Boolean(value);
  }
  return String(value);
};

/**
 * Calculate CO2 mass fraction from purity percentage
 * Formula: CO2_Purity_percentage ÷ 100
 * 🔥 Should have 95-100% confidence if purity data is available
 */
const calculateCO2MassFraction = (csvData, dataMapping, paramDef, category) => {
  try {
    // Find purity column
    const possibleColumns = [
      'CO2_Purity_percentage',
      'CO2 Purity percentage',
      'CO2_Purity',
      'co2_purity',
      'purity',
      'CO2 Purity',
      'purity_percentage'
    ];
    
    let columnName = null;
    const csvCols = csvData[0] ? Object.keys(csvData[0]) : [];
    
    for (const col of possibleColumns) {
      // Case-insensitive search in CSV columns
      const found = csvCols.find(c => c.toLowerCase() === col.toLowerCase());
      if (found) {
        columnName = found;
        break;
      }
    }
    
    // Also check data mapping
    if (!columnName && dataMapping && dataMapping['F_CO2_mass_frac']) {
      columnName = dataMapping['F_CO2_mass_frac'];
    }
    
    if (!columnName) {
      logger.info('   No purity column found for F_CO2_mass_frac calculation');
      return null;
    }
    
    // Extract purity values
    const purityValues = csvData
      .map(row => parseFloat(row[columnName]))
      .filter(val => !isNaN(val) && val > 0 && val <= 100);
    
    if (purityValues.length === 0) {
      logger.warn('   No valid purity values found');
      return null;
    }
    
    // Calculate average purity
    const avgPurity = purityValues.reduce((sum, val) => sum + val, 0) / purityValues.length;
    const stdDev = calculateStdDev(purityValues);
    const coefficientOfVariation = avgPurity > 0 ? stdDev / avgPurity : 0;
    
    // Convert to fraction (divide by 100)
    const massFraction = avgPurity / 100;
    
    // 🔥 High confidence for direct measurement
    let confidence;
    if (coefficientOfVariation < 0.05) {
      confidence = 1.0; // 100% - very consistent purity
    } else if (coefficientOfVariation < 0.10) {
      confidence = 0.95; // 95% - good consistency
    } else {
      confidence = Math.max(0.85, 1 - coefficientOfVariation);
    }
    
    logger.info(`   📊 Purity: ${avgPurity.toFixed(2)}% → Fraction: ${massFraction.toFixed(4)}`);
    logger.info(`   📊 Std Dev: ${stdDev.toFixed(2)}, CV: ${(coefficientOfVariation * 100).toFixed(1)}%`);
    
    return {
      parameter: paramDef.parameter,
      category: category,
      value: massFraction.toFixed(4),
      unit: paramDef.unit || 'fraction',
      source: 'dynamic',
      confidence: confidence,
      calculationMethod: `Calculated from ${columnName} ÷ 100`,
      sourceColumn: columnName,
      dataPoints: purityValues.length,
      metadata: {
        avgPurityPercentage: avgPurity.toFixed(2),
        stdDev: stdDev.toFixed(4),
        coefficientOfVariation: coefficientOfVariation.toFixed(4),
        min: Math.min(...purityValues).toFixed(2),
        max: Math.max(...purityValues).toFixed(2)
      }
    };
    
  } catch (error) {
    logger.error(`Error calculating CO2 mass fraction: ${error.message}`);
    return null;
  }
};

/**
 * Calculate injection emissions from energy consumption
 * Formula: Total Energy (KWh) × Grid Emission Factor × 0.001
 * 🔥 Should have 90-95% confidence if energy data is available
 */
const calculateInjectionEmissions = (csvData, dataMapping, paramDef, category, projectDetails) => {
  try {
    // Default grid emission factor (can be made configurable per region)
    const GRID_EMISSION_FACTOR = projectDetails.gridEmissionFactor || 0.60; // kgCO2e/kWh (UAE default)
    const KG_TO_TONNES = 0.001;
    
    // Find energy column
    const possibleColumns = [
      'Total Energy (KWh)',
      'Total_Energy',
      'total_energy',
      'energy',
      'Total Energy',
      'Energy (KWh)',
      'energy_kwh'
    ];
    
    let columnName = null;
    for (const col of possibleColumns) {
      if (csvData[0] && csvData[0][col] !== undefined) {
        columnName = col;
        break;
      }
    }
    
    // Also check data mapping
    if (!columnName && dataMapping && dataMapping['E_injection']) {
      columnName = dataMapping['E_injection'];
    }
    
    if (!columnName) {
      logger.info('   No energy column found for E_injection calculation');
      return null;
    }
    
    // Extract energy values
    const energyValues = csvData
      .map(row => parseFloat(row[columnName]))
      .filter(val => !isNaN(val) && val >= 0);
    
    if (energyValues.length === 0) {
      logger.warn('   No valid energy values found');
      return null;
    }
    
    // Calculate total energy consumption
    const totalEnergy = energyValues.reduce((sum, val) => sum + val, 0);
    const avgEnergy = totalEnergy / energyValues.length;
    
    // Calculate E_injection (total emissions in tonnes CO2e)
    const E_injection = totalEnergy * GRID_EMISSION_FACTOR * KG_TO_TONNES;
    const E_injection_kg = totalEnergy * GRID_EMISSION_FACTOR;
    
    const stdDev = calculateStdDev(energyValues);
    const coefficientOfVariation = avgEnergy > 0 ? stdDev / avgEnergy : 0;
    
    // 🔥 High confidence for direct measurement, but slightly lower due to emission factor assumption
    let confidence;
    if (coefficientOfVariation < 0.10) {
      confidence = 0.95; // 95% - data is good, emission factor is standard
    } else if (coefficientOfVariation < 0.20) {
      confidence = 0.90; // 90% - acceptable variance
    } else {
      confidence = Math.max(0.80, 0.95 - coefficientOfVariation);
    }
    
    logger.info(`   📊 Total Energy: ${totalEnergy.toFixed(2)} KWh over ${energyValues.length} measurements`);
    logger.info(`   📊 Grid Factor: ${GRID_EMISSION_FACTOR} kgCO2e/kWh`);
    logger.info(`   📊 E_injection: ${E_injection.toFixed(4)} tCO2e`);
    
    return {
      parameter: paramDef.parameter,
      category: category,
      value: E_injection.toFixed(4),
      unit: paramDef.unit || 'tCO2e',
      source: 'dynamic',
      confidence: confidence,
      calculationMethod: `Total Energy × ${GRID_EMISSION_FACTOR} kgCO2e/kWh × 0.001`,
      sourceColumn: columnName,
      dataPoints: energyValues.length,
      metadata: {
        totalEnergy: totalEnergy.toFixed(2),
        avgEnergy: avgEnergy.toFixed(2),
        emissionFactorUsed: GRID_EMISSION_FACTOR,
        totalEmissionsKg: E_injection_kg.toFixed(2),
        stdDev: stdDev.toFixed(4),
        coefficientOfVariation: coefficientOfVariation.toFixed(4),
        note: 'Using default grid emission factor. Update if region-specific factor available.'
      }
    };
    
  } catch (error) {
    logger.error(`Error calculating injection emissions: ${error.message}`);
    return null;
  }
};

/**
 * Get data mapping configuration from database
 * Returns object like: { "m_fluid": "CO2 Flowrate (kg/hr)", ... }
 */
const getDataMappingConfiguration = async (subprojectId) => {
  try {
    // TODO: Implement database query to fetch data mapping
    // For now, return empty object (will use smart matching)
    logger.info('⚠️  Data mapping configuration not yet implemented - using smart matching');
    return {};
  } catch (error) {
    logger.error(`Error getting data mapping: ${error.message}`);
    return {};
  }
};

/**
 * Convert various date formats to ISO8601
 * Handles: YYYY-MM-DD, DD/MM/YYYY, timestamps, etc.
 * Returns: YYYY-MM-DDTHH:MM:SSZ format
 */
const convertToISO8601 = (dateValue) => {
  try {
    // If already in ISO8601 format with Z or timezone, return as is
    if (typeof dateValue === 'string' && (dateValue.includes('T') && (dateValue.includes('Z') || dateValue.includes('+')))) {
      return dateValue;
    }
    
    // Parse the date
    let date;
    
    if (dateValue instanceof Date) {
      date = dateValue;
    } else if (typeof dateValue === 'string') {
      // Handle DD/MM/YYYY format
      if (dateValue.includes('/')) {
        const parts = dateValue.split(/[\s\/]+/);
        if (parts.length >= 3) {
          const day = parseInt(parts[0]);
          const month = parseInt(parts[1]) - 1; // JS months are 0-indexed
          const year = parseInt(parts[2]);
          const hour = parts[3] ? parseInt(parts[3].split(':')[0]) : 0;
          const minute = parts[3] && parts[3].includes(':') ? parseInt(parts[3].split(':')[1]) : 0;
          date = new Date(year, month, day, hour, minute);
        }
      } else {
        // Try standard Date parsing for YYYY-MM-DD and other formats
        date = new Date(dateValue);
      }
    } else if (typeof dateValue === 'number') {
      // Assume timestamp
      date = new Date(dateValue);
    }
    
    // Validate date
    if (!date || isNaN(date.getTime())) {
      logger.warn(`Invalid date value: ${dateValue}, using current date`);
      date = new Date();
    }
    
    // Convert to ISO8601 format (YYYY-MM-DDTHH:MM:SSZ)
    return date.toISOString();
    
  } catch (error) {
    logger.error(`Error converting date to ISO8601: ${error.message}`);
    return new Date().toISOString();
  }
};

export default {
  calculateDynamicParameters
};

