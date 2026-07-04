import React from 'react';
import type { SourceAsset } from '../../types/source';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { PdfCard } from './Cards/PdfCard';
import { WebCard } from './Cards/WebCard';
import { VideoCard } from './Cards/VideoCard';
import styles from './SourcesPanel.module.css';

interface SourceCardSelectorProps {
  source: SourceAsset;
  onClick: (id: string) => void;
}

export const SourceCardSelector: React.FC<SourceCardSelectorProps> = ({ source, onClick }) => {
  const activeSourceId = useWorkspaceStore((state) => state.activeSourceId);
  const isActive = source.id === activeSourceId;

  return (
    <div 
      className={styles.crystalCard} 
      data-active={isActive} 
      data-type={source.type}
      onClick={() => onClick(source.id)}
    >
      <div className={styles.glassGlare}></div>
      
      <div className={styles.cardTitle} title={source.title}>
        {source.title}
      </div>

      {source.type === 'pdf' && <PdfCard source={source} />}
      {source.type === 'web' && <WebCard source={source} />}
      {source.type === 'video' && <VideoCard source={source} />}

      <div className={styles.agentSummaryBox}>
        {source.agentSummary}
      </div>

      <div className={styles.progressTrack}>
        <div 
          className={styles.progressIndicator} 
          style={{ width: `${source.progress}%` }}
        ></div>
      </div>
    </div>
  );
};
