/**
 * WelcomeScreen — 欢迎页 React 组件
 *
 * Phase 6C: 替代 app-agents-shim.ts 中的 renderWelcomeAgentSelector / updateWelcomeForAgent
 * 以及 bridge.ts desk shim 中的 folder picker / memory toggle。
 * 通过 portal 渲染到 #welcome，从 Zustand 状态驱动。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../stores';
import { hanaFetch } from '../hooks/use-hana-fetch';
import { useI18n } from '../hooks/use-i18n';
import { loadModels } from '../utils/ui-helpers';
import {
  activateWorkspaceDesk,
  addWorkspaceFolder,
  applyFolder,
  applyStudioWorkspace,
  createLocalStudioWorkspaceFromFolder,
  loadStudioWorkspaces,
  removeRecentWorkspace,
  removeWorkspaceFolder,
} from '../stores/desk-actions';
import { openSettingsModal } from '../stores/settings-modal-actions';
import type { Agent, StudioWorkspace } from '../types';
import { AgentAvatar, refreshAgentAvatarVersion, resolveAgentDisplayInfo } from '../utils/agent-display';
import styles from './Welcome.module.css';
import { buildWorkspacePickerItems, normalizeWorkspacePath } from '../../../../shared/workspace-history.ts';

/* eslint-disable @typescript-eslint/no-explicit-any -- store setState 回调 (s: any) */

export function refreshAvatarTs() { refreshAgentAvatarVersion(); }

// ── 主组件 ──

export function WelcomeScreen() {
  return <WelcomeInner />;
}

type LearnOSMode = 'explain' | 'path' | 'practice';

const LEARNOS_MODES: Array<{
  id: LearnOSMode;
  label: string;
  example: string;
}> = [
  {
    id: 'explain',
    label: '解释概念',
    example: '例如：我在 TypeScript 类型收窄上卡住了，想先听一个不绕的解释。',
  },
  {
    id: 'path',
    label: '制定路径',
    example: '例如：我想两周内补完这章，请给我每天的学习顺序。',
  },
  {
    id: 'practice',
    label: '生成练习',
    example: '例如：给我三道能暴露薄弱点的练习，做完后帮我复盘。',
  },
];

// ── 内部组件 ──

function WelcomeInner() {
  const { t } = useI18n();
  const welcomeVisible = useStore(s => s.welcomeVisible);
  const agents = useStore(s => s.agents);
  const currentAgentId = useStore(s => s.currentAgentId);
  const selectedAgentId = useStore(s => s.selectedAgentId);
  const memoryEnabled = useStore(s => s.memoryEnabled);
  const activeMemoryMasterEnabled = useStore(s => s.memoryMasterEnabled);
  const selectedFolder = useStore(s => s.selectedFolder);
  const selectedWorkspaceMountId = useStore(s => s.selectedWorkspaceMountId);
  const selectedWorkspaceLabel = useStore(s => s.selectedWorkspaceLabel);
  const studioWorkspaces = useStore(s => s.studioWorkspaces);
  const homeFolder = useStore(s => s.homeFolder);
  const workspaceFolders = useStore(s => s.workspaceFolders);
  const cwdHistory = useStore(s => s.cwdHistory);

  // Determine the displayed agent
  const displayAgent = useMemo(() => {
    const sel = selectedAgentId || currentAgentId;
    return agents.find(a => a.id === sel) || null;
  }, [agents, selectedAgentId, currentAgentId]);

  const memoryMasterEnabled = displayAgent?.memoryMasterEnabled ?? activeMemoryMasterEnabled;
  const [activeMode, setActiveMode] = useState<LearnOSMode>('explain');
  const activeModeConfig = LEARNOS_MODES.find(mode => mode.id === activeMode) ?? LEARNOS_MODES[0];

  if (!welcomeVisible) return null;

  return (
    <div className={styles.welcome}>
      <section className={styles.learnosStart} aria-label="LearnOS 学习入口">
        <div className={styles.learnosBrandRow}>
          <span className={styles.learnosMark} aria-hidden="true">L</span>
          <span>LearnOS</span>
        </div>
        <h1 className={styles.learnosTitle}>把卡住的地方说出来。</h1>
        <p className={styles.learnosSubtitle}>
          我会在对话旁安静整理画像、路径和资源建议；主线只保留你正在学的问题。
        </p>
        <div className={styles.learnosModeBar} aria-label="学习模式">
          {LEARNOS_MODES.map(mode => (
            <button
              key={mode.id}
              type="button"
              className={`${styles.learnosModePill}${activeMode === mode.id ? ` ${styles.learnosModePillActive}` : ''}`}
              aria-pressed={activeMode === mode.id}
              onClick={() => setActiveMode(mode.id)}
            >
              {mode.label}
            </button>
          ))}
        </div>
        <div className={styles.learnosExample}>
          {activeModeConfig.example}
        </div>
      </section>

      <div className={styles.learnosWorkspaceControls} aria-label="学习工作区设置">
        <FolderPicker
          agents={agents}
          currentAgentId={currentAgentId}
          selectedFolder={selectedFolder}
          selectedWorkspaceMountId={selectedWorkspaceMountId}
          selectedWorkspaceLabel={selectedWorkspaceLabel}
          studioWorkspaces={studioWorkspaces}
          homeFolder={homeFolder}
          workspaceFolders={workspaceFolders}
          cwdHistory={cwdHistory}
        />
        <MemoryToggle enabled={memoryEnabled} masterEnabled={memoryMasterEnabled} t={t} />
      </div>

      {agents.length >= 2 && (
        <AgentChips
          agents={agents}
          selectedId={selectedAgentId || currentAgentId}
        />
      )}
    </div>
  );
}

// ── Agent Chips ──

function AgentChips({ agents, selectedId }: {
  agents: Agent[];
  selectedId: string | null;
}) {
  const handleClick = useCallback((agentId: string) => {
    const agent = agents.find(a => a.id === agentId) as Agent | undefined;
    useStore.setState({ selectedAgentId: agentId });
    const homeFolder = normalizeWorkspacePath(agent?.homeFolder);
    if (homeFolder) {
      useStore.setState({
        selectedFolder: homeFolder,
        selectedWorkspaceMountId: null,
        selectedWorkspaceLabel: null,
        workspaceFolders: [],
      });
      void activateWorkspaceDesk(homeFolder, { mountId: null });
    }
    // 切换到该 agent 的 chat model
    if (agent?.chatModel?.id && agent.chatModel.provider) {
      hanaFetch('/api/models/set', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ modelId: agent.chatModel.id, provider: agent.chatModel.provider }),
      }).then(() => loadModels()).catch(() => {});
    }
  }, [agents]);

  return (
    <div className={styles.welcomeAgentSelector}>
      {agents.map(agent => (
        <AgentChip
          key={agent.id}
          agent={agent}
          isSelected={agent.id === selectedId}
          onClick={handleClick}
        />
      ))}
    </div>
  );
}

function AgentChip({ agent, isSelected, onClick }: {
  agent: Agent;
  isSelected: boolean;
  onClick: (id: string) => void;
}) {
  const handleClick = useCallback(() => {
    onClick(agent.id);
  }, [agent.id, onClick]);
  const info = resolveAgentDisplayInfo({
    id: agent.id,
    agents: [agent],
    fallbackAgentName: agent.name,
    fallbackAgentYuan: agent.yuan,
  });

  return (
    <button
      className={`${styles.welcomeAgentChip}${isSelected ? ` ${styles.welcomeAgentChipSelected}` : ''}`}
      onClick={handleClick}
    >
      <AgentAvatar
        info={info}
        className={styles.welcomeAgentChipAvatar}
      />
      <span>{agent.name}</span>
    </button>
  );
}

// ── Folder Picker ──

function FolderPicker({
  agents,
  currentAgentId,
  selectedFolder,
  selectedWorkspaceMountId,
  selectedWorkspaceLabel,
  studioWorkspaces,
  homeFolder,
  workspaceFolders,
  cwdHistory,
}: {
  agents: Agent[];
  currentAgentId: string | null;
  selectedFolder: string | null;
  selectedWorkspaceMountId: string | null;
  selectedWorkspaceLabel: string | null;
  studioWorkspaces: StudioWorkspace[];
  homeFolder: string | null;
  workspaceFolders: string[];
  cwdHistory: string[];
}) {
  const { t } = useI18n();
  const [showHistory, setShowHistory] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const agentHomeFolders = useMemo(() => collectAgentHomeFolders(agents), [agents]);

  useEffect(() => {
    void loadStudioWorkspaces();
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    if (!showHistory) return;
    const close = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setShowHistory(false);
      }
    };
    const timer = setTimeout(() => document.addEventListener('click', close, true), 0);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('click', close, true);
    };
  }, [showHistory]);

  const handleBrowse = useCallback(async () => {
    setShowHistory(false);
    const folder = await window.platform?.selectFolder?.();
    if (!folder) return;
    const workspace = await createLocalStudioWorkspaceFromFolder(folder);
    if (workspace) await applyStudioWorkspace(workspace);
  }, []);

  const handleAddWorkspaceFolder = useCallback(async () => {
    const folder = await window.platform?.selectFolder?.();
    if (!folder) return;
    addWorkspaceFolder(folder);
  }, []);

  const handleButtonClick = useCallback(() => {
    if (selectedWorkspaceMountId || selectedFolder || studioWorkspaces.length > 0 || cwdHistory.length > 0 || workspaceFolders.length > 0 || agentHomeFolders.length > 0) {
      setShowHistory(prev => !prev);
    } else {
      handleBrowse();
    }
  }, [agentHomeFolders.length, cwdHistory.length, handleBrowse, selectedFolder, selectedWorkspaceMountId, studioWorkspaces.length, workspaceFolders.length]);

  const handleSelectWorkspace = useCallback((workspace: StudioWorkspace) => {
    setShowHistory(false);
    void applyStudioWorkspace(workspace);
  }, []);

  const handleSelectHistory = useCallback((folder: string) => {
    setShowHistory(false);
    const agent = findAgentByHomeFolder(agents, folder);
    if (agent) {
      const homeFolder = normalizeWorkspacePath(agent.homeFolder) || folder;
      useStore.setState({
        selectedAgentId: agent.id === currentAgentId ? null : agent.id,
        selectedFolder: homeFolder,
        selectedWorkspaceMountId: null,
        selectedWorkspaceLabel: null,
        workspaceFolders: [],
      });
      void activateWorkspaceDesk(homeFolder, { mountId: null });
      if (agent.chatModel?.id && agent.chatModel.provider) {
        hanaFetch('/api/models/set', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ modelId: agent.chatModel.id, provider: agent.chatModel.provider }),
        }).then(() => loadModels()).catch(() => {});
      }
      return;
    }
    applyFolder(folder);
  }, [agents, currentAgentId]);

  const selectedWorkspace = selectedWorkspaceMountId
    ? studioWorkspaces.find(workspace => workspace.mountId === selectedWorkspaceMountId) || null
    : null;
  const folderName = selectedWorkspaceMountId
    ? (selectedWorkspaceLabel || selectedWorkspace?.label || selectedWorkspaceMountId)
    : (selectedFolder ? selectedFolder.split('/').pop() || selectedFolder : null);
  const label = folderName
    ? `${t('input.workspace')}${folderName}`
    : t('input.selectWorkspace');

  return (
    <div
      className={`${styles.folderSelectWrap}${showHistory ? ` ${styles.folderSelectWrapShowHistory}` : ''}`}
      ref={wrapRef}
    >
      <button
        className={`${styles.folderSelectBtn}${(selectedFolder || selectedWorkspaceMountId) ? ` ${styles.folderSelectBtnHasFolder}` : ''}`}
        onClick={handleButtonClick}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
        </svg>
        <span>{label}</span>
        <svg className={styles.folderSwapIcon} width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="17 1 21 5 17 9"></polyline>
          <path d="M3 11V9a4 4 0 0 1 4-4h14"></path>
          <polyline points="7 23 3 19 7 15"></polyline>
          <path d="M21 13v2a4 4 0 0 1-4 4H3"></path>
        </svg>
      </button>
      {showHistory && (
        <FolderHistory
          cwdHistory={cwdHistory}
          agentHomeFolders={agentHomeFolders}
          selectedFolder={selectedFolder}
          selectedWorkspaceMountId={selectedWorkspaceMountId}
          studioWorkspaces={studioWorkspaces}
          homeFolder={homeFolder}
          workspaceFolders={workspaceFolders}
          onSelectWorkspace={handleSelectWorkspace}
          onSelect={handleSelectHistory}
          onBrowse={handleBrowse}
          onAddWorkspaceFolder={handleAddWorkspaceFolder}
          onRemoveRecentWorkspace={removeRecentWorkspace}
          onRemoveWorkspaceFolder={removeWorkspaceFolder}
        />
      )}
    </div>
  );
}

function FolderHistory({ cwdHistory, agentHomeFolders, selectedFolder, selectedWorkspaceMountId, studioWorkspaces, homeFolder, workspaceFolders, onSelectWorkspace, onSelect, onBrowse, onAddWorkspaceFolder, onRemoveRecentWorkspace, onRemoveWorkspaceFolder }: {
  cwdHistory: string[];
  agentHomeFolders: string[];
  selectedFolder: string | null;
  selectedWorkspaceMountId: string | null;
  studioWorkspaces: StudioWorkspace[];
  homeFolder: string | null;
  workspaceFolders: string[];
  onSelectWorkspace: (workspace: StudioWorkspace) => void;
  onSelect: (folder: string) => void;
  onBrowse: () => void;
  onAddWorkspaceFolder: () => void;
  onRemoveRecentWorkspace: (folder: string) => void;
  onRemoveWorkspaceFolder: (folder: string) => void;
}) {
  const primaryItems: string[] = buildWorkspacePickerItems({
    selectedFolder,
    homeFolder,
    cwdHistory: [...agentHomeFolders, ...cwdHistory],
  });
  const removableHistory = new Set(cwdHistory.map(normalizeWorkspacePath).filter(Boolean));
  const t = window.t ?? ((p: string) => p);
  return (
    <div className={styles.folderHistory}>
      <div className={styles.folderHistorySectionLabel}>
        {t('input.currentWorkspace')}
      </div>
      {studioWorkspaces.map(workspace => {
        const isActive = workspace.mountId === selectedWorkspaceMountId;
        return (
          <div
            key={`studio:${workspace.mountId}`}
            className={`${styles.folderHistoryItem}${isActive ? ` ${styles.folderHistoryItemActive}` : ''}`}
            title={workspace.label}
            onClick={(e) => { e.stopPropagation(); onSelectWorkspace(workspace); }}
          >
            <span className={styles.folderHistoryItemIcon}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
              </svg>
            </span>
            <span className={styles.folderHistoryItemName}>{workspace.label}</span>
          </div>
        );
      })}
      {primaryItems.map(p => {
        const name = p.split('/').pop() || p;
        const isActive = p === selectedFolder;
        return (
          <div
            key={p}
            className={`${styles.folderHistoryItem}${isActive ? ` ${styles.folderHistoryItemActive}` : ''}`}
            title={p}
            onClick={(e) => { e.stopPropagation(); onSelect(p); }}
          >
            <span className={styles.folderHistoryItemIcon}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
              </svg>
            </span>
            <span className={styles.folderHistoryItemName}>{name}</span>
            {removableHistory.has(normalizeWorkspacePath(p)) && (
              <button
                type="button"
                className={styles.folderHistoryRemove}
                onClick={(e) => {
                  e.stopPropagation();
                  onRemoveRecentWorkspace(p);
                }}
                title={t('input.removeRecentWorkspace')}
                aria-label={t('input.removeRecentWorkspace')}
              >
                x
              </button>
            )}
          </div>
        );
      })}
      <div className={styles.folderHistoryDivider} />
      <div className={styles.folderHistoryBrowse} onClick={(e) => { e.stopPropagation(); onBrowse(); }}>
        <span className={styles.folderHistoryItemIcon}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
            <line x1="12" y1="11" x2="12" y2="17"></line>
            <line x1="9" y1="14" x2="15" y2="14"></line>
          </svg>
        </span>
        <span>{t('input.selectOtherFolder')}</span>
      </div>
      <div className={styles.folderHistoryDivider} />
      <div className={styles.folderHistorySectionLabel}>
        {t('input.extraFolders')}
      </div>
      {workspaceFolders.map(p => {
        const name = p.split('/').pop() || p;
        return (
          <div
            key={p}
            className={styles.folderHistoryItem}
            title={p}
            onClick={(e) => { e.stopPropagation(); }}
          >
            <span className={styles.folderHistoryItemIcon}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
              </svg>
            </span>
            <span className={styles.folderHistoryItemName}>{name}</span>
            <button
              type="button"
              className={styles.folderHistoryRemove}
              onClick={(e) => {
                e.stopPropagation();
                onRemoveWorkspaceFolder(p);
              }}
              title={(window.t ?? ((key: string) => key))('common.remove')}
            >
              x
            </button>
          </div>
        );
      })}
      <div className={styles.folderHistoryBrowse} onClick={(e) => { e.stopPropagation(); onAddWorkspaceFolder(); }}>
        <span className={styles.folderHistoryItemIcon}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 5v14"></path>
            <path d="M5 12h14"></path>
          </svg>
        </span>
        <span>{t('input.addExternalFolder')}</span>
      </div>
    </div>
  );
}

function collectAgentHomeFolders(agents: Agent[]): string[] {
  const folders: string[] = [];
  for (const agent of agents) {
    const folder = normalizeWorkspacePath(agent.homeFolder);
    if (folder && !folders.includes(folder)) folders.push(folder);
  }
  return folders;
}

function findAgentByHomeFolder(agents: Agent[], folder: string): Agent | null {
  const normalized = normalizeWorkspacePath(folder);
  if (!normalized) return null;
  return agents.find(agent => normalizeWorkspacePath(agent.homeFolder) === normalized) || null;
}

// ── Memory Toggle ──

function MemoryToggle({ enabled, masterEnabled, t }: {
  enabled: boolean;
  masterEnabled: boolean;
  t: (key: string) => string;
}) {
  const handleClick = useCallback(() => {
    useStore.setState((s) => ({ memoryEnabled: !s.memoryEnabled }));
  }, []);
  const disabled = !masterEnabled;
  const label = disabled ? t('welcome.memoryDisabled') : t(enabled ? 'welcome.memoryOn' : 'welcome.memoryOff');

  return (
    <button
      className={`${styles.memoryToggleBtn}${enabled && !disabled ? ` ${styles.memoryToggleBtnActive}` : ''}${disabled ? ` ${styles.memoryToggleBtnDisabled}` : ''}`}
      onClick={handleClick}
      disabled={disabled}
      title={disabled ? t('welcome.memoryDisabled') : undefined}
    >
      <svg className={styles.memoryToggleIcon} width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 2 L22 12 L12 22 L2 12 Z" />
      </svg>
      <span>{label}</span>
    </button>
  );
}
