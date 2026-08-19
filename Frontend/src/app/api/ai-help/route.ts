import { NextRequest, NextResponse } from 'next/server';
import { invokeBedrockChat, isBedrockConfigured } from '@/app/lib/bedrock';

export const dynamic = 'force-dynamic';

interface AIHelpRequest {
  action: 'help' | 'methodology-documents';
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

export async function POST(req: NextRequest) {
  try {
    if (!isBedrockConfigured()) {
      return NextResponse.json(
        { error: 'AI help is not configured (missing AWS region for Bedrock)' },
        { status: 503 }
      );
    }

    const body: AIHelpRequest = await req.json();

    if (body.action === 'methodology-documents') {
      const text = await invokeBedrockChat({
        systemPrompt:
          'You are a carbon methodology documentation expert. Provide comprehensive, accurate lists of required documents for carbon removal project verification.',
        messages: [
          {
            role: 'user',
            content: `
**Methodology:** ${body.methodology}

Please provide a comprehensive list of required documents for project verification under this methodology.

**Categories needed:**
1. **Initial Verification Documents** (for project registration)
2. **Annual Monitoring Documents** (for credit issuance)
3. **Technical Data Requirements**
4. **Regulatory Documents**

For each document, specify:
- Document name
- Description (brief)
- Format (PDF, Excel, CSV, etc.)
- When required (Initial/Annual/As-needed)
- Mandatory or Optional

Format as JSON with these categories: initialVerification, annualMonitoring, technicalData, regulatory
Each category should be an array of objects with: name, description, format, timing, mandatory.
`,
          },
        ],
        temperature: 0.5,
        maxTokens: 2000,
      });

      try {
        return NextResponse.json({ data: JSON.parse(text) });
      } catch {
        return NextResponse.json({ data: null });
      }
    }

    const systemPrompt = `You are an expert carbon accounting and climate methodology consultant specializing in carbon removal verification. You help users understand and fix validation errors in their carbon removal projects.

Your expertise includes:
- Puro.earth methodologies (GSC2024, GSC000000)
- Verra VCS methodologies
- ISO 14064-2 standards
- Carbon removal quantification
- Geological carbon storage
- Lifecycle assessment (LCA)
- Data quality and validation

Provide clear, actionable guidance in a structured format.`;

    const userPrompt = `
**Context:**
- Methodology: ${body.methodology}
- Parameter: ${body.parameter}
- Error Type: ${body.severity.toUpperCase()}
- Error Message: ${body.errorMessage}
- Current Value: ${body.value || 'Not provided'}
${body.context?.projectType ? `- Project Type: ${body.context.projectType}` : ''}

**Task:**
Please analyze this validation issue and provide:

1. **Explanation** (2-3 sentences): What does this error mean in simple terms?

2. **Root Cause** (1-2 sentences): Why is this happening?

3. **Step-by-Step Fix Recommendations** (3-5 actionable steps):
   - Be specific and practical
   - Reference methodology requirements where relevant
   - Prioritize the most effective actions

4. **Additional Resources** (1-3 items):
   - Methodology sections to review
   - Standards to consult
   - Tools or documentation links

5. **Estimated Impact**: How critical is this issue? (Low/Medium/High)

Format your response as JSON with these exact keys: explanation, rootCause, recommendations (array), resources (array), estimatedImpact.
`;

    const text = await invokeBedrockChat({
      systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
      temperature: 0.7,
      maxTokens: 1500,
    });

    try {
      return NextResponse.json({ data: JSON.parse(text) });
    } catch {
      return NextResponse.json({
        data: {
          explanation: text,
          rootCause: 'See explanation above',
          recommendations: ['Review the explanation provided', 'Consult methodology documentation'],
          resources: ['Methodology official documentation'],
          estimatedImpact: 'Medium',
        },
      });
    }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('Bedrock AI Help Error:', error);
    return NextResponse.json(
      { error: 'Failed to get AI help', details: message },
      { status: 500 }
    );
  }
}
