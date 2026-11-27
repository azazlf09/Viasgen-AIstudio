import { useRef, useState } from 'react'
import { ArrowUp, Bot, Network, Square } from 'lucide-react'
import { useStudio } from './store'
import { request, type AgentProposal, type Job, type StudioNode } from './types'
import { builtInSkills } from './creative'
import TextOutput from './TextOutput'

export default function AgentDirector({close}:{close:()=>void}) {
  const s=useStudio(),p=s.projects.find(p=>p.id===s.currentId)!,agent=s.settings.agent
  const [prompt,setPrompt]=useState(''),[share,setShare]=useState(false),[busy,setBusy]=useState(false),[skillId,setSkillId]=useState('builtin-director')
  const applying=useRef(false)
  const skills=[...builtInSkills,...(s.settings.skills||[])].filter(k=>k.enabled!==false&&!k.vision&&!k.steps?.length)
  const conversation=p.directorThread||'main',jobs=s.jobs.filter(j=>j.projectId===p.id&&j.purpose==='agent:'+conversation).slice().reverse(),running=jobs.find(j=>['queued','running'].includes(j.status))
  const canvas={nodes:p.nodes.map(n=>({id:n.id,title:n.data.title,type:n.type,text:n.data.text||n.data.params?.prompt||'',assetId:n.data.assetId})),edges:p.edges.map(e=>({source:e.source,target:e.target}))}
  async function send(){if(!prompt.trim()||running||busy)return;setBusy(true);try{await request('POST','/api/agents/jobs',{projectId:p.id,prompt,conversation,shareCanvas:share,...(share?{canvas}:{}),systemPrompt:skills.find(k=>k.id===skillId)?.instructions||''});setPrompt('');await s.refresh()}catch(e){s.notify((e as Error).message)}finally{setBusy(false)}}
  async function apply(job:Job,proposal:AgentProposal){
    if(proposal.nodeId||applying.current)return
    applying.current=true
    const node:StudioNode={id:crypto.randomUUID(),type:'generator',position:{x:120,y:Math.max(0,...p.nodes.map(n=>n.position.y))+380},data:{title:proposal.title,kind:proposal.draft.kind,params:structuredClone(proposal.draft)}}
    s.patch({nodes:[...p.nodes,node],mode:'canvas'},true)
    try{await request('POST',`/api/agents/proposals/${job.id}/${proposal.id}/mark`,{nodeId:node.id});await s.refresh()}catch(e){s.notify((e as Error).message)}
    useStudio.setState({selectedNode:node.id});s.notify('已创建生成节点；检查参数后点击生成');close()
  }
  return <div className="director-layout"><aside><h3>本地创作 Agent</h3><p>{agent?.engine==='claude'?'Claude Code':'Codex'} · {agent?.model||'本地默认模型'}</p><label>创作技能<select aria-label="Agent 创作技能" value={skillId} onChange={e=>setSkillId(e.target.value)}>{skills.map(k=><option key={k.id} value={k.id}>{k.name}</option>)}</select></label><label className="check-label"><input type="checkbox" checked={share} onChange={e=>setShare(e.target.checked)}/>分享画布文本与素材清单</label>{share&&<details><summary>本轮可读取的画布内容</summary><pre>{JSON.stringify(canvas,null,2)}</pre><small>另附当前项目素材 ID、名称与类型，不上传图片文件。</small></details>}<p className="fine-print">Agent 可查模型、读技能、提出生成方案。方案放入画布后再确认生成。近期 10 轮成功对话作为上下文；导入技能中的脚本不会执行。</p><button className="button" onClick={()=>useStudio.setState({settingsOpen:true})}>检测 / 配置 Agent</button><button className="button" disabled={!!running||busy} onClick={()=>s.patch({directorThread:crypto.randomUUID()})}>新对话</button><details><summary>历史 Agent 对话</summary>{[...new Set(s.jobs.filter(j=>j.projectId===p.id&&j.purpose?.startsWith('agent:')).map(j=>j.purpose!.slice(6)))].map(id=><button className="button" key={id} disabled={!!running} onClick={()=>s.patch({directorThread:id})}>{id==='main'?'首次对话':id.slice(0,8)}</button>)}</details></aside>
    <div className="director-main"><div className="director-messages">{!jobs.length&&<div className="director-empty"><Bot size={32}/><h2>把想法交给创作 Agent</h2><p>例如：用已配置的模型，为一段雨夜场景准备三张分镜图。</p>{!agent?.enabled&&<button className="button" onClick={()=>useStudio.setState({settingsOpen:true})}>先检测并启用本地 Agent</button>}</div>}{jobs.map(job=><article key={job.id}><div className="director-user">{job.prompt}</div>{job.agentActivity&&<small className="agent-activity">{job.agentActivity}</small>}<TextOutput job={job}/>{job.agentProposals?.map(proposal=><section className="agent-proposal" key={proposal.id}><header><Network size={16}/><b>{proposal.title}</b><span>待你确认</span></header><p>{proposal.draft.prompt}</p><small>{proposal.draft.model} · {proposal.draft.kind==='audio'?'配音':proposal.draft.ratio}</small><button className="button" disabled={!!proposal.nodeId||['queued','running'].includes(job.status)} onClick={()=>apply(job,proposal)}>{proposal.nodeId?'已放入画布':'放入画布，检查后生成'}</button></section>)}</article>)}</div><div className="director-composer"><textarea aria-label="Agent 消息" placeholder="描述你的创作需求…" value={prompt} onChange={e=>setPrompt(e.target.value)} onKeyDown={e=>{if(e.ctrlKey&&e.key==='Enter')void send()}}/><footer><small>使用本机 Agent 的模型与账户</small>{running?<button className="button" onClick={()=>request('POST',`/api/jobs/${running.id}/cancel`,{}).then(s.refresh).catch(e=>s.notify(e.message))}><Square size={14}/>停止</button>:<button className="button primary" disabled={busy||!agent?.enabled||!prompt.trim()} onClick={send}><ArrowUp size={15}/>{busy?'启动中':'发送给 Agent'}</button>}</footer></div></div>
  </div>
}
