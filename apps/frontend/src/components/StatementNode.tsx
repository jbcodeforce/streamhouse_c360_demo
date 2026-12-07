import { Handle, Position } from '@xyflow/react'
import type { NodeProps } from '@xyflow/react'
import type { Phase } from '../types/dataProduct'
import '../styles/pages.css'

export interface StatementNodeData {
  label: string
  nodeType: 'source' | 'statement'
  phase: Phase
  lagging: boolean
  is_product: boolean
  selected: boolean
  [key: string]: unknown
}

/**
 * Maps a node to a status modifier class. Source (topic) nodes are always
 * neutral; statement nodes take their colour from live phase/lag.
 */
function statusClass(
  nodeType: 'source' | 'statement',
  phase: Phase,
  lagging: boolean,
): string {
  if (nodeType === 'source') return 'c360-node--neutral'
  if (phase === 'RUNNING') return lagging ? 'c360-node--lagging' : 'c360-node--running'
  if (phase === 'DEGRADED') return 'c360-node--lagging'
  if (phase === 'FAILED' || phase === 'STOPPED') return 'c360-node--failed'
  return 'c360-node--unknown'
}

export default function StatementNode({ data }: NodeProps) {
  const d = data as StatementNodeData
  const classes = [
    'c360-node',
    statusClass(d.nodeType, d.phase, d.lagging),
    d.is_product ? 'c360-node--product' : '',
    d.selected ? 'c360-node--selected' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={classes}>
      <Handle type="target" position={Position.Left} />
      <span className="c360-node__dot" aria-hidden="true" />
      <span className="c360-node__label">{d.label}</span>
      {d.is_product && <span className="c360-node__badge">product</span>}
      <Handle type="source" position={Position.Right} />
    </div>
  )
}
