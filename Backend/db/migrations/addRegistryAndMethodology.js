import { query } from '../../config/dbConnection.js';

export const addRegistryAndMethodologyColumns = async () => {
  try {
    console.log('Adding registry and methodology columns to projects table...');

    // Add registry column
    await query(`
      ALTER TABLE projects 
      ADD COLUMN IF NOT EXISTS registry TEXT;
    `);
    console.log('Added registry column to projects table');

    // Add methodology column  
    await query(`
      ALTER TABLE projects 
      ADD COLUMN IF NOT EXISTS methodology TEXT;
    `);
    console.log('Added methodology column to projects table');

    // Add index for faster filtering by registry
    await query(`
      CREATE INDEX IF NOT EXISTS idx_projects_registry ON projects(registry);
    `);
    console.log('Added index on registry column');

    // Add metadata column for YAML-based dynamic fields if not exists
    await query(`
      ALTER TABLE projects 
      ADD COLUMN IF NOT EXISTS metadata JSONB;
    `);
    console.log('Ensured metadata JSONB column exists for dynamic fields');

    console.log('✅ Successfully added registry and methodology columns');
  } catch (error) {
    console.error('Error adding registry and methodology columns:', error);
    throw error;
  }
};

