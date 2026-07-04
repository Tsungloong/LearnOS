import React, { useState } from 'react';
import { LearnOSSourcesPanel } from './LearnOSSourcesPanel';
import { LearnOSStudioPanel } from './LearnOSStudioPanel';
import { LearnOSSidecarPanel } from './LearnOSSidecarPanel';
import { LearnOSTeacherTeam } from './LearnOSTeacherTeam';
import { LearnOSReaderPanel } from './LearnOSReaderPanel';
import { ChatPage } from './ChatPage';
import { useStore } from '../../stores';
import { useEducationData } from '../../hooks/use-education-api';

type WorkspaceView = 'studio' | 'team';

export function LearnOSWorkspace() {
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [sidecarOpen, setSidecarOpen] = useState(true);
  const [view, setView] = useState<WorkspaceView>('studio');

  // 挂载时拉取画像/路径/旁注/来源库（真实 education-core API）
  useEducationData();

  const eduSources = useStore((s) => s.eduSources);
  const selectedSourceIds = useStore((s) => s.selectedSourceIds);
  const activeSourceId = useStore((s) => s.activeSourceId);

  // 锁定门：至少一份 ready 的来源被选中才解锁研学对话
  const readySelectedCount = eduSources.filter(
    (s) => s.status === 'ready' && selectedSourceIds.includes(s.sourceId),
  ).length;
  const hasSources = readySelectedCount > 0;

  if (view === 'team') {
    return (
      <div className="learnos-workspace team-view">
        <nav className="learnos-view-nav">
          <button onClick={() => setView('studio')}>⬅ 返回研学工作台</button>
        </nav>
        <LearnOSTeacherTeam />
      </div>
    );
  }

  return (
    <div className="learnos-workspace">
      <nav className="learnos-view-nav floating">
        <button onClick={() => setView('team')} title="查看七位教学智能体">👥 教学团队</button>
      </nav>
      {/* ── 左栏：Sources & Profile ── */}
      <div className={`learnos-column learnos-left ${leftCollapsed ? 'collapsed' : ''}`}>
        <div className="column-inner">
          <LearnOSSourcesPanel />
        </div>
        <button
          className="collapse-handle-btn left-handle"
          onClick={() => setLeftCollapsed(!leftCollapsed)}
          title={leftCollapsed ? '展开左栏' : '收起左栏'}
        >
          {leftCollapsed ? '→' : '←'}
        </button>
      </div>

      {/* ── 中栏：Studio & Socratic Debate ── */}
      <div className="learnos-column learnos-middle">
        <div className="column-inner">
          {activeSourceId ? <LearnOSReaderPanel /> : <LearnOSStudioPanel />}
        </div>
      </div>

      {/* ── 右栏：Chat & Sidecar ── */}
      <div className={`learnos-column learnos-right ${rightCollapsed ? 'collapsed' : ''}`}>
        <div className="column-inner">
          <div className="chat-container-shell">
            {!hasSources ? (
              <div className="learnos-empty-lock-gate">
                <div className="lock-gate-box">
                  <div className="lock-icon">🔒</div>
                  <h3>研学助手已锁定</h3>
                  <p>请在左侧文献库中添加或勾选学习资料，以激活苏格拉底研学对话助手。</p>
                </div>
              </div>
            ) : (
              <div className="chat-and-sidecar-wrapper">
                <div className="main-chat-view-container">
                  <ChatPage inputSurface="desktop" regionPrefix="learnos-" />
                </div>
                {sidecarOpen && (
                  <div className="sidecar-dock">
                    <LearnOSSidecarPanel />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
        <button
          className="collapse-handle-btn right-handle"
          onClick={() => setRightCollapsed(!rightCollapsed)}
          title={rightCollapsed ? '展开右栏' : '收起右栏'}
        >
          {rightCollapsed ? '←' : '→'}
        </button>
        <button
          className={`sidecar-toggle-floating-btn ${sidecarOpen ? 'active' : ''}`}
          onClick={() => setSidecarOpen(!sidecarOpen)}
          title={sidecarOpen ? '隐藏策略审计' : '显示策略审计'}
        >
          ⚙️ Audit
        </button>
      </div>
    </div>
  );
}
