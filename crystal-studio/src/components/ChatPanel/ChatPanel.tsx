import React, { useState, useEffect, useRef } from 'react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import styles from './ChatPanel.module.css';

interface Message {
  id: string;
  sender: 'user' | 'agent';
  text: string;
  timestamp: number;
}

export const ChatPanel: React.FC = () => {
  const activeSourceId = useWorkspaceStore((state) => state.activeSourceId);
  const sources = useWorkspaceStore((state) => state.sources);
  const updateSource = useWorkspaceStore((state) => state.updateSource);
  const activeSource = sources.find(s => s.id === activeSourceId);

  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [isThinking, setIsThinking] = useState(false);

  const historyEndRef = useRef<HTMLDivElement>(null);

  // Seed initial message when active source changes
  useEffect(() => {
    if (activeSource) {
      setMessages([
        {
          id: 'init',
          sender: 'agent',
          text: `I have successfully loaded **${activeSource.title}** into the workspace. What concepts or specific details would you like to explore from this material?`,
          timestamp: Date.now(),
        }
      ]);
    } else {
      setMessages([]);
    }
  }, [activeSourceId]);

  // Auto-scroll to the bottom on new messages
  useEffect(() => {
    historyEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isThinking]);

  const handleSend = () => {
    if (!inputText.trim() || !activeSource) return;

    const userMsg: Message = {
      id: `user-${Date.now()}`,
      sender: 'user',
      text: inputText,
      timestamp: Date.now(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputText('');
    setIsThinking(true);

    // Simulate Agent response matching the document type
    setTimeout(() => {
      let reply = '';
      if (activeSource.type === 'pdf') {
        reply = `Based on the PDF document, the primary discussion on this topic starts around [Page 1]. Specifically, you can look at the mathematical formulations described in [Page 2], which outlines the compatibility compatibility coefficients.`;
      } else if (activeSource.type === 'video') {
        reply = `According to the audio transcript, the instructor introduces the main concepts at [00:10]. The actual discussion of the core formulas and Bag-of-Words mechanics begins at [10:00], leading into the objective function details at [16:00].`;
      } else {
        reply = `According to this web article, the main transitions and hook actions are automated to prevent layout thrashing. You can review the transition block example code described by the author. Let me know if you would like me to summarize other sections of this post!`;
      }

      const agentMsg: Message = {
        id: `agent-${Date.now()}`,
        sender: 'agent',
        text: reply,
        timestamp: Date.now(),
      };

      setMessages((prev) => [...prev, agentMsg]);
      setIsThinking(false);
    }, 1200);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handleSend();
    }
  };

  // Click handler for citation links
  const handleCitationClick = (citation: string) => {
    if (!activeSource) return;
    
    if (citation.startsWith('[Page ')) {
      const pageNum = parseInt(citation.replace(/[^\d]/g, ''), 10);
      if (!isNaN(pageNum)) {
        updateSource(activeSource.id, { currentPage: pageNum });
      }
    } else if (citation.startsWith('[') && citation.endsWith(']')) {
      const timeStr = citation.slice(1, -1); // e.g. "10:00"
      const parts = timeStr.split(':').map(Number);
      if (parts.length === 2 && !parts.some(isNaN)) {
        const seconds = parts[0] * 60 + parts[1];
        updateSource(activeSource.id, { currentTimestamp: seconds });
      }
    }
  };

  // Helper to parse text and inject clickable React nodes for citation marks
  const renderMessageText = (text: string) => {
    const parts = text.split(/(\[Page \d+\]|\[\d{2}:\d{2}\])/g);
    return parts.map((part, index) => {
      const isPage = /^\[Page \d+\]$/.test(part);
      const isTime = /^\[\d{2}:\d{2}\]$/.test(part);
      
      if (isPage || isTime) {
        return (
          <span 
            key={index} 
            onClick={() => handleCitationClick(part)}
            style={{
              color: 'var(--color-brand-gold)',
              fontWeight: 650,
              cursor: 'pointer',
              textDecoration: 'underline',
              margin: '0 0.15rem'
            }}
          >
            {part}
          </span>
        );
      }
      return <span key={index}>{part}</span>;
    });
  };

  return (
    <div className={styles.container}>
      
      {/* Context Lock Overlay */}
      {!activeSourceId && (
        <div className={styles.lockOverlay}>
          <div className={styles.lockIcon}>✦</div>
          <div className={styles.lockText}>
            Agent Context Locked.<br/>
            Select a source document from the left panel to begin analysis and dialogue.
          </div>
        </div>
      )}

      {/* Chat History */}
      <div className={styles.history}>
        {messages.map((msg) => (
          <div 
            key={msg.id} 
            className={`${styles.bubble} ${msg.sender === 'user' ? styles.bubbleUser : styles.bubbleAgent}`}
          >
            {msg.sender === 'agent' && (
              <div className={styles.bubbleHeader}>
                <span className={styles.agentAvatar}></span>
                Crystal System Agent
              </div>
            )}
            <div className={styles.messageText}>
              {renderMessageText(msg.text)}
            </div>
          </div>
        ))}

        {/* Typing indicator */}
        {isThinking && (
          <div className={`${styles.bubble} ${styles.bubbleAgent}`}>
            <div className={styles.bubbleHeader}>
              <span className={styles.agentAvatar}></span>
              Crystal System Agent
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-tertiary)', fontSize: '0.75rem' }}>
              <div className={styles.chatSpinner} /> Reflecting on source...
            </div>
          </div>
        )}
        <div ref={historyEndRef} />
      </div>

      {/* Input Area */}
      <div className={styles.inputArea}>
        <div className={styles.inputWrapper}>
          <input 
            type="text" 
            className={styles.inputField} 
            placeholder={activeSourceId ? "Ask the agent about this document..." : "Locked..."}
            disabled={!activeSourceId || isThinking}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={handleKeyDown}
          />
          <button 
            className={styles.sendButton} 
            disabled={!activeSourceId || !inputText.trim() || isThinking}
            onClick={handleSend}
          >
            Send
          </button>
        </div>
      </div>

    </div>
  );
};
