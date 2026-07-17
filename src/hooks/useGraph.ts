import { useCallback, useEffect, useRef, useState } from 'react'
import type { CodeGraph, GraphMessage } from '../types'
import { demoGraph } from '../data/demoGraph'

export type GraphMode = 'demo' | 'live'

interface UseGraphResult {
  graph: CodeGraph
  mode: GraphMode
  status: string
  connected: boolean
  setMode: (mode: GraphMode) => void
  watchPath: (path: string) => void
  projectPath: string
}

export function useGraph(): UseGraphResult {
  const [mode, setModeState] = useState<GraphMode>('demo')
  const [graph, setGraph] = useState<CodeGraph>(demoGraph)
  const [status, setStatus] = useState('Demo map ready — click a blob')
  const [connected, setConnected] = useState(false)
  const [projectPath, setProjectPath] = useState('')
  const wsRef = useRef<WebSocket | null>(null)

  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) return

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws`)
    wsRef.current = ws

    ws.onopen = () => {
      setConnected(true)
      setStatus('Connected — waiting for a project path')
    }

    ws.onclose = () => {
      setConnected(false)
      setStatus((s) => (mode === 'live' ? 'Disconnected — retrying…' : s))
      wsRef.current = null
      if (mode === 'live') {
        window.setTimeout(connect, 2000)
      }
    }

    ws.onerror = () => {
      setStatus('WebSocket error — is the server running?')
    }

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data as string) as GraphMessage
        if (msg.type === 'graph' && msg.graph) {
          setGraph(msg.graph)
          setStatus(
            `Live · ${msg.graph.nodes.length} blobs · updated ${new Date(
              msg.graph.scannedAt,
            ).toLocaleTimeString()}`,
          )
        } else if (msg.type === 'status' && msg.message) {
          setStatus(msg.message)
        } else if (msg.type === 'error' && msg.message) {
          setStatus(msg.message)
        } else if (msg.type === 'pulse' && msg.path) {
          setGraph((prev) => ({
            ...prev,
            nodes: prev.nodes.map((n) =>
              n.path === msg.path || n.id === msg.path
                ? { ...n, pulse: true }
                : { ...n, pulse: false },
            ),
          }))
        }
      } catch {
        setStatus('Bad message from server')
      }
    }
  }, [mode])

  useEffect(() => {
    if (mode === 'demo') {
      wsRef.current?.close()
      wsRef.current = null
      setGraph({ ...demoGraph, scannedAt: new Date().toISOString() })
      setStatus('Demo map ready — select a module')
      setConnected(false)
      return
    }
    connect()
    return () => {
      wsRef.current?.close()
      wsRef.current = null
    }
  }, [mode, connect])

  const setMode = useCallback((next: GraphMode) => {
    setModeState(next)
  }, [])

  const watchPath = useCallback(
    (path: string) => {
      const trimmed = path.trim()
      if (!trimmed) return
      setProjectPath(trimmed)
      setModeState('live')
      setStatus(`Watching ${trimmed}…`)

      const send = () => {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'watch', path: trimmed }))
        } else {
          window.setTimeout(send, 300)
        }
      }
      connect()
      send()
    },
    [connect],
  )

  return {
    graph,
    mode,
    status,
    connected,
    setMode,
    watchPath,
    projectPath,
  }
}
