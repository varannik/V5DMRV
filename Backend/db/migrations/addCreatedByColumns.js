import { query } from '../../config/dbConnection.js';

/**
 * Migration: Add created_by column to projects and subprojects tables
 * This allows user-specific project isolation
 */
export const addCreatedByColumns = async () => {
  try {
    console.log('Starting migration: Add created_by columns...');

    // Check if created_by column exists in projects table
    const projectsColumnCheck = await query(`
      SELECT column_name 
      FROM information_schema.columns 
      WHERE table_name = 'projects' AND column_name = 'created_by';
    `);

    if (projectsColumnCheck.rows.length === 0) {
      console.log('Adding created_by column to projects table...');
      await query(`
        ALTER TABLE projects 
        ADD COLUMN created_by TEXT;
      `);
      console.log('✅ Added created_by column to projects table');
    } else {
      console.log('ℹ️ created_by column already exists in projects table');
    }

    // Check if created_by column exists in subprojects table
    const subprojectsColumnCheck = await query(`
      SELECT column_name 
      FROM information_schema.columns 
      WHERE table_name = 'subprojects' AND column_name = 'created_by';
    `);

    if (subprojectsColumnCheck.rows.length === 0) {
      console.log('Adding created_by column to subprojects table...');
      await query(`
        ALTER TABLE subprojects 
        ADD COLUMN created_by TEXT;
      `);
      console.log('✅ Added created_by column to subprojects table');
    } else {
      console.log('ℹ️ created_by column already exists in subprojects table');
    }

    console.log('✅ Migration completed successfully');
    return { success: true };
  } catch (error) {
    console.error('❌ Migration failed:', error);
    throw error;
  }
};

// Run migration if this file is executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  addCreatedByColumns()
    .then(() => {
      console.log('Migration script completed');
      process.exit(0);
    })
    .catch((error) => {
      console.error('Migration script failed:', error);
      process.exit(1);
    });
}

