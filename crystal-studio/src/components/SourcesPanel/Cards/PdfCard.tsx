import React from 'react';
import type { PdfSource } from '../../../types/source';
import styles from '../SourcesPanel.module.css';

interface PdfCardProps {
  source: PdfSource;
}

export const PdfCard: React.FC<PdfCardProps> = ({ source }) => {
  return (
    <div className={styles.subCardInfo}>
      P. {source.currentPage} / Total {source.pageCount}
    </div>
  );
};
