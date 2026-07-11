/**
 * SessionList — 侧边栏 session 列表 React 组件
 *
 * Phase 6B: 替代 sidebar-shim.ts 中的 renderSessionList / createSessionItem。
 * 通过 portal 渲染到 #sessionList，从 Zustand sessions 状态驱动。
 */

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type * as React from 'react';
import { useStore } from '../stores';
import { hanaFetch } from '../hooks/use-hana-fetch';
import { useI18n } from '../hooks/use-i18n';
import { createNewSession } from '../stores/session-actions';
import { updateKeyed } from '../stores/create-keyed-slice';
import type { Session } from '../types';
import {
  autoProjectIdForCwd,
  buildSessionProjectView,
  buildSessionSections,
  type SessionViewMode,
} from './session-sections';
import type { SessionProjectFolderGroup, SessionProjectGroup } from '../types/session-projects';
import {
  createSessionProjectInCatalog,
  deleteSessionProjectFolderFromCatalog,
  deleteSessionProjectFromCatalog,
  loadSessionProjectCatalog,
  patchSessionProjectFolderInCatalog,
  patchSessionProjectInCatalog,
  reorderSessionProjectFoldersInCatalog,
  reorderSessionProjectsInCatalog,
  setSessionProjectAssignmentForSession,
} from '../stores/session-project-actions';
import { ContextMenu } from '../ui/ContextMenu';
import { cwdFromAutoProjectId } from '../../../../shared/session-projects.ts';
import styles from './SessionList.module.css';
import { dragFolderId, dragProjectId, dragSessionPath } from './session-list/drag-helpers';
import { ListFilterIcon, PinIcon } from './session-list/icons';
import {
  normalizeBrowserSessionStates,
  normalizeSessionSearchResults,
  normalizeSidebarProjectViewPrefs,
  readInitialSessionViewMode,
  sidebarProjectViewPayload,
} from './session-list/normalizers';
import {
  ProjectNameDialog,
  ProjectSessionView,
  SectionTitle,
} from './session-list/ProjectSessionView';
import { SessionItem } from './session-list/SessionItem';
import { SessionSearchBox, SessionSearchResults } from './session-list/SessionSearch';
import {
  FOLDER_DRAG_MIME,
  PROJECT_DRAG_MIME,
  SESSION_DRAG_MIME,
  SESSION_VIEW_MODE_KEY,
  type BrowserSessionState,
  type FolderActionMenuState,
  type ProjectActionMenuState,
  type ProjectNameDialogState,
  type SessionSearchResult,
  type SidebarDragState,
} from './session-list/types';

// ── 主组件 ──

export function SessionList() {
  return <SessionListInner />;
}

// ── 内部组件 ──

function SessionListInner() {
  const { t } = useI18n();
  const sessions = useStore(s => s.sessions);
  const currentSessionPath = useStore(s => s.currentSessionPath);
  const pendingSessionSwitchPath = useStore(s => s.pendingSessionSwitchPath);
  const pendingNewSession = useStore(s => s.pendingNewSession);
  const agents = useStore(s => s.agents);
  const streamingSessions = useStore(s => s.streamingSessions);
  const unreadOutputSessionPaths = useStore(s => s.unreadOutputSessionPaths);
  const browserBySession = useStore(s => s.browserBySession);
  const projectCatalog = useStore(s => s.sessionProjectCatalog);
  const projectCatalogLoaded = useStore(s => s.sessionProjectCatalogLoaded);

  const [browserSessions, setBrowserSessions] = useState<Record<string, BrowserSessionState>>({});
  const [viewMode, setViewModeState] = useState<SessionViewMode>(readInitialSessionViewMode);
  const [collapsedProjectIds, setCollapsedProjectIds] = useState<Set<string>>(() => new Set());
  const [collapsedFolderIds, setCollapsedFolderIds] = useState<Set<string>>(() => new Set());
  const [showAllProjectIds, setShowAllProjectIds] = useState<Set<string>>(() => new Set());
  const [projectMenuPosition, setProjectMenuPosition] = useState<{ x: number; y: number } | null>(null);
  const [projectActionMenu, setProjectActionMenu] = useState<ProjectActionMenuState>(null);
  const [folderActionMenu, setFolderActionMenu] = useState<FolderActionMenuState>(null);
  const [projectNameDialog, setProjectNameDialog] = useState<ProjectNameDialogState>(null);
  const [dragState, setDragState] = useState<SidebarDragState>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [titleResults, setTitleResults] = useState<SessionSearchResult[]>([]);
  const [contentResults, setContentResults] = useState<SessionSearchResult[]>([]);
  const [searchStatus, setSearchStatus] = useState<'idle' | 'title' | 'content' | 'done' | 'error'>('idle');
  const closingBrowserSessionsRef = useRef(new Set<string>());
  const projectNameInputRef = useRef<HTMLInputElement>(null);
  const searchQueryTrimmed = searchQuery.trim();
  const sessionsSignature = useMemo(() => (
    sessions.map(s => `${s.path}:${s.title || ''}:${s.modified || ''}:${s.messageCount}:${s.projectId || ''}`).join('\n')
  ), [sessions]);

  const setVisibleBrowserSessions = useCallback((data: unknown) => {
    const states = normalizeBrowserSessionStates(data);
    for (const sessionPath of closingBrowserSessionsRef.current) {
      delete states[sessionPath];
    }
    setBrowserSessions(states);
  }, []);

  // Fetch browser sessions (re-fetch when browser state changes)
  useEffect(() => {
    let cancelled = false;
    if (sessions.length === 0) {
      setBrowserSessions({});
      return;
    }
    hanaFetch('/api/browser/session-states')
      .then(r => r.json())
      .then(data => {
        if (!cancelled) setVisibleBrowserSessions(data);
      })
      .catch(err => console.warn('[sessions] fetch browser sessions failed:', err));
    return () => {
      cancelled = true;
    };
  }, [sessions, browserBySession, setVisibleBrowserSessions]);

  useEffect(() => {
    if (!searchQueryTrimmed) {
      setTitleResults([]);
      setContentResults([]);
      setSearchStatus('idle');
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setTitleResults([]);
    setContentResults([]);
    setSearchStatus('title');

    const timer = window.setTimeout(async () => {
      const encodedQuery = encodeURIComponent(searchQueryTrimmed);
      try {
        const titleRes = await hanaFetch(`/api/sessions/search?q=${encodedQuery}&phase=title&limit=20`, {
          signal: controller.signal,
          timeout: 12_000,
        });
        const titleData = await titleRes.json();
        if (cancelled) return;
        setTitleResults(normalizeSessionSearchResults(titleData));
        setSearchStatus('content');

        const contentRes = await hanaFetch(`/api/sessions/search?q=${encodedQuery}&phase=content&limit=20`, {
          signal: controller.signal,
          timeout: 12_000,
        });
        const contentData = await contentRes.json();
        if (cancelled) return;
        setContentResults(normalizeSessionSearchResults(contentData));
        setSearchStatus('done');
      } catch (err) {
        if (controller.signal.aborted || cancelled) return;
        console.warn('[sessions] search failed:', err);
        setSearchStatus('error');
      }
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQueryTrimmed, sessionsSignature]);

  const setViewMode = useCallback((mode: SessionViewMode) => {
    setViewModeState(mode);
    try {
      window.localStorage?.setItem(SESSION_VIEW_MODE_KEY, mode);
    } catch {
      // localStorage can be unavailable in tests or privacy modes.
    }
  }, []);

  const persistSidebarProjectView = useCallback((
    nextCollapsedProjectIds: Set<string>,
    nextCollapsedFolderIds: Set<string>,
    nextShowAllProjectIds: Set<string>,
  ) => {
    hanaFetch('/api/preferences/sidebar-ui', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sidebarProjectViewPayload(
        nextCollapsedProjectIds,
        nextCollapsedFolderIds,
        nextShowAllProjectIds,
      )),
    }).catch(err => console.warn('[sessions] persist sidebar UI prefs failed:', err));
  }, []);

  useEffect(() => {
    if (viewMode !== 'project') return;
    loadSessionProjectCatalog()
      .catch(err => console.warn('[sessions] fetch project catalog failed:', err));
  }, [viewMode]);

  useEffect(() => {
    if (viewMode !== 'project') return;
    let cancelled = false;
    hanaFetch('/api/preferences/sidebar-ui')
      .then(res => res.json())
      .then(data => {
        if (cancelled) return;
        const prefs = normalizeSidebarProjectViewPrefs(data);
        setCollapsedProjectIds(new Set(prefs.collapsedProjectIds));
        setCollapsedFolderIds(new Set(prefs.collapsedFolderIds));
        setShowAllProjectIds(new Set(prefs.showAllProjectIds));
      })
      .catch(err => console.warn('[sessions] fetch sidebar UI prefs failed:', err));
    return () => {
      cancelled = true;
    };
  }, [viewMode]);

  useEffect(() => {
    if (!projectNameDialog) return;
    window.setTimeout(() => {
      projectNameInputRef.current?.focus();
      projectNameInputRef.current?.select();
    }, 0);
  }, [projectNameDialog]);

  const handleCloseBrowserSession = useCallback(async (sessionPath: string) => {
    closingBrowserSessionsRef.current.add(sessionPath);
    setBrowserSessions(prev => {
      const next = { ...prev };
      delete next[sessionPath];
      return next;
    });
    try {
      const res = await hanaFetch('/api/browser/close-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionPath }),
      });
      const data = await res.json();
      updateKeyed('browserBySession', sessionPath, { running: false, url: null, thumbnail: null });
      closingBrowserSessionsRef.current.delete(sessionPath);
      if (data?.sessions) {
        setBrowserSessions(normalizeBrowserSessionStates(data.sessions));
      }
    } catch (err) {
      closingBrowserSessionsRef.current.delete(sessionPath);
      console.warn('[sessions] close browser session failed:', err);
    }
  }, []);

  const updateSessionProjectAssignment = useCallback(async (sessionPath: string, projectId: string | null) => {
    await setSessionProjectAssignmentForSession(sessionPath, projectId);
  }, []);

  const patchProject = useCallback(async (projectId: string, patch: { folderId?: string | null; name?: string }) => {
    return patchSessionProjectInCatalog(projectId, patch);
  }, []);

  const patchFolder = useCallback(async (folderId: string, patch: { name?: string }) => {
    return patchSessionProjectFolderInCatalog(folderId, patch);
  }, []);

  const reorderProjects = useCallback(async (folderId: string | null, projectIds: string[]) => {
    await reorderSessionProjectsInCatalog(folderId, projectIds);
  }, []);

  const reorderFolders = useCallback(async (folderIds: string[]) => {
    await reorderSessionProjectFoldersInCatalog(folderIds);
  }, []);

  const createProject = useCallback(async (name: string) => {
    await createSessionProjectInCatalog({ name, folderId: null });
  }, []);

  const deleteProject = useCallback(async (project: SessionProjectGroup) => {
    const confirmed = window.confirm?.(t('sidebar.projects.deleteProjectConfirm', { name: project.name }));
    if (!confirmed) return;
    await deleteSessionProjectFromCatalog(project.id, project.items.map(item => item.path));
    setCollapsedProjectIds(prev => {
      const next = new Set(prev);
      next.delete(project.id);
      return next;
    });
    setShowAllProjectIds(prev => {
      const next = new Set(prev);
      next.delete(project.id);
      return next;
    });
  }, [t]);

  const deleteFolder = useCallback(async (folder: SessionProjectFolderGroup) => {
    const confirmed = window.confirm?.(t('sidebar.projects.deleteFolderConfirm', { name: folder.name }));
    if (!confirmed) return;
    await deleteSessionProjectFolderFromCatalog(folder.id);
    setCollapsedFolderIds(prev => {
      const next = new Set(prev);
      next.delete(folder.id);
      return next;
    });
  }, [t]);

  const handleCreateProjectSession = useCallback((project: SessionProjectGroup) => {
    if (project.source === 'cwd') {
      const cwd = cwdFromAutoProjectId(project.id);
      void createNewSession({ cwd });
      return;
    }
    void createNewSession({ projectId: project.id, cwd: null });
  }, []);

  const handleProjectNameDialogSubmit = useCallback(async (event: React.FormEvent) => {
    event.preventDefault();
    if (!projectNameDialog) return;
    const name = projectNameDialog.value.trim();
    if (!name) return;
    if (projectNameDialog.kind === 'create-project') {
      await createProject(name);
    } else if (projectNameDialog.kind === 'rename-project') {
      await patchProject(projectNameDialog.projectId, { name });
    } else {
      await patchFolder(projectNameDialog.folderId, { name });
    }
    setProjectNameDialog(null);
  }, [createProject, patchFolder, patchProject, projectNameDialog]);

  const handleSessionDragStart = useCallback((event: React.DragEvent, session: Session) => {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData(SESSION_DRAG_MIME, session.path);
    setDragState({ kind: 'session', sessionPath: session.path });
  }, []);

  const handleProjectDragStart = useCallback((event: React.DragEvent, projectId: string) => {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData(PROJECT_DRAG_MIME, projectId);
    setDragState({ kind: 'project', projectId });
  }, []);

  const handleFolderDragStart = useCallback((event: React.DragEvent, folderId: string) => {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData(FOLDER_DRAG_MIME, folderId);
    setDragState({ kind: 'folder', folderId });
  }, []);

  const clearDragState = useCallback(() => {
    setDragState(null);
    setDropTargetId(null);
  }, []);

  const ensureCatalogProject = useCallback(async (project: SessionProjectGroup, folderId: string | null = project.folderId) => {
    const existing = projectCatalog.projects.find(item => item.id === project.id);
    if (existing && existing.folderId === folderId) return;
    await patchProject(project.id, { name: project.name, folderId });
  }, [patchProject, projectCatalog.projects]);

  const handleDropOnProject = useCallback(async (event: React.DragEvent, project: SessionProjectGroup) => {
    event.preventDefault();
    event.stopPropagation();
    const sessionPath = dragSessionPath(event, dragState);
    const projectId = dragProjectId(event, dragState);
    clearDragState();
    if (sessionPath) {
      const session = sessions.find(item => item.path === sessionPath) || null;
      const ownCwdProject = session ? autoProjectIdForCwd(session.cwd) : null;
      const assignmentId = project.source === 'cwd' && ownCwdProject === project.id ? null : project.id;
      await updateSessionProjectAssignment(sessionPath, assignmentId);
      return;
    }
    if (projectId && projectId !== project.id) {
      const visibleView = buildSessionProjectView(sessions, projectCatalog);
      const visibleProjects = [
        ...visibleView.rootProjects,
        ...visibleView.folders.flatMap(folder => folder.projects),
      ];
      const draggedProject = visibleProjects.find(item => item.id === projectId) || null;
      if (!draggedProject) return;
      const targetFolderId = project.folderId || null;
      const levelProjects = visibleProjects.filter(item => (item.folderId || null) === targetFolderId);
      const nextProjectIds = levelProjects
        .map(item => item.id)
        .filter(id => id !== projectId);
      const insertIndex = nextProjectIds.indexOf(project.id);
      nextProjectIds.splice(insertIndex >= 0 ? insertIndex : nextProjectIds.length, 0, projectId);
      for (const id of nextProjectIds) {
        const visibleProject = visibleProjects.find(item => item.id === id);
        if (visibleProject) await ensureCatalogProject(visibleProject, targetFolderId);
      }
      await reorderProjects(targetFolderId, nextProjectIds);
    }
  }, [clearDragState, dragState, ensureCatalogProject, projectCatalog, reorderProjects, sessions, updateSessionProjectAssignment]);

  const handleDropOnProjectRoot = useCallback(async (event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const projectId = dragProjectId(event, dragState);
    clearDragState();
    if (!projectId) return;
    const visibleView = buildSessionProjectView(sessions, projectCatalog);
    const visibleProjects = [
      ...visibleView.rootProjects,
      ...visibleView.folders.flatMap(folder => folder.projects),
    ];
    const draggedProject = visibleProjects.find(item => item.id === projectId) || null;
    if (!draggedProject) return;
    const nextProjectIds = visibleView.rootProjects
      .map(item => item.id)
      .filter(id => id !== projectId);
    nextProjectIds.push(projectId);
    await ensureCatalogProject(draggedProject, null);
    await reorderProjects(null, nextProjectIds);
  }, [clearDragState, dragState, ensureCatalogProject, projectCatalog, reorderProjects, sessions]);

  const handleDropOnFolder = useCallback(async (event: React.DragEvent, folder: SessionProjectFolderGroup) => {
    event.preventDefault();
    event.stopPropagation();
    const projectId = dragProjectId(event, dragState);
    const folderId = dragFolderId(event, dragState);
    clearDragState();
    const visibleView = buildSessionProjectView(sessions, projectCatalog);
    if (projectId) {
      const visibleProjects = [
        ...visibleView.rootProjects,
        ...visibleView.folders.flatMap(item => item.projects),
      ];
      const draggedProject = visibleProjects.find(item => item.id === projectId) || null;
      if (!draggedProject) return;
      const nextProjectIds = folder.projects
        .map(item => item.id)
        .filter(id => id !== projectId);
      nextProjectIds.push(projectId);
      await ensureCatalogProject(draggedProject, folder.id);
      await reorderProjects(folder.id, nextProjectIds);
      return;
    }
    if (folderId && folderId !== folder.id) {
      const nextFolderIds = visibleView.folders
        .map(item => item.id)
        .filter(id => id !== folderId);
      const insertIndex = nextFolderIds.indexOf(folder.id);
      nextFolderIds.splice(insertIndex >= 0 ? insertIndex : nextFolderIds.length, 0, folderId);
      await reorderFolders(nextFolderIds);
    }
  }, [clearDragState, dragState, ensureCatalogProject, projectCatalog, reorderFolders, reorderProjects, sessions]);

  const activeSessionPath = pendingSessionSwitchPath || currentSessionPath;
  const renderSessionItem = (s: Session, options: { draggable?: boolean } = {}) => (
    <SessionItem
      key={s.path}
      session={s}
      isActive={!pendingNewSession && s.path === activeSessionPath}
      isStreaming={streamingSessions.includes(s.path)}
      isPinned={!!s.pinnedAt}
      hasUnreadOutput={unreadOutputSessionPaths.includes(s.path)}
      agents={agents}
      browserState={browserSessions[s.path] || null}
      onCloseBrowser={handleCloseBrowserSession}
      draggable={options.draggable === true && s.agentDeleted !== true}
      onDragStart={handleSessionDragStart}
      onDragEnd={clearDragState}
    />
  );

  const sections = buildSessionSections(sessions, { mode: 'time' });
  const projectView = buildSessionProjectView(sessions, projectCatalog, { catalogLoaded: projectCatalogLoaded });
  const titleResultPaths = new Set(titleResults.map(result => result.path));
  const visibleContentResults = contentResults.filter(result => !titleResultPaths.has(result.path));
  const hasSearchResults = titleResults.length > 0 || visibleContentResults.length > 0;
  const isSearching = !!searchQueryTrimmed;
  const showEmptyState = sessions.length === 0 && !isSearching;
  const renderSortMenuButton = () => (
    <button
      type="button"
      className={styles.sectionIconButton}
      aria-label={t('sidebar.view.sort')}
      title={t('sidebar.view.sort')}
      onClick={(event) => setProjectMenuPosition({ x: event.clientX, y: event.clientY })}
    >
      <ListFilterIcon />
    </button>
  );
  const handleToggleProjectCollapsed = useCallback((projectId: string) => {
    setCollapsedProjectIds(prev => {
      const next = new Set(prev);
      if (next.has(projectId)) next.delete(projectId);
      else next.add(projectId);
      persistSidebarProjectView(next, collapsedFolderIds, showAllProjectIds);
      return next;
    });
  }, [collapsedFolderIds, persistSidebarProjectView, showAllProjectIds]);
  const handleToggleFolderCollapsed = useCallback((folderId: string) => {
    setCollapsedFolderIds(prev => {
      const next = new Set(prev);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      persistSidebarProjectView(collapsedProjectIds, next, showAllProjectIds);
      return next;
    });
  }, [collapsedProjectIds, persistSidebarProjectView, showAllProjectIds]);
  const handleShowAllProject = useCallback((projectId: string) => {
    setShowAllProjectIds(prev => {
      const next = new Set(prev);
      next.add(projectId);
      persistSidebarProjectView(collapsedProjectIds, collapsedFolderIds, next);
      return next;
    });
  }, [collapsedFolderIds, collapsedProjectIds, persistSidebarProjectView]);
  const handleProjectNameChange = useCallback((value: string) => {
    setProjectNameDialog(dialog => dialog ? { ...dialog, value } : dialog);
  }, []);
  const hasTodaySection = sections.some(section => section.kind === 'date' && section.group === 'today');
  const timeContent = sections.map(section => {
    const items = section.items.map(s => renderSessionItem(s));

    if (section.kind === 'pinned') {
      return (
        <section key={section.id} className={styles.pinnedSection}>
          <SectionTitle className={styles.pinnedSectionTitle}>
            <span>{t(section.titleKey)}</span>
            <PinIcon />
          </SectionTitle>
          {items}
        </section>
      );
    }

    return (
      <Fragment key={section.id}>
        <SectionTitle
          actions={section.group === 'today' ? renderSortMenuButton() : null}
        >
          <span>{t(section.titleKey)}</span>
        </SectionTitle>
        {items}
      </Fragment>
    );
  });
  if (!hasTodaySection && !showEmptyState) {
    const pinnedIndex = sections.findIndex(section => section.kind === 'pinned');
    timeContent.splice(Math.max(0, pinnedIndex + 1), 0, (
      <SectionTitle key="date:today-empty" actions={renderSortMenuButton()}>
        <span>{t('time.today')}</span>
      </SectionTitle>
    ));
  }
  const content = showEmptyState ? (
    <div className={styles.sessionEmpty}>{t('sidebar.empty')}</div>
  ) : isSearching ? (
    <SessionSearchResults
      titleResults={titleResults}
      contentResults={visibleContentResults}
      status={searchStatus}
      hasResults={hasSearchResults}
      agents={agents}
      activeSessionPath={activeSessionPath}
      pendingNewSession={pendingNewSession}
    />
  ) : viewMode === 'project' ? (
    <ProjectSessionView
      view={projectView}
      renderSessionItem={(session) => renderSessionItem(session, { draggable: true })}
      collapsedProjectIds={collapsedProjectIds}
      collapsedFolderIds={collapsedFolderIds}
      showAllProjectIds={showAllProjectIds}
      dragState={dragState}
      dropTargetId={dropTargetId}
      setDropTargetId={setDropTargetId}
      onToggleProject={handleToggleProjectCollapsed}
      onToggleFolder={handleToggleFolderCollapsed}
      onShowAllProject={handleShowAllProject}
      onProjectDragStart={handleProjectDragStart}
      onFolderDragStart={handleFolderDragStart}
      onDragEnd={clearDragState}
      onDropProject={handleDropOnProject}
      onDropFolder={handleDropOnFolder}
      onDropRoot={handleDropOnProjectRoot}
      onOpenMenu={setProjectMenuPosition}
      onCreateProject={() => setProjectNameDialog({ kind: 'create-project', value: '' })}
      onCreateProjectSession={handleCreateProjectSession}
      onOpenProjectMenu={(position, project) => setProjectActionMenu({ position, project })}
      onOpenFolderMenu={(position, folder) => setFolderActionMenu({ position, folder })}
    />
  ) : timeContent;

  return (
    <>
      <SessionSearchBox
        value={searchQuery}
        onChange={setSearchQuery}
        onClear={() => setSearchQuery('')}
      />
      <div className={styles.sessionListScroller}>
        {content}
      </div>
      {projectMenuPosition && (
        <ContextMenu
          position={projectMenuPosition}
          onClose={() => setProjectMenuPosition(null)}
          items={[
            {
              label: t('sidebar.view.time'),
              checked: viewMode === 'time',
              action: () => setViewMode('time'),
            },
            {
              label: t('sidebar.view.project'),
              checked: viewMode === 'project',
              action: () => setViewMode('project'),
            },
          ]}
        />
      )}
      {projectActionMenu && (
        <ContextMenu
          position={projectActionMenu.position}
          onClose={() => setProjectActionMenu(null)}
          items={[
            {
              label: t('sidebar.projects.renameProject'),
              action: () => setProjectNameDialog({
                kind: 'rename-project',
                projectId: projectActionMenu.project.id,
                value: projectActionMenu.project.name,
              }),
            },
            {
              label: t('sidebar.projects.deleteProject'),
              action: () => { void deleteProject(projectActionMenu.project); },
            },
          ]}
        />
      )}
      {folderActionMenu && (
        <ContextMenu
          position={folderActionMenu.position}
          onClose={() => setFolderActionMenu(null)}
          items={[
            {
              label: t('sidebar.projects.renameFolder'),
              action: () => setProjectNameDialog({
                kind: 'rename-folder',
                folderId: folderActionMenu.folder.id,
                value: folderActionMenu.folder.name,
              }),
            },
            {
              label: t('sidebar.projects.deleteFolder'),
              action: () => { void deleteFolder(folderActionMenu.folder); },
            },
          ]}
        />
      )}
      {projectNameDialog && (
        <ProjectNameDialog
          dialog={projectNameDialog}
          inputRef={projectNameInputRef}
          onChange={handleProjectNameChange}
          onSubmit={handleProjectNameDialogSubmit}
          onClose={() => setProjectNameDialog(null)}
        />
      )}
    </>
  );
}
