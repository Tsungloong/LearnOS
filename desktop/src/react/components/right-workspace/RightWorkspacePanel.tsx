import { useCallback, useState, type CSSProperties } from 'react';
import { useStore } from '../../stores';
import type { RightWorkspaceTab } from '../../types';
import { DeskSection } from '../DeskSection';
import { DeskCwdSkillsButton, DeskCwdSkillsPanel } from '../desk/DeskCwdSkills';
import { JianEditor } from '../desk/DeskEditor';
import { PluginWidgetView } from '../plugin/PluginWidgetView';
import { SessionRegistryFilesPanel } from './SessionRegistryFilesPanel';
import { SessionTodoCard } from './SessionTodoCard';
import { WorkflowCard } from './WorkflowCard';
import { AgentActivityCard } from './AgentActivityCard';
import { SessionStatusCard } from './SessionStatusCard';
import styles from './RightWorkspacePanel.module.css';
import { workspaceDisplayName } from '../../../../../shared/workspace-history.ts';

interface RightWorkspaceTabDef {
  id: RightWorkspaceTab;
  labelKey: string;
}

const BASE_TABS: RightWorkspaceTabDef[] = [
  { id: 'session-files', labelKey: 'rightWorkspace.tabs.sessionFiles' },
  { id: 'workspace', labelKey: 'rightWorkspace.tabs.workspace' },
  { id: 'education', labelKey: 'rightWorkspace.tabs.education' },
];

function Chevron({ open }: { open: boolean }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {open ? <polyline points="6 9 12 15 18 9" /> : <polyline points="18 15 12 9 6 15" />}
    </svg>
  );
}

function JianDrawer() {
  const open = useStore(s => s.jianDrawerOpen);
  const t = window.t ?? ((p: string) => p);
  const label = t('desk.jianLabel');

  return (
    <section className={styles.jianDrawer} data-open={open ? 'true' : 'false'} role="region" aria-label={label}>
      <div className={styles.jianHeader}>
        <span className={styles.jianTitle}>{label}</span>
      </div>
      <div className={styles.jianBody}>
        <JianEditor showHeader={false} />
      </div>
    </section>
  );
}

function JianFloatingToggle() {
  const open = useStore(s => s.jianDrawerOpen);
  const setOpen = useStore(s => s.setJianDrawerOpen);
  const t = window.t ?? ((p: string) => p);
  const actionLabel = open ? t('rightWorkspace.jian.collapse') : t('rightWorkspace.jian.expand');
  const toggle = useCallback(() => setOpen(!open), [open, setOpen]);

  return (
    <button
      className={styles.jianToggle}
      type="button"
      aria-label={actionLabel}
      aria-expanded={open}
      onClick={toggle}
    >
      <Chevron open={open} />
    </button>
  );
}

function EducationSidecarPanel() {
  const [feedback, setFeedback] = useState<string | null>(null);
  const insights = [
    { label: '状态', text: '等待第一条学习问题' },
    { label: '下一步', text: '先理解卡点，再决定是否生成资料' },
    { label: '资源', text: '反复卡住时才给出可选推送' },
  ];

  return (
    <section className={styles.educationPanel} aria-label="LearnOS 学习上下文">
      <div className={styles.educationHeader}>
        <div className={styles.educationTitle}>学习上下文</div>
        <div className={styles.educationSignal} aria-hidden="true" />
      </div>
      <p className={styles.educationIntro}>
        这里只保留对当前学习有帮助的旁路判断。
      </p>
      <div className={styles.educationQuestionList}>
        {insights.map(item => (
          <div className={styles.educationQuestion} key={item.label}>
            <span className={styles.educationQuestionDot} aria-hidden="true" />
            <span><strong>{item.label}</strong>{item.text}</span>
          </div>
        ))}
      </div>
      <div className={styles.educationActions}>
        <button
          className={`${styles.educationButton} ${styles.educationButtonPrimary}`}
          type="button"
          onClick={() => setFeedback('已标记：优先保持对话主线。')}
        >
          保持主线
        </button>
        <button
          className={styles.educationButton}
          type="button"
          onClick={() => setFeedback('已准备在需要时打开资源建议。')}
        >
          需要资料
        </button>
      </div>
      {feedback ? (
        <div className={styles.educationFeedback} role="status">
          {feedback}
        </div>
      ) : null}
    </section>
  );
}

function TabContent({ activeTab }: { activeTab: RightWorkspaceTab }) {
  if (activeTab === 'session-files') return <SessionRegistryFilesPanel />;
  if (activeTab === 'education') return <EducationSidecarPanel />;
  return <DeskSection framed={false} showHeader={false} rightWorkspaceLayout />;
}

function WorkspaceHeader({ activeTab }: { activeTab: RightWorkspaceTab }) {
  const deskBasePath = useStore(s => s.deskBasePath);
  const deskWorkspaceMountId = useStore(s => s.deskWorkspaceMountId);
  const deskWorkspaceLabel = useStore(s => s.deskWorkspaceLabel);
  const selectedFolder = useStore(s => s.selectedFolder);
  const homeFolder = useStore(s => s.homeFolder);
  const t = window.t ?? ((p: string) => p);
  const educationActive = activeTab === 'education';
  const title = educationActive
    ? 'LearnOS 学习工作区'
    : deskWorkspaceMountId
    ? (deskWorkspaceLabel || deskWorkspaceMountId)
    : workspaceDisplayName(deskBasePath || selectedFolder || homeFolder, t('desk.title'));
  const titlePath = educationActive
    ? '画像、路径、资源建议与评估闭环'
    : deskWorkspaceMountId
      ? title
      : (deskBasePath || selectedFolder || homeFolder || undefined);

  return (
    <>
      <div className={styles.workspaceHeader}>
        <div className={styles.workspaceTitle} title={titlePath}>
          {title}
        </div>
        <DeskCwdSkillsButton />
      </div>
      <DeskCwdSkillsPanel />
    </>
  );
}

export function RightWorkspacePanel({ compact = false }: { compact?: boolean }) {
  const rightWorkspaceTab = useStore(s => s.rightWorkspaceTab);
  const setRightWorkspaceTab = useStore(s => s.setRightWorkspaceTab);
  const jianView = useStore(s => s.jianView);
  const jianDrawerOpen = useStore(s => s.jianDrawerOpen);
  const t = window.t ?? ((p: string) => p);

  if (jianView.startsWith('widget:')) {
    return (
      <div className={styles.shell}>
        <PluginWidgetView pluginId={jianView.slice(7)} />
      </div>
    );
  }

  const activeTab = BASE_TABS.some(tab => tab.id === rightWorkspaceTab)
    ? rightWorkspaceTab
    : 'workspace';
  const activeTabIndex = Math.max(0, BASE_TABS.findIndex(tab => tab.id === activeTab));
  const tabsStyle = {
    '--right-workspace-tab-count': `${BASE_TABS.length}`,
    '--right-workspace-active-tab-index': `${activeTabIndex}`,
    '--right-workspace-tab-slider-offset': `calc(var(--right-workspace-active-tab-index) * (100% + 2px))`,
  } as CSSProperties;

  return (
    <div className={styles.shell}>
      {!compact && <SessionTodoCard />}
      <div
        className={`jian-card ${styles.workspaceCard}`}
        data-right-workspace-card=""
        data-jian-open={jianDrawerOpen ? 'true' : 'false'}
      >
        <WorkspaceHeader activeTab={activeTab} />
        <div className={styles.tabs} role="tablist" aria-label={t('rightWorkspace.tabs.label')} style={tabsStyle}>
          <div className={styles.tabSlider} data-right-workspace-tab-slider aria-hidden="true" />
          {BASE_TABS.map(tab => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                className={`${styles.tab}${selected ? ` ${styles.tabActive}` : ''}`}
                role="tab"
                aria-selected={selected}
                onClick={() => setRightWorkspaceTab(tab.id)}
              >
                {t(tab.labelKey)}
              </button>
            );
          })}
        </div>
        <div className={styles.content} role="tabpanel">
          <TabContent activeTab={activeTab} />
        </div>
        <JianDrawer />
        <JianFloatingToggle />
      </div>
      {!compact && (
        <>
          <WorkflowCard />
          <AgentActivityCard />
          <SessionStatusCard />
        </>
      )}
    </div>
  );
}
