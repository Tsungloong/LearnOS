import React, { useState } from 'react';
import type { VideoSource } from '../../../types/source';
import { useWorkspaceStore } from '../../../store/useWorkspaceStore';

interface VideoPlayerProps {
  source: VideoSource;
}

const formatTime = (seconds: number) => {
  const m = Math.floor(seconds / 60).toString().padStart(2, '0');
  const s = (seconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
};

export const VideoPlayer: React.FC<VideoPlayerProps> = ({ source }) => {
  const updateSource = useWorkspaceStore((state) => state.updateSource);
  const [playing, setPlaying] = useState(false);

  const handlePlayPause = () => {
    setPlaying(!playing);
  };

  const handleSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseInt(e.target.value, 10);
    updateSource(source.id, { currentTimestamp: val });
  };

  // Mock transcript lines with timestamps
  const transcriptLines = [
    { time: 0, text: "[Intro Music]" },
    { time: 10, text: "Hello everyone, and welcome back to CS224N." },
    { time: 60, text: "Today we are starting our lecture on Word Vectors and NLP foundations." },
    { time: 300, text: "Let's first define what a word vector is. We want to represent words as dense vectors." },
    { time: 600, text: "This leads us to Word2Vec. Word2Vec is a framework for learning word embeddings." },
    { time: 960, text: "Specifically, we will look at Skip-gram and Continuous Bag of Words (CBOW) architectures." },
    { time: 1200, text: "The main objective function of the Skip-gram model is to maximize the probability..." }
  ];

  const handleTimeClick = (time: number) => {
    updateSource(source.id, { currentTimestamp: time });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: '1rem' }}>
      {/* Video Screen Container */}
      <div style={{
        position: 'relative',
        width: '100%',
        aspectRatio: '16/9',
        background: '#000000',
        borderRadius: '8px',
        overflow: 'hidden',
        border: 'var(--crystal-border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#FFFFFF'
      }}>
        {/* Mock Video Graphic */}
        <div style={{
          textAlign: 'center',
          fontFamily: 'var(--font-mono)',
          padding: '1rem'
        }}>
          <div style={{ fontSize: '3rem', marginBottom: '0.5rem', color: 'var(--color-brand-gold)' }}>
            {playing ? '⚡' : '■'}
          </div>
          <div style={{ fontSize: '0.875rem', fontWeight: 600 }}>
            {source.title}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#888888', marginTop: '0.5rem' }}>
            SIMULATED VIDEO CONTAINER // {playing ? 'PLAYING...' : 'PAUSED'}
          </div>
        </div>

        {/* Video Scrubber Overlay Controls */}
        <div style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          background: 'linear-gradient(transparent, rgba(0,0,0,0.85))',
          padding: '1rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.5rem',
          zIndex: 10
        }}>
          {/* Progress Timeline Slider */}
          <input 
            type="range"
            min="0"
            max={source.duration}
            value={source.currentTimestamp}
            onChange={handleSliderChange}
            style={{
              width: '100%',
              accentColor: 'var(--color-brand-gold)',
              cursor: 'pointer',
              height: '4px',
              borderRadius: '2px'
            }}
          />
          
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <button 
                onClick={handlePlayPause}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#FFFFFF',
                  cursor: 'pointer',
                  fontSize: '0.875rem'
                }}
              >
                {playing ? '⏸ Pause' : '▶ Play'}
              </button>
              <span style={{ fontFamily: 'var(--font-mono)' }}>
                {formatTime(source.currentTimestamp)} / {formatTime(source.duration)}
              </span>
            </div>
            <div style={{ color: '#888888', fontFamily: 'var(--font-mono)' }}>
              1080P // 60FPS
            </div>
          </div>
        </div>
      </div>

      {/* Transcript Text Scroller */}
      <div style={{
        flex: 1,
        border: 'var(--crystal-border)',
        borderRadius: '8px',
        padding: '1.25rem',
        background: 'var(--card-bg)',
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.75rem'
      }}>
        <h4 style={{ fontSize: '0.875rem', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
          TRANSCRIPT TIMELINE
        </h4>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {transcriptLines.map((line) => {
            const isPassed = source.currentTimestamp >= line.time;
            return (
              <div 
                key={line.time}
                onClick={() => handleTimeClick(line.time)}
                style={{
                  display: 'flex',
                  gap: '1rem',
                  fontSize: '0.825rem',
                  cursor: 'pointer',
                  padding: '0.25rem',
                  borderRadius: '4px',
                  background: source.currentTimestamp >= line.time && source.currentTimestamp < (line.time + 120) 
                    ? 'rgba(184, 147, 90, 0.1)' 
                    : 'transparent',
                  transition: 'background 0.2s ease'
                }}
              >
                <span style={{
                  fontFamily: 'var(--font-mono)',
                  color: isPassed ? 'var(--color-brand-gold)' : 'var(--text-tertiary)',
                  fontWeight: isPassed ? 600 : 400
                }}>
                  [{formatTime(line.time)}]
                </span>
                <span style={{
                  color: isPassed ? 'var(--text-primary)' : 'var(--text-secondary)'
                }}>
                  {line.text}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
