import { useMemo, useState } from 'react'
import { RoadMap } from './components/RoadMap'
import { DetailPanel } from './components/DetailPanel'
import { Toolbar } from './components/Toolbar'
import { CodeViewer } from './components/CodeViewer'
import { useGraph } from './hooks/useGraph'
import { useCodeViewer } from './hooks/useCodeViewer'
import type { BlobNode } from './types'
import './styles.css'

export default function App() {
  const { graph, mode, status, connected, setMode, watchPath, projectPath } = useGraph()
  const [selected, setSelected] = useState<BlobNode | null>(null)
  const codeViewer = useCodeViewer()

  const connectedIds = useMemo(() => {
    if (!selected) return []
    const ids = new Set<string>()
    for (const e of graph.edges) {
      if (e.source === selected.id) ids.add(e.target)
      if (e.target === selected.id) ids.add(e.source)
    }
    return [...ids]
  }, [graph.edges, selected])

  const openCode = (node: BlobNode) => {
    codeViewer.viewNode(node, graph.root || projectPath)
  }

  return (
    <div className="app-shell">
      <Toolbar
        mode={mode}
        status={status}
        connected={connected}
        projectPath={projectPath}
        onDemo={() => {
          setMode('demo')
          setSelected(null)
        }}
        onWatch={(path) => {
          watchPath(path)
          setSelected(null)
        }}
      />
      <main className="workspace">
        <RoadMap
          graph={graph}
          selectedId={selected?.id ?? null}
          onSelect={setSelected}
          onViewCode={openCode}
        />
        <DetailPanel
          node={selected}
          connectedIds={connectedIds}
          onViewCode={selected ? () => openCode(selected) : undefined}
        />
      </main>
      <CodeViewer
        open={codeViewer.open}
        loading={codeViewer.loading}
        error={codeViewer.error}
        file={codeViewer.file}
        title={codeViewer.title}
        onClose={codeViewer.close}
      />
    </div>
  )
}
