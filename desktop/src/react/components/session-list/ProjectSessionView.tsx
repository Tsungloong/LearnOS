import { useRef } from 'react';
import type * as React from 'react';
import { createPortal } from 'react-dom';
import { Collapse } from '@/ui';
import { useI18n } from '../../hooks/use-i18n';
import type { Session } from '../../types';
import type { SessionProjectFolderGroup, SessionProjectGroup } from '../../types/session-projects';
import { buildSessionProjectView } from '../session-sections';
import { FolderIcon } from '../shared/FolderIcon';
import styles from '../SessionList.module.css';
import {
  PROJECT_SESSION_PREVIEW_LIMIT,
  type ProjectNameDialogState,
  type SidebarDragState,
} from './types';
import { ListFilterIcon, NewChatIcon, PinIcon, ProjectPlusIcon } from './icons';

export function SectionTitle({
  children,
  actions = null,
  className = '',
}: {
  children: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`${styles.sessionSectionTitle}${className ? ` ${className}` : ''}`}>
      <div className={styles.sessionSectionTitleMain}>{children}</div>
      {actions && <div className={styles.sectionTitleActions}>{actions}</div>}
    </div>
  );
}

export function ProjectNameDialog({
  dialog,
  inputRef,
  onChange,
  onSubmit,
  onClose,
}: {
  dialog: NonNullable<ProjectNameDialogState>;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onChange: (value: string) => void;
  onSubmit: (event: React.FormEvent) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const titleKey = dialog.kind === 'create-project'
    ? 'sidebar.projects.newProject'
    : dialog.kind === 'rename-folder'
      ? 'sidebar.projects.renameFolder'
      : 'sidebar.projects.renameProject';
  const placeholderKey = dialog.kind === 'rename-folder'
    ? 'sidebar.projects.newFolderPrompt'
    : 'sidebar.projects.newProjectPrompt';
  const actionKey = dialog.kind === 'rename-project'
    ? 'sidebar.projects.save'
    : dialog.kind === 'rename-folder'
      ? 'sidebar.projects.save'
    : 'sidebar.projects.createAction';

  return createPortal(
    <div
      className={styles.projectNameDialogBackdrop}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <form className={styles.projectNameDialog} onSubmit={onSubmit}>
        <div className={styles.projectNameDialogTitle}>{t(titleKey)}</div>
        <input
          ref={inputRef}
          className={styles.projectNameInput}
          value={dialog.value}
          placeholder={t(placeholderKey)}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') onClose();
          }}
        />
        <div className={styles.projectNameDialogActions}>
          <button type="button" onClick={onClose}>{t('sidebar.projects.cancel')}</button>
          <button type="submit" disabled={!dialog.value.trim()}>{t(actionKey)}</button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

export function ProjectSessionView({
  view,
  renderSessionItem,
  collapsedProjectIds,
  collapsedFolderIds,
  showAllProjectIds,
  dragState,
  dropTargetId,
  setDropTargetId,
  onToggleProject,
  onToggleFolder,
  onShowAllProject,
  onProjectDragStart,
  onFolderDragStart,
  onDragEnd,
  onDropProject,
  onDropFolder,
  onDropRoot,
  onOpenMenu,
  onCreateProject,
  onCreateProjectSession,
  onOpenProjectMenu,
  onOpenFolderMenu,
}: {
  view: ReturnType<typeof buildSessionProjectView>;
  renderSessionItem: (session: Session) => React.ReactNode;
  collapsedProjectIds: Set<string>;
  collapsedFolderIds: Set<string>;
  showAllProjectIds: Set<string>;
  dragState: SidebarDragState;
  dropTargetId: string | null;
  setDropTargetId: (id: string | null) => void;
  onToggleProject: (projectId: string) => void;
  onToggleFolder: (folderId: string) => void;
  onShowAllProject: (projectId: string) => void;
  onProjectDragStart: (event: React.DragEvent, projectId: string) => void;
  onFolderDragStart: (event: React.DragEvent, folderId: string) => void;
  onDragEnd: () => void;
  onDropProject: (event: React.DragEvent, project: SessionProjectGroup) => void;
  onDropFolder: (event: React.DragEvent, folder: SessionProjectFolderGroup) => void;
  onDropRoot: (event: React.DragEvent) => void;
  onOpenMenu: (position: { x: number; y: number }) => void;
  onCreateProject: () => void;
  onCreateProjectSession: (project: SessionProjectGroup) => void;
  onOpenProjectMenu: (position: { x: number; y: number }, project: SessionProjectGroup) => void;
  onOpenFolderMenu: (position: { x: number; y: number }, folder: SessionProjectFolderGroup) => void;
}) {
  const { t } = useI18n();
  return (
    <>
      <section className={styles.pinnedSection}>
        <SectionTitle className={styles.pinnedSectionTitle}>
          <span>{t('sidebar.pinned')}</span>
          <PinIcon />
        </SectionTitle>
        {view.pinned.map(session => renderSessionItem(session))}
      </section>
      <SectionTitle
        actions={(
          <>
            <button
              type="button"
              className={styles.sectionIconButton}
              aria-label={t('sidebar.projects.create')}
              title={t('sidebar.projects.create')}
              onClick={onCreateProject}
            >
              <ProjectPlusIcon />
            </button>
            <button
              type="button"
              className={styles.sectionIconButton}
              aria-label={t('sidebar.view.sort')}
              title={t('sidebar.view.sort')}
              onClick={(event) => onOpenMenu({ x: event.clientX, y: event.clientY })}
            >
              <ListFilterIcon />
            </button>
          </>
        )}
      >
        <span>{t('sidebar.projects.title')}</span>
      </SectionTitle>
      <div
        className={`${styles.projectRootDrop}${dropTargetId === 'root' ? ` ${styles.dropTarget}` : ''}`}
        onDragOver={(event) => {
          if (dragState?.kind !== 'project') return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
          setDropTargetId('root');
        }}
        onDragLeave={() => setDropTargetId(null)}
        onDrop={onDropRoot}
      >
        {view.rootProjects.map(project => (
          <ProjectBlock
            key={project.id}
            project={project}
            collapsed={collapsedProjectIds.has(project.id)}
            showAll={showAllProjectIds.has(project.id)}
            onToggle={() => onToggleProject(project.id)}
            onShowAll={() => onShowAllProject(project.id)}
            renderSessionItem={renderSessionItem}
            dropTargetId={dropTargetId}
            setDropTargetId={setDropTargetId}
            onProjectDragStart={onProjectDragStart}
            onDragEnd={onDragEnd}
            onDropProject={onDropProject}
            onCreateProjectSession={onCreateProjectSession}
            onOpenProjectMenu={onOpenProjectMenu}
          />
        ))}
        {view.folders.map(folder => (
          <FolderBlock
            key={folder.id}
            folder={folder}
            collapsed={collapsedFolderIds.has(folder.id)}
            collapsedProjectIds={collapsedProjectIds}
            showAllProjectIds={showAllProjectIds}
            onToggle={() => onToggleFolder(folder.id)}
            onToggleProject={onToggleProject}
            onShowAllProject={onShowAllProject}
            renderSessionItem={renderSessionItem}
            dragState={dragState}
            dropTargetId={dropTargetId}
            setDropTargetId={setDropTargetId}
            onProjectDragStart={onProjectDragStart}
            onFolderDragStart={onFolderDragStart}
            onDragEnd={onDragEnd}
            onDropProject={onDropProject}
            onDropFolder={onDropFolder}
            onCreateProjectSession={onCreateProjectSession}
            onOpenProjectMenu={onOpenProjectMenu}
            onOpenFolderMenu={onOpenFolderMenu}
          />
        ))}
      </div>
      {view.pending ? (
        <div className={styles.sessionEmpty}>{t('sidebar.projects.loading')}</div>
      ) : view.rootProjects.length === 0 && view.folders.length === 0 ? (
        <div className={styles.sessionEmpty}>{t('sidebar.projects.empty')}</div>
      ) : null}
    </>
  );
}

function ProjectBlock({
  project,
  collapsed,
  showAll,
  onToggle,
  onShowAll,
  renderSessionItem,
  dropTargetId,
  setDropTargetId,
  onProjectDragStart,
  onDragEnd,
  onDropProject,
  onCreateProjectSession,
  onOpenProjectMenu,
}: {
  project: SessionProjectGroup;
  collapsed: boolean;
  showAll: boolean;
  onToggle: () => void;
  onShowAll: () => void;
  renderSessionItem: (session: Session) => React.ReactNode;
  dropTargetId: string | null;
  setDropTargetId: (id: string | null) => void;
  onProjectDragStart: (event: React.DragEvent, projectId: string) => void;
  onDragEnd: () => void;
  onDropProject: (event: React.DragEvent, project: SessionProjectGroup) => void;
  onCreateProjectSession: (project: SessionProjectGroup) => void;
  onOpenProjectMenu: (position: { x: number; y: number }, project: SessionProjectGroup) => void;
}) {
  const lastDragEndAtRef = useRef(0);
  const { t } = useI18n();
  return (
    <div className={styles.projectBlock}>
      <div
        className={`${styles.projectRow}${dropTargetId === project.id ? ` ${styles.dropTarget}` : ''}`}
        role="button"
        tabIndex={0}
        aria-expanded={!collapsed}
        draggable
        onClick={() => {
          if (Date.now() - lastDragEndAtRef.current < 250) return;
          onToggle();
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          onToggle();
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          onOpenProjectMenu({ x: event.clientX, y: event.clientY }, project);
        }}
        onDragStart={(event) => onProjectDragStart(event, project.id)}
        onDragEnd={() => {
          lastDragEndAtRef.current = Date.now();
          onDragEnd();
        }}
        onDragOver={(event) => {
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
          setDropTargetId(project.id);
        }}
        onDragLeave={() => setDropTargetId(null)}
        onDrop={(event) => onDropProject(event, project)}
      >
        <FolderIcon className={styles.projectIcon} size={16} open={!collapsed} />
        <span className={styles.projectName}>{project.name}</span>
        <button
          type="button"
          className={styles.projectNewSessionButton}
          aria-label={t('sidebar.projects.newChatInProject', { name: project.name })}
          title={t('sidebar.projects.newChatInProject', { name: project.name })}
          onMouseDown={(event) => {
            event.preventDefault();
            event.stopPropagation();
          }}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onCreateProjectSession(project);
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            event.stopPropagation();
            onCreateProjectSession(project);
          }}
        >
          <NewChatIcon />
        </button>
      </div>
      <Collapse open={!collapsed}>
        <div className={styles.projectSessionList}>
          {(showAll ? project.items : project.items.slice(0, PROJECT_SESSION_PREVIEW_LIMIT)).map(session => renderSessionItem(session))}
          {!showAll && project.items.length > PROJECT_SESSION_PREVIEW_LIMIT && (
            <button type="button" className={styles.projectShowMoreButton} onClick={onShowAll}>
              {t('sidebar.projects.showMore')}
            </button>
          )}
        </div>
      </Collapse>
    </div>
  );
}

function FolderBlock({
  folder,
  collapsed,
  collapsedProjectIds,
  showAllProjectIds,
  onToggle,
  onToggleProject,
  onShowAllProject,
  renderSessionItem,
  dragState,
  dropTargetId,
  setDropTargetId,
  onProjectDragStart,
  onFolderDragStart,
  onDragEnd,
  onDropProject,
  onDropFolder,
  onCreateProjectSession,
  onOpenProjectMenu,
  onOpenFolderMenu,
}: {
  folder: SessionProjectFolderGroup;
  collapsed: boolean;
  collapsedProjectIds: Set<string>;
  showAllProjectIds: Set<string>;
  onToggle: () => void;
  onToggleProject: (projectId: string) => void;
  onShowAllProject: (projectId: string) => void;
  renderSessionItem: (session: Session) => React.ReactNode;
  dragState: SidebarDragState;
  dropTargetId: string | null;
  setDropTargetId: (id: string | null) => void;
  onProjectDragStart: (event: React.DragEvent, projectId: string) => void;
  onFolderDragStart: (event: React.DragEvent, folderId: string) => void;
  onDragEnd: () => void;
  onDropProject: (event: React.DragEvent, project: SessionProjectGroup) => void;
  onDropFolder: (event: React.DragEvent, folder: SessionProjectFolderGroup) => void;
  onCreateProjectSession: (project: SessionProjectGroup) => void;
  onOpenProjectMenu: (position: { x: number; y: number }, project: SessionProjectGroup) => void;
  onOpenFolderMenu: (position: { x: number; y: number }, folder: SessionProjectFolderGroup) => void;
}) {
  const lastDragEndAtRef = useRef(0);
  return (
    <div className={styles.folderBlock}>
      <div
        className={`${styles.projectRow}${dropTargetId === folder.id ? ` ${styles.dropTarget}` : ''}`}
        role="button"
        tabIndex={0}
        aria-expanded={!collapsed}
        draggable
        onClick={() => {
          if (Date.now() - lastDragEndAtRef.current < 250) return;
          onToggle();
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          onToggle();
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          onOpenFolderMenu({ x: event.clientX, y: event.clientY }, folder);
        }}
        onDragStart={(event) => onFolderDragStart(event, folder.id)}
        onDragEnd={() => {
          lastDragEndAtRef.current = Date.now();
          onDragEnd();
        }}
        onDragOver={(event) => {
          if (dragState?.kind === 'session') return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
          setDropTargetId(folder.id);
        }}
        onDragLeave={() => setDropTargetId(null)}
        onDrop={(event) => onDropFolder(event, folder)}
      >
        <FolderIcon className={styles.projectIcon} size={16} open={!collapsed} />
        <span className={styles.projectName}>{folder.name}</span>
      </div>
      <Collapse open={!collapsed}>
        <div className={styles.folderProjectList}>
          {folder.projects.map(project => (
            <ProjectBlock
              key={project.id}
              project={project}
              collapsed={collapsedProjectIds.has(project.id)}
              showAll={showAllProjectIds.has(project.id)}
              onToggle={() => onToggleProject(project.id)}
              onShowAll={() => onShowAllProject(project.id)}
              renderSessionItem={renderSessionItem}
              dropTargetId={dropTargetId}
              setDropTargetId={setDropTargetId}
              onProjectDragStart={onProjectDragStart}
              onDragEnd={onDragEnd}
              onDropProject={onDropProject}
              onCreateProjectSession={onCreateProjectSession}
              onOpenProjectMenu={onOpenProjectMenu}
            />
          ))}
        </div>
      </Collapse>
    </div>
  );
}
