import type { LearnOSSourceRef } from '../../../../../shared/learnos-sources';
import { useStore } from '../../stores';

export function CitationChips({ refs }: { refs: LearnOSSourceRef[] }) {
  const setActiveSource = useStore((s) => s.setActiveSource);
  if (refs.length === 0) return null;

  return (
    <div className="learnos-citation-chips" aria-label="LearnOS citations">
      {refs.map((ref, index) => (
        <button
          key={`${ref.sourceId}:${ref.chunkId}:${index}`}
          type="button"
          className="learnos-citation-chip"
          title={`${ref.title}${ref.locator ? ` - ${ref.locator}` : ''}`}
          aria-label={`Open citation ${index + 1}: ${ref.title}`}
          onClick={() => setActiveSource(ref.sourceId)}
        >
          [{index + 1}]
        </button>
      ))}
    </div>
  );
}
