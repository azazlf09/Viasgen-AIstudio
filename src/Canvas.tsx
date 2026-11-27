import { createContext, memo, useContext, useState, useRef, useEffect, type ReactNode } from 'react'
import { ReactFlow, ReactFlowProvider, Background, MiniMap, Handle, Position, applyNodeChanges, applyEdgeChanges, addEdge, reconnectEdge, useReactFlow, useViewport, useStoreApi, type NodeProps, type Connection, type OnConnectEnd } from '@xyflow/react'
import { Type, ImagePlus, Images, Video, Plus, Undo2, Redo2, Copy, Trash2, Maximize, MousePointer2, Hand, Clock3, Map, Magnet, Workflow, LayoutGrid, Keyboard, Upload, Minus, Music2 } from 'lucide-react'
import '@xyflow/react/dist/style.css'
import { useStudio } from './store'
import type { StudioNode } from './types'
import { canConnect } from './graph'
import { FlowEdge, ConnectionPreview } from './FlowEdge'
import TextOutput from './TextOutput'
const EditorContext = createContext<ReactNode>(null)
const DownstreamContext = createContext<(id:string) => void>(() => {})
const edgeTypes = { studio: FlowEdge }

const StudioCard = memo(function StudioCard({ id, data, type, selected }: NodeProps<StudioNode>) {
  const assets = useStudio(s => s.assets)
  const asset = assets.find(a => a.id === data.assetId) || assets.find(a => a.nodeId === id)
  const jobs = useStudio(s => s.jobs)
  const focused = useStudio(s => s.selectedNode === id)
  const editor = useContext(EditorContext)
  const downstream = useContext(DownstreamContext)
  const lastJob = jobs.find(j => j.nodeId === id)
  const editText = (text: string) => { const s = useStudio.getState(), p = s.projects.find(p => p.id === s.currentId)!; s.patch({ nodes: p.nodes.map(n => n.id === id ? { ...n, data: { ...n.data, text } } : n) }) }
  return <div className={'studio-node node-' + type + ' ' + (selected || focused ? 'chosen' : '')}>
    {type === 'generator' && <Handle type="target" position={Position.Left} title="连接提示词或参考图" aria-label="输入连接点"/>}
    <header><span className={'node-icon ' + type}>{type === 'text' || data.kind === 'text' ? <Type size={15}/> : data.kind === 'video' ? <Video size={15}/> : <Images size={15}/>}</span><b>{type === 'asset' && asset ? asset.name : type === 'generator' ? (data.title && data.title !== '生成节点' ? data.title : data.kind === 'audio' ? '声音节点' : data.kind === 'video' ? '视频节点' : data.kind === 'text' ? '文本生成节点' : '图片节点') : data.title}</b></header>
    {type === 'text' ? <textarea className="nodrag nowheel" aria-label="节点提示词" value={data.text || ''} onFocus={() => useStudio.getState().checkpoint()} onChange={e => editText(e.target.value)} placeholder="输入文本，连接到 LLM、图片或视频节点…"/> : data.kind === 'text' ? lastJob ? <TextOutput job={lastJob} compact/> : <div className="node-placeholder"><Type size={36}/><span>LLM · 把灵感变成创作语言</span></div> : asset ? <div className={'node-media nodrag nopan '+(asset.mime.startsWith('image/')?'image-previewable':'')} onDoubleClick={e => {e.stopPropagation();useStudio.setState(asset.mime.startsWith('image/')?{previewAsset:asset.id}:{selectedAsset:asset.id})}}>{asset.mime.startsWith('audio/') ? <audio src={asset.url} controls/> : asset.mime.startsWith('video/') ? <video src={asset.url} muted/> : <img src={asset.url} alt={asset.name}/>}</div> : <div className="node-placeholder">{data.kind === 'video' ? <Video size={42}/> : <Images size={42}/>}</div>}
    <footer><small>{type === 'text' ? `${data.text?.length || 0} 字 · 提示词` : type === 'asset' ? '项目素材 · 双击预览' : lastJob ? ({ draft: '任务已保存', queued: '等待生成', running: '正在生成', succeeded: '生成完成', failed: '生成失败', cancelled: '已停止' }[lastJob.status]) : '设置生成参数后执行'}</small><button className="nodrag node-run" aria-label="添加下游节点" onClick={e => { e.stopPropagation(); downstream(id) }}>下游<Plus size={12}/></button></footer>
    <Handle type="source" position={Position.Right} title="拖动连线，或点击后选择目标" aria-label="输出连接点"/>
    {type === 'generator' && focused && <div className="node-editor nodrag nopan nowheel" onClick={e => e.stopPropagation()}>{editor}</div>}
  </div>
})
const nodeTypes = { text: StudioCard, asset: StudioCard, generator: StudioCard }

type CanvasProps = { editor: ReactNode; onAssets: () => void; onUpload: () => void }
function CanvasInner({ onAssets, onUpload }: CanvasProps) {
  const s = useStudio()
  const p = s.projects.find(p => p.id === s.currentId)!
  const flow = useReactFlow<StudioNode>()
  const flowStore = useStoreApi()
  const [hand, setHand] = useState(false)
  const [minimap, setMinimap] = useState(false)
  const [snap, setSnap] = useState(false)
  const [lines, setLines] = useState(true)
  const [help, setHelp] = useState(false)
  const { zoom } = useViewport()
  const [menu, setMenu] = useState<{x:number;y:number;world:{x:number;y:number};source?:string;target?:string} | null>(null)
  const reconnecting = useRef<string | undefined>(undefined)
  const [connecting, setConnecting] = useState(false)
  useEffect(() => { const cancel = (e: KeyboardEvent) => { if (e.key === 'Escape') { setMenu(null); setConnecting(false); flowStore.getState().cancelConnection(); flowStore.setState({connectionClickStartHandle:null}) } }; window.addEventListener('keydown',cancel); return () => window.removeEventListener('keydown',cancel) }, [flowStore])
  function reveal(node: StudioNode, force = false) {
    if (node.type !== 'generator') return
    const height = (node.measured?.height || (node.data.kind === 'text' ? 284 : 240)) + 266
    const point = flow.flowToScreenPosition({ x:node.position.x-130, y:node.position.y-34 })
    if (force || point.y < 60 || point.y+(height+34)*zoom > window.innerHeight-115 || point.x < 16 || point.x+580*zoom > window.innerWidth-16) {
      flow.setCenter(node.position.x+160, node.position.y+height/2, { zoom:Math.min(.85,(window.innerHeight-190)/(height+34)), duration:200 })
    }
  }
  function valid(c: Connection | { source: string; target: string }) {
    return canConnect(p,c.source,c.target,reconnecting.current)
  }
  const endConnection: OnConnectEnd = (event, state) => {
    setConnecting(false)
    if (state.isValid || reconnecting.current || !state.fromNode) return
    const point = 'changedTouches' in event ? event.changedTouches[0] : event
    if (!point || !(event.target instanceof Element)) return
    const targetId = state.toNode?.id || event.target.closest<HTMLElement>('.react-flow__node')?.dataset.id
    if (targetId) {
      const source = state.fromHandle?.type === 'target' ? targetId : state.fromNode.id
      const target = state.fromHandle?.type === 'target' ? state.fromNode.id : targetId
      if (canConnect(p,source,target)) s.patch({edges:addEdge({id:crypto.randomUUID(),source,target,type:'studio'},p.edges)},true)
      else if (source !== target) s.notify('无法连接：请检查节点类型、重复连线或循环依赖')
      return
    }
    if (!event.target.closest('.react-flow__pane')) return
    setMenu({ x:point.clientX, y:point.clientY, world:flow.screenToFlowPosition({x:point.clientX,y:point.clientY}), ...(state.fromHandle?.type === 'target' ? { target:state.fromNode.id } : { source:state.fromNode.id }) })
  }
  function downstream(id:string) {
    const n = p.nodes.find(n => n.id === id)!, world = { x:n.position.x+450, y:n.position.y }
    const point = flow.flowToScreenPosition(world)
    setMenu({x:point.x,y:point.y,world,source:id})
  }
  function add(kind: 'text' | 'generator' | 'video' | 'llm' | 'audio') {
    const position = menu?.world || flow.screenToFlowPosition({ x: window.innerWidth / 2 - 200, y: 220 })
    if (!menu) while (p.nodes.some(n => Math.abs(n.position.x - position.x) < 300 && Math.abs(n.position.y - position.y) < 240)) position.x += 330
    s.addNode(kind === 'llm' || kind === 'video' || kind === 'audio' ? 'generator' : kind, undefined, position, { kind:kind === 'llm' ? 'text' : kind === 'video' ? 'video' : kind === 'audio' ? 'audio' : 'image', source:menu?.source, target:menu?.target })
    setMenu(null)
    const latest = useStudio.getState(), added = latest.projects.find(p => p.id === latest.currentId)!.nodes.find(n => n.id === latest.selectedNode)!
    requestAnimationFrame(() => kind === 'text' ? flow.fitView({ padding:.3, duration:200, maxZoom:1 }) : reveal(added,true))
  }
  function remove() { const ids = new Set(p.nodes.filter(n => n.selected || n.id === s.selectedNode).map(n => n.id)); s.patch({ nodes: p.nodes.filter(n => !ids.has(n.id)), edges: p.edges.filter(e => !ids.has(e.source) && !ids.has(e.target)) }, true); useStudio.setState({ selectedNode: '' }) }
  function duplicate() { const n = p.nodes.find(n => n.id === s.selectedNode); if (n) s.patch({ nodes: [...p.nodes, { ...structuredClone(n), id: crypto.randomUUID(), selected: false, position: { x: n.position.x + 40, y: n.position.y + 40 } }] }, true) }
  return <DownstreamContext.Provider value={downstream}><div className={'canvas-stage ' + (connecting ? 'connecting' : '')} onDragOver={e => { if (e.dataTransfer.types.includes('application/studio-asset')) e.preventDefault() }} onDrop={e => { const id = e.dataTransfer.getData('application/studio-asset'); if (id) { e.preventDefault(); s.addNode('asset', id, flow.screenToFlowPosition({ x: e.clientX, y: e.clientY })) } }}>
    <div className="canvas-viewport"><ReactFlow<StudioNode> nodes={p.nodes} edges={p.edges.map(e => ({ ...e, type:'studio', hidden:!lines }))} nodeTypes={nodeTypes} edgeTypes={edgeTypes} connectionLineComponent={ConnectionPreview} connectionRadius={30} edgesReconnectable reconnectRadius={18} colorMode="dark" defaultViewport={p.viewport} minZoom={0.2} maxZoom={2} snapToGrid={snap} snapGrid={[24,24]} panOnDrag={hand ? true : [1, 2]} selectionOnDrag={!hand} panOnScroll zoomOnDoubleClick={false} deleteKeyCode={['Backspace', 'Delete']} isValidConnection={valid}
      onNodesChange={changes => s.patch({ nodes: applyNodeChanges(changes, p.nodes) })}
      onEdgesChange={changes => s.patch({ edges: applyEdgeChanges(changes, p.edges) })}
      onBeforeDelete={async () => { s.checkpoint(); return true }}
      onConnectStart={() => { setConnecting(true); setMenu(null) }} onConnectEnd={endConnection}
      onClickConnectStart={() => setConnecting(true)} onClickConnectEnd={() => setConnecting(false)}
      onConnect={connection => { s.patch({ edges:addEdge({ ...connection, type:'studio' },p.edges) },true); setConnecting(false); setMenu(null) }}
      onReconnectStart={(_,edge) => { reconnecting.current = edge.id }}
      onReconnect={(edge,c) => { if (canConnect(p,c.source,c.target,edge.id)) s.patch({ edges:reconnectEdge(edge,c,p.edges) },true) }}
      onReconnectEnd={() => { reconnecting.current = undefined; setConnecting(false) }}
      onEdgeClick={() => { useStudio.setState({selectedNode:''}); setMenu(null) }}
      onNodeDragStart={() => s.checkpoint()}
      onNodeClick={(e, n) => { if ((e.target as Element).closest('.react-flow__handle')) return; useStudio.setState({ selectedNode: n.id }); setMenu(null); if(!(e.target as Element).closest('.node-media'))reveal(n) }}
      onPaneClick={() => { useStudio.setState({ selectedNode: '' }); setMenu(null) }}
      onPaneContextMenu={e => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, world: flow.screenToFlowPosition({ x: e.clientX, y: e.clientY }) }) }}
      onDoubleClick={e => { if ((e.target as HTMLElement).classList.contains('react-flow__pane')) setMenu({ x: e.clientX, y: e.clientY, world: flow.screenToFlowPosition({ x: e.clientX, y: e.clientY }) }) }}
      onMoveEnd={(_, viewport) => s.patch({ viewport })}>
      <Background gap={24} size={1} color="#303030"/>{minimap && <MiniMap pannable zoomable nodeColor="#606060" maskColor="rgba(20,20,20,.7)"/>}
    </ReactFlow></div>
    {!p.nodes.length && <div className="canvas-empty"><h2>开始你的画布创作</h2><p>双击空白处添加节点，或拖入参考素材</p><div><button className="button" onClick={() => add('text')}><Type size={16}/>文本</button><button className="button" onClick={() => add('generator')}><Images size={16}/>图片</button><button className="button" onClick={() => add('video')}><Video size={16}/>视频</button></div></div>}
    <div className="canvas-toolbar"><button className="add-node-button" title="添加节点" aria-label="添加节点" onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setMenu(menu ? null : { x:r.left, y:r.top-280, world:flow.screenToFlowPosition({x:window.innerWidth/2-150,y:window.innerHeight/3}) }) }}><Plus size={23}/></button><button title="选择模式" aria-label="选择模式" className={!hand ? 'active' : ''} onClick={() => setHand(false)}><MousePointer2 size={19}/></button><button title="移动画布" aria-label="移动画布" className={hand ? 'active' : ''} onClick={() => setHand(true)}><Hand size={19}/></button><button title="素材库" aria-label="素材库" onClick={onAssets}><ImagePlus size={19}/></button><button title="生成历史" aria-label="生成历史" onClick={() => useStudio.setState({ tasksOpen:true })}><Clock3 size={19}/></button><i/><button title="撤销" aria-label="撤销" onClick={s.undo}><Undo2 size={18}/></button><button title="重做" aria-label="重做" onClick={s.redo}><Redo2 size={18}/></button><button title="快捷键" aria-label="快捷键" onClick={() => setHelp(!help)}><Keyboard size={19}/></button>{s.selectedNode && <><i/><button title="复制节点" aria-label="复制节点" onClick={duplicate}><Copy size={16}/></button><button title="删除节点" aria-label="删除节点" onClick={remove}><Trash2 size={16}/></button></>}</div>
    <div className="canvas-statusbar"><button onClick={onAssets}><Images size={15}/><span>资产管理</span></button><button title="整理画布" aria-label="整理画布" onClick={() => { s.patch({ nodes:p.nodes.map((n,i)=>({...n,position:{x:100+i%3*420,y:100+Math.floor(i/3)*520}})) },true); requestAnimationFrame(()=>flow.fitView({padding:.3,duration:300})) }}><LayoutGrid size={15}/></button><button title="切换小地图" aria-label="切换小地图" className={minimap?'active':''} onClick={()=>setMinimap(!minimap)}><Map size={15}/></button><button title="切换连线" aria-label="切换连线" className={lines?'active':''} onClick={()=>setLines(!lines)}><Workflow size={15}/></button><button title="网格吸附" aria-label="网格吸附" className={snap?'active':''} onClick={()=>setSnap(!snap)}><Magnet size={15}/></button><button title="缩小" aria-label="缩小" onClick={()=>flow.zoomOut()}><Minus size={14}/></button><button title="适应画布" aria-label="适应画布" onClick={()=>flow.fitView({padding:.3,duration:300})}>{Math.round(zoom*100)}%</button><button title="放大" aria-label="放大" onClick={()=>flow.zoomIn()}><Plus size={14}/></button></div>
    {help && <div className="canvas-help"><b>画布操作</b><p>双击 / 右键空白处 <span>添加节点</span></p><p>滚轮 / 触控板 <span>平移画布</span></p><p>Ctrl + 滚轮 <span>缩放视图</span></p><p>Ctrl + Z / Shift + Z <span>撤销 / 重做</span></p><p>Delete <span>删除选中节点</span></p></div>}
    {connecting && <div className="connection-hint">连接左侧输入点，拖到空白处创建节点</div>}
    {menu && <div className="canvas-context" style={{ left: Math.max(8,Math.min(menu.x, window.innerWidth - 230)), top: Math.max(60,Math.min(menu.y, window.innerHeight - 350)) }}><small>{menu.source ? '添加并连接下游' : menu.target ? '添加并连接上游' : '添加节点'}</small>{!menu.source && <button onClick={() => add('text')}><Type size={17}/>文本</button>}<button onClick={() => add('llm')}><Type size={17}/>LLM 文本生成</button><button onClick={() => add('generator')}><Images size={17}/>图片</button><button onClick={() => add('video')}><Video size={17}/>视频</button><button onClick={() => add('audio')}><Music2 size={17}/>声音</button>{!menu.source && !menu.target && <><hr/><small>添加资源</small><button onClick={() => { onUpload(); setMenu(null) }}><Upload size={17}/>上传</button><button onClick={() => { onAssets(); setMenu(null) }}><Clock3 size={17}/>从项目素材选择</button></>}<button onClick={() => setMenu(null)}>取消</button></div>}
  </div></DownstreamContext.Provider>
}
export default function Canvas(props: CanvasProps) { const id = useStudio(s => s.currentId); return <EditorContext.Provider value={props.editor}><ReactFlowProvider key={id}><CanvasInner {...props}/></ReactFlowProvider></EditorContext.Provider> }
