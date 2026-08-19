/**
 * Bedrock AI Help Service (via Next.js API route)
 * Provides intelligent recommendations for validation errors and methodology compliance
 */

interface AIHelpRequest {
  methodology: string;
  parameter: string;
  errorMessage: string;
  value?: string;
  severity: 'error' | 'warning' | 'info';
  context?: {
    projectType?: string;
    currentData?: unknown;
  };
}

interface AIHelpResponse {
  explanation: string;
  rootCause: string;
  recommendations: string[];
  resources: string[];
  estimatedImpact: string;
}

export const getAIHelp = async (request: AIHelpRequest): Promise<AIHelpResponse> => {
  const response = await fetch('/api/ai-help', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'help', ...request }),
  });

  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.error || 'Failed to get AI help');
  }

  return payload.data as AIHelpResponse;
};

export const getMethodologyDocuments = async (methodology: string): Promise<unknown> => {
  const response = await fetch('/api/ai-help', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'methodology-documents',
      methodology,
      parameter: '',
      errorMessage: '',
      severity: 'info',
    }),
  });

  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.error || 'Failed to get methodology documents');
  }

  return payload.data;
};
