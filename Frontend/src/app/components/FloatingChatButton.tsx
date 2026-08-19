"use client";

import React, { useState } from 'react';
import { Button, Badge } from 'antd';
import { MessageOutlined, CloseOutlined } from '@ant-design/icons';
import ChatBot from './ChatBot/ChatBot';
import styles from './FloatingChatButton.module.css';

const FloatingChatButton: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [hasNewMessage, setHasNewMessage] = useState(false);

  const toggleChat = () => {
    setIsOpen(!isOpen);
    if (!isOpen) {
      setHasNewMessage(false);
    }
  };

  return (
    <>
      {/* Chat Window */}
      {isOpen && (
        <div className={styles.chatWindow}>
          <ChatBot onClose={() => setIsOpen(false)} />
        </div>
      )}

      {/* Floating Button */}
      <div className={styles.floatingButtonContainer}>
        <Badge dot={hasNewMessage && !isOpen} offset={[-5, 5]}>
          <Button
            type="primary"
            shape="circle"
            size="large"
            icon={isOpen ? <CloseOutlined /> : <MessageOutlined />}
            onClick={toggleChat}
            className={styles.floatingButton}
          />
        </Badge>
      </div>
    </>
  );
};

export default FloatingChatButton;