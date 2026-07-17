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

interface RoadMapProps {
  graph: CodeGraph
  selectedId: string | null
  onSelect: (node: BlobNode | null) => void
  onViewCode: (node: BlobNode) => void
}

interface LaidNode {
  node: BlobNode
  x: number
  y: number
  w: number
  h: number
}

function layout(
  nodes: BlobNode[],
  width: number,
  height: number,
): LaidNode[] {
  const byKind = new Map<BlobKind, BlobNode[]>()
  for (const k of LANE_ORDER) byKind.set(k, [])
  for (const n of nodes) (byKind.get(n.kind) ?? byKind.get('other')!).push(n)

  const lanes = LANE_ORDER.filter((k) => (byKind.get(k)?.length ?? 0) > 0)
  const padX = 80
  const padY = 72
  const cardW = 132
  const cardH = 64
  const colGap = Math.max(160, (width - padX * 2) / Math.max(lanes.length, 1))

  const laid: LaidNode[] = []
  lanes.forEach((kind, li) => {
    const group = [...(byKind.get(kind) ?? [])].sort((a, b) => a.label.localeCompare(b.label))
    const span = Math.max(group.length, 1)
    const rowGap = Math.max(88, (height - padY * 2) / span)
    group.forEach((node, ri) => {
      laid.push({
        node,
        x: padX + colGap * (li + 0.5) - cardW / 2,
        y: padY + rowGap * (ri + 0.5) - cardH / 2,
        w: cardW,
        h: cardH,
      })
    })
  })
  return laid
}

/** Road-style orthogonal path between block centers */
function roadPath(
  a: LaidNode,
  b: LaidNode,
  nudge: number,
): string {
  const x1 = a.x + a.w / 2
  const y1 = a.y + a.h / 2
  const x2 = b.x + b.w / 2
  const y2 = b.y + b.h / 2
  const midX = (x1 + x2) / 2 + nudge
  return `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}`
}

export function RoadMap({ graph, selectedId, onSelect, onViewCode }: RoadMapProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 960, h: 640 })
  const [hoverId, setHoverId] = useState<string | null>(null)

  const laid = useMemo(() => layout(graph.nodes, size.w, size.h), [graph.nodes, size])

  const byId = useMemo(() => {
    const m = new Map<string, LaidNode>()
    for (const n of laid) m.set(n.node.id, n)
    return m
  }, [laid])

  const lanes = useMemo(() => {
    const present = new Set(graph.nodes.map((n) => n.kind))
    return LANE_ORDER.filter((k) => present.has(k))
  }, [graph.nodes])

  const relatedIds = useMemo(() => {
    if (!selectedId) return null
    const ids = new Set<string>([selectedId])
    for (const e of graph.edges) {
      if (e.source === selectedId || e.target === selectedId) {
        ids.add(e.source)
        ids.add(e.target)
      }
    }
    return ids
  }, [graph.edges, selectedId])

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setSize({ w: Math.max(480, width), h: Math.max(400, height) })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const roads = useMemo(() => {
    return graph.edges
      .map((e, i) => {
        const a = byId.get(e.source)
        const b = byId.get(e.target)
        if (!a || !b) return null
        const active =
          !selectedId || e.source === selectedId || e.target === selectedId
        const outbound = e.source === selectedId
        return {
          edge: e,
          d: roadPath(a, b, ((i % 5) - 2) * 10),
          active,
          outbound,
          dimmed: Boolean(selectedId) && !active,
        }
      })
      .filter(Boolean) as {
      edge: BlobEdge
      d: string
      active: boolean
      outbound: boolean
      dimmed: boolean
    }[]
  }, [graph.edges, byId, selectedId])

  const pick = (clientX: number, clientY: number): LaidNode | null => {
    const el = wrapRef.current
    if (!el) return null
    const rect = el.getBoundingClientRect()
    const x = clientX - rect.left
    const y = clientY - rect.top
    for (const n of laid) {
      if (x >= n.x && x <= n.x + n.w && y >= n.y && y <= n.y + n.h) return n
    }
    return null
  }

  return (
    <div className="road-wrap">
      <div className="road-legend">
        {lanes.map((kind) => (
          <span key={kind} className="legend-item">
            <span
              className="legend-swatch legend-swatch--square"
              style={{ background: colorForKind(kind).fill }}
            />
            {kindLabel(kind)}
          </span>
        ))}
        <span className="road-legend__hint">Roads = import routes · click a block · right-click for code</span>
      </div>

      <div
        className="road-stage"
        ref={wrapRef}
        onMouseMove={(e) => {
          const n = pick(e.clientX, e.clientY)
          setHoverId(n?.node.id ?? null)
        }}
        onMouseLeave={() => setHoverId(null)}
        onClick={(e) => {
          const n = pick(e.clientX, e.clientY)
          if (!n) {
            onSelect(null)
            return
          }
          onSelect(n.node.id === selectedId ? null : n.node)
        }}
        onContextMenu={(e) => {
          e.preventDefault()
          const n = pick(e.clientX, e.clientY)
          if (!n) return
          onSelect(n.node)
          onViewCode(n.node)
        }}
        style={{ cursor: hoverId ? 'pointer' : 'default' }}
      >
        <svg className="road-svg" width={size.w} height={size.h} aria-hidden>
          {/* lane road beds (vertical avenues) */}
          {lanes.map((kind, i) => {
            const colGap = Math.max(160, (size.w - 160) / Math.max(lanes.length, 1))
            const x = 80 + colGap * (i + 0.5)
            return (
              <g key={`ave-${kind}`}>
                <line
                  x1={x}
                  y1={48}
                  x2={x}
                  y2={size.h - 36}
                  className="road-avenue"
                />
                <text x={x} y={28} className="road-avenue-label">
                  {kindLabel(kind)}
                </text>
              </g>
            )
          })}

          {/* connection roads */}
          {roads.map((r) => (
            <g key={r.edge.id} className={r.dimmed ? 'road-dim' : undefined}>
              <path d={r.d} className="road-bed" />
              <path
                d={r.d}
                className={[
                  'road-surface',
                  r.active && selectedId
                    ? r.outbound
                      ? 'road-surface--out'
                      : 'road-surface--in'
                    : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              />
              <path d={r.d} className="road-dash" />
            </g>
          ))}
        </svg>

        {/* city blocks */}
        {laid.map((n) => {
          const selected = n.node.id === selectedId
          const hovered = n.node.id === hoverId
          const dimmed = Boolean(relatedIds) && !relatedIds!.has(n.node.id)
          const { fill } = colorForKind(n.node.kind)
          return (
            <div
              key={n.node.id}
              className={[
                'road-block',
                selected ? 'is-selected' : '',
                hovered ? 'is-hovered' : '',
                dimmed ? 'is-dimmed' : '',
                n.node.pulse ? 'is-pulse' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              style={{
                left: n.x,
                top: n.y,
                width: n.w,
                height: n.h,
                ['--block-accent' as string]: fill,
              }}
            >
              <span className="road-block__kind">{kindLabel(n.node.kind)}</span>
              <span className="road-block__name">{n.node.label}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
