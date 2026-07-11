import type { LearnOSSourceRef } from '../../../../../shared/learnos-sources';
import { useStore } from '../../stores';

export function CitationChips({ refs }: { refs: LearnOSSourceRef[] }) {
  const setActiveCitation = useStore((s) => s.setActiveCitation);
  if (refs.length === 0) return null;

  return (
    <div className="learnos-citation-chips" role="group" aria-label="本条回答的依据">
      {refs.map((ref, index) => (
        <button
          key={`${ref.sourceId}:${ref.chunkId}:${index}`}
          type="button"
          className="learnos-citation-chip"
          title={`${ref.title}${ref.locator ? ` - ${ref.locator}` : ''}`}
          aria-label={`打开本条回答的依据 ${index + 1}：${ref.title}${ref.locator ? `，${ref.locator}` : ''}`}
          onClick={() => setActiveCitation(ref)}
        >
          [{index + 1}]
        </button>
      ))}
    </div>
  );
}
