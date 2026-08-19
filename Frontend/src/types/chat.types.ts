// src/types/chat.types.ts

export interface Message {
    id: string;
    role: 'user' | 'assistant' | 'system';
    content: string;
    timestamp: Date;
  }
  
  export interface ChatContext {
    page?: string;
    project?: {
      name: string;
      type: string;
      id: string;
    };
    anomalies?: Array<{
      parameter: string;
      currentValue: number;
      unit: string;
      threshold: {
        min: number;
        max: number;
      };
      severity: string;
    }>;
    error?: string;
  }
  
  export interface ChatRequest {
    messages: Array<{
      role: 'user' | 'assistant' | 'system';
      content: string;
    }>;
    context?: ChatContext;
  }
  
  export interface ChatResponse {
    message: string;
    error?: string;
  }