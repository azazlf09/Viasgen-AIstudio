import SkillLibrary from './SkillLibrary'
import AgentDirector from './AgentDirector'
import Subjects from './Subjects'
import { useState } from 'react'
import { X, Sparkles, Clapperboard, MessageSquare, Plus, ArrowUp, ArrowDown, Trash2, Download, Upload } from 'lucide-react'
import { useStudio } from './store'
import { request, type Job, type Shot, type StudioNode } from './types'
import { builtInSkills, parseShots, supports, downloadFile, shotsCSV } from './creative'
import TextOutput from './TextOutput'

export default function CreativePanel({close}:{close:()=>void}) {
  const s=useStudio(), p=s.projects.find(p=>p.id===s.currentId)!
  const [tab,setTab]=useState('director'), [prompt,setPrompt]=useState(''), [context,setContext]=useState(false), [busy,setBusy]=useState(false)
  const [directorMode,setDirectorMode]=useState(s.settings.agent?.enabled?'agent':'api')
  const providers=s.settings.providers.filter(p=>supports(p,'text'))
  const [providerId,setProviderId]=useState(providers[0]?.id||''), [model,setModel]=useState(providers[0]?.models[0]||'')
  const [skillId,setSkillId]=useState('builtin-director'), [raw,setRaw]=useState('')
  const skills=[...builtInSkills,...(s.settings.skills||[])].filter(k=>k.enabled!==false&&!(k.steps?.length))
  const skill=skills.find(k=>k.id===skillId)||builtInSkills[0], provider=providers.find(p=>p.id===providerId)
  const purpose='director:'+ (p.directorThread || 'main')
  const conversation=s.jobs.filter(j=>j.projectId===p.id&&j.purpose===purpose).slice().reverse()
  const running=conversation.some(j=>['running','queued'].includes(j.status))
  const canvasContext=p.nodes.map(n=>({title:n.data.title,type:n.type,text:n.data.text||n.data.params?.prompt||'',output:s.jobs.find(j=>j.nodeId===n.id&&j.status==='succeeded')?.outputText||''}))
  const shots=p.shots||[]
  const notifyError=(e:unknown)=>s.notify((e as Error).message)
  async function send() {
    if(!provider || !prompt.trim() || busy || running) return
    setBusy(true)
    try {
      const history=conversation.filter(j=>j.status==='succeeded').flatMap(j=>[{role:'user',content:j.prompt},{role:'assistant',content:j.outputText||''}]).slice(-20)
      const message=prompt+(context?'\n\n以下是用户选择发送的当前画布文本：\n'+JSON.stringify(canvasContext):'')
      await request<Job>('POST','/api/jobs',{kind:'text',ratio:'1:1',temperature:.7,count:1,providerId,model,prompt:message,systemPrompt:skill.instructions,outputFormat:skill.outputFormat,skillId:skill.id,skillVersion:skill.version||1,history,purpose,references:[],maskAssetId:undefined,stream:true,maxTokens:8192,projectId:p.id})
      setPrompt(''); await s.refresh()
    } catch(e){notifyError(e)} finally {setBusy(false)}
  }
  function changeShot(id:string,change:Partial<Shot>){s.patch({shots:shots.map(x=>x.id===id?{...x,...change}:x)})}
  function boardToCanvas(kind:'image'|'video') {
    const pr=s.settings.providers.find(p=>supports(p,kind)), baseY=Math.max(0,...p.nodes.map(n=>n.position.y))+420
    const nodes:StudioNode[]=shots.map((shot,i)=>({id:crypto.randomUUID(),type:'generator',position:{x:100+i%3*360,y:baseY+Math.floor(i/3)*400},data:{title:shot.title,kind,params:{prompt:shot.prompt||shot.description,providerId:pr?.id||'',model:pr?.models[0]||'',kind,ratio:'3:2',count:1,references:shot.assetId?[shot.assetId]:[],duration:shot.duration,resolution:'720p'}}}))
    s.patch({nodes:[...p.nodes,...nodes],mode:'canvas'},true);s.notify(`已创建 ${nodes.length} 个${kind==='image'?'图片':'视频'}节点，未提交生成`);close()
  }
  return <div className="modal-backdrop creative-backdrop"><section className="creative-dialog" role="dialog" aria-modal="true" aria-label="创作助手">
    <header><div><span className="eyebrow">CREATIVE ROOM</span><h2>创作助手</h2></div><nav>{[['director','导演',MessageSquare],['skills','技能库',Sparkles],['storyboard','故事板',Clapperboard],['subjects','主体',Sparkles]].map(([id,name,Icon])=>{const I=Icon as typeof Sparkles;return <button key={String(id)} className={tab===id?'active':''} onClick={()=>setTab(String(id))}><I size={16}/>{String(name)}</button>})}</nav><button className="icon-button" aria-label="关闭创作助手" onClick={close}><X size={20}/></button></header>
    {tab==='director'&&<div className="director-engine-switch"><button className={directorMode==='agent'?'active':''} onClick={()=>setDirectorMode('agent')}>本地 Agent</button><button className={directorMode==='api'?'active':''} onClick={()=>setDirectorMode('api')}>文本 API</button></div>}{tab==='director'&&directorMode==='agent'&&<AgentDirector key={p.directorThread||'main'} close={close}/>}{tab==='director'&&directorMode==='api'&&<div className="director-layout"><aside><h3>创作方式</h3><p>自己的模型，自己的创作上下文。</p><label>导演技能<select aria-label="导演技能" value={skillId} onChange={e=>setSkillId(e.target.value)}>{skills.filter(k=>!k.vision).map(k=><option key={k.id} value={k.id}>{k.name}</option>)}</select></label><label>对话服务<select aria-label="对话服务" value={providerId} onChange={e=>{setProviderId(e.target.value);setModel(providers.find(p=>p.id===e.target.value)?.models[0]||'')}}><option value="">选择文本 API</option>{providers.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>模型<select aria-label="导演模型" value={model} onChange={e=>setModel(e.target.value)}>{provider?.models.map(m=><option key={m}>{m}</option>)}</select></label><label className="check-label"><input type="checkbox" checked={context} onChange={e=>setContext(e.target.checked)}/>发送画布文本上下文</label>{context&&<details><summary>查看发送内容</summary><pre>{JSON.stringify(canvasContext,null,2)}</pre></details>}<small>仅发送勾选的画布文本；图片理解请在创作栏选择视觉模型和参考图。历史成功对话最多保留 10 轮上下文。</small><button className="button" disabled={running} onClick={()=>s.patch({directorThread:crypto.randomUUID()})}>新对话</button><details><summary>历史对话</summary>{[...new Set(s.jobs.filter(j=>j.projectId===p.id&&j.purpose?.startsWith('director:')).map(j=>j.purpose!.slice(9)))].map(id=><button className="button" key={id} onClick={()=>s.patch({directorThread:id})}>{id==='main'?'首次对话':id.slice(0,8)}</button>)}</details></aside>
      <div className="director-main"><div className="director-messages">{!conversation.length&&<div className="director-empty"><Sparkles size={32}/><h2>从一个想法开始</h2><p>写剧本、拆分镜、打磨角色，或一起推敲提示词。</p><div>{['把我的想法展开成短片大纲','帮我检查画布中的镜头连续性','把这段故事拆成分镜'].map(t=><button key={t} onClick={()=>setPrompt(t)}>{t}</button>)}</div></div>}{conversation.map(j=><article key={j.id}><div className="director-user">{j.prompt}</div><TextOutput job={j}/></article>)}</div><div className="director-composer"><textarea aria-label="导演消息" placeholder="写下你的想法…" value={prompt} onChange={e=>setPrompt(e.target.value)} onKeyDown={e=>{if(e.ctrlKey&&e.key==='Enter')void send()}}/><footer><small>{skill.name} · 发送至所选 API</small><button className="button primary" disabled={busy||running||!provider||!model||!prompt.trim()} onClick={send}><ArrowUp size={15}/>{running?'回应中':'发送'}</button></footer>{!providers.length&&<button className="text-button" onClick={()=>useStudio.setState({settingsOpen:true})}>先配置文本 API</button>}</div></div></div>}
    {tab==='skills'&&<SkillLibrary close={close}/>}
    {tab==='subjects'&&<Subjects close={close}/>}
    {tab==='storyboard'&&<div className="storyboard-page"><div className="creative-toolbar"><p>{shots.length} 个镜头 · {shots.reduce((n,s)=>n+s.duration,0)} 秒</p><button className="button" onClick={()=>s.patch({shots:[...shots,{id:crypto.randomUUID(),title:`镜头 ${shots.length+1}`,description:'',camera:'',duration:5,dialogue:'',prompt:''}]})}><Plus size={15}/>镜头</button><button className="button" disabled={!shots.length} onClick={()=>downloadFile('故事板.csv',shotsCSV(shots),'text/csv')}>导出 CSV</button><button className="button" disabled={!shots.length} onClick={()=>downloadFile('故事板.json',JSON.stringify({shots},null,2))}>导出 JSON</button><button className="button" disabled={!shots.length} onClick={()=>boardToCanvas('image')}>转图片节点</button><button className="button primary" disabled={!shots.length} onClick={()=>boardToCanvas('video')}>转视频节点</button></div><details className="story-import"><summary>从 JSON 追加镜头</summary><textarea aria-label="故事板 JSON" placeholder='{"shots":[{"description":"画面","prompt":"提示词"}]}' value={raw} onChange={e=>setRaw(e.target.value)}/><button className="button" onClick={()=>{try{s.patch({shots:[...shots,...parseShots(raw)]});setRaw('');s.notify('镜头已追加')}catch(e){notifyError(e)}}}>导入镜头</button></details>
      {!shots.length&&<div className="director-empty"><Clapperboard size={32}/><h2>把故事排成镜头</h2><p>使用“剧本拆分镜”技能生成，再从文本结果加入故事板；也可以手动添加。</p><button className="button" onClick={()=>{setTab('director');setSkillId('builtin-storyboard')}}>用导演拆分镜</button></div>}
      {shots.map((shot,i)=><article className="shot-row" key={shot.id}><div className="shot-number">{String(i+1).padStart(2,'0')}<div><button className="icon-button" aria-label={'上移镜头 '+(i+1)} disabled={!i} onClick={()=>{const rows=[...shots];[rows[i-1],rows[i]]=[rows[i],rows[i-1]];s.patch({shots:rows})}}><ArrowUp size={14}/></button><button className="icon-button" aria-label={'下移镜头 '+(i+1)} disabled={i===shots.length-1} onClick={()=>{const rows=[...shots];[rows[i+1],rows[i]]=[rows[i],rows[i+1]];s.patch({shots:rows})}}><ArrowDown size={14}/></button><button className="icon-button" aria-label={'删除镜头 '+(i+1)} onClick={()=>s.patch({shots:shots.filter(x=>x.id!==shot.id)})}><Trash2 size={14}/></button></div></div><div className="shot-fields"><label>镜头标题<input aria-label={'镜头标题 '+(i+1)} value={shot.title} onChange={e=>changeShot(shot.id,{title:e.target.value})}/></label><label>画面<textarea value={shot.description} onChange={e=>changeShot(shot.id,{description:e.target.value})}/></label><label>运镜<input value={shot.camera} onChange={e=>changeShot(shot.id,{camera:e.target.value})}/></label><label>时长（秒）<input type="number" min={1} max={120} value={shot.duration} onChange={e=>changeShot(shot.id,{duration:Math.max(1,Math.min(120,Number(e.target.value)||1))})}/></label><label>对白 / 旁白<textarea value={shot.dialogue} onChange={e=>changeShot(shot.id,{dialogue:e.target.value})}/></label><label>生成提示词<textarea value={shot.prompt} onChange={e=>changeShot(shot.id,{prompt:e.target.value})}/></label><label>参考图<select value={shot.assetId||''} onChange={e=>changeShot(shot.id,{assetId:e.target.value||undefined})}><option value="">无</option>{s.assets.filter(a=>a.projectId===p.id&&a.mime.startsWith('image/')).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label></div></article>)}
    </div>}
  </section></div>
}
