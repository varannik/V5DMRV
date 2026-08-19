import s3Service from './Backend/service/s3Service.js';

async function testS3() {
  try {
    console.log('Testing S3 connectivity...');
    
    // Test listing CSV files
    const files = await s3Service.listCsvFiles('');
    console.log(`Found ${files.length} CSV files`);
    
    if (files.length > 0) {
      console.log('Sample files:');
      files.slice(0, 3).forEach(file => {
        console.log(`- ${file.key} (${file.size} bytes)`);
      });
      
      // Test getting file content
      const firstFile = files[0];
      console.log(`\nTesting file content for: ${firstFile.key}`);
      const content = await s3Service.getFileContent(firstFile.key);
      console.log(`File content length: ${content.length} characters`);
      console.log(`First 200 characters: ${content.substring(0, 200)}...`);
    }
    
    console.log('✅ S3 test completed successfully!');
  } catch (error) {
    console.error('❌ S3 test failed:', error.message);
    console.error('Full error:', error);
  }
}

testS3();
