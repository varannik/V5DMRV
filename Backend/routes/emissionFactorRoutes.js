/**
 * EMISSION FACTOR API ROUTES
 * Intelligent, dynamic, no hardcoding
 */

import express from 'express';
import emissionFactorService from '../service/emissionFactorService.js';
import logger from '../logger.js';

const router = express.Router();

/**
 * GET /api/emission-factors/metadata
 * Get emission factor database metadata
 */
router.get('/metadata', (req, res) => {
  try {
    const metadata = emissionFactorService.getMetadata();
    res.json({
      success: true,
      metadata,
      is_up_to_date: emissionFactorService.isUpToDate(),
      available_countries: emissionFactorService.getAvailableCountries().length,
      available_emirates: emissionFactorService.getAvailableEmirates().length
    });
  } catch (error) {
    logger.error(`Error getting metadata: ${error.message}`);
    res.status(500).json({ error: error.message });
  }
});

/**
 * GET /api/emission-factors/countries
 * Get list of available countries
 */
router.get('/countries', (req, res) => {
  try {
    const countries = emissionFactorService.getAvailableCountries();
    res.json({
      success: true,
      countries,
      count: countries.length
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * GET /api/emission-factors/emirates
 * Get list of available UAE emirates
 */
router.get('/emirates', (req, res) => {
  try {
    const emirates = emissionFactorService.getAvailableEmirates();
    res.json({
      success: true,
      emirates,
      count: emirates.length
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/emission-factors/intelligent-get
 * Intelligent factor selection
 */
router.post('/intelligent-get', (req, res) => {
  try {
    const { category, country, specificType, emirate, fallbackMode } = req.body;
    
    if (!category || !country) {
      return res.status(400).json({ 
        error: 'category and country are required' 
      });
    }
    
    const factor = emissionFactorService.getFactorIntelligent({
      category,
      country,
      specificType,
      emirate,
      fallbackMode: fallbackMode || 'smart'
    });
    
    if (!factor) {
      return res.status(404).json({ 
        error: 'No emission factor found',
        attempted: { category, country, specificType, emirate }
      });
    }
    
    res.json({
      success: true,
      factor,
      query: { category, country, specificType, emirate }
    });
  } catch (error) {
    logger.error(`Error in intelligent-get: ${error.message}`);
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/emission-factors/for-project
 * Get all emission factors for a specific project
 */
router.post('/for-project', (req, res) => {
  try {
    const { country, emirate, projectType, methodology } = req.body;
    
    if (!country) {
      return res.status(400).json({ error: 'country required' });
    }
    
    logger.info(`📊 Getting emission factors for project: ${country}${emirate ? '/' + emirate : ''}, ${projectType}, ${methodology}`);
    
    // Get electricity
    const electricity = emissionFactorService.getFactorIntelligent({
      category: 'electricity',
      country,
      emirate,
      fallbackMode: 'smart'
    });

    // Get transport factors
    const transport = {
      road_diesel_truck_40t: emissionFactorService.getFactorIntelligent({
        category: 'transport',
        country,
        specificType: 'road_diesel_truck_40t_laden',
        fallbackMode: 'smart'
      }),
      road_diesel_truck_32t: emissionFactorService.getFactorIntelligent({
        category: 'transport',
        country,
        specificType: 'road_diesel_truck_32t_laden',
        fallbackMode: 'smart'
      }),
      pipeline_co2_desert: emissionFactorService.getFactorIntelligent({
        category: 'transport',
        country,
        specificType: 'pipeline_co2_onshore_desert',
        fallbackMode: 'smart'
      }),
      pipeline_co2_temperate: emissionFactorService.getFactorIntelligent({
        category: 'transport',
        country: 'GLOBAL',
        specificType: 'onshore_temperate',
        fallbackMode: 'smart'
      }),
      shipping_container: emissionFactorService.getFactorIntelligent({
        category: 'transport',
        country: 'GLOBAL',
        specificType: 'container_ship_persian_gulf',
        fallbackMode: 'smart'
      })
    };

    // Get fuel factors
    const fuels = {
      natural_gas: emissionFactorService.getFactorIntelligent({
        category: 'fuel',
        country,
        specificType: country === 'UAE' ? 'natural_gas_uae' : 'natural_gas_combustion',
        fallbackMode: 'smart'
      }),
      diesel: emissionFactorService.getFactorIntelligent({
        category: 'fuel',
        country,
        specificType: country === 'UAE' ? 'diesel_uae' : 'diesel_combustion',
        fallbackMode: 'smart'
      })
    };

    // Get materials
    const materials = {
      steel: emissionFactorService.getFactorIntelligent({
        category: 'material',
        country,
        specificType: 'steel_imported',
        fallbackMode: 'smart'
      }),
      cement: emissionFactorService.getFactorIntelligent({
        category: 'material',
        country,
        specificType: 'cement_local',
        fallbackMode: 'smart'
      }),
      concrete: emissionFactorService.getFactorIntelligent({
        category: 'material',
        country,
        specificType: 'concrete_local',
        fallbackMode: 'smart'
      })
    };

    // Get desalination (if UAE/Oman)
    let desalination = null;
    if (['UAE', 'Oman'].includes(country)) {
      desalination = {
        thermal_MSF: emissionFactorService.getFactorIntelligent({
          category: 'desalination',
          country,
          specificType: 'thermal_MSF',
          fallbackMode: 'smart'
        }),
        RO: emissionFactorService.getFactorIntelligent({
          category: 'desalination',
          country,
          specificType: 'RO_seawater',
          fallbackMode: 'smart'
        }),
        hybrid: emissionFactorService.getFactorIntelligent({
          category: 'desalination',
          country,
          specificType: 'hybrid',
          fallbackMode: 'smart'
        })
      };
    }

    // Get cement industry specific (if cement project)
    let cementIndustry = null;
    if (projectType === 'cement_co2_capture') {
      cementIndustry = {
        calcination: emissionFactorService.getFactorIntelligent({
          category: 'cement_industry',
          country,
          specificType: 'co2_from_calcination',
          fallbackMode: 'smart'
        }),
        total_emissions: emissionFactorService.getFactorIntelligent({
          category: 'cement_industry',
          country,
          specificType: 'total_cement_emissions_uae',
          fallbackMode: 'smart'
        })
      };
    }

    // Get project-specific recommendations
    const projectSpecific = emissionFactorService.getProjectSpecificFactors(projectType);

    // Get methodology requirements
    const methodologyReqs = methodology ? 
      emissionFactorService.getMethodologyRequirements(methodology.toUpperCase(), 'E_capture') : null;

    // Get climate adjustment
    const climateAdjustment = emissionFactorService.getClimateAdjustmentFactor(country);

    // Get metadata
    const metadata = emissionFactorService.getMetadata();

    res.json({
      success: true,
      country,
      emirate,
      projectType,
      methodology,
      factors: {
        electricity,
        transport,
        fuels,
        materials,
        desalination,
        cementIndustry
      },
      project_specific: projectSpecific,
      methodology_requirements: methodologyReqs,
      climate_adjustment: climateAdjustment,
      metadata: {
        version: metadata.version,
        last_updated: metadata.last_updated,
        is_up_to_date: emissionFactorService.isUpToDate()
      }
    });
  } catch (error) {
    logger.error(`Error getting factors for project: ${error.message}`);
    res.status(500).json({ error: error.message });
  }
});

/**
 * GET /api/emission-factors/verification-guidance/:standard
 * Get verification guidance for a standard
 */
router.get('/verification-guidance/:standard', (req, res) => {
  try {
    const { standard } = req.params;
    const guidance = emissionFactorService.getVerificationGuidance(standard.toLowerCase());
    
    if (!guidance) {
      return res.status(404).json({ 
        error: `No verification guidance found for ${standard}` 
      });
    }
    
    res.json({
      success: true,
      standard,
      guidance
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

export default router;

