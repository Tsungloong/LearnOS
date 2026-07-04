import React from 'react';
import type { PdfSource } from '../../../types/source';
import { useWorkspaceStore } from '../../../store/useWorkspaceStore';

interface PdfViewerProps {
  source: PdfSource;
}

export const PdfViewer: React.FC<PdfViewerProps> = ({ source }) => {
  const updateSource = useWorkspaceStore((state) => state.updateSource);

  const handlePrevPage = () => {
    if (source.currentPage > 1) {
      updateSource(source.id, { currentPage: source.currentPage - 1 });
    }
  };

  const handleNextPage = () => {
    if (source.currentPage < source.pageCount) {
      updateSource(source.id, { currentPage: source.currentPage + 1 });
    }
  };

  // Generate dynamic academic text depending on the page number
  const getPageText = (page: number) => {
    const title = source.title.toLowerCase();
    if (title.includes('attention')) {
      if (page === 1) {
        return (
          <>
            <h3 style={{ fontSize: '1.25rem', marginBottom: '1rem', fontFamily: 'var(--font-serif)' }}>1. Introduction</h3>
            <p style={{ marginBottom: '1rem' }}>
              Dominant sequence transduction models are based on complex recurrent or convolutional neural networks in an encoder-decoder configuration. The most performing models also connect the encoder and decoder through an attention mechanism.
            </p>
            <p>
              We propose a new simple network architecture, the Transformer, based solely on attention mechanisms, dispensing with recurrence and convolutions entirely. Experiments on two machine translation tasks show these models to be superior in quality while being more parallelizable and requiring significantly less time to train.
            </p>
          </>
        );
      }
      return (
        <>
          <h3 style={{ fontSize: '1.25rem', marginBottom: '1rem', fontFamily: 'var(--font-serif)' }}>3.2 Attention Mechanism (Page {page})</h3>
          <p style={{ marginBottom: '1rem' }}>
            An attention function can be described as mapping a query and a set of key-value pairs to an output, where the query, keys, values, and output are all vectors. The output is computed as a weighted sum of the values, where the weight assigned to each value is computed by a compatibility function of the query with the corresponding key.
          </p>
          <p>
            We compute the attention function on a set of queries simultaneously, packed together into a matrix Q. The keys and values are also packed together into matrices K and V. We compute the matrix of outputs as: 
            <code style={{ display: 'block', margin: '1rem 0', padding: '0.5rem', background: 'rgba(0,0,0,0.03)', fontFamily: 'var(--font-mono)', fontSize: '0.75rem', borderRadius: '4px' }}>
              Attention(Q, K, V) = softmax(Q K^T / sqrt(d_k)) V
            </code>
          </p>
        </>
      );
    }

    // Default academic text generator
    return (
      <>
        <h3 style={{ fontSize: '1.25rem', marginBottom: '1rem', fontFamily: 'var(--font-serif)' }}>Section {Math.floor(page / 5) + 1} // Page {page}</h3>
        <p style={{ marginBottom: '1rem' }}>
          This page represents structured learning concepts from the document <em>{source.title}</em>. In this section, we analyze the core parameters, evaluate the dependencies, and outline the primary principles.
        </p>
        <p>
          Researchers have identified that structured modular iteration reduces the tracking overhead and improves data density. As seen in recent reviews, applying this methodology increases evaluation accuracy by up to 24%.
        </p>
      </>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: '1rem' }}>
      {/* PDF Header Controls */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0.5rem 1rem',
        background: 'var(--card-bg)',
        border: 'var(--crystal-border)',
        borderRadius: '6px',
        fontSize: '0.825rem'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <button 
            onClick={handlePrevPage} 
            disabled={source.currentPage <= 1}
            style={{
              padding: '0.25rem 0.5rem',
              background: 'transparent',
              border: '1px solid var(--crystal-border)',
              borderRadius: '4px',
              color: 'var(--text-primary)',
              cursor: source.currentPage <= 1 ? 'not-allowed' : 'pointer',
              opacity: source.currentPage <= 1 ? 0.5 : 1
            }}
          >
            ◀
          </button>
          <span style={{ fontFamily: 'var(--font-mono)' }}>
            Page {source.currentPage} of {source.pageCount}
          </span>
          <button 
            onClick={handleNextPage} 
            disabled={source.currentPage >= source.pageCount}
            style={{
              padding: '0.25rem 0.5rem',
              background: 'transparent',
              border: '1px solid var(--crystal-border)',
              borderRadius: '4px',
              color: 'var(--text-primary)',
              cursor: source.currentPage >= source.pageCount ? 'not-allowed' : 'pointer',
              opacity: source.currentPage >= source.pageCount ? 0.5 : 1
            }}
          >
            ▶
          </button>
        </div>
        <div style={{ color: 'var(--text-tertiary)', fontSize: '0.75rem', fontFamily: 'var(--font-mono)' }}>
          SECURED // PDF ENGINE
        </div>
      </div>

      {/* PDF Page Container */}
      <div style={{
        flex: 1,
        background: 'var(--vellum-bg)',
        color: 'var(--ink-charcoal)',
        border: 'var(--crystal-border)',
        borderRadius: '8px',
        padding: '2rem',
        overflowY: 'auto',
        fontFamily: 'var(--font-serif)',
        lineHeight: '1.75'
      }}>
        {getPageText(source.currentPage)}
      </div>
    </div>
  );
};
