import { useEffect, useMemo, useRef, useState } from 'react'
import type { BlobEdge, BlobKind, BlobNode, CodeGraph } from '../types'
import { colorForKind, kindLabel } from '../lib/classify'

const LANE_ORDER: BlobKind[] = [
  'entry',
  'ui',
  'logic',
  'data',
  'util',
  'config',
  'test',
  'other',
]

interface StructureMapProps {
  graph: CodeGraph
  selectedId: string | null
  onSelect: (node: BlobNode | null) => void
  onViewCode: (node: BlobNode) => void
}

interface NodeBox {
  id: string
  x: number
  y: number
  w: number
  h: number
  cx: number
  cy: number
  midRight: { x: number; y: number }
  midLeft: { x: number; y: number }
}

function elbowPath(a: NodeBox, b: NodeBox): string {
  const x1 = a.midRight.x
  const y1 = a.midRight.y
  const x2 = b.midLeft.x
  const y2 = b.midLeft.y
  const midX = (x1 + x2) / 2
  return `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}`
}

export function StructureMap({ graph, selectedId, onSelect, onViewCode }: StructureMapProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const [boxes, setBoxes] = useState<Map<string, NodeBox>>(new Map())
  const [canvasSize, setCanvasSize] = useState({ w: 800, h: 600 })

  const lanes = useMemo(() => {
    const byKind = new Map<BlobKind, BlobNode[]>()
    for (const kind of LANE_ORDER) byKind.set(kind, [])
    for (const node of graph.nodes) {
      ;(byKind.get(node.kind) ?? byKind.get('other')!).push(node)
    }
    return LANE_ORDER.filter((k) => (byKind.get(k)?.length ?? 0) > 0).map((kind) => ({
      kind,
      nodes: [...(byKind.get(kind) ?? [])].sort((a, b) => a.label.localeCompare(b.label)),
    }))
  }, [graph.nodes])

  const related = useMemo(() => {
    if (!selectedId) return { ids: new Set<string>(), edges: [] as BlobEdge[] }
    const ids = new Set<string>([selectedId])
    const edges: BlobEdge[] = []
    for (const e of graph.edges) {
      if (e.source === selectedId || e.target === selectedId) {
        edges.push(e)
        ids.add(e.source)
        ids.add(e.target)
      }
    }
    return { ids, edges }
  }, [graph.edges, selectedId])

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
        x,
        y,
        w: r.width,
        h: r.height,
        cx: x + r.width / 2,
        cy: y + r.height / 2,
        midRight: { x: x + r.width, y: y + r.height / 2 },
        midLeft: { x, y: y + r.height / 2 },
      })
    }
    setBoxes(next)
  }

  useEffect(() => {
    const frame = requestAnimationFrame(measure)
    const el = wrapRef.current
    const stage = stageRef.current
    if (!el) return () => cancelAnimationFrame(frame)
    const ro = new ResizeObserver(() => measure())
    ro.observe(el)
    if (stage) ro.observe(stage)
    window.addEventListener('resize', measure)
    stage?.addEventListener('scroll', measure)
    return () => {
      cancelAnimationFrame(frame)
      ro.disconnect()
      window.removeEventListener('resize', measure)
      stage?.removeEventListener('scroll', measure)
    }
  }, [lanes, selectedId, graph])

  const edgePaths = useMemo(() => {
    const edges = selectedId ? related.edges : graph.edges
    return edges
      .map((e) => {
        const a = boxes.get(e.source)
        const b = boxes.get(e.target)
        if (!a || !b) return null
        const active =
          selectedId != null && (e.source === selectedId || e.target === selectedId)
        return {
          id: e.id,
          d: elbowPath(a, b),
          active,
          outbound: e.source === selectedId,
        }
      })
      .filter(Boolean) as {
      id: string
      d: string
      active: boolean
      outbound: boolean
    }[]
  }, [boxes, graph.edges, related.edges, selectedId])

  return (
    <div className="structure-wrap" ref={wrapRef}>
      <div className="map-toolbar">
        <div className="structure-legend" aria-hidden>
          {lanes.map(({ kind }) => (
            <span key={kind} className="legend-item">
              <span className="legend-swatch legend-swatch--square" style={{ background: colorForKind(kind).fill }} />
              {kindLabel(kind)}
            </span>
          ))}
        </div>
        <p className="map-hint-inline">Click a card · right-click for source</p>
      </div>

      <div
        className="structure-stage"
        ref={stageRef}
        onClick={(e) => {
          if (e.target === e.currentTarget) onSelect(null)
        }}
      >
        <svg
          className="structure-wires"
          width={canvasSize.w}
          height={canvasSize.h}
          viewBox={`0 0 ${canvasSize.w} ${canvasSize.h}`}
          aria-hidden
        >
          {edgePaths.map((p) => (
            <path
              key={p.id}
              d={p.d}
              className={[
                'wire',
                p.active ? (p.outbound ? 'wire--out' : 'wire--in') : 'wire--base',
              ].join(' ')}
            />
          ))}
        </svg>

        <div className="structure-lanes">
          {lanes.map((lane, laneIndex) => (
            <section
              key={lane.kind}
              className="lane"
              style={{ ['--lane-accent' as string]: colorForKind(lane.kind).fill }}
              aria-label={`${kindLabel(lane.kind)} layer`}
            >
              <header className="lane-head">
                <span className="lane-index">{String(laneIndex + 1).padStart(2, '0')}</span>
                <div>
                  <h3>{kindLabel(lane.kind)}</h3>
                  <p>{lane.nodes.length} modules</p>
                </div>
              </header>

              <div className="lane-tiles">
                {lane.nodes.map((node) => {
                  const isSelected = node.id === selectedId
                  const isRelated = related.ids.has(node.id)
                  const dimmed = Boolean(selectedId) && !isRelated
                  return (
                    <button
                      key={node.id}
                      type="button"
                      data-node-id={node.id}
                      title={`${node.path} · right-click to view code`}
                      className={[
                        'module-card',
                        isSelected ? 'is-selected' : '',
                        isRelated && !isSelected ? 'is-related' : '',
                        dimmed ? 'is-dimmed' : '',
                        node.pulse ? 'is-pulse' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      onClick={(e) => {
                        e.stopPropagation()
                        onSelect(isSelected ? null : node)
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault()
                        e.stopPropagation()
                        onSelect(node)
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
                      <span className="module-card__meta">
                        <span>{node.imports.length} imports</span>
                        <span className="dot" aria-hidden />
                        <span>{node.exports.length} exports</span>
                        <span className="dot" aria-hidden />
                        <span>{node.lines} lines</span>
                      </span>
                    </button>
                  )
                })}
              </div>
            </section>
          ))}
        </div>
      </div>

      <p className="structure-hint">
        {selectedId ? (
          <>
            <span className="hint-key out">Blue</span> routes out ·{' '}
            <span className="hint-key in">Green</span> routes in
          </>
        ) : (
          'Square cards by layer — routes show how modules connect'
        )}
      </p>
    </div>
  )
}
