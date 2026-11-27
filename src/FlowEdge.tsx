import { BaseEdge, EdgeLabelRenderer, getBezierPath, type EdgeProps, type ConnectionLineComponentProps } from '@xyflow/react'
import { X } from 'lucide-react'
import { useStudio } from './store'

export function FlowEdge(props: EdgeProps) {
  const [path, x, y] = getBezierPath(props)
  const running = useStudio(s => s.jobs.some(j => j.nodeId === props.target && ['queued', 'running'].includes(j.status)))
  const source = useStudio(s => s.projects.find(p => p.id === s.currentId)?.nodes.find(n => n.id === props.source))
  const label = source?.type === 'text' || source?.data.kind === 'text' ? '文本引用' : '素材引用'
  return <>
    <BaseEdge id={props.id} path={path} interactionWidth={24} className={'studio-edge ' + (running ? 'flowing' : '') + (props.selected ? ' selected' : '')}/>
    {props.selected && <EdgeLabelRenderer><div className="edge-actions nodrag nopan" style={{ transform:`translate(-50%,-50%) translate(${x}px,${y}px)` }}><span>{label}</span><button aria-label="删除连线" title="删除连线" onClick={() => { const s = useStudio.getState(), p = s.projects.find(p => p.id === s.currentId)!; s.patch({ edges:p.edges.filter(e => e.id !== props.id) }, true) }}><X size={13}/></button></div></EdgeLabelRenderer>}
  </>
}
export function ConnectionPreview(p: ConnectionLineComponentProps) {
  const [path] = getBezierPath({ sourceX:p.fromX, sourceY:p.fromY, sourcePosition:p.fromPosition, targetX:p.toX, targetY:p.toY, targetPosition:p.toPosition })
  return <g className={'connection-preview ' + (p.connectionStatus === 'invalid' ? 'invalid' : '')}><path d={path} fill="none"/><circle cx={p.toX} cy={p.toY} r={5}/></g>
}
