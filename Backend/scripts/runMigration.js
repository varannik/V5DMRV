import { addCreatedByColumns } from '../db/migrations/addCreatedByColumns.js';
import pgPool from '../config/db.js';

async function runMigration() {
  try {
    console.log('🚀 Starting user isolation migration...\n');
    
    await addCreatedByColumns();
    
    console.log('\n✅ Migration completed successfully!');
    console.log('\n📝 Summary:');
    console.log('   - Added created_by column to projects table');
    console.log('   - Added created_by column to subprojects table');
    console.log('   - Users will now only see projects they created');
    console.log('   - Existing projects (with NULL created_by) will be visible to all users');
    console.log('\n💡 Next steps:');
    console.log('   1. Restart your backend server');
    console.log('   2. Create new projects with different SSO users');
    console.log('   3. Verify each user only sees their own projects');
    
    process.exit(0);
  } catch (error) {
    console.error('\n❌ Migration failed:', error.message);
    console.error(error);
    process.exit(1);
  } finally {
    // Close the database connection
    await pgPool.end();
  }
}

runMigration();

