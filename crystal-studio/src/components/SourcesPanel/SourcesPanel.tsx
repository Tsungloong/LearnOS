import React, { useTransition, useState, useRef } from 'react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { SourceCardSelector } from './SourceCardSelector';
import styles from './SourcesPanel.module.css';
import type { SourceAsset } from '../../types/source';

// Golden Tree Logo Component (Geometric pine tree from favicon.svg)
const GoldenTreeIcon: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg 
    width="16" 
    height="16" 
    viewBox="0 0 48 46" 
    fill="none" 
    xmlns="http://www.w3.org/2000/svg" 
    style={{ color: 'var(--color-brand-gold)' }}
    {...props}
  >
    <path 
      d="M25.946 44.938c-.664.845-2.021.375-2.021-.698V33.937a2.26 2.26 0 0 0-2.262-2.262H10.287c-.92 0-1.456-1.04-.92-1.788l7.48-10.471c1.07-1.497 0-3.578-1.842-3.578H1.237c-.92 0-1.456-1.04-.92-1.788L10.013.474c.214-.297.556-.474.92-.474h28.894c.92 0 1.456 1.04.92 1.788l-7.48 10.471c-1.07 1.498 0 3.579 1.842 3.579h11.377c.943 0 1.473 1.088.89 1.83L25.947 44.94z" 
      fill="currentColor" 
    />
  </svg>
);

export const SourcesPanel: React.FC = () => {
  const sources = useWorkspaceStore((state) => state.sources);
  const addSource = useWorkspaceStore((state) => state.addSource);
  const setActiveSource = useWorkspaceStore((state) => state.setActiveSource);
  const [isPending, startTransition] = useTransition();

  const [isDragging, setIsDragging] = useState(false);
  const [ingesting, setIngesting] = useState(false);
  const [ingestProgress, setIngestProgress] = useState(0);
  const [ingestName, setIngestName] = useState('');
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSourceClick = (id: string) => {
    startTransition(() => {
      setActiveSource(id);
    });
  };

  // Mock document summary database based on keywords
  const generateSummary = (name: string, type: string) => {
    const lowercaseName = name.toLowerCase();
    if (type === 'pdf') {
      if (lowercaseName.includes('physics') || lowercaseName.includes('quantum')) {
        return 'Analyzes wave-particle duality, Schrodinger equations, and matrix mechanics definitions.';
      }
      return `Academic PDF analysis of "${name}". Extracted primary structural chapters and key metadata.`;
    } else if (type === 'video') {
      return `Transcription and frame index analysis for "${name}". Core lecture notes extracted.`;
    } else {
      return `Article content parsed from ${name}. Cleaned advertising noise and indexed topics.`;
    }
  };

  // Triggers the file upload and simulates agent extraction progress
  const processFile = (file: File) => {
    setIngesting(true);
    setIngestName(file.name);
    setIngestProgress(0);

    const name = file.name;
    const extension = name.split('.').pop()?.toLowerCase() || '';
    let type: 'pdf' | 'web' | 'video' = 'web';
    if (extension === 'pdf') {
      type = 'pdf';
    } else if (['mp4', 'mov', 'avi', 'mkv', 'webm'].includes(extension)) {
      type = 'video';
    }

    const interval = setInterval(() => {
      setIngestProgress((prev) => {
        if (prev >= 100) {
          clearInterval(interval);
          setTimeout(() => {
            const newSource: SourceAsset = type === 'pdf' ? {
              id: Date.now().toString(),
              type: 'pdf',
              title: name,
              addedAt: Date.now(),
              progress: 0,
              agentSummary: generateSummary(name, 'pdf'),
              pageCount: Math.floor(Math.random() * 20) + 10,
              currentPage: 1
            } : type === 'video' ? {
              id: Date.now().toString(),
              type: 'video',
              title: name,
              addedAt: Date.now(),
              progress: 0,
              agentSummary: generateSummary(name, 'video'),
              duration: Math.floor(Math.random() * 1200) + 600,
              currentTimestamp: 0
            } : {
              id: Date.now().toString(),
              type: 'web',
              title: name,
              addedAt: Date.now(),
              progress: 0,
              agentSummary: generateSummary(name, 'web'),
              url: 'https://archive.org/details/' + encodeURIComponent(name),
              domain: 'local.archive'
            };
            
            addSource(newSource);
            setActiveSource(newSource.id);
            setIngesting(false);
          }, 300);
          return 100;
        }
        return prev + 10;
      });
    }, 120);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      processFile(e.target.files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const triggerFileInput = () => {
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  return (
    <aside className={styles.panelContainer}>
      <header className={styles.headerZone}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <div className={styles.brandIcon} title="LearnOS Golden Tree">
            <GoldenTreeIcon />
          </div>
          <div className={styles.itemCounter}>{sources.length} ITEMS</div>
        </div>
        <button 
          onClick={() => useWorkspaceStore.getState().toggleTheme()}
          style={{
            background: 'transparent',
            border: 'none',
            color: 'var(--text-secondary)',
            cursor: 'pointer',
            fontSize: '1rem',
            padding: '0.25rem'
          }}
          title="Toggle Theme"
        >
          ◐
        </button>
      </header>

      {/* Hidden file input */}
      <input 
        type="file" 
        ref={fileInputRef} 
        onChange={handleFileChange} 
        style={{ display: 'none' }}
        accept=".pdf,video/*,text/html,.html,.txt"
      />

      <div 
        className={styles.dropZone}
        data-dragging={isDragging}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={triggerFileInput}
      >
        {ingesting ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem' }}>
            <div className={styles.spinner} style={{ borderColor: 'var(--color-brand-gold) transparent transparent transparent' }} />
            <div className={styles.dropZoneText} style={{ color: 'var(--color-brand-gold)', fontSize: '0.75rem' }}>
              Ingesting {ingestName.substring(0, 18)}...
            </div>
            <div style={{ width: '80%', height: '2px', background: 'rgba(128,128,128,0.2)', overflow: 'hidden', marginTop: '0.25rem' }}>
              <div style={{ width: `${ingestProgress}%`, height: '100%', background: 'var(--color-brand-gold)' }} />
            </div>
          </div>
        ) : (
          <div className={styles.dropZoneText}>
            {isDragging ? 'Drop file here' : 'Drop assets or Click to upload'}
          </div>
        )}
      </div>

      <nav 
        className={styles.scrollerList} 
        data-pending={isPending}
      >
        {sources.map(source => (
          <SourceCardSelector 
            key={source.id} 
            source={source} 
            onClick={handleSourceClick} 
          />
        ))}
      </nav>
    </aside>
  );
};
