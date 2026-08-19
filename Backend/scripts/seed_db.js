import pool from '../config/db.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import yaml from 'js-yaml';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function seedEmissionFactors() {
  try {
    const filePath = path.join(__dirname, '..', 'data', 'emissionFactors', 'emissionFactors.json');
    if (!fs.existsSync(filePath)) {
      console.log('Emission factors file not found, skipping...');
      return;
    }
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    
    // Clear existing data
    await pool.query('DELETE FROM emission_factors');
    
    // Seed regions
    for (const [country, countryData] of Object.entries(data.regions)) {
      // Electricity
      if (countryData.electricity_grid) {
        await pool.query(
          'INSERT INTO emission_factors (category, country, specific_type, factor_data, version) VALUES ($1, $2, $3, $4, $5)',
          ['electricity', country, 'grid_average', JSON.stringify(countryData.electricity_grid), data.metadata.version]
        );
      }
      
      // Transport
      if (countryData.transport) {
        for (const [type, factor] of Object.entries(countryData.transport)) {
          await pool.query(
            'INSERT INTO emission_factors (category, country, specific_type, factor_data, version) VALUES ($1, $2, $3, $4, $5)',
            ['transport', country, type, JSON.stringify(factor), data.metadata.version]
          );
        }
      }
      
      // Fuels
      if (countryData.fuels) {
        for (const [type, factor] of Object.entries(countryData.fuels)) {
          await pool.query(
            'INSERT INTO emission_factors (category, country, specific_type, factor_data, version) VALUES ($1, $2, $3, $4, $5)',
            ['fuel', country, type, JSON.stringify(factor), data.metadata.version]
          );
        }
      }
      
      // Materials
      if (countryData.materials) {
        for (const [type, factor] of Object.entries(countryData.materials)) {
          await pool.query(
            'INSERT INTO emission_factors (category, country, specific_type, factor_data, version) VALUES ($1, $2, $3, $4, $5)',
            ['material', country, type, JSON.stringify(factor), data.metadata.version]
          );
        }
      }
    }
    
    // Seed Global Factors
    if (data.global_factors) {
      for (const [category, factors] of Object.entries(data.global_factors)) {
        for (const [type, factor] of Object.entries(factors)) {
          await pool.query(
            'INSERT INTO emission_factors (category, country, specific_type, factor_data, version) VALUES ($1, $2, $3, $4, $5)',
            [category, 'GLOBAL', type, JSON.stringify(factor), data.metadata.version]
          );
        }
      }
    }

    console.log('✅ Emission factors seeded successfully');
  } catch (error) {
    console.error('❌ Error seeding emission factors:', error);
  }
}

async function seedMethodologies() {
  try {
    const schemasDir = path.join(__dirname, '..', 'schemas');
    if (!fs.existsSync(schemasDir)) {
      console.log('Schemas directory not found, skipping...');
      return;
    }
    const files = fs.readdirSync(schemasDir).filter(f => f.endsWith('.yml'));
    
    // Clear existing data
    await pool.query('DELETE FROM methodology_schemas');
    
    for (const file of files) {
      const filePath = path.join(schemasDir, file);
      const content = yaml.load(fs.readFileSync(filePath, 'utf8'));
      const name = path.basename(file, '.yml');
      const registry = content.registry || (name.includes('Verra') ? 'Verra' : (name.includes('puro') ? 'Puro.earth' : 'Unknown'));
      
      await pool.query(
        'INSERT INTO methodology_schemas (name, registry, schema_data, version) VALUES ($1, $2, $3, $4)',
        [name, registry, JSON.stringify(content), content.version || '1.0']
      );
    }
    
    console.log('✅ Methodology schemas seeded successfully');
  } catch (error) {
    console.error('❌ Error seeding methodology schemas:', error);
  }
}

async function main() {
  await seedEmissionFactors();
  await seedMethodologies();
  process.exit(0);
}

main();
