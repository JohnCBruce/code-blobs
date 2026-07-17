import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import cors from 'cors'
import chokidar from 'chokidar'
import { WebSocketServer, type WebSocket } from 'ws'
import { scanProject } from './scan.ts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT ?? 8787)

const app = express()
app.use(cors())
app.use(express.json())

type ClientState = {
  root: string | null
  watcher: ReturnType<typeof chokidar.watch> | null
  pulse: Set<string>
  debounce: ReturnType<typeof setTimeout> | null
}

const clients = new Map<WebSocket, ClientState>()

function send(ws: WebSocket, payload: unknown) {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(payload))
  }
}

function broadcastStatus(ws: WebSocket, message: string) {
  send(ws, { type: 'status', message })
}

function pushGraph(ws: WebSocket, state: ClientState) {
  if (!state.root) return
  try {
    const graph = scanProject(state.root, state.pulse)
    send(ws, { type: 'graph', graph })
    // clear transient pulses after one push
    state.pulse.clear()
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Scan failed'
    send(ws, { type: 'error', message })
  }
}

function watchRoot(ws: WebSocket, state: ClientState, root: string) {
  state.watcher?.close()
  state.root = path.resolve(root)
  state.pulse = new Set()
  broadcastStatus(ws, `Scanning ${state.root}…`)
  pushGraph(ws, state)

  const watcher = chokidar.watch(state.root, {
    ignored: [
      /(^|[\\/])\../,
      /node_modules/,
      /dist/,
      /build/,
      /\.git/,
      /coverage/,
    ],
    ignoreInitial: true,
    awaitWriteFinish: { stabilityThreshold: 250, pollInterval: 50 },
  })

  const onChange = (changedPath: string) => {
    state.pulse.add(changedPath)
    send(ws, { type: 'pulse', path: changedPath })
    if (state.debounce) clearTimeout(state.debounce)
    state.debounce = setTimeout(() => {
      broadcastStatus(ws, `File changed — refreshing map…`)
      pushGraph(ws, state)
      broadcastStatus(
        ws,
        `Live · watching ${path.basename(state.root!)} · ${new Date().toLocaleTimeString()}`,
      )
    }, 350)
  }

  watcher.on('add', onChange)
  watcher.on('change', onChange)
  watcher.on('unlink', onChange)
  state.watcher = watcher
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'code-blobs' })
})

app.post('/api/scan', (req, res) => {
  try {
    const root = String(req.body?.path ?? '')
    if (!root) {
      res.status(400).json({ error: 'path required' })
      return
    }
    const graph = scanProject(root)
    res.json(graph)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Scan failed'
    res.status(400).json({ error: message })
  }
})

const SELF_ROOT = path.resolve(__dirname, '..')

function resolveSafeFile(rootInput: string, relPath: string) {
  const root =
    !rootInput || rootInput.startsWith('demo://') ? SELF_ROOT : path.resolve(rootInput)
  const normalizedRel = relPath.replace(/\\/g, '/').replace(/^\/+/, '')
  const absolute = path.resolve(root, normalizedRel)
  const rootWithSep = root.endsWith(path.sep) ? root : root + path.sep
  if (absolute !== root && !absolute.startsWith(rootWithSep)) {
    throw new Error('Path escapes project root')
  }
  return { root, absolute, relative: path.relative(root, absolute).split(path.sep).join('/') }
}

app.post('/api/file', (req, res) => {
  try {
    const rootInput = String(req.body?.root ?? '')
    const filePath = String(req.body?.path ?? '')
    if (!filePath) {
      res.status(400).json({ error: 'path required' })
      return
    }
    const { absolute, relative, root } = resolveSafeFile(rootInput, filePath)
    if (!fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) {
      res.status(404).json({ error: `File not found: ${relative}` })
      return
    }
    const content = fs.readFileSync(absolute, 'utf8')
    // Guard oversized files in the viewer
    const max = 400_000
    const truncated = content.length > max
    res.json({
      root,
      path: relative,
      content: truncated ? content.slice(0, max) : content,
      truncated,
      language: path.extname(absolute).replace('.', '') || 'txt',
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not read file'
    res.status(400).json({ error: message })
  }
})

const server = http.createServer(app)
const wss = new WebSocketServer({ server, path: '/ws' })

wss.on('connection', (ws) => {
  const state: ClientState = {
    root: null,
    watcher: null,
    pulse: new Set(),
    debounce: null,
  }
  clients.set(ws, state)
  send(ws, { type: 'status', message: 'Connected — paste a project path and hit Watch' })

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(String(raw)) as { type?: string; path?: string }
      if (msg.type === 'watch' && msg.path) {
        watchRoot(ws, state, msg.path)
      } else if (msg.type === 'rescan' && state.root) {
        pushGraph(ws, state)
      }
    } catch {
      send(ws, { type: 'error', message: 'Invalid message' })
    }
  })

  ws.on('close', () => {
    state.watcher?.close()
    if (state.debounce) clearTimeout(state.debounce)
    clients.delete(ws)
  })
})

server.listen(PORT, () => {
  console.log(`Code Blobs server on http://localhost:${PORT}`)
  console.log(`Self-scan ready for ${path.resolve(__dirname, '..')}`)
})
