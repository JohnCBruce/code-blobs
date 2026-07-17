import { useEffect, useId, useRef } from 'react'

export interface CodeViewerFile {
  path: string
  content: string
  language: string
  truncated?: boolean
}

interface CodeViewerProps {
  open: boolean
  loading: boolean
  error: string | null
  file: CodeViewerFile | null
  title?: string
  onClose: () => void
}

export function CodeViewer({ open, loading, error, file, title, onClose }: CodeViewerProps) {
  const titleId = useId()
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])

  if (!open) return null

  const lines = file?.content.split(/\r?\n/) ?? []

  return (
    <div className="code-viewer-root" role="presentation" onMouseDown={onClose}>
      <div
        className="code-viewer"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header className="code-viewer__head">
          <div>
            <p className="code-viewer__kicker">Code viewer</p>
            <h2 id={titleId}>{title ?? file?.path ?? 'Source'}</h2>
            {file?.path && title && <p className="code-viewer__path">{file.path}</p>}
          </div>
          <button
            ref={closeRef}
            type="button"
            className="code-viewer__close"
            onClick={onClose}
            aria-label="Close code viewer"
          >
            Close
          </button>
        </header>

        <div className="code-viewer__body">
          {loading && <p className="code-viewer__status">Loading source…</p>}
          {!loading && error && <p className="code-viewer__status is-error">{error}</p>}
          {!loading && !error && file && (
            <>
              {file.truncated && (
                <p className="code-viewer__banner">Showing the first part of a large file</p>
              )}
              <div className="code-viewer__scroll">
                <pre className={`code-viewer__pre lang-${file.language}`}>
                  <code>
                    {lines.map((line, i) => (
                      <span className="code-line" key={`L${i + 1}`}>
                        <span className="code-gutter" aria-hidden>
                          {i + 1}
                        </span>
                        <span className="code-text">{line.length ? line : ' '}</span>
                      </span>
                    ))}
                  </code>
                </pre>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
