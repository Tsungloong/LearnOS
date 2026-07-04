import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../../stores';
import { educationApi } from '../../hooks/use-education-api';
import type {
  LearnOSSourceChunk,
  LearnOSSourceId,
  LearnOSSourceSearchResult,
} from '../../../../../shared/learnos-sources';

type ReaderState =
  | { status: 'idle' | 'loading'; chunks: LearnOSSourceChunk[]; error: null }
  | { status: 'ready'; chunks: LearnOSSourceChunk[]; error: null }
  | { status: 'error'; chunks: LearnOSSourceChunk[]; error: string };

function resultChunks(results: LearnOSSourceSearchResult[]) {
  const seen = new Set<string>();
  return results
    .map((result) => result.chunk)
    .filter((chunk) => {
      if (seen.has(chunk.chunkId)) return false;
      seen.add(chunk.chunkId);
      return true;
    })
    .sort((left, right) => left.ordinal - right.ordinal);
}

export function LearnOSReaderPanel() {
  const activeSourceId = useStore((s) => s.activeSourceId);
  const setActiveSource = useStore((s) => s.setActiveSource);
  const sources = useStore((s) => s.eduSources);
  const refs = useStore((s) => s.lastTurnRefs);
  const [readerState, setReaderState] = useState<ReaderState>({
    status: 'idle',
    chunks: [],
    error: null,
  });
  const hitRef = useRef<HTMLDivElement | null>(null);

  const source = useMemo(
    () => sources.find((item) => item.sourceId === activeSourceId) ?? null,
    [activeSourceId, sources],
  );
  const activeRefs = useMemo(
    () => refs.filter((ref) => ref.sourceId === activeSourceId),
    [activeSourceId, refs],
  );
  const hitChunkIds = useMemo(
    () => new Set(activeRefs.map((ref) => ref.chunkId)),
    [activeRefs],
  );
  const firstHitChunkId = useMemo(
    () => readerState.chunks.find((chunk) => hitChunkIds.has(chunk.chunkId))?.chunkId ?? null,
    [hitChunkIds, readerState.chunks],
  );

  useEffect(() => {
    if (!activeSourceId) return;
    let cancelled = false;
    const query = activeRefs.map((ref) => ref.excerpt).join(' ') || source?.title || activeSourceId;
    setReaderState({ status: 'loading', chunks: [], error: null });
    educationApi.searchSources({
      studentId: 'self',
      query,
      sourceIds: [activeSourceId as LearnOSSourceId],
      limit: 12,
      minScore: 0,
    }).then((response) => {
      if (cancelled) return;
      setReaderState({
        status: 'ready',
        chunks: resultChunks(response.results),
        error: null,
      });
    }).catch((error) => {
      if (cancelled) return;
      setReaderState({
        status: 'error',
        chunks: [],
        error: error instanceof Error ? error.message : String(error),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [activeRefs, activeSourceId, source?.title]);

  useEffect(() => {
    if (readerState.status !== 'ready') return;
    if (typeof hitRef.current?.scrollIntoView === 'function') {
      hitRef.current.scrollIntoView({ block: 'center' });
    }
  }, [readerState.status, readerState.chunks]);

  if (!activeSourceId) return null;

  return (
    <section className="learnos-reader-panel" aria-label="LearnOS source reader">
      <header className="learnos-reader-header">
        <button type="button" className="learnos-reader-back" onClick={() => setActiveSource(null)}>
          Back to Studio
        </button>
        <div>
          <div className="learnos-reader-kicker">Source Reader</div>
          <h2>{source?.title || activeRefs[0]?.title || activeSourceId}</h2>
          <p>{source?.kind || activeRefs[0]?.kind || 'source'}</p>
        </div>
      </header>

      {readerState.status === 'loading' && (
        <div className="learnos-reader-status">Loading source chunks...</div>
      )}
      {readerState.status === 'error' && (
        <div className="learnos-reader-status" role="alert">{readerState.error}</div>
      )}
      {readerState.status === 'ready' && readerState.chunks.length === 0 && (
        <div className="learnos-reader-status">No chunks found for this source.</div>
      )}
      {readerState.chunks.length > 0 && (
        <article className="learnos-reader-body">
          {readerState.chunks.map((chunk) => {
            const hit = hitChunkIds.has(chunk.chunkId);
            return (
              <div
                key={chunk.chunkId}
                ref={chunk.chunkId === firstHitChunkId ? hitRef : undefined}
                className={`learnos-reader-chunk${hit ? ' hit' : ''}`}
                data-chunk-id={chunk.chunkId}
              >
                <div className="learnos-reader-locator">
                  {chunk.anchor.pageNumber ? `p.${chunk.anchor.pageNumber}` : chunk.anchor.heading || `Chunk ${chunk.ordinal + 1}`}
                </div>
                <p>{chunk.text}</p>
              </div>
            );
          })}
        </article>
      )}
    </section>
  );
}
