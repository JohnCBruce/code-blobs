import type { BlobKind } from '../types'

const KIND_COLORS: Record<BlobKind, { fill: string; glow: string }> = {
  entry: { fill: '#34d399', glow: 'rgba(52, 211, 153, 0.45)' },
  ui: { fill: '#38bdf8', glow: 'rgba(56, 189, 248, 0.45)' },
  logic: { fill: '#a78bfa', glow: 'rgba(167, 139, 250, 0.4)' },
  data: { fill: '#fbbf24', glow: 'rgba(251, 191, 36, 0.4)' },
  util: { fill: '#94a3b8', glow: 'rgba(148, 163, 184, 0.35)' },
  config: { fill: '#64748b', glow: 'rgba(100, 116, 139, 0.35)' },
  test: { fill: '#fb7185', glow: 'rgba(251, 113, 133, 0.4)' },
  other: { fill: '#475569', glow: 'rgba(71, 85, 105, 0.35)' },
}

export function colorForKind(kind: BlobKind) {
  return KIND_COLORS[kind] ?? KIND_COLORS.other
}

export function classifyPath(filePath: string): BlobKind {
  const p = filePath.replace(/\\/g, '/').toLowerCase()
  const base = p.split('/').pop() ?? p

  if (/\.(test|spec)\.[jt]sx?$/.test(base) || /\/__tests__\//.test(p)) return 'test'
  if (/(^|\/)(main|index|app)\.[jt]sx?$/.test(p) || /\/main\.[jt]sx?$/.test(p)) return 'entry'
  if (/\/(components?|pages?|views?|ui)\//.test(p) || /\.tsx$/.test(base) || /\.jsx$/.test(base))
    return 'ui'
  if (/\/(hooks?|services?|controllers?|middleware)\//.test(p)) return 'logic'
  if (/\/(api|server|db|models?|stores?|data)\//.test(p)) return 'data'
  if (/\/(utils?|lib|helpers?)\//.test(p)) return 'util'
  if (/\.(json|ya?ml|toml|env|config\.[jt]s)$/.test(base) || /config/.test(base)) return 'config'
  if (/\.[jt]sx?$/.test(base)) return 'logic'
  return 'other'
}

export function summarizeFile(filePath: string, exportsList: string[], importsList: string[]): string {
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

export function kindLabel(kind: BlobKind): string {
  const map: Record<BlobKind, string> = {
    entry: 'Entry',
    ui: 'UI',
    logic: 'Logic',
    data: 'Data',
    util: 'Util',
    config: 'Config',
    test: 'Test',
    other: 'Other',
  }
  return map[kind]
}
