import React from 'react';
import { useStore } from '../../stores';

export function LearnOSSidecarPanel() {
  const sidecarObservations = useStore((s) => s.sidecarObservations);
  const educationFetchState = useStore((s) => s.educationFetchState);
  const eduSources = useStore((s) => s.eduSources);
  const selectedSourceIds = useStore((s) => s.selectedSourceIds);
  const latestAssistantRefCount = useStore((s) => {
    const items = s.currentSessionPath
      ? s.chatSessions[s.currentSessionPath]?.items
      : undefined;
    if (!items) return 0;

    for (let index = items.length - 1; index >= 0; index -= 1) {
      const item = items[index];
      if (item.type !== 'message' || item.data.role !== 'assistant') continue;
      return Array.isArray(item.data.learnOSSourceRefs) ? item.data.learnOSSourceRefs.length : 0;
    }

    return 0;
  });
  const readySelectedCount = eduSources.filter((source) => (
    source.status === 'ready' && selectedSourceIds.includes(source.sourceId)
  )).length;

  return (
    <div className="learnos-sidecar-panel">
      <div className="panel-section header-section">
        <div className="learnos-reader-kicker">回答依据</div>
        <h3>教学依据</h3>
        <p className="section-subtitle">只展示当前可以核验的材料与教学观察</p>
      </div>

      <div className="panel-section learnos-evidence-summary" aria-label="当前回答依据状态">
        <div className="learnos-evidence-row">
          <span>已选材料</span>
          <strong>{readySelectedCount} 份</strong>
        </div>
        <div className="learnos-evidence-row">
          <span>最新回答依据</span>
          <strong>{latestAssistantRefCount > 0 ? `${latestAssistantRefCount} 条` : '尚无'}</strong>
        </div>
      </div>

      {/* ── 教学观察（真实 sidecar API 数据） ── */}
      <div className="panel-section observations-section">
        <h4>教学观察</h4>
        <div className="observation-list">
          {sidecarObservations.length === 0 && (
            <p className="obs-empty-hint">
              {educationFetchState === 'loading'
                ? '正在同步教学观察…'
                : '暂无观察记录。完成一轮学习互动后，这里会汇总已记录的教学信号。'}
            </p>
          )}
          {sidecarObservations.map((obs) => (
            <div key={obs.id} className="observation-item">
              <span className="obs-agent-badge">{obs.typeLabel}</span>
              <p className="obs-detail-text">{obs.summary}</p>
              <div className="obs-audit-row">
                <span className="obs-trigger" title="触发依据">依据：{obs.triggerLabel}</span>
                <span
                  className={`obs-review-status status-${obs.threshold.passed ? 'approved' : 'observe'}`}
                  title="教学判断"
                >
                  判断：{obs.thresholdLabel}
                  {obs.threshold.testMode ? '（测试模式）' : ''}
                </span>
                <span className="obs-time">
                  {new Date(obs.createdAt).toLocaleTimeString()}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

    </div>
  );
}
