import React from 'react';
import { useStore } from '../../stores';

export function LearnOSSidecarPanel() {
  const sidecarObservations = useStore((s) => s.sidecarObservations);
  const educationFetchState = useStore((s) => s.educationFetchState);

  return (
    <div className="learnos-sidecar-panel">
      <div className="panel-section header-section">
        <h3>🛡️ Sidecar 策略审计与推荐</h3>
        <p className="section-subtitle">LearnOS 高可审计与教学对抗拦截</p>
      </div>

      {/* ── 教学观察（真实 sidecar API 数据） ── */}
      <div className="panel-section observations-section">
        <h4>👥 导师团队实时观察</h4>
        <div className="observation-list">
          {sidecarObservations.length === 0 && (
            <p className="obs-empty-hint">
              {educationFetchState === 'loading'
                ? '正在同步教学观察…'
                : '暂无观察记录。开始研学对话后，导师团队的观察将实时出现在这里。'}
            </p>
          )}
          {sidecarObservations.map((obs) => (
            <div key={obs.id} className="observation-item">
              <span className="obs-agent-badge">{obs.typeLabel}</span>
              <p className="obs-detail-text">{obs.summary}</p>
              <div className="obs-audit-row">
                <span className="obs-trigger" title="触发来源">来源: {obs.triggerLabel}</span>
                <span
                  className={`obs-review-status status-${obs.threshold.passed ? 'approved' : 'observe'}`}
                  title="建议阈值"
                >
                  阈值: {obs.thresholdLabel}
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

      {/* ── 对抗审查防御指示 ── */}
      <div className="panel-section defense-gate-section">
        <h4>🔒 工程防御网格网关状态</h4>
        <div className="defense-status-grid">
          <div className="status-cell active">
            <span className="cell-dot"></span> 来源置信门 (Grounding 校验)
          </div>
          <div className="status-cell active">
            <span className="cell-dot"></span> 引用死链门 (chunk 锚点快照)
          </div>
          <div className="status-cell active">
            <span className="cell-dot"></span> 策略一次性门 (不污染长期提示)
          </div>
          <div className="status-cell active">
            <span className="cell-dot"></span> 解析降级门 (错误落盘不中断)
          </div>
        </div>
      </div>
    </div>
  );
}
