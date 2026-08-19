import {
  BedrockRuntimeClient,
  ConverseCommand,
} from '@aws-sdk/client-bedrock-runtime';

const DEFAULT_MODEL_ID = 'eu.anthropic.claude-sonnet-4-5-20250929-v1:0';

let client: BedrockRuntimeClient | null = null;

function getClient(): BedrockRuntimeClient {
  if (!client) {
    client = new BedrockRuntimeClient({
      region: process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'eu-west-1',
    });
  }
  return client;
}

function getModelId(): string {
  return process.env.BEDROCK_MODEL_ID || DEFAULT_MODEL_ID;
}

export function isBedrockConfigured(): boolean {
  return Boolean(process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION);
}

interface BedrockMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

interface InvokeBedrockChatOptions {
  messages: BedrockMessage[];
  systemPrompt?: string;
  maxTokens?: number;
  temperature?: number;
}

export async function invokeBedrockChat({
  messages,
  systemPrompt,
  maxTokens = 1000,
  temperature = 0.7,
}: InvokeBedrockChatOptions): Promise<string> {
  const bedrockMessages = messages
    .filter((msg) => msg.role === 'user' || msg.role === 'assistant')
    .map((msg) => ({
      role: msg.role as 'user' | 'assistant',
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

  const response = await getClient().send(command);
  const text = response.output?.message?.content?.[0]?.text;

  if (!text) {
    throw new Error('Bedrock returned an empty response');
  }

  return text;
}
