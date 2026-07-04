import React from 'react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { PdfViewer } from './Renderers/PdfViewer';
import { WebReader } from './Renderers/WebReader';
import { VideoPlayer } from './Renderers/VideoPlayer';
import styles from './ViewerPanel.module.css';

export const ViewerPanel: React.FC = () => {
  const sources = useWorkspaceStore((state) => state.sources);
  const activeSourceId = useWorkspaceStore((state) => state.activeSourceId);

  const activeSource = sources.find(s => s.id === activeSourceId);

  if (!activeSource) {
    return (
      <div className={styles.container}>
        <div className={styles.emptyState}>Select a source to begin reading.</div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      {activeSource.type === 'pdf' && <PdfViewer source={activeSource} />}
      {activeSource.type === 'web' && <WebReader source={activeSource} />}
      {activeSource.type === 'video' && <VideoPlayer source={activeSource} />}
    </div>
  );
};
