import { useCallback, useState } from 'react'
import type { BlobNode } from '../types'
import type { CodeViewerFile } from '../components/CodeViewer'

interface UseCodeViewerResult {
  open: boolean
  loading: boolean
  error: string | null
  file: CodeViewerFile | null
  title: string
  viewNode: (node: BlobNode, root: string) => void
  close: () => void
}

export function useCodeViewer(): UseCodeViewerResult {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [file, setFile] = useState<CodeViewerFile | null>(null)
  const [title, setTitle] = useState('Source')

  const close = useCallback(() => {
    setOpen(false)
  }, [])

  const viewNode = useCallback(async (node: BlobNode, root: string) => {
    setOpen(true)
    setLoading(true)
    setError(null)
    setFile(null)
    setTitle(node.label)

    try {
      const res = await fetch('/api/file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ root, path: node.path }),
      })
      const data = (await res.json()) as {
        content?: string
        path?: string
        language?: string
        truncated?: boolean
        error?: string
      }
      if (!res.ok) {
        throw new Error(data.error ?? `Could not open ${node.path}`)
      }
      setFile({
        path: data.path ?? node.path,
        content: data.content ?? '',
        language: data.language ?? 'txt',
        truncated: data.truncated,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open file')
    } finally {
      setLoading(false)
    }
  }, [])

  return { open, loading, error, file, title, viewNode, close }
}
