import fs from 'node:fs'
import path from 'node:path'
import type { BlobEdge, BlobKind, BlobNode, CodeGraph } from '../src/types.ts'

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  'coverage',
  '.vite',
  'out',
  '.turbo',
  '.cache',
])

const CODE_EXT = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'])

const IMPORT_RE =
  /(?:import\s+(?:[\s\S]*?)\s+from\s+|export\s+[\s\S]*?\s+from\s+|require\s*\(\s*)['"]([^'"]+)['"]/g

const EXPORT_NAME_RE =
  /export\s+(?:async\s+)?(?:function|class|const|let|var|type|interface|enum)\s+([A-Za-z0-9_$]+)/g

const EXPORT_DEFAULT_RE = /export\s+default/

function classifyPath(filePath: string): BlobKind {
  const p = filePath.replace(/\\/g, '/').toLowerCase()
  const base = p.split('/').pop() ?? p

  if (/\.(test|spec)\.[jt]sx?$/.test(base) || /\/__tests__\//.test(p)) return 'test'
  if (/(^|\/)(main|index|app)\.[jt]sx?$/.test(p)) return 'entry'
  if (/\/(components?|pages?|views?|ui)\//.test(p) || /\.tsx$/.test(base) || /\.jsx$/.test(base))
    return 'ui'
  if (/\/(hooks?|services?|controllers?|middleware)\//.test(p)) return 'logic'
  if (/\/(api|server|db|models?|stores?|data)\//.test(p)) return 'data'
  if (/\/(utils?|lib|helpers?)\//.test(p)) return 'util'
  if (/\.(json|ya?ml|toml|env)$/.test(base) || /config/.test(base)) return 'config'
  if (/\.[jt]sx?$/.test(base)) return 'logic'
  return 'other'
}

function summarizeFile(filePath: string, exportsList: string[], importsList: string[]): string {
  const kind = classifyPath(filePath)
  const name = filePath.replace(/\\/g, '/').split('/').pop() ?? filePath
  const exportBit =
    exportsList.length > 0
      ? ` Exports ${exportsList.slice(0, 4).join(', ')}${exportsList.length > 4 ? '…' : ''}.`
      : ''
  const importBit =
    importsList.length > 0
      ? ` Wires to ${importsList.slice(0, 3).join(', ')}${importsList.length > 3 ? '…' : ''}.`
      : ''

  const role: Record<BlobKind, string> = {
    entry: `${name} is an entry point that boots the app.`,
    ui: `${name} is a UI surface users see and interact with.`,
    logic: `${name} holds application logic and orchestration.`,
    data: `${name} deals with data, APIs, or persistence.`,
    util: `${name} is a shared helper / utility module.`,
    config: `${name} configures the project.`,
    test: `${name} verifies behavior with tests.`,
    other: `${name} is part of the codebase wiring.`,
  }

  return `${role[kind]}${exportBit}${importBit}`
}

function walk(dir: string, out: string[] = []): string[] {
  let entries: fs.Dirent[]
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return out
  }

  for (const entry of entries) {
    if (entry.name.startsWith('.') && entry.name !== '.env.example') continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue
      walk(full, out)
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name)
      if (CODE_EXT.has(ext)) out.push(full)
    }
  }
  return out
}

function resolveImport(
  fromFile: string,
  spec: string,
  root: string,
  fileIndex: Map<string, string>,
): string | null {
  if (!spec.startsWith('.') && !spec.startsWith('/')) return null

  const fromDir = path.dirname(fromFile)
  const absBase = path.normalize(path.resolve(fromDir, spec))
  const candidates = [
    absBase,
    `${absBase}.ts`,
    `${absBase}.tsx`,
    `${absBase}.js`,
    `${absBase}.jsx`,
    `${absBase}.mjs`,
    path.join(absBase, 'index.ts'),
    path.join(absBase, 'index.tsx'),
    path.join(absBase, 'index.js'),
    path.join(absBase, 'index.jsx'),
  ]

  for (const c of candidates) {
    const rel = toPosix(path.relative(root, c))
    if (fileIndex.has(rel)) return rel
  }
  return null
}

function toPosix(p: string) {
  return p.split(path.sep).join('/')
}

function parseFile(content: string) {
  const imports: string[] = []
  const exports: string[] = []
  let m: RegExpExecArray | null

  IMPORT_RE.lastIndex = 0
  while ((m = IMPORT_RE.exec(content))) {
    imports.push(m[1])
  }

  EXPORT_NAME_RE.lastIndex = 0
  while ((m = EXPORT_NAME_RE.exec(content))) {
    exports.push(m[1])
  }
  if (EXPORT_DEFAULT_RE.test(content)) exports.push('default')

  return {
    imports: [...new Set(imports)],
    exports: [...new Set(exports)],
    lines: content.split(/\r?\n/).length,
  }
}

export function scanProject(rootPath: string, pulsePaths: Set<string> = new Set()): CodeGraph {
  const root = path.resolve(rootPath)
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    throw new Error(`Not a directory: ${root}`)
  }

  const files = walk(root)
  const fileIndex = new Map<string, string>()
  for (const f of files) {
    fileIndex.set(toPosix(path.relative(root, f)), f)
  }

  const nodes: BlobNode[] = []
  const edges: BlobEdge[] = []
  let edgeCount = 0

  for (const [rel, abs] of fileIndex) {
    let content = ''
    try {
      content = fs.readFileSync(abs, 'utf8')
    } catch {
      continue
    }

    const parsed = parseFile(content)
    const resolvedLabels: string[] = []

    for (const spec of parsed.imports) {
      const target = resolveImport(abs, spec, root, fileIndex)
      if (target) {
        resolvedLabels.push(target.split('/').pop() ?? target)
        edges.push({
          id: `e${++edgeCount}`,
          source: rel,
          target,
        })
      } else if (!spec.startsWith('.') && !spec.startsWith('/')) {
        resolvedLabels.push(spec)
      }
    }

    const label = path.basename(rel).replace(/\.[^.]+$/, '')
    const kind = classifyPath(rel)
    const pulse = [...pulsePaths].some(
      (p) => toPosix(path.relative(root, path.resolve(p))) === rel || p.endsWith(rel),
    )

    nodes.push({
      id: rel,
      label,
      path: rel,
      kind,
      summary: summarizeFile(rel, parsed.exports, resolvedLabels),
      exports: parsed.exports,
      imports: resolvedLabels,
      lines: parsed.lines,
      pulse,
    })
  }

  return {
    root,
    nodes,
    edges,
    scannedAt: new Date().toISOString(),
  }
}
