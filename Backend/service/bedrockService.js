import {
  BedrockRuntimeClient,
  ConverseCommand,
} from '@aws-sdk/client-bedrock-runtime';
import logger from '../logger.js';

const DEFAULT_MODEL_ID = 'eu.anthropic.claude-sonnet-4-5-20250929-v1:0';

let client = null;

function getClient() {
  if (!client) {
    client = new BedrockRuntimeClient({
      region: process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'eu-west-1',
    });
  }
  return client;
}

function getModelId() {
  return process.env.BEDROCK_MODEL_ID || DEFAULT_MODEL_ID;
}

/**
 * Invoke Amazon Bedrock Converse API for chat-style completions.
 * @param {Object} options
 * @param {Array<{role: string, content: string}>} options.messages - user/assistant messages
 * @param {string} [options.systemPrompt] - optional system instruction
 * @param {number} [options.maxTokens=1000]
 * @param {number} [options.temperature=0.7]
 * @returns {Promise<string>}
 */
export async function invokeBedrockChat({
  messages,
  systemPrompt,
  maxTokens = 1000,
  temperature = 0.7,
}) {
  const bedrockMessages = messages
    .filter((msg) => msg.role === 'user' || msg.role === 'assistant')
    .map((msg) => ({
      role: msg.role,
      content: [{ text: msg.content }],
    }));

  const command = new ConverseCommand({
    modelId: getModelId(),
    ...(systemPrompt ? { system: [{ text: systemPrompt }] } : {}),
    messages: bedrockMessages,
    inferenceConfig: {
      maxTokens,
      temperature,
    },
  });

  try {
    const response = await getClient().send(command);
    const text = response.output?.message?.content?.[0]?.text;

    if (!text) {
      throw new Error('Bedrock returned an empty response');
    }

    return text;
  } catch (error) {
    logger.error('[Bedrock] Invocation error:', {
      message: error.message,
      name: error.name,
      modelId: getModelId(),
    });
    throw error;
  }
}

export function isBedrockConfigured() {
  return Boolean(process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION);
}
