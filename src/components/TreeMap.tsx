import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { BlobEdge, BlobNode, CodeGraph } from '../types'
import { colorForKind, kindLabel } from '../lib/classify'

interface TreeMapProps {
  graph: CodeGraph
  selectedId: string | null
  onSelect: (node: BlobNode | null) => void
  onViewCode: (node: BlobNode) => void
}

interface TreeDir {
  type: 'dir'
  name: string
  path: string
  children: TreeItem[]
}

interface TreeFile {
  type: 'file'
  name: string
  path: string
  node: BlobNode
}

type TreeItem = TreeDir | TreeFile

interface NodeBox {
  id: string
  midLeft: { x: number; y: number }
  midRight: { x: number; y: number }
  cx: number
  cy: number
}

function buildTree(nodes: BlobNode[]): TreeItem[] {
  const root: TreeDir = { type: 'dir', name: '', path: '', children: [] }

  const ensureDir = (parts: string[]): TreeDir => {
    let cur = root
    let acc = ''
    for (const part of parts) {
      acc = acc ? `${acc}/${part}` : part
      let next = cur.children.find((c): c is TreeDir => c.type === 'dir' && c.name === part)
      if (!next) {
        next = { type: 'dir', name: part, path: acc, children: [] }
        cur.children.push(next)
      }
      cur = next
    }
    return cur
  }

  for (const node of nodes) {
    const parts = node.path.replace(/\\/g, '/').split('/')
    const fileName = parts.pop()!
    const dir = parts.length ? ensureDir(parts) : root
    dir.children.push({ type: 'file', name: fileName, path: node.path, node })
  }

  const sortItems = (items: TreeItem[]) => {
    items.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'dir' ? -1 : 1
      return a.name.localeCompare(b.name)
    })
    for (const item of items) {
      if (item.type === 'dir') sortItems(item.children)
    }
  }

  sortItems(root.children)
  return root.children
}

function collectExpanded(items: TreeItem[], depth = 0, into: Set<string> = new Set()): Set<string> {
  for (const item of items) {
    if (item.type === 'dir') {
      if (depth < 2) into.add(item.path)
      collectExpanded(item.children, depth + 1, into)
    }
  }
  return into
}

function elbow(a: { x: number; y: number }, b: { x: number; y: number }): string {
  const midX = (a.x + b.x) / 2
  return `M ${a.x} ${a.y} L ${midX} ${a.y} L ${midX} ${b.y} L ${b.x} ${b.y}`
}

export function TreeMap({ graph, selectedId, onSelect, onViewCode }: TreeMapProps) {
  const tree = useMemo(() => buildTree(graph.nodes), [graph.nodes])
  const [expanded, setExpanded] = useState<Set<string>>(() => collectExpanded(buildTree(graph.nodes)))
  const [query, setQuery] = useState('')
  const stageRef = useRef<HTMLDivElement>(null)
  const [boxes, setBoxes] = useState<Map<string, NodeBox>>(new Map())
  const [canvasSize, setCanvasSize] = useState({ w: 700, h: 480 })

  const nodeById = useMemo(() => {
    const m = new Map<string, BlobNode>()
    for (const n of graph.nodes) m.set(n.id, n)
    return m
  }, [graph.nodes])

  const selected = selectedId ? nodeById.get(selectedId) ?? null : null

  // Keep folders for a selected file expanded
  useEffect(() => {
    if (!selected) return
    const parts = selected.path.replace(/\\/g, '/').split('/')
    parts.pop()
    setExpanded((prev) => {
      const next = new Set(prev)
      let acc = ''
      for (const part of parts) {
        acc = acc ? `${acc}/${part}` : part
        next.add(acc)
      }
      return next
    })
  }, [selected?.path])

  useEffect(() => {
    setExpanded(collectExpanded(tree))
  }, [graph.root])

  const links = useMemo(() => {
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
      imports: [...importIds].map((id) => nodeById.get(id)!).filter(Boolean),
      dependents: [...dependentIds].map((id) => nodeById.get(id)!).filter(Boolean),
      edges,
    }
  }, [selected, graph.edges, nodeById])

  const measure = () => {
    const stage = stageRef.current
    if (!stage) return
    const rect = stage.getBoundingClientRect()
    setCanvasSize({
      w: Math.max(stage.scrollWidth, stage.clientWidth),
      h: Math.max(stage.scrollHeight, stage.clientHeight),
    })
    const next = new Map<string, NodeBox>()
    for (const el of stage.querySelectorAll<HTMLElement>('[data-node-id]')) {
      const id = el.dataset.nodeId
      if (!id) continue
      const r = el.getBoundingClientRect()
      const x = r.left - rect.left + stage.scrollLeft
      const y = r.top - rect.top + stage.scrollTop
      next.set(id, {
        id,
        midLeft: { x, y: y + r.height / 2 },
        midRight: { x: x + r.width, y: y + r.height / 2 },
        cx: x + r.width / 2,
        cy: y + r.height / 2,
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
    return () => {
      cancelAnimationFrame(frame)
      ro.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [selected, links.imports, links.dependents])

  const paths = useMemo(() => {
    if (!selected) return []
    const focus = boxes.get(selected.id)
    if (!focus) return []
    return links.edges
      .map((e) => {
        const otherId = e.source === selected.id ? e.target : e.source
        const other = boxes.get(otherId)
        if (!other) return null
        const outbound = e.source === selected.id
        if (outbound) {
          return { id: e.id, d: elbow(focus.midRight, other.midLeft), kind: 'out' as const }
        }
        return { id: e.id, d: elbow(other.midRight, focus.midLeft), kind: 'in' as const }
      })
      .filter(Boolean) as { id: string; d: string; kind: 'out' | 'in' }[]
  }, [boxes, links.edges, selected])

  const toggleDir = (path: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

  const q = query.trim().toLowerCase()

  const renderItems = (items: TreeItem[], depth: number): ReactNode[] => {
    const out: ReactNode[] = []
    for (const item of items) {
      if (item.type === 'dir') {
        const isOpen = expanded.has(item.path) || Boolean(q)
        const childNodes = renderItems(item.children, depth + 1)
        if (q && childNodes.length === 0) continue
        out.push(
          <li key={`d:${item.path}`} className="tree-dir">
            <button
              type="button"
              className="tree-dir__btn"
              style={{ paddingLeft: 8 + depth * 14 }}
              onClick={() => toggleDir(item.path)}
              aria-expanded={isOpen}
            >
              <span className="tree-chevron" data-open={isOpen ? '1' : '0'} aria-hidden />
              <span className="tree-dir__name">{item.name || '/'}</span>
            </button>
            {isOpen && <ul className="tree-children">{childNodes}</ul>}
          </li>,
        )
      } else {
        if (
          q &&
          !item.node.label.toLowerCase().includes(q) &&
          !item.node.path.toLowerCase().includes(q)
        ) {
          continue
        }
        const active = item.node.id === selectedId
        out.push(
          <li key={`f:${item.path}`}>
            <button
              type="button"
              className={`tree-file ${active ? 'is-active' : ''}`}
              style={{ paddingLeft: 22 + depth * 14 }}
              onClick={() => onSelect(item.node)}
              onContextMenu={(e) => {
                e.preventDefault()
                onSelect(item.node)
                onViewCode(item.node)
              }}
            >
              <span
                className="tree-file__dot"
                style={{ background: colorForKind(item.node.kind).fill }}
                aria-hidden
              />
              <span className="tree-file__name">{item.name}</span>
              <span className="tree-file__kind">{kindLabel(item.node.kind)}</span>
            </button>
          </li>,
        )
      }
    }
    return out
  }

  return (
    <div className="tree-wrap">
      <aside className="tree-pane">
        <div className="tree-pane__head">
          <h3>Project tree</h3>
          <p>{graph.nodes.length} files</p>
        </div>
        <label className="hood-search">
          <span className="sr-only">Filter files</span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter files…"
            spellCheck={false}
          />
        </label>
        <ul className="tree-root">{renderItems(tree, 0)}</ul>
      </aside>

      <div className="tree-links">
        {!selected ? (
          <div className="hood-empty">
            <p className="hood-empty__kicker">Tree + links</p>
            <h2>Select a file</h2>
            <p>
              Browse the project tree, then see how that file connects — what it imports and what
              imports it.
            </p>
          </div>
        ) : (
          <>
            <div className="hood-breadcrumb">
              <span>Selected</span>
              <strong>{selected.path}</strong>
              <button type="button" className="hood-clear" onClick={() => onSelect(null)}>
                Clear
              </button>
            </div>

            <div className="tree-stage" ref={stageRef}>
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

              <div className="tree-link-grid">
                <section className="hood-col">
                  <header className="hood-col__head">
                    <h3>Imports</h3>
                    <p>Used by this file</p>
                  </header>
                  <div className="hood-col__cards">
                    {links.imports.length === 0 && (
                      <p className="hood-col__empty">No local imports</p>
                    )}
                    {links.imports.map((node) => (
                      <LinkCard
                        key={node.id}
                        node={node}
                        onSelect={onSelect}
                        onViewCode={onViewCode}
                      />
                    ))}
                  </div>
                </section>

                <section className="hood-col hood-col--focus">
                  <header className="hood-col__head">
                    <h3>File</h3>
                    <p>{kindLabel(selected.kind)}</p>
                  </header>
                  <div
                    data-node-id={selected.id}
                    className="module-card module-card--focus is-selected"
                    style={{ ['--lane-accent' as string]: colorForKind(selected.kind).fill }}
                    onContextMenu={(e) => {
                      e.preventDefault()
                      onViewCode(selected)
                    }}
                  >
                    <span className="module-card__accent" aria-hidden />
                    <span className="module-card__top">
                      <span className="module-card__kind">{kindLabel(selected.kind)}</span>
                      {selected.pulse && <span className="module-card__live">updated</span>}
                    </span>
                    <span className="module-card__name">{selected.label}</span>
                    <span className="module-card__path">{selected.path}</span>
                    <p className="module-card__summary">{selected.summary}</p>
                    <span className="module-card__meta">
                      <span>{links.imports.length} imports</span>
                      <span className="dot" aria-hidden />
                      <span>{links.dependents.length} used by</span>
                      <span className="dot" aria-hidden />
                      <span>{selected.lines} lines</span>
                    </span>
                    <button
                      type="button"
                      className="view-code-btn view-code-btn--inline"
                      onClick={() => onViewCode(selected)}
                    >
                      View code
                    </button>
                  </div>
                </section>

                <section className="hood-col">
                  <header className="hood-col__head">
                    <h3>Used by</h3>
                    <p>Files that import this</p>
                  </header>
                  <div className="hood-col__cards">
                    {links.dependents.length === 0 && (
                      <p className="hood-col__empty">No dependents</p>
                    )}
                    {links.dependents.map((node) => (
                      <LinkCard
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
              <span className="hint-key out">Blue</span> = imports ·{' '}
              <span className="hint-key in">Green</span> = used by · click a link card to jump in the
              tree
            </p>
          </>
        )}
      </div>
    </div>
  )
}

function LinkCard({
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
