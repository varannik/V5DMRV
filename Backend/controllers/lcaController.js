import methodologyLoader from '../service/methodologyLoader.js';
import emissionFactorService from '../service/emissionFactorService.js';
import logger from '../logger.js';
import pool from '../config/db.js';

class LCAController {
  /**
   * Get emission factors for LCA calculation
   */
  async getEmissionFactorsForProject(req, res) {
    try {
      const { country, emirate, projectType, methodology } = req.query;
      
      if (!country) {
        return res.status(400).json({ error: 'country required' });
      }
      
      logger.info(`📊 Getting emission factors for project: ${country}${emirate ? '/' + emirate : ''}, ${projectType || 'general'}`);
      
      // Use intelligent selection for all factors
      const electricity = await emissionFactorService.getFactorIntelligent({
        category: 'electricity',
        country,
        emirate,
        fallbackMode: 'smart'
      });

      const transport = {
        road_diesel_truck_40t: await emissionFactorService.getFactorIntelligent({
          category: 'transport',
          country,
          specificType: 'road_diesel_truck_40t_laden',
          fallbackMode: 'smart'
        }),
        road_diesel_truck_32t: await emissionFactorService.getFactorIntelligent({
          category: 'transport',
          country,
          specificType: 'road_diesel_truck_32t_laden',
          fallbackMode: 'smart'
        }),
        pipeline_co2_desert: await emissionFactorService.getFactorIntelligent({
          category: 'transport',
          country,
          specificType: 'pipeline_co2_onshore_desert',
          fallbackMode: 'smart'
        }),
        pipeline_co2_temperate: await emissionFactorService.getFactorIntelligent({
          category: 'transport',
          country: 'GLOBAL',
          specificType: 'onshore_temperate',
          fallbackMode: 'smart'
        }),
        shipping_container: await emissionFactorService.getFactorIntelligent({
          category: 'transport',
          country: 'GLOBAL',
          specificType: 'container_ship_persian_gulf',
          fallbackMode: 'smart'
        })
      };

      const fuels = {
        natural_gas: await emissionFactorService.getFactorIntelligent({
          category: 'fuel',
          country,
          specificType: country === 'UAE' || country === 'Oman' ? 'natural_gas_uae' : 'natural_gas_combustion',
          fallbackMode: 'smart'
        }),
        diesel: await emissionFactorService.getFactorIntelligent({
          category: 'fuel',
          country,
          specificType: country === 'UAE' || country === 'Oman' ? 'diesel_uae' : 'diesel_combustion',
          fallbackMode: 'smart'
        })
      };

      const materials = {
        steel: await emissionFactorService.getFactorIntelligent({
          category: 'material',
          country,
          specificType: 'steel_imported',
          fallbackMode: 'smart'
        }),
        cement: await emissionFactorService.getFactorIntelligent({
          category: 'material',
          country,
          specificType: 'cement_local',
          fallbackMode: 'smart'
        }),
        concrete: await emissionFactorService.getFactorIntelligent({
          category: 'material',
          country,
          specificType: 'concrete_local',
          fallbackMode: 'smart'
        })
      };

      // Desalination (UAE/Oman)
      let desalination = null;
      if (['UAE', 'Oman'].includes(country)) {
        desalination = {
          thermal_MSF: await emissionFactorService.getFactorIntelligent({
            category: 'desalination',
            country,
            specificType: 'thermal_MSF',
            fallbackMode: 'smart'
          }),
          RO: await emissionFactorService.getFactorIntelligent({
            category: 'desalination',
            country,
            specificType: 'RO_seawater',
            fallbackMode: 'smart'
          }),
          hybrid: await emissionFactorService.getFactorIntelligent({
            category: 'desalination',
            country,
            specificType: 'hybrid',
            fallbackMode: 'smart'
          })
        };
      }

      // Cement industry specific
      let cementIndustry = null;
      if (projectType === 'cement_co2_capture') {
        cementIndustry = {
          calcination: await emissionFactorService.getFactorIntelligent({
            category: 'cement_industry',
            country,
            specificType: 'co2_from_calcination',
            fallbackMode: 'smart'
          }),
          total_emissions: await emissionFactorService.getFactorIntelligent({
            category: 'cement_industry',
            country,
            specificType: 'total_cement_emissions_uae',
            fallbackMode: 'smart'
          })
        };
      }

      const projectSpecific = emissionFactorService.getProjectSpecificFactors(projectType);
      const climateAdjustment = emissionFactorService.getClimateAdjustmentFactor(country);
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
        climate_adjustment: climateAdjustment,
        metadata: {
          version: metadata.version,
          last_updated: metadata.last_updated,
          is_up_to_date: emissionFactorService.isUpToDate()
        }
      });
      
    } catch (error) {
      logger.error(`❌ Error getting emission factors: ${error.message}`);
      res.status(500).json({
        error: 'Failed to get emission factors',
        details: error.message
      });
    }
  }

  /**
   * Get emission parameters from methodology schema in DB
   */
  async getEmissionParameters(req, res) {
    try {
      const { registry, methodology } = req.query;

      if (!registry || !methodology) {
        return res.status(400).json({ error: 'Registry and methodology are required' });
      }

      logger.info(`📊 Loading emission parameters for ${registry} - ${methodology}`);

      // Load methodology schema from DB
      const schema = await methodologyLoader.loadMethodologySchema(methodology);

      if (!schema) {
        return res.status(404).json({ error: `Methodology ${methodology} not found` });
      }

      const emissionParameters = [];

      const extractParameters = (dataSection, categoryName) => {
        if (!dataSection) return;
        const params = Array.isArray(dataSection) ? dataSection : Object.values(dataSection).flat();

        params.forEach(param => {
          if (!param || !param.parameter) return;
          const paramName = param.parameter.toLowerCase();
          
          const isEmissionParam = 
            paramName.includes('emission') ||
            paramName.includes('co2e') ||
            paramName.includes('e_') ||
            paramName.includes('leakage') ||
            paramName.includes('transport') ||
            paramName.includes('energy') ||
            paramName.includes('embodied') ||
            paramName.includes('reversal') ||
            paramName.includes('capture') ||
            paramName.includes('injection') ||
            paramName.includes('ecological') ||
            paramName.includes('baseline') ||
            paramName.includes('project_emissions') ||
            paramName.includes('losses') ||
            paramName.includes('fuel') ||
            paramName.includes('electricity');

          if (isEmissionParam) {
            emissionParameters.push({
              parameter: param.parameter,
              description: param.description || '',
              unit: param.unit || 'tCO2e',
              category: param.category || categoryName || 'emissions',
              data_type: param.data_type || 'numeric',
              methodology: methodology,
              formula: param.formula || null,
              default_value: param.validation?.default_value || 0,
              activity_types: param.activity_types || []
            });
          }
        });
      };

      if (schema.required_data) {
        if (Array.isArray(schema.required_data)) {
          extractParameters(schema.required_data, 'emissions');
        } else if (typeof schema.required_data === 'object') {
          Object.entries(schema.required_data).forEach(([categoryName, dataSection]) => {
            extractParameters(dataSection, categoryName);
          });
        }
      }

      res.json({
        success: true,
        methodology,
        registry,
        parameters: emissionParameters,
        count: emissionParameters.length
      });

    } catch (error) {
      logger.error(`❌ Error loading emission parameters: ${error.message}`);
      res.status(500).json({
        error: 'Failed to load emission parameters',
        details: error.message
      });
    }
  }

  /**
   * Save LCA emission data to DB
   */
  async saveLCAData(req, res) {
    const client = await pool.connect();
    try {
      const {
        subprojectId,
        projectId,
        methodology,
        registry,
        emissionEntries
      } = req.body;

      if (!subprojectId || !emissionEntries || !Array.isArray(emissionEntries)) {
        return res.status(400).json({ error: 'Invalid request data' });
      }

      await client.query('BEGIN');

      // Delete existing entries for this subproject and methodology
      await client.query(
        'DELETE FROM lca_emissions WHERE subproject_id = $1 AND methodology = $2',
        [subprojectId, methodology]
      );

      // Insert new entries
      for (const entry of emissionEntries) {
        await client.query(
          `INSERT INTO lca_emissions (
            subproject_id, project_id, methodology, registry, 
            parameter, category, activity_type, activity_data, 
            calculated_value, unit, notes
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [
            subprojectId, projectId, methodology, registry,
            entry.parameter, entry.category, entry.activityType, JSON.stringify(entry.activityData),
            entry.calculatedValue, entry.unit, entry.notes
          ]
        );

        // 🔥 SYNC TO MEASUREMENTS TABLE FOR REAL-TIME DATA VALIDATION
        await client.query(
          `INSERT INTO measurements (
            measurement_id, subproject_id, "timestamp", parameter, value, unit, metadata
          ) VALUES (gen_random_uuid(), $1, CURRENT_TIMESTAMP, $2, $3, $4, $5)
          ON CONFLICT (subproject_id, parameter, "timestamp") DO UPDATE SET
          value = EXCLUDED.value,
          metadata = EXCLUDED.metadata,
          updated_at = CURRENT_TIMESTAMP`,
          [
            subprojectId, entry.parameter, entry.calculatedValue.toString(), entry.unit, 
            JSON.stringify({ 
              source: 'LCA_CALCULATION', 
              activityType: entry.activityType,
              methodology: methodology,
              is_calculated: true,
              calculatedAt: new Date().toISOString()
            })
          ]
        );
      }

      await client.query('COMMIT');
      logger.info(`✅ LCA data saved to DB for subproject ${subprojectId}`);

      res.json({
        success: true,
        message: `Saved ${emissionEntries.length} emission entries to database`,
        subprojectId,
        entriesCount: emissionEntries.length
      });

    } catch (error) {
      await client.query('ROLLBACK');
      logger.error(`❌ Error saving LCA data to DB: ${error.message}`);
      res.status(500).json({
        error: 'Failed to save LCA data to database',
        details: error.message
      });
    } finally {
      client.release();
    }
  }

  /**
   * Get saved LCA data for a subproject from DB
   */
  async getLCAData(req, res) {
    try {
      const { subprojectId } = req.params;
      const { methodology } = req.query;

      if (!subprojectId) {
        return res.status(400).json({ error: 'Subproject ID is required' });
      }

      logger.info(`📖 Retrieving LCA data for subproject ${subprojectId} from DB`);

      let query = 'SELECT * FROM lca_emissions WHERE subproject_id = $1';
      let values = [subprojectId];
      
      if (methodology) {
        query += ' AND methodology = $2';
        values.push(methodology);
      }

      const result = await pool.query(query, values);
      
      const emissionEntries = result.rows.map(row => ({
        id: row.id.toString(),
        parameter: row.parameter,
        category: row.category,
        activityType: row.activity_type,
        activityData: row.activity_data,
        calculatedValue: parseFloat(row.calculated_value),
        unit: row.unit,
        notes: row.notes
      }));

      res.json({
        success: true,
        subprojectId,
        emissionEntries
      });

    } catch (error) {
      logger.error(`❌ Error retrieving LCA data from DB: ${error.message}`);
      res.status(500).json({
        error: 'Failed to retrieve LCA data from database',
        details: error.message
      });
    }
  }

  /**
   * Save LCA Project configuration to DB
   */
  async saveProjectConfig(req, res) {
    try {
      const { subprojectId, country, emirate, projectType } = req.body;
      
      if (!subprojectId || !country) {
        return res.status(400).json({ error: 'subprojectId and country are required' });
      }

      await pool.query(
        `INSERT INTO lca_project_configurations (subproject_id, country, emirate, project_type, updated_at)
         VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
         ON CONFLICT (subproject_id) DO UPDATE SET
         country = EXCLUDED.country,
         emirate = EXCLUDED.emirate,
         project_type = EXCLUDED.project_type,
         updated_at = CURRENT_TIMESTAMP`,
        [subprojectId, country, emirate, projectType]
      );

      res.json({ success: true, message: 'Project configuration saved' });
    } catch (error) {
      logger.error(`Error saving project config: ${error.message}`);
      res.status(500).json({ error: 'Failed to save project config' });
    }
  }

  /**
   * Get LCA Project configuration from DB
   */
  async getProjectConfig(req, res) {
    try {
      const { subprojectId } = req.params;
      const result = await pool.query(
        'SELECT country, emirate, project_type as "projectType" FROM lca_project_configurations WHERE subproject_id = $1',
        [subprojectId]
      );
      
      res.json({
        success: true,
        config: result.rows[0] || null
      });
    } catch (error) {
      logger.error(`Error getting project config: ${error.message}`);
      res.status(500).json({ error: 'Failed to get project config' });
    }
  }

  /**
   * ✅ NEW: Get reference data (countries, emirates, project types) from DB
   */
  async getReferenceData(req, res) {
    try {
      const countriesRes = await pool.query('SELECT name, code FROM lca_countries ORDER BY name ASC');
      const emiratesRes = await pool.query('SELECT name, country_id FROM lca_emirates ORDER BY name ASC');
      const projectTypesRes = await pool.query('SELECT name, value, description FROM lca_project_types ORDER BY name ASC');

      res.json({
        success: true,
        countries: countriesRes.rows.map(r => r.name),
        emirates: emiratesRes.rows.map(r => r.name),
        projectTypes: projectTypesRes.rows.map(r => ({
          label: r.name,
          value: r.value,
          description: r.description
        }))
      });
    } catch (error) {
      logger.error(`❌ Error fetching reference data: ${error.message}`);
      res.status(500).json({ error: 'Failed to fetch reference data' });
    }
  }
}

export default new LCAController();


