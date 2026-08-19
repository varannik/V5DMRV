// src/app/services/api/chatService.ts

/**
 * Note: This calls the Next.js internal API route (/api/chat)
 * Not using apiClient because this is internal to Next.js, not external backend
 */

import { ChatRequest, ChatResponse } from '@/types/chat.types';

/**
 * Send a message to the AI chatbot
 * @param messages - Array of conversation messages
 * @returns AI response
 */
export const SendChatMessage = async (
  messages: ChatRequest['messages']
): Promise<ChatResponse> => {
  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ messages }),
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || 'Failed to get response from AI');
  }

  return response.json();
};

/**
 * Check if the chat API is available
 */
export const CheckChatStatus = async (): Promise<boolean> => {
  try {
    const response = await fetch('/api/chat', {
      method: 'OPTIONS',
    });
    return response.ok;
  } catch (error) {
    console.error('Chat status check failed:', error);
    return false;
  }
};