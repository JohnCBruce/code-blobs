export type BlobKind = 'entry' | 'ui' | 'logic' | 'data' | 'util' | 'config' | 'test' | 'other'

export interface BlobNode {
  id: string
  label: string
  path: string
  kind: BlobKind
  summary: string
  exports: string[]
  imports: string[]
  lines: number
  pulse?: boolean
}

export interface BlobEdge {
  id: string
  source: string
  target: string
}

export interface CodeGraph {
  root: string
  nodes: BlobNode[]
  edges: BlobEdge[]
  scannedAt: string
}

export interface GraphMessage {
  type: 'graph' | 'pulse' | 'status' | 'error'
  graph?: CodeGraph
  path?: string
  message?: string
}
