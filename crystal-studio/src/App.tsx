import { useEffect } from 'react'
import { LayoutContainer } from './components/Layout/LayoutContainer'
import { SourcesPanel } from './components/SourcesPanel/SourcesPanel'
import { ViewerPanel } from './components/ViewerPanel/ViewerPanel'
import { ChatPanel } from './components/ChatPanel/ChatPanel'
import { useWorkspaceStore } from './store/useWorkspaceStore'
import type { SourceAsset, WorkspaceStage } from './types/source'
import './styles/theme.css'

function App() {
  const setSources = useWorkspaceStore((state) => state.setSources)
  const setWorkspaceStage = useWorkspaceStore((state) => state.setWorkspaceStage)
  const currentStage = useWorkspaceStore((state) => state.currentStage)

  // Initialize theme on mount
  useEffect(() => {
    const theme = useWorkspaceStore.getState().theme;
    document.documentElement.setAttribute('data-theme', theme);
  }, []);

  useEffect(() => {
    // Inject dummy data
    const dummySources: SourceAsset[] = [
      {
        id: '1',
        type: 'pdf',
        title: 'Attention Is All You Need.pdf',
        addedAt: Date.now(),
        progress: 85,
        agentSummary: 'Introduces the Transformer architecture, dispensing with recurrence and convolutions entirely.',
        pageCount: 15,
        currentPage: 12
      },
      {
        id: '2',
        type: 'web',
        title: 'React 19 Concurrent Features',
        addedAt: Date.now(),
        progress: 40,
        agentSummary: 'Explains useTransition and how to keep the UI responsive during expensive renders.',
        url: 'https://react.dev/reference/react/useTransition',
        domain: 'react.dev'
      },
      {
        id: '3',
        type: 'video',
        title: 'CS224N Lecture 1: Word Vectors',
        addedAt: Date.now(),
        progress: 20,
        agentSummary: 'Foundational concepts of NLP and word embeddings using Word2Vec.',
        duration: 4800,
        currentTimestamp: 960
      }
    ]
    setSources(dummySources)
  }, [setSources])

  // Layout Controls (Floating in bottom left or inside the App)
  // We will float them at the bottom left to not interfere with the panels
  const floatingControls = (
    <div style={{
      position: 'fixed',
      bottom: '1rem',
      left: '1rem',
      display: 'flex',
      gap: '0.5rem',
      zIndex: 50,
      background: 'var(--glass-panel-bg)',
      padding: '0.5rem',
      borderRadius: '8px',
      border: 'var(--crystal-border)',
      backdropFilter: 'var(--glass-blur)'
    }}>
      {(['STANDARD', 'BUILDING', 'DEEP_READ', 'DEBATE'] as WorkspaceStage[]).map(stage => (
        <button 
          key={stage}
          onClick={() => setWorkspaceStage(stage)}
          style={{
            background: currentStage === stage ? 'var(--color-brand-aurora)' : 'transparent',
            color: currentStage === stage ? 'var(--canvas-bg)' : 'var(--text-secondary)',
            border: 'none',
            borderRadius: '4px',
            padding: '0.25rem 0.5rem',
            fontSize: '0.75rem',
            fontFamily: 'var(--font-mono)',
            cursor: 'pointer'
          }}
        >
          {stage}
        </button>
      ))}
    </div>
  )

  return (
    <>
      <LayoutContainer
        leftPanel={<SourcesPanel />}
        middlePanel={<ViewerPanel />}
        rightPanel={<ChatPanel />}
      />
      {floatingControls}
    </>
  )
}

export default App
