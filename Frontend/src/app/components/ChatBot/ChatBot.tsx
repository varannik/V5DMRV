"use client";

import React, { useState, useRef, useEffect } from 'react';
import { Input, Button, Avatar, Spin, message as antdMessage } from 'antd';
import {
  SendOutlined,
  CloseOutlined,
  RobotOutlined,
  UserOutlined,
} from '@ant-design/icons';
import styles from './ChatBot.module.css';
import { Message } from '@/types/chat.types';

const { TextArea } = Input;

interface ChatBotProps {
  onClose: () => void;
}

const ChatBot: React.FC<ChatBotProps> = ({ onClose }) => {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: '1',
      role: 'assistant',
      content: 'Hello! I\'m your MinRV AI Assistant. I can help you with questions about carbon management, data quality, and MRV processes. How can I assist you today?',
      timestamp: new Date(),
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [messageApi, contextHolder] = antdMessage.useMessage();

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Simple markdown-like formatting function
  const formatMessage = (text: string) => {
    let formatted = text;

    // Convert **bold** to <strong>
    formatted = formatted.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    
    // Convert *italic* to <em>
    formatted = formatted.replace(/\*(.+?)\*/g, '<em>$1</em>');
    
    // Convert headers (# Header) to bold text
    formatted = formatted.replace(/^# (.+)$/gm, '<strong style="font-size: 1.1em; display: block; margin-top: 12px; margin-bottom: 8px;">$1</strong>');
    formatted = formatted.replace(/^## (.+)$/gm, '<strong style="display: block; margin-top: 10px; margin-bottom: 6px;">$1</strong>');
    formatted = formatted.replace(/^### (.+)$/gm, '<strong style="display: block; margin-top: 8px; margin-bottom: 4px;">$1</strong>');
    
    // Convert line breaks to <br>
    formatted = formatted.replace(/\n/g, '<br/>');
    
    // Convert numbered lists (1. 2. 3.)
    formatted = formatted.replace(/^(\d+)\.\s/gm, '<br/><strong>$1.</strong> ');
    
    // Convert bullet points (- or •)
    formatted = formatted.replace(/^[-•]\s/gm, '<br/>• ');
    
    // Convert ✓ and ✗ checkmarks
    formatted = formatted.replace(/✓/g, '<span style="color: #52c41a;">✓</span>');
    formatted = formatted.replace(/✗/g, '<span style="color: #ff4d4f;">✗</span>');
    
    return formatted;
  };

  const handleSend = async () => {
    if (!input.trim() || loading) return;

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: input.trim(),
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput('');
    setLoading(true);

    try {
      // Import context helper dynamically
      const { getChatContext } = await import('@/app/utils/chatContext');
      const context = getChatContext();

      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messages: [...messages, userMessage].map((msg) => ({
            role: msg.role,
            content: msg.content,
          })),
          context, // Send context to AI
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to get response');
      }

      const assistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: data.message,
        timestamp: new Date(),
      };

      setMessages((prev) => [...prev, assistantMessage]);
    } catch (error: any) {
      console.error('Chat error:', error);
      messageApi.error(error.message || 'Failed to send message. Please try again.');
      
      // Remove the user message if the request failed
      setMessages((prev) => prev.filter((msg) => msg.id !== userMessage.id));
    } finally {
      setLoading(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <>
      {contextHolder}
      <div className={styles.chatContainer}>
        {/* Header */}
        <div className={styles.chatHeader}>
          <div className={styles.headerContent}>
            <div className={styles.headerIcon}>
              <RobotOutlined />
            </div>
            <div className={styles.headerText}>
              <h3>MinRV AI Assistant</h3>
              <p>Powered by Digitalisation Team 44.01</p>
            </div>
          </div>
          <Button
            type="text"
            icon={<CloseOutlined />}
            onClick={onClose}
            className={styles.closeButton}
          />
        </div>

        {/* Messages */}
        <div className={styles.messagesContainer}>
          {messages.map((message) => (
            <div
              key={message.id}
              className={`${styles.messageWrapper} ${
                message.role === 'user' ? styles.userMessage : styles.assistantMessage
              }`}
            >
              <Avatar
                icon={message.role === 'user' ? <UserOutlined /> : <RobotOutlined />}
                className={
                  message.role === 'user' ? styles.userAvatar : styles.assistantAvatar
                }
              />
              <div className={styles.messageBubble}>
                <div 
                  className={styles.messageContent}
                  dangerouslySetInnerHTML={{ __html: formatMessage(message.content) }}
                />
                <div className={styles.messageTime}>
                  {message.timestamp.toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </div>
              </div>
            </div>
          ))}
          {loading && (
            <div className={`${styles.messageWrapper} ${styles.assistantMessage}`}>
              <Avatar icon={<RobotOutlined />} className={styles.assistantAvatar} />
              <div className={styles.messageBubble}>
                <div className={styles.typingIndicator}>
                  <Spin size="small" />
                  <span style={{ marginLeft: '8px' }}>Thinking...</span>
                </div>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input */}
        <div className={styles.inputContainer}>
          <TextArea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyPress={handleKeyPress}
            placeholder="Type your message... (Press Enter to send)"
            autoSize={{ minRows: 1, maxRows: 4 }}
            className={styles.input}
            disabled={loading}
          />
          <Button
            type="primary"
            icon={<SendOutlined />}
            onClick={handleSend}
            loading={loading}
            disabled={!input.trim() || loading}
            className={styles.sendButton}
          />
        </div>
      </div>
    </>
  );
};

export default ChatBot;