/**
 * ============================================================
 * DATABASE VERIFICATION SCRIPT
 * ============================================================
 * This script checks which tables exist in your database
 * and shows their structure
 * 
 * Usage:
 *   node backend/db/migrations/verifyTables.js
 * ============================================================
 */

import pgPool from '../../config/db.js';

const EXPECTED_TABLES = [
  'tenants',
  'user_tenants',
  'projects',
  'subprojects',
  's3_data',
  'measurements',
  'file_upload_measurements',
  'calculation_jobs',
  'calculation_results',
  'calculation_data_sources',
  'reports',
  'visualization_data_cache',
  'demo_requests'
];

async function verifyDatabaseTables() {
  console.log('\n🔍 Verifying Database Tables...\n');
  console.log('=' .repeat(60));

  try {
    // Get all tables in the database
    const result = await pgPool.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
        AND table_type = 'BASE TABLE'
      ORDER BY table_name;
    `);

    const existingTables = result.rows.map(row => row.table_name);
    
    console.log(`\n📊 Found ${existingTables.length} tables in database:\n`);

    // Check each expected table
    const missing = [];
    const existing = [];

    for (const tableName of EXPECTED_TABLES) {
      if (existingTables.includes(tableName)) {
        console.log(`   ✅ ${tableName}`);
        existing.push(tableName);
      } else {
        console.log(`   ❌ ${tableName} (MISSING)`);
        missing.push(tableName);
      }
    }

    // Show unexpected tables
    const unexpected = existingTables.filter(
      table => !EXPECTED_TABLES.includes(table)
    );

    if (unexpected.length > 0) {
      console.log('\n⚠️  Additional tables found (not in expected list):');
      unexpected.forEach(table => console.log(`   • ${table}`));
    }

    // Summary
    console.log('\n' + '=' .repeat(60));
    console.log('\n📋 SUMMARY:');
    console.log(`   Expected tables: ${EXPECTED_TABLES.length}`);
    console.log(`   Existing tables: ${existing.length}`);
    console.log(`   Missing tables:  ${missing.length}`);
    
    if (missing.length > 0) {
      console.log('\n⚠️  Missing Tables:');
      missing.forEach(table => console.log(`   • ${table}`));
      console.log('\n💡 Run the master migration to create missing tables:');
      console.log('   node backend/db/migrations/masterMigration.js\n');
      return false;
    } else {
      console.log('\n✅ All expected tables exist!\n');
      
      // Show detailed structure for each table
      console.log('=' .repeat(60));
      console.log('\n📐 TABLE STRUCTURES:\n');
      
      for (const tableName of EXPECTED_TABLES) {
        const columns = await pgPool.query(`
          SELECT 
            column_name, 
            data_type, 
            is_nullable,
            column_default
          FROM information_schema.columns 
          WHERE table_name = $1
          ORDER BY ordinal_position;
        `, [tableName]);

        console.log(`\n📁 ${tableName.toUpperCase()}`);
        console.log('   ' + '-'.repeat(56));
        
        columns.rows.forEach(col => {
          const nullable = col.is_nullable === 'YES' ? 'NULL' : 'NOT NULL';
          const hasDefault = col.column_default ? ' (has default)' : '';
          console.log(`   • ${col.column_name.padEnd(30)} ${col.data_type.padEnd(15)} ${nullable}${hasDefault}`);
        });
      }
      
      console.log('\n' + '=' .repeat(60));
      console.log('\n✨ Database verification complete!\n');
      return true;
    }

  } catch (error) {
    console.error('\n❌ Verification failed:', error.message);
    console.error(error);
    return false;
  } finally {
    await pgPool.end();
  }
}

// Run verification
verifyDatabaseTables()
  .then((success) => {
    process.exit(success ? 0 : 1);
  })
  .catch((error) => {
    console.error('❌ Script failed:', error);
    process.exit(1);
  });

