import React, { useEffect, useState } from 'react';
import { useStore } from '../../stores';
import { educationApi } from '../../hooks/use-education-api';

// 七位教学角色的静态档案（中文名/职责），详情描述从 /teacher-templates 动态拉取
const TEACHER_ROSTER: Record<string, { name: string; duty: string }> = {
  heng: { name: '衡', duty: '评估纠错' },
  yan: { name: '砚', duty: '审题拆题' },
  lan: { name: '岚', duty: '类比图解' },
  qi: { name: '启', duty: '微练习' },
  zhou: { name: '舟', duty: '项目实操' },
  deng: { name: '灯', duty: '复盘日志' },
  yu: { name: '隅', duty: '对抗审查' },
};

interface TeacherTemplate {
  id: string;
  description: string;
  compatible: boolean;
}

export function LearnOSTeacherTeam() {
  const sidecarObservations = useStore((s) => s.sidecarObservations);
  const [templates, setTemplates] = useState<TeacherTemplate[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    educationApi
      .fetchTeacherTemplates()
      .then((res) => { if (!cancelled) setTemplates(res.templates ?? []); })
      .catch((error) => {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : String(error));
      });
    return () => { cancelled = true; };
  }, []);

  // 观察流中出现过的角色视为"活跃"
  const activeRoles = new Set(
    sidecarObservations
      .map((o) => String((o as Record<string, unknown>).role ?? ''))
      .filter(Boolean),
  );

  const roster = templates.length
    ? templates
    : Object.keys(TEACHER_ROSTER).map((id) => ({ id, description: '', compatible: true }));

  return (
    <div className="learnos-teacher-team">
      <div className="panel-section header-section">
        <h2>👥 教学团队 — 七位教学智能体各司其职</h2>
        <p className="section-subtitle">
          教学团队根据学习画像与当前对话自动协作。点击任意角色查看 TA 的职责与最近贡献。
        </p>
      </div>

      {loadError && (
        <p className="sources-empty-hint">教学团队档案加载失败：{loadError}（展示静态档案）</p>
      )}

      <div className="teacher-cards-grid">
        {roster.map((tpl) => {
          const meta = TEACHER_ROSTER[tpl.id] ?? { name: tpl.id.slice(0, 1).toUpperCase(), duty: tpl.id };
          const isActive = activeRoles.has(meta.name) || activeRoles.has(tpl.id);
          const expanded = expandedId === tpl.id;
          return (
            <div
              key={tpl.id}
              className={`teacher-card ${isActive ? 'active' : ''} ${expanded ? 'expanded' : ''}`}
              onClick={() => setExpandedId(expanded ? null : tpl.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter') setExpandedId(expanded ? null : tpl.id); }}
            >
              <div className="teacher-avatar">{meta.name}</div>
              <div className="teacher-name">{meta.name}</div>
              <div className="teacher-duty">{meta.duty}</div>
              <div className={`teacher-status ${isActive ? 'live' : ''}`}>
                {isActive ? '🟢 活跃' : '⚪ 待命'}
              </div>
              {expanded && tpl.description && (
                <p className="teacher-description">{tpl.description}</p>
              )}
            </div>
          );
        })}
      </div>

      <div className="panel-section collaboration-feed-section">
        <h3>── 最近协作记录 ──</h3>
        {sidecarObservations.length === 0 ? (
          <p className="sources-empty-hint">开始研学对话后，教学团队的协作记录将出现在这里。</p>
        ) : (
          <div className="collaboration-feed">
            {sidecarObservations.slice(0, 8).map((obs, i) => {
              const o = obs as Record<string, unknown>;
              return (
                <div key={i} className="collab-row">
                  <span className="collab-role">{String(o.role ?? '导师')}</span>
                  <span className="collab-arrow">→</span>
                  <span className="collab-text">{String(o.text ?? o.detail ?? '')}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
