/**
 * AI Smart Parameter Suggestions Service
 * Provides intelligent suggestions for parameter values based on context
 */

import { getAIHelp } from '../services/api/bedrockHelp';

export interface SmartSuggestion {
  parameter: string;
  suggestedValue: number | string;
  confidence: 'high' | 'medium' | 'low';
  reasoning: string;
  source: 'ai' | 'benchmark' | 'historical' | 'calculation' | 'validation_fix';
  validationError?: string; // The validation error being fixed
  currentValue?: any; // Current invalid value
}

export interface ProjectContext {
  projectType: string;
  methodology: string;
  registry: string;
  existingParameters: Record<string, any>;
  industryType?: string;
  location?: string;
  validationErrors?: ValidationErrorInfo[]; // Add validation errors to context
}

export interface ValidationErrorInfo {
  parameter: string;
  column: string;
  value: any;
  message: string;
}

/**
 * Get AI-powered smart suggestions for parameters
 */
export const getSmartSuggestions = async (
  context: ProjectContext
): Promise<SmartSuggestion[]> => {
  try {
    console.log('🤖 AI Smart Suggestions: Generating for context:', context);

    // PRIORITY 1: Generate validation error fixes FIRST
    const validationFixes = getValidationErrorFixes(context);
    if (validationFixes.length > 0) {
      console.log(`🔧 Generated ${validationFixes.length} validation fixes`);
      return validationFixes;
    }

    const prompt = `You are an expert carbon removal methodology consultant. Based on the following project context, suggest realistic values for key parameters.

Project Context:
- Type: ${context.projectType}
- Methodology: ${context.methodology}
- Registry: ${context.registry}
- Industry: ${context.industryType || 'Unknown'}
- Location: ${context.location || 'Unknown'}

Existing Parameters:
${JSON.stringify(context.existingParameters, null, 2)}

Provide suggestions for missing or zero-value parameters. For each suggestion, include:
1. Parameter name
2. Suggested value (numeric)
3. Confidence level (high/medium/low)
4. Brief reasoning

Focus on parameters like:
- C_injected (CO2 injected/captured)
- E_project (Project emissions)
- monitoring_hours (Monitoring duration)
- flow_rate (CO2 flow rate)
- efficiency values

Return ONLY a valid JSON array of suggestions in this format:
[
  {
    "parameter": "C_injected",
    "suggestedValue": 500,
    "confidence": "medium",
    "reasoning": "Typical for small-scale cement capture projects",
    "source": "ai"
  }
]`;

    const aiHelpResponse = await getAIHelp({ 
      methodology: context.methodology || 'General',
      parameter: 'suggestions',
      errorMessage: prompt,
      severity: 'info'
    });
    
    const aiResponse = aiHelpResponse.explanation || '';
    
    // Parse AI response
    let suggestions: SmartSuggestion[] = [];
    
    try {
      // Try to extract JSON from response
      const jsonMatch = aiResponse.match(/\[[\s\S]*\]/);
      if (jsonMatch) {
        suggestions = JSON.parse(jsonMatch[0]);
      }
    } catch (parseError) {
      console.warn('Could not parse AI response, using fallback suggestions');
      suggestions = getFallbackSuggestions(context);
    }

    console.log(`✅ AI Smart Suggestions: Generated ${suggestions.length} suggestions`);
    return suggestions;

  } catch (error) {
    console.error('❌ AI Smart Suggestions: Error', error);
    return getFallbackSuggestions(context);
  }
};

/**
 * Generate smart fixes for validation errors
 * This is the PRIORITY function - runs before other suggestions
 * 🔥 ENHANCED: Now handles ALL validation error types
 */
const getValidationErrorFixes = (context: ProjectContext): SmartSuggestion[] => {
  const fixes: SmartSuggestion[] = [];
  
  if (!context.validationErrors || context.validationErrors.length === 0) {
    console.log('✅ No validation errors to fix');
    return fixes;
  }

  console.log(`🔧 Analyzing ${context.validationErrors.length} validation errors...`);

  context.validationErrors.forEach(error => {
    const param = error.parameter;
    const currentValue = error.value;
    const message = error.message || '';
    const messageLower = message.toLowerCase();

    console.log(`🔍 Validation Error: ${param} = "${currentValue}" - ${message}`);

    // ========== TEXT LENGTH VALIDATIONS ==========
    
    // Text length too short (e.g., "Text length 4 is less than min length 5")
    const lengthMatch = message.match(/(?:Text |String |Value )?length (\d+) is (?:less than|below|shorter than) (?:min |minimum )?length (\d+)/i);
    if (lengthMatch) {
      const currentLength = parseInt(lengthMatch[1]);
      const requiredLength = parseInt(lengthMatch[2]);
      const suggestedValue = currentValue ? String(currentValue).padEnd(requiredLength, '0') : '0'.repeat(requiredLength);
      
      fixes.push({
        parameter: param,
        suggestedValue,
        confidence: 'high',
        reasoning: `Current value "${currentValue}" has ${currentLength} characters, but minimum ${requiredLength} required.`,
        source: 'validation_fix',
        validationError: message,
        currentValue
      });
      return;
    }

    // Text length too long
    const maxLengthMatch = message.match(/(?:Text |String |Value )?length (\d+) is (?:more than|above|greater than|longer than) (?:max |maximum )?length (\d+)/i);
    if (maxLengthMatch) {
      const maxLength = parseInt(maxLengthMatch[2]);
      const suggestedValue = String(currentValue).substring(0, maxLength);
      
      fixes.push({
        parameter: param,
        suggestedValue,
        confidence: 'high',
        reasoning: `Value exceeds maximum length of ${maxLength}. Truncated to fit.`,
        source: 'validation_fix',
        validationError: message,
        currentValue
      });
      return;
    }

    // ========== NUMERIC RANGE VALIDATIONS ==========
    
    // Value below minimum (various formats)
    const belowMinPatterns = [
      /(?:Value |Number )?(\d+(?:\.\d+)?) is (?:less than|below|under) (?:the )?(?:min|minimum)(?: value)? (?:of )?(\d+(?:\.\d+)?)/i,
      /must be (?:at least|>=|greater than or equal to|minimum) (\d+(?:\.\d+)?)/i,
      /min(?:imum)?(?:_value)?[:\s]+(\d+(?:\.\d+)?)/i,
      /below (?:the )?(?:acceptable |allowed )?(?:min|minimum|range|threshold)/i
    ];
    
    for (const pattern of belowMinPatterns) {
      const match = message.match(pattern);
      if (match) {
        const minValue = parseFloat(match[1] || match[2] || '0');
        fixes.push({
          parameter: param,
          suggestedValue: minValue,
          confidence: 'high',
          reasoning: `Value "${currentValue}" is below the minimum of ${minValue}.`,
          source: 'validation_fix',
          validationError: message,
          currentValue
        });
        return;
      }
    }

    // Value above maximum (various formats)
    const aboveMaxPatterns = [
      /(?:Value |Number )?(\d+(?:\.\d+)?) is (?:more than|above|over|greater than) (?:the )?(?:max|maximum)(?: value)? (?:of )?(\d+(?:\.\d+)?)/i,
      /must be (?:at most|<=|less than or equal to|maximum) (\d+(?:\.\d+)?)/i,
      /max(?:imum)?(?:_value)?[:\s]+(\d+(?:\.\d+)?)/i,
      /(?:above|exceeds) (?:the )?(?:acceptable |allowed )?(?:max|maximum|range|threshold)/i
    ];
    
    for (const pattern of aboveMaxPatterns) {
      const match = message.match(pattern);
      if (match) {
        const maxValue = parseFloat(match[1] || match[2] || '100');
        fixes.push({
          parameter: param,
          suggestedValue: maxValue,
          confidence: 'high',
          reasoning: `Value "${currentValue}" exceeds the maximum of ${maxValue}.`,
          source: 'validation_fix',
          validationError: message,
          currentValue
        });
        return;
      }
    }

    // ========== REQUIRED FIELD VALIDATIONS ==========
    
    if (messageLower.includes('required') || 
        messageLower.includes('cannot be empty') || 
        messageLower.includes('is empty') ||
        messageLower.includes('missing') ||
        messageLower.includes('must be provided') ||
        messageLower.includes('must have a value')) {
      
      let suggestedValue: any = '';
      
      // Smart suggestions based on parameter name
      const paramLower = param.toLowerCase();
      if (paramLower.includes('permit') || paramLower.includes('license') || paramLower.includes('number') || paramLower.includes('id')) {
        suggestedValue = 'ID-00001';
      } else if (paramLower.includes('date') || paramLower.includes('time') || paramLower.includes('period')) {
        suggestedValue = new Date().toISOString().split('T')[0];
      } else if (paramLower.includes('name') || paramLower.includes('title')) {
        suggestedValue = 'Project Name';
      } else if (paramLower.includes('description') || paramLower.includes('notes')) {
        suggestedValue = 'Description';
      } else if (paramLower.includes('email')) {
        suggestedValue = 'user@example.com';
      } else if (paramLower.includes('url') || paramLower.includes('link')) {
        suggestedValue = 'https://example.com';
      } else if (paramLower.includes('phone') || paramLower.includes('tel')) {
        suggestedValue = '+1-000-000-0000';
      } else if (paramLower.includes('fraction') || paramLower.includes('f_')) {
        suggestedValue = 1.0;
      } else if (paramLower.includes('e_') || paramLower.includes('emission')) {
        suggestedValue = 0;
      } else if (paramLower.includes('c_') || paramLower.includes('co2')) {
        suggestedValue = 0;
      } else {
        // Default to a sensible placeholder
        suggestedValue = 'Default Value';
      }
      
      fixes.push({
        parameter: param,
        suggestedValue,
        confidence: 'medium',
        reasoning: `This field is required but currently empty or missing.`,
        source: 'validation_fix',
        validationError: message,
        currentValue
      });
      return;
    }

    // ========== NUMERIC TYPE VALIDATIONS ==========
    
    if ((messageLower.includes('must be') && (messageLower.includes('number') || messageLower.includes('numeric'))) ||
        messageLower.includes('invalid number') ||
        messageLower.includes('not a number') ||
        messageLower.includes('nan') ||
        messageLower.includes('expected numeric')) {
      
      fixes.push({
        parameter: param,
        suggestedValue: 0,
        confidence: 'medium',
        reasoning: `Value must be numeric. "${currentValue}" is not a valid number.`,
        source: 'validation_fix',
        validationError: message,
        currentValue
      });
      return;
    }

    // ========== POSITIVE VALUE VALIDATIONS ==========
    
    if (messageLower.includes('must be positive') || 
        messageLower.includes('should be positive') ||
        messageLower.includes('cannot be negative') ||
        messageLower.includes('non-negative')) {
      
      const absValue = Math.abs(parseFloat(currentValue) || 0);
      fixes.push({
        parameter: param,
        suggestedValue: absValue > 0 ? absValue : 1,
        confidence: 'high',
        reasoning: `Value must be positive. Current value "${currentValue}" is invalid.`,
        source: 'validation_fix',
        validationError: message,
        currentValue
      });
      return;
    }

    // ========== BOOLEAN VALIDATIONS ==========
    
    if (messageLower.includes('must be true or false') ||
        messageLower.includes('boolean') ||
        messageLower.includes('yes or no')) {
      
      fixes.push({
        parameter: param,
        suggestedValue: 'false',
        confidence: 'medium',
        reasoning: `Value must be true/false. Defaulting to false.`,
        source: 'validation_fix',
        validationError: message,
        currentValue
      });
      return;
    }

    // ========== CATEGORY/ENUM VALIDATIONS ==========
    
    const categoryMatch = message.match(/must be (?:one of|in):?\s*\[([^\]]+)\]/i) ||
                          message.match(/allowed values?:?\s*\[([^\]]+)\]/i) ||
                          message.match(/valid (?:options|values|categories):?\s*\[([^\]]+)\]/i);
    if (categoryMatch) {
      const options = categoryMatch[1].split(',').map(s => s.trim().replace(/['"]/g, ''));
      const firstOption = options[0] || 'default';
      
      fixes.push({
        parameter: param,
        suggestedValue: firstOption,
        confidence: 'high',
        reasoning: `Value must be one of: ${options.join(', ')}. Suggesting: "${firstOption}"`,
        source: 'validation_fix',
        validationError: message,
        currentValue
      });
      return;
    }

    // ========== FORMAT VALIDATIONS ==========
    
    if (messageLower.includes('format') || 
        messageLower.includes('pattern') ||
        messageLower.includes('invalid format') ||
        messageLower.includes('does not match')) {
      
      const paramLower = param.toLowerCase();
      let suggestedValue: any = 'VALID_FORMAT';
      
      if (paramLower.includes('date')) {
        suggestedValue = new Date().toISOString().split('T')[0];
      } else if (paramLower.includes('email')) {
        suggestedValue = 'user@example.com';
      } else if (paramLower.includes('url')) {
        suggestedValue = 'https://example.com';
      }
      
      fixes.push({
        parameter: param,
        suggestedValue,
        confidence: 'medium',
        reasoning: `Value doesn't match the required format. Please verify against methodology requirements.`,
        source: 'validation_fix',
        validationError: message,
        currentValue
      });
      return;
    }

    // ========== CATCH-ALL: Generate a suggestion for ANY unmatched error ==========
    
    // If we reach here, we couldn't match a specific pattern
    // Generate a smart default based on parameter name
    console.warn(`⚠️ Unmatched validation error pattern for ${param}: ${message}`);
    
    const paramLower = param.toLowerCase();
    let suggestedValue: any;
    let confidence: 'high' | 'medium' | 'low' = 'low';
    let reasoning = `Validation error: "${message}". `;
    
    // Smart defaults based on parameter naming conventions
    if (paramLower.includes('f_') || paramLower.includes('fraction') || paramLower.includes('factor')) {
      suggestedValue = 1.0;
      confidence = 'medium';
      reasoning += 'Suggesting 1.0 as default fraction value.';
    } else if (paramLower.includes('e_') || paramLower.includes('emission')) {
      suggestedValue = 0;
      confidence = 'medium';
      reasoning += 'Suggesting 0 as default emission value.';
    } else if (paramLower.includes('c_') || paramLower.includes('co2') || paramLower.includes('carbon')) {
      suggestedValue = 0;
      confidence = 'medium';
      reasoning += 'Suggesting 0 as default CO2 value.';
    } else if (paramLower.includes('rate') || paramLower.includes('flow')) {
      suggestedValue = 0;
      confidence = 'medium';
      reasoning += 'Suggesting 0 as default rate value.';
    } else if (paramLower.includes('hours') || paramLower.includes('duration') || paramLower.includes('time')) {
      suggestedValue = 8760; // Hours in a year
      confidence = 'medium';
      reasoning += 'Suggesting 8760 (hours/year) as default.';
    } else if (paramLower.includes('efficiency') || paramLower.includes('purity')) {
      suggestedValue = 0.95;
      confidence = 'medium';
      reasoning += 'Suggesting 95% as typical efficiency/purity.';
    } else if (typeof currentValue === 'number' || !isNaN(parseFloat(currentValue))) {
      // If current value looks numeric, suggest 0
      suggestedValue = 0;
      reasoning += 'Suggesting 0 as default numeric value.';
    } else {
      // Generic string default
      suggestedValue = 'Default';
      reasoning += 'Please review and enter appropriate value.';
    }
    
    fixes.push({
      parameter: param,
      suggestedValue,
      confidence,
      reasoning,
      source: 'validation_fix',
      validationError: message,
      currentValue
    });
  });

  console.log(`✅ Generated ${fixes.length} validation fixes for ${context.validationErrors.length} errors`);
  return fixes;
};

/**
 * Get fallback suggestions based on methodology benchmarks
 */
const getFallbackSuggestions = (context: ProjectContext): SmartSuggestion[] => {
  const suggestions: SmartSuggestion[] = [];
  const existing = context.existingParameters;

  console.log('🔍 Analyzing existing parameters:', existing);

  // Cement capture project benchmarks
  if (context.projectType?.toLowerCase().includes('cement') || context.methodology?.toLowerCase().includes('gsc')) {
    if (!existing.C_injected || existing.C_injected === 0 || existing.C_injected === '0') {
      suggestions.push({
        parameter: 'C_injected',
        suggestedValue: 500,
        confidence: 'medium',
        reasoning: 'Typical range for small-scale cement CO2 capture is 300-800 tCO2/year',
        source: 'benchmark'
      });
    }

    if (!existing.E_project || existing.E_project === 0 || existing.E_project === '0') {
      const cInjected = parseFloat(existing.C_injected) || 0;
      suggestions.push({
        parameter: 'E_project',
        suggestedValue: cInjected > 0 ? Math.round(cInjected * 0.15) : 75,
        confidence: 'medium',
        reasoning: 'Project emissions typically 10-20% of captured CO2 for cement capture',
        source: 'calculation'
      });
    }

    if (!existing.monitoring_hours || existing.monitoring_hours === 0 || existing.monitoring_hours === '0') {
      suggestions.push({
        parameter: 'monitoring_hours',
        suggestedValue: 8760,
        confidence: 'high',
        reasoning: 'Annual monitoring period (365 days × 24 hours)',
        source: 'benchmark'
      });
    }
  }

  // DAC project benchmarks
  if (context.projectType?.toLowerCase().includes('dac')) {
    if (!existing.C_injected || existing.C_injected === 0 || existing.C_injected === '0') {
      suggestions.push({
        parameter: 'C_injected',
        suggestedValue: 1000,
        confidence: 'medium',
        reasoning: 'Small DAC facilities typically capture 500-2000 tCO2/year',
        source: 'benchmark'
      });
    }

    if (!existing.removal_efficiency || existing.removal_efficiency === 0 || existing.removal_efficiency === '0') {
      suggestions.push({
        parameter: 'removal_efficiency',
        suggestedValue: 85,
        confidence: 'medium',
        reasoning: 'Modern DAC systems achieve 80-90% removal efficiency',
        source: 'benchmark'
      });
    }
  }

  // Check for any parameters with zero or very low values that might need suggestions
  Object.keys(existing).forEach(param => {
    const value = parseFloat(existing[param]);
    
    // Suggest for parameters that are zero or undefined
    if (isNaN(value) || value === 0) {
      // Skip if we already have a suggestion for this parameter
      if (suggestions.some(s => s.parameter === param)) return;
      
      // Add generic suggestions for common parameters
      if (param.toLowerCase().includes('c_injected') || param.toLowerCase().includes('c_stored')) {
        suggestions.push({
          parameter: param,
          suggestedValue: 450,
          confidence: 'medium',
          reasoning: 'Typical mid-range value for carbon storage projects',
          source: 'benchmark'
        });
      } else if (param.toLowerCase().includes('e_project') || param.toLowerCase().includes('emission')) {
        suggestions.push({
          parameter: param,
          suggestedValue: 50,
          confidence: 'low',
          reasoning: 'Estimated project emissions - should be verified',
          source: 'benchmark'
        });
      } else if (param.toLowerCase().includes('efficiency')) {
        suggestions.push({
          parameter: param,
          suggestedValue: 0.85,
          confidence: 'medium',
          reasoning: 'Typical efficiency for carbon removal systems',
          source: 'benchmark'
        });
      }
    }
  });

  // Universal suggestions for missing critical parameters
  if (!existing.F_eligible || existing.F_eligible === 0 || existing.F_eligible === '0') {
    suggestions.push({
      parameter: 'F_eligible',
      suggestedValue: 1.0,
      confidence: 'high',
      reasoning: '100% eligible source if using DAC or BECCS',
      source: 'benchmark'
    });
  }

  if (!existing.F_supplier || existing.F_supplier === 0 || existing.F_supplier === '0') {
    suggestions.push({
      parameter: 'F_supplier',
      suggestedValue: 1.0,
      confidence: 'high',
      reasoning: '100% project ownership assumed',
      source: 'benchmark'
    });
  }

  console.log(`💡 Generated ${suggestions.length} fallback suggestions`);
  return suggestions;
};

/**
 * Apply a suggestion to data
 */
export const applySuggestion = (
  currentData: any[],
  suggestion: SmartSuggestion
): any[] => {
  return currentData.map(row => {
    if (row.PARAMETER === suggestion.parameter) {
      return {
        ...row,
        VALUE: suggestion.suggestedValue,
        _aiSuggested: true,
        _aiConfidence: suggestion.confidence
      };
    }
    return row;
  });
};

/**
 * Get smart auto-complete suggestions for a specific parameter
 */
export const getAutoCompleteSuggestions = (
  parameterName: string,
  currentValue: string | number,
  context: ProjectContext
): { value: number; label: string; confidence: string }[] => {
  const suggestions: { value: number; label: string; confidence: string }[] = [];

  // Parameter-specific suggestions
  const paramSuggestions: Record<string, { values: number[]; unit: string }> = {
    C_injected: { values: [100, 250, 500, 750, 1000, 2000], unit: 'tCO2' },
    C_stored: { values: [90, 225, 450, 675, 900, 1800], unit: 'tCO2' },
    E_project: { values: [10, 25, 50, 75, 100, 150], unit: 'tCO2e' },
    E_transport: { values: [5, 10, 20, 30, 40], unit: 'tCO2e' },
    E_capture: { values: [20, 50, 100, 150, 200], unit: 'tCO2e' },
    monitoring_hours: { values: [720, 2160, 4380, 8760], unit: 'hours' },
    flow_rate: { values: [10, 25, 50, 100, 200], unit: 'kg/h' },
    removal_efficiency: { values: [70, 75, 80, 85, 90, 95], unit: '%' },
    F_eligible: { values: [0.8, 0.9, 1.0], unit: 'fraction' },
    F_supplier: { values: [0.5, 0.75, 1.0], unit: 'fraction' }
  };

  const paramConfig = paramSuggestions[parameterName];
  if (paramConfig) {
    paramConfig.values.forEach(value => {
      suggestions.push({
        value,
        label: `${value} ${paramConfig.unit}`,
        confidence: 'medium'
      });
    });
  }

  return suggestions;
};

