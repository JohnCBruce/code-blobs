import { useState } from 'react'
import type { GraphMode } from '../hooks/useGraph'

interface ToolbarProps {
  mode: GraphMode
  status: string
  connected: boolean
  projectPath: string
  onDemo: () => void
  onWatch: (path: string) => void
}

export function Toolbar({
  mode,
  status,
  connected,
  projectPath,
  onDemo,
  onWatch,
}: ToolbarProps) {
  const [path, setPath] = useState(projectPath)

  return (
    <header className="toolbar">
      <div className="brand-block">
        <p className="brand">Code Blobs</p>
        <p className="brand-sub">Blocks and roads — how the code connects</p>
      </div>

      <div className="toolbar-controls">
        <div className="mode-toggle" role="group" aria-label="Mode">
          <button
            type="button"
            className={mode === 'demo' ? 'is-active' : ''}
            onClick={onDemo}
          >
            Demo
          </button>
          <button
            type="button"
            className={mode === 'live' ? 'is-active' : ''}
            onClick={() => onWatch(path || projectPath || '.')}
          >
            Live
          </button>
        </div>

        <form
          className="path-form"
          onSubmit={(e) => {
            e.preventDefault()
            onWatch(path)
          }}
        >
          <label className="sr-only" htmlFor="project-path">
            Project path
          </label>
          <input
            id="project-path"
            value={path}
            onChange={(e) => setPath(e.target.value)}
            placeholder="Paste a project folder path…"
            spellCheck={false}
          />
          <button type="submit">Watch</button>
        </form>
      </div>

      <div className="status-line" data-live={mode === 'live' && connected ? 'on' : 'off'}>
        <span className="status-dot" aria-hidden />
        <span>{status}</span>
      </div>
    </header>
  )
}
