import React from 'react';
import type { VideoSource } from '../../../types/source';
import styles from '../SourcesPanel.module.css';

interface VideoCardProps {
  source: VideoSource;
}

const formatTime = (seconds: number) => {
  const m = Math.floor(seconds / 60).toString().padStart(2, '0');
  const s = (seconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
};

export const VideoCard: React.FC<VideoCardProps> = ({ source }) => {
  return (
    <div className={styles.subCardInfo}>
      {formatTime(source.currentTimestamp)} / {formatTime(source.duration)}
    </div>
  );
};
