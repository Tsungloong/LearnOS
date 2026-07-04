import React from 'react';
import type { WebSource } from '../../../types/source';
import styles from '../SourcesPanel.module.css';

interface WebCardProps {
  source: WebSource;
}

export const WebCard: React.FC<WebCardProps> = ({ source }) => {
  return (
    <div className={styles.subCardInfo}>
      {source.domain}
    </div>
  );
};
