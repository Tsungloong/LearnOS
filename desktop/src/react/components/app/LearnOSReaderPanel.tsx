import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../../stores';
import { educationApi } from '../../hooks/use-education-api';
import type {
  LearnOSSourceChunk,
  LearnOSSourceId,
  LearnOSSourceSearchResult,
} from '../../../../../shared/learnos-sources';

type ReaderState =
  | { status: 'idle' | 'loading'; chunks: LearnOSSourceChunk[]; error: null; resolution: null }
  | { status: 'ready'; chunks: LearnOSSourceChunk[]; error: null; resolution: 'browse' | 'exact' | 'nearby' }
  | { status: 'error'; chunks: LearnOSSourceChunk[]; error: string; resolution: null };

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

const SOURCE_KIND_LABEL: Record<string, string> = {
  pdf: 'PDF 文档',
  markdown: 'Markdown 笔记',
  text: '文本材料',
  html: '网页材料',
  unknown: '学习材料',
};

export function LearnOSReaderPanel() {
  const activeSourceId = useStore((s) => s.activeSourceId);
  const activeSourceRef = useStore((s) => s.activeSourceRef);
  const setActiveSource = useStore((s) => s.setActiveSource);
  const sources = useStore((s) => s.eduSources);
  const [readerState, setReaderState] = useState<ReaderState>({
    status: 'idle',
    chunks: [],
    error: null,
    resolution: null,
  });
  const hitRef = useRef<HTMLDivElement | null>(null);

  const source = useMemo(
    () => sources.find((item) => item.sourceId === activeSourceId) ?? null,
    [activeSourceId, sources],
  );
  const activeRef = useMemo(
    () => activeSourceRef?.sourceId === activeSourceId ? activeSourceRef : null,
    [activeSourceId, activeSourceRef],
  );
  const hitChunkId = readerState.status === 'ready' && readerState.resolution === 'exact'
    ? activeRef?.chunkId ?? null
    : null;

  useEffect(() => {
    if (!activeSourceId) return;
    let cancelled = false;
    const query = activeRef?.excerpt || activeRef?.title || source?.title || activeSourceId;
    const sourceIds = [activeSourceId as LearnOSSourceId];
    setReaderState({ status: 'loading', chunks: [], error: null, resolution: null });

    void (async () => {
      try {
        if (activeRef) {
          const exactResponse = await educationApi.searchSources({
            studentId: 'self',
            query,
            sourceIds,
            chunkIds: [activeRef.chunkId],
            limit: 1,
            minScore: 0,
          });
          if (cancelled) return;
          const exactResults = exactResponse.results.filter(
            (result) => result.chunk.chunkId === activeRef.chunkId,
          );
          if (exactResults.length > 0) {
            setReaderState({
              status: 'ready',
              chunks: resultChunks(exactResults),
              error: null,
              resolution: 'exact',
            });
            return;
          }

          const nearbyResponse = await educationApi.searchSources({
            studentId: 'self',
            query,
            sourceIds,
            limit: 12,
          });
          if (!cancelled) {
            setReaderState({
              status: 'ready',
              chunks: resultChunks(nearbyResponse.results),
              error: null,
              resolution: 'nearby',
            });
          }
          return;
        }

        const response = await educationApi.searchSources({
          studentId: 'self',
          query,
          sourceIds,
          limit: 12,
          minScore: 0,
        });
        if (!cancelled) {
          setReaderState({
            status: 'ready',
            chunks: resultChunks(response.results),
            error: null,
            resolution: 'browse',
          });
        }
      } catch (error) {
        if (!cancelled) {
          setReaderState({
            status: 'error',
            chunks: [],
            error: error instanceof Error ? error.message : String(error),
            resolution: null,
          });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeRef, activeSourceId, source?.title]);

  useEffect(() => {
    if (!hitChunkId) return;
    if (typeof hitRef.current?.scrollIntoView === 'function') {
      hitRef.current.scrollIntoView({ block: 'center' });
    }
  }, [hitChunkId]);

  if (!activeSourceId) return null;

  return (
    <section className="learnos-reader-panel" aria-label="学习材料阅读器">
      <header className="learnos-reader-header">
        <button type="button" className="learnos-reader-back" onClick={() => setActiveSource(null)}>
          返回学习工作台
        </button>
        <div>
          <div className="learnos-reader-kicker">回答依据</div>
          <h2>{source?.title || activeRef?.title || activeSourceId}</h2>
          <p>{SOURCE_KIND_LABEL[source?.kind || activeRef?.kind || 'unknown'] || '学习材料'}</p>
        </div>
      </header>

      {readerState.status === 'loading' && (
        <div className="learnos-reader-status">正在读取材料片段…</div>
      )}
      {readerState.status === 'error' && (
        <div className="learnos-reader-status" role="alert">{readerState.error}</div>
      )}
      {readerState.status === 'ready' && readerState.resolution === 'nearby' && readerState.chunks.length > 0 && (
        <div className="learnos-reader-status" role="status">
          原引用位置已变化，已定位到相近段落。
        </div>
      )}
      {readerState.status === 'ready' && readerState.chunks.length === 0 && (
        <div className="learnos-reader-status">
          {readerState.resolution === 'nearby'
            ? '原引用位置已变化，暂时找不到相近段落。'
            : '这份材料中暂时没有可显示的片段。'}
        </div>
      )}
      {readerState.chunks.length > 0 && (
        <article className="learnos-reader-body">
          {readerState.chunks.map((chunk) => {
            const hit = chunk.chunkId === hitChunkId;
            return (
              <div
                key={chunk.chunkId}
                ref={hit ? hitRef : undefined}
                className={`learnos-reader-chunk${hit ? ' hit' : ''}`}
                data-chunk-id={chunk.chunkId}
              >
                <div className="learnos-reader-locator">
                  {chunk.anchor.pageNumber ? `第 ${chunk.anchor.pageNumber} 页` : chunk.anchor.heading || `片段 ${chunk.ordinal + 1}`}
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
