import { useRef, useState } from 'react'
import { X, Play, Square } from 'lucide-react'
import { useStudio } from './store'
import { nodeDraft, resolveTask } from './graph'
import { workflowOrder } from './workflow'
import { supports } from './creative'
import { request, type Job } from './types'
export default function WorkflowRunner({close}:{close:()=>void}) {
  const s=useStudio(),[snapshot]=useState(()=>structuredClone(s.projects.find(p=>p.id===s.currentId)!))
  const chains=[...new Set(snapshot.nodes.map(n=>n.data.params?.skillRunId).filter((id):id is string=>!!id))]
  const [scope,setScope]=useState(chains.at(-1)||'all')
  const [running,setRunning]=useState(false),[started,setStarted]=useState(false),[status,setStatus]=useState<Record<string,string>>({}),[error,setError]=useState(''),stopped=useRef(false)
  let order:ReturnType<typeof workflowOrder>=[],issue=''
  try{
    const included=new Set(snapshot.nodes.filter(n=>scope==='all'||n.data.params?.skillRunId===scope).map(n=>n.id))
    function upstream(id:string){for(const e of snapshot.edges.filter(e=>e.target===id)){if(!included.has(e.source)){included.add(e.source);upstream(e.source)}}}
    for(const id of [...included])upstream(id)
    order=workflowOrder({...snapshot,nodes:snapshot.nodes.filter(n=>included.has(n.id)),edges:snapshot.edges.filter(e=>included.has(e.target))})
  }catch(e){issue=(e as Error).message}
  const invalid=order.filter(n=>{const d=nodeDraft(snapshot,n.id),pr=s.settings.providers.find(p=>p.id===d.providerId);return !pr||!supports(pr,d.kind)||!pr.models.includes(d.model)||!pr.baseUrl})
  async function run(){
    if(running||started)return
    setRunning(true);setStarted(true);setError('');stopped.current=false
    try{
      for(const node of order){
        if(stopped.current)break
        const state=useStudio.getState(),task=resolveTask(snapshot,state.assets,node.id,state.jobs)
        if(task.inputIssues.length)throw Error(task.inputIssues.join('；'))
        setStatus(old=>({...old,[node.id]:'运行中'}))
        const job=await request<Job>('POST','/api/jobs',{...task,projectId:snapshot.id,nodeId:node.id})
        let finished=false
        while(!finished){
          await useStudio.getState().refresh()
          const latest=useStudio.getState().jobs.find(j=>j.id===job.id)
          if(latest&&!['running','queued'].includes(latest.status)){
            finished=true;setStatus(old=>({...old,[node.id]:latest.status==='succeeded'?'完成':'失败'}))
            if(latest.status!=='succeeded')throw Error(latest.error||'当前节点已停止，后续节点未提交')
          } else await new Promise(resolve=>setTimeout(resolve,900))
        }
      }
      setError(stopped.current?'当前节点已结束，后续节点未提交':'本次工作流已完成')
    }catch(e){setError((e as Error).message)}finally{setRunning(false)}
  }
  return <div className="modal-backdrop creative-backdrop"><section className="workflow-dialog" role="dialog" aria-label="运行工作流"><header><h2>运行工作流</h2><button className="icon-button" aria-label="关闭工作流" disabled={running} onClick={close}><X size={20}/></button></header><label className="workflow-scope">执行范围<select aria-label="工作流执行范围" disabled={started} value={scope} onChange={e=>setScope(e.target.value)}><option value="all">整个画布</option>{chains.map(id=><option key={id} value={id}>{snapshot.nodes.find(n=>n.data.params?.skillRunId===id)?.data.title} · {id.slice(0,8)}</option>)}</select></label><p>依照连线顺序，重新执行下列 {order.length} 个生成节点。每一步成功后把结果交给下游，失败即停止。提交可能产生对应 API 费用。</p><small>使用打开此窗口时的画布快照。运行时请保持应用打开；刷新或退出不会自动恢复队列。CLI 节点请单独预览后提交。</small>{issue&&<div className="notice">{issue}</div>}<ol>{order.map(n=>{const d=nodeDraft(snapshot,n.id);return <li key={n.id}><b>{n.data.title==='生成节点'?d.kind+' 生成':n.data.title}</b><span>{d.model||'未选择模型'}</span><small>{invalid.includes(n)?'请先配置 API':status[n.id]||'待执行'}</small><p>{d.prompt||'使用上游输入'}</p></li>})}</ol>{error&&<p role="status">{error}</p>}<footer>{running?<button className="button" onClick={()=>{stopped.current=true;setError('将在当前节点结束后停止，不再提交后续节点')}}><Square size={14}/>当前节点完成后停止</button>:<button className="button primary" disabled={started||!!issue||!order.length||!!invalid.length} onClick={run}><Play size={14}/>确认执行 {order.length} 个节点</button>}</footer></section></div>
}
