import React, { useEffect, useRef, useState } from 'react';
import { LearnOSSourcesPanel } from './LearnOSSourcesPanel';
import { LearnOSStudioPanel } from './LearnOSStudioPanel';
import { LearnOSSidecarPanel } from './LearnOSSidecarPanel';
import { LearnOSTeacherTeam } from './LearnOSTeacherTeam';
import { LearnOSReaderPanel } from './LearnOSReaderPanel';
import { ChatPage } from './ChatPage';
import { useStore } from '../../stores';
import { useEducationData } from '../../hooks/use-education-api';
import { openProviderModelSettings } from '../../utils/model-settings-navigation';
import { loadModels } from '../../utils/ui-helpers';

type WorkspaceView = 'dialog' | 'studio' | 'team';
type MobilePane = 'sources' | 'dialog' | 'evidence';

const WORKSPACE_VIEWS: Array<{ id: WorkspaceView; label: string }> = [
  { id: 'dialog', label: '研学对话' },
  { id: 'studio', label: '工坊' },
  { id: 'team', label: '教学团队' },
];

const MOBILE_PANES: Array<{ id: MobilePane; label: string }> = [
  { id: 'sources', label: '材料' },
  { id: 'dialog', label: '对话' },
  { id: 'evidence', label: '依据' },
];

function WorkspaceViewNav({
  view,
  onChange,
}: {
  view: WorkspaceView;
  onChange: (view: WorkspaceView) => void;
}) {
  return (
    <nav className="learnos-view-nav" aria-label="LearnOS 学习视图">
      {WORKSPACE_VIEWS.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-current={view === item.id ? 'page' : undefined}
          onClick={() => onChange(item.id)}
        >
          {item.label}
        </button>
      ))}
    </nav>
  );
}

function TrustGate({
  step,
  title,
  children,
  action,
}: {
  step: 1 | 2;
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <section className="learnos-trust-gate" aria-labelledby={`learnos-trust-gate-${step}`}>
      <span className="learnos-trust-gate-step" aria-hidden="true">{step}</span>
      <div className="learnos-trust-gate-copy">
        <h2 id={`learnos-trust-gate-${step}`}>{title}</h2>
        <p>{children}</p>
        {action && <div className="learnos-trust-gate-action">{action}</div>}
      </div>
    </section>
  );
}

export function LearnOSWorkspace() {
  const [view, setView] = useState<WorkspaceView>('dialog');
  const [mobilePane, setMobilePane] = useState<MobilePane>('dialog');
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const evidenceHandleRef = useRef<HTMLButtonElement>(null);
  const mobilePaneRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEducationData();

  const eduSources = useStore((s) => s.eduSources);
  const selectedSourceIds = useStore((s) => s.selectedSourceIds);
  const activeSourceId = useStore((s) => s.activeSourceId);
  const setActiveSource = useStore((s) => s.setActiveSource);
  const models = useStore((s) => s.models);
  const modelCatalogState = useStore((s) => s.modelCatalogState);
  const sessionModel = useStore((s) => (
    s.currentSessionPath ? s.sessionModelsByPath[s.currentSessionPath] : undefined
  ));

  const readySelectedCount = eduSources.filter(
    (source) => source.status === 'ready' && selectedSourceIds.includes(source.sourceId),
  ).length;
  const hasSources = readySelectedCount > 0;
  const matchedSessionModel = sessionModel
    ? models.some((model) => model.id === sessionModel.id && model.provider === sessionModel.provider)
    : false;
  const hasStaleSessionModel = modelCatalogState === 'ready'
    && Boolean(sessionModel)
    && !matchedSessionModel;
  const hasConfiguredModel = modelCatalogState === 'ready' && (
    sessionModel ? matchedSessionModel : models.some((model) => model.isCurrent)
  );
  const evidenceExpanded = evidenceOpen || Boolean(activeSourceId);

  useEffect(() => {
    if (!activeSourceId) return;
    setEvidenceOpen(true);
    setMobilePane('evidence');
  }, [activeSourceId]);

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== 'Escape' || view !== 'dialog') return;
      const narrow = (workspaceRef.current?.clientWidth ?? window.innerWidth) < 1024;
      if (narrow && mobilePane === 'evidence') {
        setMobilePane('dialog');
        setActiveSource(null);
        return;
      }
      if (!narrow && evidenceExpanded) {
        setEvidenceOpen(false);
        setActiveSource(null);
        window.requestAnimationFrame?.(() => evidenceHandleRef.current?.focus());
      }
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [evidenceExpanded, mobilePane, setActiveSource, view]);

  const selectMobilePane = (index: number) => {
    const nextIndex = (index + MOBILE_PANES.length) % MOBILE_PANES.length;
    setMobilePane(MOBILE_PANES[nextIndex].id);
    window.requestAnimationFrame?.(() => mobilePaneRefs.current[nextIndex]?.focus());
  };

  const handleMobilePaneKeyDown = (event: React.KeyboardEvent, index: number) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      selectMobilePane(index + 1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      selectMobilePane(index - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      selectMobilePane(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      selectMobilePane(MOBILE_PANES.length - 1);
    }
  };

  return (
    <div ref={workspaceRef} className="learnos-workspace">
      <WorkspaceViewNav view={view} onChange={setView} />

      {view !== 'dialog' && (
        <section
          className="learnos-secondary-content"
          aria-label={view === 'studio' ? '研学工坊' : '教学团队'}
        >
          {view === 'studio' ? <LearnOSStudioPanel /> : <LearnOSTeacherTeam />}
        </section>
      )}

      <div
        className="learnos-mobile-pane-nav"
        role="tablist"
        aria-label="学习区域"
        hidden={view !== 'dialog'}
      >
        {MOBILE_PANES.map((pane, index) => (
          <button
            key={pane.id}
            ref={(node) => { mobilePaneRefs.current[index] = node; }}
            id={`learnos-mobile-tab-${pane.id}`}
            type="button"
            role="tab"
            aria-selected={mobilePane === pane.id}
            aria-controls={`learnos-${pane.id}-pane`}
            tabIndex={mobilePane === pane.id ? 0 : -1}
            onClick={() => setMobilePane(pane.id)}
            onKeyDown={(event) => handleMobilePaneKeyDown(event, index)}
          >
            {pane.label}
          </button>
        ))}
      </div>

      <div className="learnos-workspace-grid" hidden={view !== 'dialog'}>
        <aside
          id="learnos-sources-pane"
          className={`learnos-column learnos-left ${mobilePane === 'sources' ? 'mobile-active' : ''}`}
          aria-label="学习材料"
        >
          <div className="column-inner">
            <LearnOSSourcesPanel />
          </div>
        </aside>

        <main
          id="learnos-dialog-pane"
          className={`learnos-column learnos-middle ${mobilePane === 'dialog' ? 'mobile-active' : ''}`}
          aria-label="研学对话"
        >
          <div className="column-inner learnos-dialog-column-inner">
            {!hasSources ? (
              <div className="learnos-empty-lock-gate">
                <TrustGate step={1} title="先添加一份学习材料">
                  在左侧导入或粘贴课程内容。材料解析完成并勾选后，回答才会以它为依据。
                </TrustGate>
              </div>
            ) : (
              <div className="learnos-chat-stage">
                <ChatPage
                  inputSurface="desktop"
                  regionPrefix="learnos-"
                  requireConfiguredModel
                />
                {!hasConfiguredModel && (
                  <div className="learnos-model-gate-overlay">
                    {modelCatalogState === 'ready' && hasStaleSessionModel ? (
                      <TrustGate
                        step={2}
                        title="当前会话的回答模型已不可用"
                        action={(
                          <button type="button" onClick={() => openProviderModelSettings()}>
                            重新选择回答模型
                          </button>
                        )}
                      >
                        这段会话绑定的模型已从当前模型列表中移除，暂时无法发送提问。你输入的内容会保留。
                      </TrustGate>
                    ) : modelCatalogState === 'ready' ? (
                      <TrustGate
                        step={2}
                        title="材料已就绪，还差一个回答模型"
                        action={(
                          <button type="button" onClick={() => openProviderModelSettings()}>
                            配置回答模型
                          </button>
                        )}
                      >
                        当前环境尚未配置回答模型，暂时无法发送提问。你输入的内容会保留。
                      </TrustGate>
                    ) : modelCatalogState === 'error' ? (
                      <TrustGate
                        step={2}
                        title="暂时无法确认回答模型"
                        action={(
                          <button type="button" onClick={() => { void loadModels(); }}>
                            重新读取模型列表
                          </button>
                        )}
                      >
                        模型列表读取失败，暂时无法发送提问。你输入的内容会保留。
                      </TrustGate>
                    ) : modelCatalogState === 'loading' ? (
                      <TrustGate step={2} title="正在确认回答模型">
                        正在读取当前环境的模型配置，请稍候。你输入的内容会保留。
                      </TrustGate>
                    ) : (
                      <TrustGate
                        step={2}
                        title="尚未读取回答模型"
                        action={(
                          <button type="button" onClick={() => { void loadModels(); }}>
                            读取模型列表
                          </button>
                        )}
                      >
                        还没有取得当前环境的模型状态，暂时无法发送提问。你输入的内容会保留。
                      </TrustGate>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </main>

        <button
          ref={evidenceHandleRef}
          type="button"
          className="learnos-evidence-handle"
          aria-label="展开回答依据"
          aria-controls="learnos-evidence-pane"
          aria-expanded={evidenceExpanded}
          onClick={() => setEvidenceOpen(true)}
        >
          回答依据
        </button>

        <aside
          id="learnos-evidence-pane"
          className={`learnos-column learnos-right ${evidenceExpanded ? 'is-open' : ''} ${mobilePane === 'evidence' ? 'mobile-active' : ''}`}
          aria-label="回答依据"
        >
          <button
            type="button"
            className="learnos-evidence-close"
            aria-label="收起回答依据"
            onClick={() => {
              setEvidenceOpen(false);
              setActiveSource(null);
              evidenceHandleRef.current?.focus();
            }}
          >
            收起回答依据
          </button>
          <div className="column-inner">
            {activeSourceId ? <LearnOSReaderPanel /> : <LearnOSSidecarPanel />}
          </div>
        </aside>
      </div>
    </div>
  );
}
