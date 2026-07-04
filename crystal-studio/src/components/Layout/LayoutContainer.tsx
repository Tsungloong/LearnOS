import React, { type ReactNode } from 'react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import styles from './LayoutContainer.module.css';

interface LayoutContainerProps {
  leftPanel?: ReactNode;
  middlePanel?: ReactNode;
  rightPanel?: ReactNode;
}

export const LayoutContainer: React.FC<LayoutContainerProps> = ({
  leftPanel,
  middlePanel,
  rightPanel,
}) => {
  // Shallow selector to only re-render when currentStage changes
  const currentStage = useWorkspaceStore((state) => state.currentStage);

  return (
    <div className={styles.layoutRoot} data-stage={currentStage}>
      <div className={styles.atmosphereRing}></div>
      
      <aside className={`${styles.panel} ${styles.panelLeft}`}>
        {leftPanel}
      </aside>
      
      <main className={`${styles.panel} ${styles.panelMiddle}`}>
        {middlePanel}
      </main>
      
      <aside className={`${styles.panel} ${styles.panelRight}`}>
        {rightPanel}
      </aside>
    </div>
  );
};
