import { useEffect, useMemo, useRef, useState } from 'react'
import type { BlobEdge, BlobNode, CodeGraph } from '../types'
import { colorForKind, kindLabel } from '../lib/classify'

interface NeighborhoodMapProps {
  graph: CodeGraph
  selectedId: string | null
  onSelect: (node: BlobNode | null) => void
  onViewCode: (node: BlobNode) => void
}

interface NodeBox {
  id: string
  midLeft: { x: number; y: number }
  midRight: { x: number; y: number }
}

function elbow(a: { x: number; y: number }, b: { x: number; y: number }): string {
  const midX = (a.x + b.x) / 2
  return `M ${a.x} ${a.y} L ${midX} ${a.y} L ${midX} ${b.y} L ${b.x} ${b.y}`
}

export function NeighborhoodMap({
  graph,
  selectedId,
  onSelect,
  onViewCode,
}: NeighborhoodMapProps) {
  const [query, setQuery] = useState('')
  const stageRef = useRef<HTMLDivElement>(null)
  const [boxes, setBoxes] = useState<Map<string, NodeBox>>(new Map())
  const [canvasSize, setCanvasSize] = useState({ w: 800, h: 500 })

  const nodeById = useMemo(() => {
    const m = new Map<string, BlobNode>()
    for (const n of graph.nodes) m.set(n.id, n)
    return m
  }, [graph.nodes])

  const selected = selectedId ? nodeById.get(selectedId) ?? null : null

  const neighborhood = useMemo(() => {
    if (!selected) return { imports: [] as BlobNode[], dependents: [] as BlobNode[], edges: [] as BlobEdge[] }

    const importIds = new Set<string>()
    const dependentIds = new Set<string>()
    const edges: BlobEdge[] = []

    for (const e of graph.edges) {
      if (e.source === selected.id) {
        importIds.add(e.target)
        edges.push(e)
      } else if (e.target === selected.id) {
        dependentIds.add(e.source)
        edges.push(e)
      }
    }

    return {
      imports: [...importIds]
        .map((id) => nodeById.get(id))
        .filter(Boolean)
        .sort((a, b) => a!.label.localeCompare(b!.label)) as BlobNode[],
      dependents: [...dependentIds]
        .map((id) => nodeById.get(id))
        .filter(Boolean)
        .sort((a, b) => a!.label.localeCompare(b!.label)) as BlobNode[],
      edges,
    }
  }, [selected, graph.edges, nodeById])

  const filteredList = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = [...graph.nodes].sort((a, b) => a.path.localeCompare(b.path))
    if (!q) return list
    return list.filter(
      (n) =>
        n.label.toLowerCase().includes(q) ||
        n.path.toLowerCase().includes(q) ||
        n.kind.toLowerCase().includes(q),
    )
  }, [graph.nodes, query])

  const measure = () => {
    const stage = stageRef.current
    if (!stage) return
    const stageRect = stage.getBoundingClientRect()
    setCanvasSize({
      w: Math.max(stage.scrollWidth, stage.clientWidth),
      h: Math.max(stage.scrollHeight, stage.clientHeight),
    })
    const next = new Map<string, NodeBox>()
    for (const el of stage.querySelectorAll<HTMLElement>('[data-node-id]')) {
      const id = el.dataset.nodeId
      if (!id) continue
      const r = el.getBoundingClientRect()
      const x = r.left - stageRect.left + stage.scrollLeft
      const y = r.top - stageRect.top + stage.scrollTop
      next.set(id, {
        id,
        midLeft: { x, y: y + r.height / 2 },
        midRight: { x: x + r.width, y: y + r.height / 2 },
      })
    }
    setBoxes(next)
  }

  useEffect(() => {
    const frame = requestAnimationFrame(measure)
    const stage = stageRef.current
    const ro = new ResizeObserver(() => measure())
    if (stage) ro.observe(stage)
    window.addEventListener('resize', measure)
    stage?.addEventListener('scroll', measure)
    return () => {
      cancelAnimationFrame(frame)
      ro.disconnect()
      window.removeEventListener('resize', measure)
      stage?.removeEventListener('scroll', measure)
    }
  }, [selected, neighborhood.imports, neighborhood.dependents, graph])

  const paths = useMemo(() => {
    if (!selected) return []
    const focus = boxes.get(selected.id)
    if (!focus) return []
    return neighborhood.edges
      .map((e) => {
        const otherId = e.source === selected.id ? e.target : e.source
        const other = boxes.get(otherId)
        if (!other) return null
        const outbound = e.source === selected.id
        // outbound: focus → import (right of focus to left of import? imports are on LEFT)
        // Layout: imports LEFT, focus CENTER, dependents RIGHT
        // edge source→target means source imports target
        // So selected → import means selected imports that module → line from focus.left to import.right
        // dependent → selected means dependent imports selected → line from dependent.right to focus.left
        if (outbound) {
          // selected imports other (other sits on the left)
          return {
            id: e.id,
            d: elbow(focus.midLeft, other.midRight),
            kind: 'out' as const,
          }
        }
        // other imports selected (other sits on the right)
        return {
          id: e.id,
          d: elbow(other.midLeft, focus.midRight),
          kind: 'in' as const,
        }
      })
      .filter(Boolean) as { id: string; d: string; kind: 'out' | 'in' }[]
  }, [boxes, neighborhood.edges, selected])

  return (
    <div className="hood-wrap">
      <aside className="hood-picker">
        <div className="hood-picker__head">
          <h3>Modules</h3>
          <p>{graph.nodes.length} total</p>
        </div>
        <label className="hood-search">
          <span className="sr-only">Filter modules</span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by name or path…"
            spellCheck={false}
          />
        </label>
        <ul className="hood-list">
          {filteredList.map((node) => (
            <li key={node.id}>
              <button
                type="button"
                className={node.id === selectedId ? 'is-active' : ''}
                onClick={() => onSelect(node)}
                onContextMenu={(e) => {
                  e.preventDefault()
                  onSelect(node)
                  onViewCode(node)
                }}
              >
                <span
                  className="hood-list__dot"
                  style={{ background: colorForKind(node.kind).fill }}
                  aria-hidden
                />
                <span className="hood-list__text">
                  <span className="hood-list__name">{node.label}</span>
                  <span className="hood-list__path">{node.path}</span>
                </span>
                <span className="hood-list__kind">{kindLabel(node.kind)}</span>
              </button>
            </li>
          ))}
          {filteredList.length === 0 && (
            <li className="hood-list__empty">No modules match</li>
          )}
        </ul>
      </aside>

      <div className="hood-main">
        {!selected ? (
          <div className="hood-empty">
            <p className="hood-empty__kicker">Neighborhood</p>
            <h2>Pick a module</h2>
            <p>
              Choose something from the list to see only what it imports and what imports it —
              less noise, clearer wiring.
            </p>
          </div>
        ) : (
          <>
            <div className="hood-breadcrumb">
              <span>Focus</span>
              <strong>{selected.path}</strong>
              <button type="button" className="hood-clear" onClick={() => onSelect(null)}>
                Clear
              </button>
            </div>

            <div className="hood-stage" ref={stageRef}>
              <svg
                className="hood-wires"
                width={canvasSize.w}
                height={canvasSize.h}
                viewBox={`0 0 ${canvasSize.w} ${canvasSize.h}`}
                aria-hidden
              >
                {paths.map((p) => (
                  <path
                    key={p.id}
                    d={p.d}
                    className={p.kind === 'out' ? 'wire wire--out' : 'wire wire--in'}
                  />
                ))}
              </svg>

              <div className="hood-cols">
                <section className="hood-col" aria-label="Imports">
                  <header className="hood-col__head">
                    <h3>Imports</h3>
                    <p>{neighborhood.imports.length} modules this file uses</p>
                  </header>
                  <div className="hood-col__cards">
                    {neighborhood.imports.length === 0 && (
                      <p className="hood-col__empty">No local imports</p>
                    )}
                    {neighborhood.imports.map((node) => (
                      <NeighborCard
                        key={node.id}
                        node={node}
                        onSelect={onSelect}
                        onViewCode={onViewCode}
                      />
                    ))}
                  </div>
                </section>

                <section className="hood-col hood-col--focus" aria-label="Focused module">
                  <header className="hood-col__head">
                    <h3>This module</h3>
                    <p>{kindLabel(selected.kind)} layer</p>
                  </header>
                  <div className="hood-col__cards">
                    <FocusCard
                      node={selected}
                      onViewCode={onViewCode}
                      importCount={neighborhood.imports.length}
                      dependentCount={neighborhood.dependents.length}
                    />
                  </div>
                </section>

                <section className="hood-col" aria-label="Dependents">
                  <header className="hood-col__head">
                    <h3>Used by</h3>
                    <p>{neighborhood.dependents.length} modules import this</p>
                  </header>
                  <div className="hood-col__cards">
                    {neighborhood.dependents.length === 0 && (
                      <p className="hood-col__empty">Nothing imports this yet</p>
                    )}
                    {neighborhood.dependents.map((node) => (
                      <NeighborCard
                        key={node.id}
                        node={node}
                        onSelect={onSelect}
                        onViewCode={onViewCode}
                      />
                    ))}
                  </div>
                </section>
              </div>
            </div>

            <p className="structure-hint">
              <span className="hint-key out">Blue</span> = this imports ·{' '}
              <span className="hint-key in">Green</span> = imported by · click a neighbor to refocus
            </p>
          </>
        )}
      </div>
    </div>
  )
}

function NeighborCard({
  node,
  onSelect,
  onViewCode,
}: {
  node: BlobNode
  onSelect: (node: BlobNode) => void
  onViewCode: (node: BlobNode) => void
}) {
  return (
    <button
      type="button"
      data-node-id={node.id}
      className="module-card module-card--compact"
      style={{ ['--lane-accent' as string]: colorForKind(node.kind).fill }}
      title={`${node.path} · click to focus · right-click for code`}
      onClick={() => onSelect(node)}
      onContextMenu={(e) => {
        e.preventDefault()
        onSelect(node)
        onViewCode(node)
      }}
    >
      <span className="module-card__accent" aria-hidden />
      <span className="module-card__kind">{kindLabel(node.kind)}</span>
      <span className="module-card__name">{node.label}</span>
      <span className="module-card__path">{node.path}</span>
    </button>
  )
}

function FocusCard({
  node,
  onViewCode,
  importCount,
  dependentCount,
}: {
  node: BlobNode
  onViewCode: (node: BlobNode) => void
  importCount: number
  dependentCount: number
}) {
  return (
    <div
      data-node-id={node.id}
      className="module-card module-card--focus is-selected"
      style={{ ['--lane-accent' as string]: colorForKind(node.kind).fill }}
      onContextMenu={(e) => {
        e.preventDefault()
        onViewCode(node)
      }}
    >
      <span className="module-card__accent" aria-hidden />
      <span className="module-card__top">
        <span className="module-card__kind">{kindLabel(node.kind)}</span>
        {node.pulse && <span className="module-card__live">updated</span>}
      </span>
      <span className="module-card__name">{node.label}</span>
      <span className="module-card__path">{node.path}</span>
      <p className="module-card__summary">{node.summary}</p>
      <span className="module-card__meta">
        <span>{importCount} imports</span>
        <span className="dot" aria-hidden />
        <span>{dependentCount} used by</span>
        <span className="dot" aria-hidden />
        <span>{node.lines} lines</span>
      </span>
      <button type="button" className="view-code-btn view-code-btn--inline" onClick={() => onViewCode(node)}>
        View code
      </button>
    </div>
  )
}
