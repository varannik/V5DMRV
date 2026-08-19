/**
 * Intelligent Parameter Service
 * Orchestrates dynamic calculation and prediction
 * 
 * Flow:
 * 1. Load methodology parameters from YAML (20 for Puro, 29 for Isometric)
 * 2. Load existing LCA measurements from database (E_capture, E_transport, E_injection, etc.)
 * 3. Calculate dynamic parameters from CSV data (4 for Puro)
 * 4. Predict remaining parameters using YAML + project details
 * 5. Return complete parameter set with source indicators
 */

import logger from '../logger.js';
import { loadMethodologySchema } from './methodologyLoader.js';
import { calculateDynamicParameters } from './universalDynamicCalculationEngine.js'; // 🔥 NEW: Universal engine
import { predictParameters } from './predictionEngine.js';
import { create, all } from 'mathjs';
import pool from '../config/db.js';

const math = create(all);

/**
 * 🔥 NEW: Load existing LCA measurements from database
 * These are emission values that were manually entered or calculated in LCA Calculation
 */
const loadExistingLCAMeasurements = async (subprojectId, methodologyCode) => {
  if (!subprojectId) {
    logger.warn('⚠️ No subprojectId provided, skipping LCA measurement loading');
    return [];
  }
  
  logger.info(`🔷 Loading LCA measurements for subproject: ${subprojectId}`);
  
  try {
    // 🔥 LCA EMISSION COMPONENT PARAMETERS to load from database
    // NOTE: E_project and total_emissions are CALCULATED from these, NOT loaded!
    const lcaEmissionParams = [
      'E_capture', 'E_transport', 'E_injection', 'E_ECO', 'E_MA', 'E_reversal', 'E_leakage',
      'E_released',
      // ISO methodology equivalents
      'CO2e_Energy', 'CO2e_Transportation', 'CO2e_Embodied', 'CO2e_Misc', 'CO2e_Leakage',
      // E_project and total_emissions are EXCLUDED - they must be CALCULATED!
      
      // 🔥 COMPLIANCE PARAMETERS - loaded from compliance module entries
      'storage_permit_number', 'storage_type', 'storage_monitoring_system_operational',
      'F_eligible_source', 'F_eligible_biomass', 'overall_uncertainty',
      // Isometric equivalents
      'biogenic_fraction', 'biomass_fraction', 'measurement_error'
    ];
    
    const query = `
      SELECT DISTINCT ON (m.parameter)
        m.parameter,
        m.value,
        m.unit,
        m.metadata
      FROM measurements m
        WHERE m.subproject_id = $1
          AND (
            m.parameter = ANY($2)
            OR m.metadata->>'source' = 'LCA_CALCULATION'
            OR m.metadata->>'source' = 'LCA_EMISSIONS'
            OR m.metadata->>'source' = 'COMPLIANCE_MODULE'
          )

      ORDER BY m.parameter, m.updated_at DESC NULLS LAST, m."timestamp" DESC
    `;
    
    const result = await pool.query(query, [subprojectId, lcaEmissionParams]);
    
    logger.info(`🔷🔷🔷 Loaded ${result.rows.length} existing LCA/Compliance measurements from database 🔷🔷🔷`);
    
    // Transform to parameter format
    const lcaParams = result.rows.map(row => {
      const metadata = row.metadata || {};
      const metadataSource = metadata.source || '';
      
      // Determine if this is a compliance parameter or LCA emission
      const complianceParams = ['storage_permit_number', 'storage_type', 'storage_monitoring_system_operational',
        'F_eligible_source', 'F_eligible_biomass', 'overall_uncertainty', 
        'biogenic_fraction', 'biomass_fraction', 'measurement_error'];
      
      const isCompliance = complianceParams.includes(row.parameter) || 
        ['PERMIT_TRACKER', 'REVERSAL_EVENTS', 'BIOMASS_SUSTAINABILITY', 'RADIOCARBON_14C', 
         'UNCERTAINTY_ASSESSMENT', 'EMBODIED_EMISSIONS', 'COMPLIANCE_MODULE'].includes(metadataSource);
      
      const isLCA = metadataSource === 'LCA_CALCULATION' || lcaEmissionParams.includes(row.parameter);
      
      // Use string value for text parameters, numeric for emissions
      const isNumeric = !['storage_permit_number', 'storage_type', 'storage_monitoring_system_operational'].includes(row.parameter);
      const value = isNumeric ? (parseFloat(row.value) || 0) : row.value;
      
      logger.info(`   🔷 DB Load: ${row.parameter} = ${value} ${row.unit || ''} (source: ${metadataSource || 'database'})`);
      
      return {
        parameter: row.parameter,
        category: isCompliance ? 'compliance_data' : 'energy_emissions',
        value: value,
        unit: row.unit || (isNumeric ? (isLCA ? 'tCO2e' : '') : ''),
        source: metadataSource || (isLCA ? 'LCA_CALCULATION' : 'database_lca'),
        confidence: 1.0,
        calculationMethod: isCompliance ? 'Loaded from Compliance module' : 'Loaded from saved LCA measurements',
        METADATA: metadata
      };
    });
    
    return lcaParams;
    
  } catch (error) {
    logger.error(`❌ Error loading LCA measurements: ${error.message}`);
    return [];
  }
};

/**
 * Generate complete validation parameters
 * 
 * @param csvData - Raw measurement data from S3
 * @param methodology - Methodology code
 * @param registry - Registry code
 * @param projectDetails - Project context
 * @param options - Optional flags:
 *   - skipDatabaseLCA: If true, skip loading old LCA values from database
 *   - currentLcaParams: Array of current LCA entries to use instead of database values
 */
export const generateValidationParameters = async (csvData, methodology, registry, projectDetails = {}, options = {}) => {
  try {
    const { skipDatabaseLCA = false, currentLcaParams = [] } = options;
    
    logger.info(`🚀 Starting intelligent parameter generation`);
    logger.info(`📋 Methodology: ${methodology}, Registry: ${registry}`);
    logger.info(`📊 CSV Data Rows: ${csvData?.length || 0}`);
    logger.info(`📊 Project Details: subprojectId=${projectDetails.subprojectId}`);
    logger.info(`🔥 skipDatabaseLCA: ${skipDatabaseLCA}, currentLcaParams count: ${currentLcaParams?.length || 0}`);
    
    // Step 1: Load methodology YAML to get all required parameters
    const methodologySchema = await loadMethodologySchema(methodology);
    
    if (!methodologySchema || !methodologySchema.required_data) {
      throw new Error(`Methodology ${methodology} not found or invalid`);
    }
    
    // Count total parameters - handle both formats
    let totalParams = 0;
    if (Array.isArray(methodologySchema.required_data)) {
      // Flat array format (like Verra)
      totalParams = methodologySchema.required_data.length;
      logger.info(`📝 Using flat array format for required_data`);
    } else {
      // Category-based object format (like Puro, Isometric)
      Object.values(methodologySchema.required_data).forEach(params => {
        if (Array.isArray(params)) {
          totalParams += params.length;
        }
      });
      logger.info(`📝 Using category-based format for required_data`);
    }
    
    logger.info(`📝 Total parameters in methodology: ${totalParams}`);
    
    // 🔥 CRITICAL FIX: Handle LCA data loading based on skipDatabaseLCA flag
    const subprojectId = projectDetails.subproject_id || projectDetails.subprojectId;
    let existingLCAParams = [];
    
    if (skipDatabaseLCA) {
      // 🔥 Use ONLY the LCA params passed from frontend (current state)
      // DO NOT load old values from database!
      logger.info(`🔥🔥🔥 SKIPPING DATABASE LCA LOADING (skipDatabaseLCA=true) 🔥🔥🔥`);
      
      if (currentLcaParams && currentLcaParams.length > 0) {
        // Transform frontend LCA params to the expected format
        existingLCAParams = currentLcaParams.map(p => ({
          parameter: p.parameter || p.PARAMETER,
          category: 'energy_emissions',
          value: parseFloat(p.value || p.VALUE) || 0,
          unit: p.unit || p.UNIT || 'tCO2e',
          source: 'LCA_CALCULATION',
          confidence: 1.0,
          calculationMethod: 'User LCA entry (from frontend)',
          metadata: { source: 'LCA_CALCULATION', dataSource: 'frontend_current_state' }
        }));
        
        logger.info(`🔥 Using ${existingLCAParams.length} LCA params from frontend (current state):`);
        existingLCAParams.forEach(p => {
          logger.info(`   📌 ${p.parameter}: ${p.value} ${p.unit}`);
        });
      } else {
        logger.info(`🔥 No current LCA params from frontend - will use dynamic calculations only`);
      }
    } else {
      // Legacy behavior: Load from database
      logger.info(`🔷 Looking for LCA data with subprojectId: ${subprojectId} (loading from database)`);
      existingLCAParams = await loadExistingLCAMeasurements(subprojectId, methodology);
      logger.info(`🔷 Loaded ${existingLCAParams.length} existing LCA parameters from database`);
    }
    
    // Step 2: Calculate dynamic parameters from CSV data
    const dynamicParams = await calculateDynamicParameters(csvData, methodology, registry, projectDetails);
    logger.info(`✅ Dynamic parameters calculated: ${dynamicParams.length}`);
    
    // Step 3: Predict remaining parameters
    // 🔥 IMPORTANT: Include existing LCA params so prediction engine skips them
    const predictedParams = predictParameters(methodology, projectDetails, [...dynamicParams, ...existingLCAParams]);
    logger.info(`✅ Parameters predicted: ${predictedParams.length}`);
    
    // Step 4: Execute YAML calculation equations using predicted + dynamic + LCA values
    logger.info(`🔥 DEBUG: About to execute calculation equations...`);
    logger.info(`🔥 DEBUG: methodologySchema.calculation_equations exists: ${!!methodologySchema.calculation_equations}`);
    logger.info(`🔥 DEBUG: Number of equations: ${methodologySchema.calculation_equations?.length || 0}`);
    
    // 🔥 DEBUG: Log all available parameters BEFORE calculation (including LCA from database!)
    logger.info(`🔥 DEBUG: Available parameters for calculation:`);
    logger.info(`   📊 From LCA Database (${existingLCAParams.length}):`);
    existingLCAParams.forEach(p => {
      logger.info(`      🔷 ${p.parameter}: ${p.value} (${p.source})`);
    });
    logger.info(`   📊 From Dynamic Calculation (${dynamicParams.length}):`);
    dynamicParams.forEach(p => {
      logger.info(`      🟢 ${p.parameter}: ${p.value} (${p.source})`);
    });
    logger.info(`   📊 From Prediction (${predictedParams.length}):`);
    predictedParams.slice(0, 10).forEach(p => {
      logger.info(`      🟡 ${p.parameter}: ${p.value} (${p.source})`);
    });
    if (predictedParams.length > 10) {
      logger.info(`      ... and ${predictedParams.length - 10} more predicted params`);
    }
    
    // 🔥 SIMPLE FIX: For Puro-Earth 1.yml, directly map gross_co2_capture from m_fluid
    // Since m_fluid is already the total CO2 mass flow in tonnes!
    const simpleCalculatedParams = [];
    // 🔥 Combine all params for lookups
    const allAvailableParams = [...existingLCAParams, ...dynamicParams, ...predictedParams];
    
    // Support both old and new Puro codes
    if (methodology === 'GSC000000' || methodology === 'GSC2024' || methodology.includes('Puro')) {
      const m_fluid_param = allAvailableParams.find(p => p.parameter === 'm_fluid');
      const F_CO2_param = allAvailableParams.find(p => p.parameter === 'F_CO2' || p.parameter === 'F_CO2_mass_frac');
      
      if (m_fluid_param && F_CO2_param) {
        const m_fluid_value = parseFloat(m_fluid_param.value);
        const F_CO2_value = parseFloat(F_CO2_param.value);
        
        // Ensure values are valid numbers
        if (!isNaN(m_fluid_value) && !isNaN(F_CO2_value)) {
          const gross_co2_capture = m_fluid_value * F_CO2_value;
          
          logger.info(`🔥 DIRECT CALCULATION: gross_co2_capture = ${m_fluid_value} × ${F_CO2_value} = ${gross_co2_capture.toFixed(4)} tCO2`);
          
          simpleCalculatedParams.push({
            parameter: 'gross_co2_capture',
            category: 'calculated',
            value: gross_co2_capture.toFixed(4),
            unit: 'tCO2',
            source: 'calculated',
            confidence: 1.0,
            calculationMethod: `Direct: m_fluid (${m_fluid_value} tonnes) × F_CO2_mass_frac (${F_CO2_value})`
          });
          
          // Also add C_injected as alias for gross_co2_capture in Puro
          simpleCalculatedParams.push({
            parameter: 'C_injected',
            category: 'calculated',
            value: gross_co2_capture.toFixed(4),
            unit: 'tCO2',
            source: 'calculated',
            confidence: 1.0,
            calculationMethod: `Alias for gross_co2_capture: ${gross_co2_capture.toFixed(4)} tCO2`
          });
        }
      }
    }
    
    // 🔥 ISO000000: Direct calculation of co2_removed, co2_stored, net_co2_removal
    if (methodology === 'ISO000000' || methodology.includes('Isometric') || registry?.toLowerCase() === 'isometric') {
      const m_fluid_param = allAvailableParams.find(p => p.parameter === 'm_fluid');
      const C_mean_inj_param = allAvailableParams.find(p => 
        p.parameter === 'C_mean_inj' || p.parameter === 'c_mean_inj'
      );
      
      const m_fluid_value = m_fluid_param ? parseFloat(m_fluid_param.value) : 0;
      // C_mean_inj: source-type-specific defaults
      //   - DAC / Mineralization: ~1.0 (pure CO2 stream)
      //   - Biogenic: ~0.15-0.45 (lower CO2 concentration in flue gas)
      //   - Carbon Capture (industrial): ~0.85-0.95 (post-capture purified stream)
      const co2SourceParam = allAvailableParams.find(p => p.parameter === 'co2_source_type');
      const co2SourceType = (co2SourceParam?.value || '').toString().toLowerCase();
      let C_mean_inj_default = 1.0; // DAC default
      if (co2SourceType.includes('biogenic') || co2SourceType.includes('biomass')) {
        C_mean_inj_default = 0.3; // Biogenic flue gas — lower CO2 concentration
      } else if (co2SourceType.includes('carbon capture') || co2SourceType.includes('industrial')) {
        C_mean_inj_default = 0.9; // Industrial post-capture stream
      }
      let C_mean_inj_value = C_mean_inj_param ? parseFloat(C_mean_inj_param.value) : C_mean_inj_default;
      if (isNaN(C_mean_inj_value) || C_mean_inj_value === 0) C_mean_inj_value = C_mean_inj_default;
      
      if (m_fluid_value > 0) {
        const co2_removed_value = m_fluid_value * C_mean_inj_value;
        const co2_stored_value = co2_removed_value; // For mineralization: stored = removed
        
        logger.info(`🔥 ISO DIRECT CALCULATION:`);
        logger.info(`   m_fluid = ${m_fluid_value} tonnes`);
        logger.info(`   C_mean_inj = ${C_mean_inj_value} (fraction)`);
        logger.info(`   co2_removed = ${m_fluid_value} × ${C_mean_inj_value} = ${co2_removed_value.toFixed(4)} tCO2`);
        logger.info(`   co2_stored = co2_removed = ${co2_stored_value.toFixed(4)} tCO2`);
        
        // Add C_mean_inj if not already present
        if (!allAvailableParams.find(p => p.parameter === 'C_mean_inj')) {
          simpleCalculatedParams.push({
            parameter: 'C_mean_inj',
            category: 'fluid_data',
            value: C_mean_inj_value.toFixed(4),
            unit: 'fraction',
            source: 'calculated',
            confidence: C_mean_inj_param ? 0.9 : 0.7,
            calculationMethod: C_mean_inj_param 
              ? `From prediction: ${C_mean_inj_value}` 
              : `Default ${C_mean_inj_default} for ${co2SourceType || 'DAC/mineralization'} source type`
          });
        }
        
        simpleCalculatedParams.push({
          parameter: 'co2_removed',
          category: 'calculated',
          value: co2_removed_value.toFixed(4),
          unit: 'tCO2',
          source: 'calculated',
          confidence: 1.0,
          calculationMethod: `m_fluid (${m_fluid_value.toFixed(4)} tonnes) × C_mean_inj (${C_mean_inj_value})`
        });
        
        simpleCalculatedParams.push({
          parameter: 'co2_stored',
          category: 'calculated',
          value: co2_stored_value.toFixed(4),
          unit: 'tCO2',
          source: 'calculated',
          confidence: 1.0,
          calculationMethod: `For in-situ mineralization: co2_stored = co2_removed = ${co2_stored_value.toFixed(4)} tCO2`
        });
        
        // Calculate total_emissions from LCA if available
        const emissionParams = ['CO2e_Energy', 'CO2e_Transportation', 'CO2e_Embodied', 'CO2e_Misc', 'CO2e_Leakage', 'CO2e_Replacement'];
        let total_emissions_value = 0;
        
        // First check for LCA entries
        const lcaEmissions = existingLCAParams.filter(p => emissionParams.includes(p.parameter) || (p.SOURCE || p.source || '').toUpperCase() === 'LCA_CALCULATION');
        if (lcaEmissions.length > 0) {
          total_emissions_value = lcaEmissions.reduce((sum, p) => sum + (parseFloat(p.value) || 0), 0);
          logger.info(`   total_emissions (from LCA) = ${total_emissions_value.toFixed(4)} tCO2e`);
        } else {
          for (const ep of emissionParams) {
            const found = allAvailableParams.find(p => p.parameter === ep);
            if (found) total_emissions_value += parseFloat(found.value) || 0;
          }
          logger.info(`   total_emissions (from components) = ${total_emissions_value.toFixed(4)} tCO2e`);
        }
        
        // Include PROJECT_EMISSIONS source rows in total
        const projectEmissionRows = allAvailableParams.filter(p => (p.SOURCE || p.source || '').toUpperCase() === 'PROJECT_EMISSIONS');
        if (projectEmissionRows.length > 0) {
          const peSum = projectEmissionRows.reduce((sum, p) => sum + (parseFloat(p.value) || 0), 0);
          total_emissions_value += peSum;
          logger.info(`   total_emissions += PROJECT_EMISSIONS (${peSum.toFixed(4)}) = ${total_emissions_value.toFixed(4)} tCO2e`);
        }
        
        simpleCalculatedParams.push({
          parameter: 'total_emissions',
          category: 'calculated',
          value: total_emissions_value.toFixed(4),
          unit: 'tCO2e',
          source: 'calculated',
          confidence: 1.0,
          calculationMethod: `Sum of project lifecycle emissions = ${total_emissions_value.toFixed(4)} tCO2e`
        });
        
        // Calculate E_released (default 0 if not provided)
        const E_released_param = allAvailableParams.find(p => p.parameter === 'E_released');
        const E_released_value = E_released_param ? parseFloat(E_released_param.value) || 0 : 0;
        
        // Calculate net_co2_removal = co2_removed - (E_released + total_emissions)
        const net_co2_removal_value = co2_removed_value - (E_released_value + total_emissions_value);
        logger.info(`   net_co2_removal = ${co2_removed_value.toFixed(4)} - (${E_released_value.toFixed(4)} + ${total_emissions_value.toFixed(4)}) = ${net_co2_removal_value.toFixed(4)} tCO2`);
        
        simpleCalculatedParams.push({
          parameter: 'net_co2_removal',
          category: 'calculated',
          value: net_co2_removal_value.toFixed(4),
          unit: 'tCO2',
          source: 'calculated',
          confidence: 1.0,
          calculationMethod: `co2_removed - (E_released + total_emissions) = ${co2_removed_value.toFixed(4)} - (${E_released_value.toFixed(4)} + ${total_emissions_value.toFixed(4)})`
        });
        
        // Calculate net_removal_efficiency
        const efficiency = co2_removed_value > 0 ? (net_co2_removal_value / co2_removed_value) * 100 : 0;
        simpleCalculatedParams.push({
          parameter: 'net_removal_efficiency',
          category: 'calculated',
          value: efficiency.toFixed(2),
          unit: 'percent',
          source: 'calculated',
          confidence: 1.0,
          calculationMethod: `(net_co2_removal / co2_removed) × 100 = (${net_co2_removal_value.toFixed(4)} / ${co2_removed_value.toFixed(4)}) × 100 = ${efficiency.toFixed(2)}%`
        });
        
        logger.info(`   net_removal_efficiency = ${efficiency.toFixed(2)}%`);
      }
    }
    
    // 🔥 CRITICAL FIX: If user has LCA entries, DON'T use dynamic E_ calculations
    // The dynamic calculation (E_injection from CSV) should NOT override user's LCA choices
    let paramsForCalculation = [...predictedParams, ...simpleCalculatedParams];
    
    // Check if user has any LCA emission entries (both Puro AND Isometric names)
    const lcaEmissionParams = [
      // Puro names
      'E_capture', 'E_transport', 'E_injection', 'E_ECO', 'E_MA', 'E_reversal', 'E_leakage',
      // Isometric names
      'CO2e_Energy', 'CO2e_Transportation', 'CO2e_Embodied', 'CO2e_Misc', 'CO2e_Leakage'
    ];
    const hasLCAEmissions = existingLCAParams.some(p => lcaEmissionParams.includes(p.parameter));
    
    if (hasLCAEmissions) {
      // User has LCA entries - ONLY use those, filter out dynamic E_ calculations
      logger.info(`🔷 User has LCA entries - filtering out dynamic E_ calculations`);
      const filteredDynamicParams = dynamicParams.filter(p => !lcaEmissionParams.includes(p.parameter));
      logger.info(`🔷 Kept ${filteredDynamicParams.length} dynamic params (removed ${dynamicParams.length - filteredDynamicParams.length} E_ params)`);
      paramsForCalculation = [...paramsForCalculation, ...filteredDynamicParams, ...existingLCAParams];
    } else {
      // No LCA entries - use dynamic calculations
      paramsForCalculation = [...paramsForCalculation, ...dynamicParams, ...existingLCAParams];
    }
    
    // Execute calculation equations
    const calculatedParams = executeCalculationEquations(
      methodologySchema,
      paramsForCalculation,
      projectDetails
    );
    logger.info(`✅ Parameters calculated from equations: ${calculatedParams.length}`);
    
    // 🔥 DEBUG: Log calculated parameters
    calculatedParams.forEach(p => {
      logger.info(`   📐 ${p.parameter}: ${p.value}`);
    });
    
    // Step 5: Combine all parameters
    // 🔥 CRITICAL: Same filtering as above - don't let dynamic E_ override LCA
    let finalDynamicParams = dynamicParams;
    if (hasLCAEmissions) {
      finalDynamicParams = dynamicParams.filter(p => !lcaEmissionParams.includes(p.parameter));
    }
    
    const allParameters = mergeParameters([
      ...predictedParams,           // Lowest priority - predicted defaults
      ...simpleCalculatedParams,    // Simple calculations
      ...finalDynamicParams,        // CSV-calculated values (filtered if LCA exists)
      ...existingLCAParams,         // 🔥 HIGH PRIORITY: User-entered LCA values from database!
      ...calculatedParams           // Highest priority - formula-calculated (E_project = E_capture + E_transport + E_injection)
    ]);
    logger.info(`✅ Total unique parameters: ${allParameters.length}`);
    
    // Step 6: Create structured output for UI table (ONE ROW PER PARAMETER)
    const tableRows = createTableRows(allParameters, methodologySchema);
    
    // Step 7: Calculate summary statistics
    const summary = {
      totalParameters: tableRows.length,
      dynamicCount: dynamicParams.length,
      predictedCount: predictedParams.length,
      calculatedCount: calculatedParams.length,
      manualCount: tableRows.filter(p => p.source === 'manual').length,
      averageConfidence: calculateAverageConfidence(allParameters)
    };
    
    logger.info(`📊 Summary: ${summary.dynamicCount} dynamic, ${summary.predictedCount} predicted, ${summary.calculatedCount} calculated, ${summary.manualCount} manual`);
    logger.info(`📊 Key calculated parameters:`);
    
    // Log key calculated values for debugging
    const keyParams = ['C_injected', 'C_stored', 'E_project', 'CORCs_net_removal'];
    keyParams.forEach(param => {
      const found = allParameters.find(p => p.parameter === param);
      if (found) {
        logger.info(`   ${param}: ${found.value} (source: ${found.source})`);
      }
    });
    
    return {
      success: true,
      methodology: methodology,
      registry: registry,
      parameters: tableRows,
      summary: summary,
      timestamp: new Date().toISOString()
    };
    
  } catch (error) {
    logger.error(`❌ Error in generateValidationParameters: ${error.message}`);
    throw error;
  }
};

/**
 * Create table rows (ONE ROW PER PARAMETER)
 * Format matches your manual input table structure
 */
const createTableRows = (parameters, methodologySchema) => {
  const rows = [];
  
  // Create a map of calculated/predicted parameters
  const paramMap = new Map();
  parameters.forEach(p => {
    paramMap.set(p.parameter, p);
  });
  
  // 🔥 NEW: First, add calculated parameters from calculation_equations (like gross_co2_capture)
  const calculatedParamNames = new Set();
  if (methodologySchema.calculation_equations) {
    methodologySchema.calculation_equations.forEach(eq => {
      const calculated = paramMap.get(eq.name);
      if (calculated) {
        calculatedParamNames.add(eq.name); // Track which params are from calculation_equations
        rows.push({
          TIMESTAMP: new Date().toISOString(),
          TENANT_ID: '',
          TENANT_NAME: '',
          PROJECT_ID: '',
          PROJECT_NAME: '',
          SUBPROJECT_ID: '',
          SUBPROJECT_NAME: '',
          METHODOLOGY_CODE: methodologySchema.methodology?.code || methodologySchema.code || '',
          DATA_CATEGORY: 'calculated',
          PARAMETER: eq.name,
          DESCRIPTION: eq.description || '',
          VALUE: calculated?.value?.toString() || '',
          UNIT: eq.unit || calculated?.unit || '',
          DATA_TYPE: eq.output_type || 'numeric',
          FREQUENCY: 'calculated',
          
          // Metadata for UI rendering
          source: calculated?.source || 'calculated',
          confidence: calculated?.confidence || 1.0,
          calculationMethod: calculated?.calculationMethod || eq.formula,
          METADATA: calculated?.METADATA || JSON.stringify({
            formula: eq.formula,
            priority: eq.priority
          }),
          
          _rowColor: 'gold',  // 🎨 Distinct color for calculated parameters
          _source: 'calculated',
          _confidence: calculated?.confidence || 1.0
        });
      }
    });
  }
  
  // Iterate through YAML structure to maintain order
  // Handle both formats: category-based object OR flat array
  if (Array.isArray(methodologySchema.required_data)) {
    // Flat array format (e.g., Verra)
    logger.info(`📝 Processing flat array format: ${methodologySchema.required_data.length} parameters`);
    methodologySchema.required_data.forEach(paramDef => {
      // 🔥 SKIP if this parameter is already added from calculation_equations
      if (calculatedParamNames.has(paramDef.parameter)) {
        logger.debug(`⏭️  Skipping ${paramDef.parameter} - already added from calculation_equations`);
        return;
      }
      
      const calculated = paramMap.get(paramDef.parameter);
      const category = paramDef.category || 'general';
      
      // Derive fallback value: use YAML default_value if present, else 0 for numeric / '' for text
      const isNumeric = (paramDef.data_type || '').toLowerCase() === 'numeric' || (paramDef.data_type || '').toLowerCase() === 'number';
      const yamlDefault = paramDef.validation?.default_value;
      const fallbackValue = yamlDefault !== undefined && yamlDefault !== null ? yamlDefault : (isNumeric ? 0 : '');
      const fallbackSource = yamlDefault !== undefined && yamlDefault !== null ? 'yaml_default' : 'default_fallback';

      rows.push({
        // Table columns
        TIMESTAMP: new Date().toISOString(),
        TENANT_ID: '', // Will be filled by frontend
        TENANT_NAME: '', // Will be filled by frontend
        PROJECT_ID: '', // Will be filled by frontend
        PROJECT_NAME: '', // Will be filled by frontend
        SUBPROJECT_ID: '', // Will be filled by frontend
        SUBPROJECT_NAME: '', // Will be filled by frontend
        METHODOLOGY_CODE: methodologySchema.methodology?.code || methodologySchema.code || '',
        DATA_CATEGORY: category,
        PARAMETER: paramDef.parameter,
        DESCRIPTION: paramDef.description || '',
        // Use calculated value if present, else YAML default_value, else 0/''
        VALUE: calculated?.value !== undefined && calculated?.value !== null 
          ? (Array.isArray(calculated.value) || typeof calculated.value === 'object' 
              ? JSON.stringify(calculated.value) 
              : calculated.value)
          : fallbackValue,
        UNIT: paramDef.unit !== undefined ? paramDef.unit : 'unitless',
        DATA_TYPE: paramDef.data_type || 'string',
        FREQUENCY: paramDef.frequency || 'manual',
        
        // Metadata for UI rendering
        source: calculated?.source || fallbackSource,
        confidence: calculated?.confidence || (calculated ? 0 : 1.0),
        calculationMethod: calculated?.calculationMethod || (calculated ? '' : fallbackSource),
        METADATA: calculated?.METADATA || JSON.stringify({
          required: paramDef.required || false,
          validation: paramDef.validation || {},
          unit: paramDef.unit,
          data_type: paramDef.data_type
        }),
        
        // Visual hints for UI
        _rowColor: calculated ? (calculated.source === 'calculated' ? 'gold' : 'lightblue') : (yamlDefault !== undefined ? 'lightyellow' : 'white'),
        _source: calculated?.source || fallbackSource,
        _confidence: calculated?.confidence || 0
      });
    });
  } else {
    // Category-based object format (e.g., Puro, Isometric)
    logger.info(`📝 Processing category-based format`);
    Object.entries(methodologySchema.required_data).forEach(([category, params]) => {
      if (Array.isArray(params)) {
        params.forEach(paramDef => {
          // 🔥 SKIP if this parameter is already added from calculation_equations
          if (calculatedParamNames.has(paramDef.parameter)) {
            logger.debug(`⏭️  Skipping ${paramDef.parameter} - already added from calculation_equations`);
            return;
          }
          
          const calculated = paramMap.get(paramDef.parameter);
          
          // Derive fallback value: use YAML default_value if present, else 0 for numeric / '' for text
          const isNumeric = (paramDef.data_type || '').toLowerCase() === 'numeric' || (paramDef.data_type || '').toLowerCase() === 'number';
          const yamlDefault = paramDef.validation?.default_value;
          const fallbackValue = yamlDefault !== undefined && yamlDefault !== null ? yamlDefault : (isNumeric ? 0 : '');
          const fallbackSource = yamlDefault !== undefined && yamlDefault !== null ? 'yaml_default' : 'default_fallback';

          rows.push({
            // Table columns
            TIMESTAMP: new Date().toISOString(),
            TENANT_ID: '', // Will be filled by frontend
            TENANT_NAME: '', // Will be filled by frontend
            PROJECT_ID: '', // Will be filled by frontend
            PROJECT_NAME: '', // Will be filled by frontend
            SUBPROJECT_ID: '', // Will be filled by frontend
            SUBPROJECT_NAME: '', // Will be filled by frontend
            METHODOLOGY_CODE: methodologySchema.methodology?.code || methodologySchema.code || '',
            DATA_CATEGORY: category,
            PARAMETER: paramDef.parameter,
            DESCRIPTION: paramDef.description || '',
            // Use calculated value if present, else YAML default_value, else 0/''
            VALUE: calculated?.value !== undefined && calculated?.value !== null 
              ? (Array.isArray(calculated.value) || typeof calculated.value === 'object' 
                  ? JSON.stringify(calculated.value) 
                  : calculated.value)
              : fallbackValue,
            UNIT: paramDef.unit !== undefined ? paramDef.unit : 'unitless',
            DATA_TYPE: paramDef.data_type || 'string',
            FREQUENCY: paramDef.frequency || 'manual',
            
            // Metadata for UI rendering
            source: calculated?.source || fallbackSource,
            confidence: calculated?.confidence || (calculated ? 0 : 1.0),
            calculationMethod: calculated?.calculationMethod || (calculated ? '' : fallbackSource),
            METADATA: calculated?.METADATA || JSON.stringify({
              required: paramDef.required || false,
              validation: paramDef.validation || {},
              unit: paramDef.unit,
              data_type: paramDef.data_type
            }),
            
            // Visual hints for UI
            _rowColor: calculated ? (calculated.source === 'calculated' ? 'gold' : 'lightblue') : (yamlDefault !== undefined ? 'lightyellow' : 'white'),
            _source: calculated?.source || fallbackSource,
            _confidence: calculated?.confidence || 0
          });
        });
      }
    });
  }
  
  logger.info(`📋 Created ${rows.length} table rows`);
  return rows;
};

/**
 * Calculate average confidence across all parameters
 */
const calculateAverageConfidence = (parameters) => {
  if (parameters.length === 0) return 0;
  
  const confidenceSum = parameters.reduce((sum, p) => sum + (p.confidence || 0), 0);
  return confidenceSum / parameters.length;
};

/**
 * Execute YAML calculation equations
 * Runs formulas that depend on predicted/dynamic values
 */
const executeCalculationEquations = (methodologySchema, existingParams, projectDetails) => {
  try {
    const equations = methodologySchema.calculation_equations || [];
    if (equations.length === 0) {
      logger.info('❌ No calculation equations found in YAML');
      return [];
    }

    logger.info(`🧮 Executing ${equations.length} calculation equations...`);
    
    // 🔥 DEBUG: Log all equations with priorities
    logger.info(`🔥 DEBUG: All equations in YAML:`);
    equations.forEach(eq => {
      logger.info(`   - ${eq.name}: priority=${eq.priority || 'N/A'}`);
    });

    // Create a map of existing parameters for easy lookup
    const paramMap = new Map();
      existingParams.forEach(p => {
        // 🔥 CRITICAL FIX: For m_fluid in ISO methodology, convert from kg to tonnes
        let valueToUse = p.value;
        
        // Check if this is m_fluid and it has totalMass in METADATA
        if (p.parameter === 'm_fluid' && p.METADATA) {
          try {
            const metadata = typeof p.METADATA === 'string' ? JSON.parse(p.METADATA) : p.METADATA;
            
            // For ISO: m_fluid is stored as TOTAL in kg, but formulas expect tonnes
            if (metadata.totalMass || metadata.totalMassTonnes) {
              // Use the pre-calculated total mass in tonnes
              const totalMassTonnes = metadata.totalMassTonnes 
                ? parseFloat(metadata.totalMassTonnes) 
                : parseFloat(metadata.totalMass) / 1000;
              
              logger.info(`🔥 CONVERTING m_fluid TO TONNES FOR ISO FORMULA:`);
              logger.info(`   Stored value: ${p.value} kg`);
              logger.info(`   Formula value: ${totalMassTonnes.toFixed(4)} tonnes`);
              
              // Use total mass in tonnes for calculations
              valueToUse = totalMassTonnes;
            }
          } catch (e) {
            logger.warn(`Failed to parse METADATA for ${p.parameter}: ${e.message}`);
          }
        }
        
        paramMap.set(p.parameter, valueToUse);
        
        // 🔥 NEW: Alias normalization for formula compatibility
        if (p.parameter === 'F_CO2_mass_frac') paramMap.set('F_CO2', valueToUse);
        if (p.parameter === 'F_CO2') paramMap.set('F_CO2_mass_frac', valueToUse);
      });

    
    // 🔥 DEBUG: Log all available values
    logger.info(`🔥 DEBUG: Available values in paramMap:`);
    paramMap.forEach((value, key) => {
      logger.info(`   - ${key}: ${value}`);
    });

    // Sort equations by priority (lower priority = execute first)
    const sortedEquations = equations.sort((a, b) => (a.priority || 999) - (b.priority || 999));
    
    logger.info(`🔥 DEBUG: Sorted execution order:`);
    sortedEquations.forEach((eq, idx) => {
      logger.info(`   ${idx + 1}. ${eq.name} (priority: ${eq.priority || 'N/A'})`);
    });

    const calculatedParams = [];

    // 🔥 Build a set of parameters that should NOT be overwritten by formula calculations
    // These are loaded from the database (e.g., from compliance module like reversal_events)
    const protectedParams = new Set();
    const complianceSources = [
      'REVERSAL_EVENTS', 'BIOMASS_SUSTAINABILITY', 'RADIOCARBON_14C', 
      'UNCERTAINTY_ASSESSMENT', 'EMBODIED_EMISSIONS', 'LCA_CALCULATION'
    ];
    
    existingParams.forEach(p => {
      // Check if parameter came from database_lca or has compliance-related metadata
      const metadataStr = typeof p.METADATA === 'string' ? p.METADATA : JSON.stringify(p.METADATA || {});
      const metadataObj = typeof p.METADATA === 'object' ? p.METADATA : {};
      const hasComplianceSource = complianceSources.some(src => 
        metadataStr.includes(src) || metadataObj?.source === src
      );
      
      if (p.source === 'database_lca' || hasComplianceSource) {
        // Only protect if value is non-zero (allow formula to provide default)
        const val = parseFloat(p.value);
        if (!isNaN(val) && val !== 0) {
          protectedParams.add(p.parameter);
          logger.info(`🛡️ Protecting ${p.parameter} = ${val} (from compliance/database)`);
        }
      }
    });

    for (const equation of sortedEquations) {
      try {
        // Get the output parameter name
        const outputParam = equation.name || Object.keys(equation.parameters || {})[0];
        if (!outputParam) {
          logger.warn(`Skipping equation without output parameter`);
          continue;
        }

        // 🔥 Skip if this parameter is protected (already set by compliance module)
        if (protectedParams.has(outputParam)) {
          logger.info(`⏭️ Skipping ${outputParam} - already set by compliance module`);
          continue;
        }

        logger.info(`📐 Executing equation for: ${outputParam} (priority: ${equation.priority || 'N/A'})`);
        logger.info(`   Formula: ${equation.formula}`);

        // Build scope with all available values
        const scope = {};

        // Extract variables from formula
        const variables = extractFormulaVariables(equation.formula);
        logger.info(`   Variables needed: ${variables.join(', ')}`);

        let allVariablesAvailable = true;

        for (const varName of variables) {
          // Check constants first
          if (methodologySchema.constants && methodologySchema.constants[varName]) {
            scope[varName] = methodologySchema.constants[varName].value;
            logger.info(`   ✅ ${varName} = ${scope[varName]} (constant)`);
            continue;
          }

          // Check existing parameters
          if (paramMap.has(varName)) {
            scope[varName] = parseFloat(paramMap.get(varName));
            if (isNaN(scope[varName])) {
              logger.warn(`   ⚠️  ${varName} is NaN, using 0`);
              scope[varName] = 0;
            }
            logger.info(`   ✅ ${varName} = ${scope[varName]}`);
            continue;
          }

          // Variable not available
          logger.warn(`   ❌ ${varName} not available`);
          allVariablesAvailable = false;
          break;
        }

        if (!allVariablesAvailable) {
          logger.info(`   Skipping - missing variables`);
          continue;
        }

        // Execute formula
        const result = math.evaluate(equation.formula, scope);
        logger.info(`   ✅ Result: ${result}`);

        // Store result
        paramMap.set(outputParam, result);

        calculatedParams.push({
          parameter: outputParam,
          category: equation.category || 'calculated',
          value: result,
          unit: equation.unit || '',
          source: 'calculated',
          confidence: 1.0,
          calculationMethod: `Equation ${equation.equation_number || ''}: ${equation.formula}`,
          formula: equation.formula,
          variables: scope
        });

      } catch (error) {
        logger.error(`Error executing equation: ${error.message}`);
      }
    }

    logger.info(`✅ Executed ${calculatedParams.length} equations successfully`);
    return calculatedParams;

  } catch (error) {
    logger.error(`Error in executeCalculationEquations: ${error.message}`);
    return [];
  }
};

/**
 * Extract variables from a formula string
 * e.g., "m_fluid * F_CO2_mass_frac" => ["m_fluid", "F_CO2_mass_frac"]
 * 🔥 FIXED: Preserve numbers in variable names (like F_CO2_mass_frac)
 */
const extractFormulaVariables = (formula) => {
  // Match variable names: letters, numbers, underscores
  // This regex matches: word characters (letters, digits, underscores)
  const regex = /[a-zA-Z_][a-zA-Z0-9_]*/g;
  const variables = formula.match(regex) || [];
  
  // Filter out common math functions that might be matched
  const mathFunctions = ['sin', 'cos', 'tan', 'log', 'sqrt', 'abs', 'min', 'max', 'pow', 'exp', 'floor', 'ceil', 'round'];
  const filtered = variables.filter(v => !mathFunctions.includes(v));
  
  return [...new Set(filtered)]; // Remove duplicates
};

/**
 * Merge parameters, with later ones overriding earlier ones
 */
const mergeParameters = (paramArrays) => {
  const paramMap = new Map();
  
  for (const param of paramArrays) {
    // Later params override earlier ones
    paramMap.set(param.parameter, param);
  }
  
  return Array.from(paramMap.values());
};

export default {
  generateValidationParameters
};

