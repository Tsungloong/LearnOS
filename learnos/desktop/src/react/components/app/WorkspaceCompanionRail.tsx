import { useStore } from '../../stores';
import { RegionalErrorBoundary } from '../RegionalErrorBoundary';
import { RightWorkspacePanel } from '../right-workspace/RightWorkspacePanel';
import { WorkspaceFileWatchBridge } from '../right-workspace/WorkspaceFileWatchBridge';

export function WorkspaceCompanionRail() {
  const jianOpen = useStore(s => s.jianOpen);
  const welcomeVisible = useStore(s => s.welcomeVisible);
  const currentTab = useStore(s => s.currentTab);
  const focusWelcome = welcomeVisible && currentTab === 'chat';
  const open = jianOpen && !focusWelcome;

  return (
    <>
      <WorkspaceFileWatchBridge />
      <aside className={`jian-sidebar${open ? '' : ' collapsed'}`} id="jianSidebar">
        <div className="resize-handle resize-handle-left" id="jianResizeHandle"></div>
        <div className="jian-sidebar-inner">
          <RegionalErrorBoundary region="right-workspace">
            <RightWorkspacePanel />
          </RegionalErrorBoundary>
        </div>
      </aside>
    </>
  );
}
