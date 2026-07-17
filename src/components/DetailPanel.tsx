import type { BlobNode } from '../types'
import { colorForKind, kindLabel } from '../lib/classify'

interface DetailPanelProps {
  node: BlobNode | null
  connectedIds: string[]
  onViewCode?: () => void
}

export function DetailPanel({ node, connectedIds, onViewCode }: DetailPanelProps) {
  if (!node) {
    return (
      <aside className="detail-panel detail-panel--empty">
        <p className="detail-kicker">Inspect</p>
        <h2>Follow the roads</h2>
        <p className="detail-lede">
          Each block is a module. Roads are import routes between them. Click a block to highlight
          its roads — right-click to open the source.
        </p>
      </aside>
    )
  }

  const { fill } = colorForKind(node.kind)

  return (
    <aside className="detail-panel" style={{ ['--accent' as string]: fill }}>
      <p className="detail-kicker">{kindLabel(node.kind)} layer</p>
      <h2>{node.label}</h2>
      <p className="detail-path">{node.path}</p>
      <p className="detail-lede">{node.summary}</p>

      {onViewCode && (
        <button type="button" className="view-code-btn" onClick={onViewCode}>
          View code
        </button>
      )}

      <div className="detail-meta">
        <div>
          <span className="meta-label">Lines</span>
          <strong>{node.lines}</strong>
        </div>
        <div>
          <span className="meta-label">Imports</span>
          <strong>{node.imports.length}</strong>
        </div>
        <div>
          <span className="meta-label">Exports</span>
          <strong>{node.exports.length}</strong>
        </div>
      </div>

      {node.exports.length > 0 && (
        <section className="detail-section">
          <h3>Exports</h3>
          <ul>
            {node.exports.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </section>
      )}

      {node.imports.length > 0 && (
        <section className="detail-section">
          <h3>Wires to</h3>
          <ul>
            {node.imports.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </section>
      )}

      {connectedIds.length > 0 && (
        <section className="detail-section">
          <h3>Connected modules</h3>
          <ul>
            {connectedIds.map((id) => (
              <li key={id}>{id}</li>
            ))}
          </ul>
        </section>
      )}
    </aside>
  )
}
