/**
 * Amazon Bedrock Connection Test
 * Run with: node test-bedrock.js
 *
 * Requires AWS credentials with bedrock:InvokeModel permission in the configured region.
 * Serverless models are enabled on first invoke; Anthropic may require a one-time use-case form.
 * Optional env: AWS_REGION, BEDROCK_MODEL_ID
 */

import { invokeBedrockChat, isBedrockConfigured } from './service/bedrockService.js';

console.log('🧪 Amazon Bedrock Connection Test');
console.log('================================');
console.log(`   Region: ${process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'eu-west-1'}`);
console.log(`   Model: ${process.env.BEDROCK_MODEL_ID || 'eu.anthropic.claude-sonnet-4-5-20250929-v1:0'}`);

async function testBedrock() {
  try {
    if (!isBedrockConfigured()) {
      throw new Error('AWS_REGION is not set');
    }

    console.log('\n🚀 Sending test request to Amazon Bedrock...\n');

    const response = await invokeBedrockChat({
      systemPrompt: 'You are a helpful assistant for carbon removal MRV systems.',
      messages: [
        {
          role: 'user',
          content: 'Reply with exactly: "Bedrock connection successful"',
        },
      ],
      maxTokens: 50,
      temperature: 0,
    });

    console.log('✅ SUCCESS! Amazon Bedrock is responding correctly.\n');
    console.log('Response:', response);
    console.log('\n✅ Test PASSED - Amazon Bedrock is working correctly!');
    process.exit(0);
  } catch (error) {
    console.log('\n❌ FAILED! Could not connect to Amazon Bedrock.\n');
    console.error('Error:', error.message);

    if (error.name === 'AccessDeniedException') {
      console.log('\n💡 Tips:');
      console.log('   → Ensure the IAM role/user has bedrock:InvokeModel on the model ARN');
      console.log('   → For Anthropic models, first-time accounts may need to submit use-case details in the Bedrock console');
      console.log('   → Try invoking once from Bedrock Playground or: node test-bedrock.js (models auto-enable on first invoke)');
    }

    process.exit(1);
  }
}

testBedrock();
