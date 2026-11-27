import {useRef,useState} from 'react'
import {Plus,Upload,Download} from 'lucide-react'
import {useStudio} from './store'
import {request,type Skill,type SkillContent,type Settings,type SkillStep} from './types'
import {builtInSkills,downloadFile} from './creative'
import {applyDraft,contentOf,exportSkills,fromFiles,importSkills,normalizeContent,normalizeSkill,compileInstruction} from './skill-package.mjs'
import {builtInFlows,buildSkillFlow,skillSteps,stepProviders} from './skill-flow'

export default function SkillLibrary({close}:{close:()=>void}){
  const s=useStudio(),p=s.projects.find(p=>p.id===s.currentId)!
  const skills=[...builtInFlows,...builtInSkills,...(s.settings.skills||[])]
  const [selected,setSelected]=useState<Skill|null>(null),[editor,setEditor]=useState<SkillContent|null>(null),[file,setFile]=useState('SKILL.md'),[fileName,setFileName]=useState(''),[query,setQuery]=useState(''),[filter,setFilter]=useState('all'),[error,setError]=useState(''),[saving,setSaving]=useState(false)
  const [plan,setPlan]=useState<Skill|null>(null),[input,setInput]=useState(''),[bindings,setBindings]=useState<Record<string,{providerId:string;model:string}>>({})
  const picker=useRef<HTMLInputElement>(null),folder=useRef<HTMLInputElement>(null)
  const fail=(e:unknown)=>setError((e as Error).message)
  async function save(next:Skill[]){
    if(saving)return
    setSaving(true);setError('')
    try{const settings=await request<Settings>('PUT','/api/settings',{...useStudio.getState().settings,skills:next});useStudio.setState({settings})}finally{setSaving(false)}
  }
  async function saveOne(k:Skill){await save([...(useStudio.getState().settings.skills||[]).filter(x=>x.id!==k.id),k])}
  function edit(k:Skill){
    const copy=k.id.startsWith('builtin-')?{...k,id:crypto.randomUUID(),version:1,origin:'Viasgen-AI Studio原创副本',revisions:[]}:k
    const c=contentOf(copy.draft?{...copy,...copy.draft}:copy)
    if(!c.files)c.files=[{path:'SKILL.md',content:c.instructions}]
    setSelected(copy);setEditor(c);setFile('SKILL.md');setError('');setPlan(null)
  }
  function newSkill(){edit({id:crypto.randomUUID(),name:'新技能',description:'',category:'自定义',instructions:'请在这里编写技能指令。',outputFormat:'text',enabled:false,version:1,origin:'本地自定义'})}
  async function persist(apply:boolean){
    if(!selected||!editor)return
    try{
      const content=normalizeContent(editor),current=useStudio.getState().settings.skills?.find(k=>k.id===selected.id)
      const next=apply?(current?applyDraft(current,content):normalizeSkill({...selected,...content,draft:undefined})):{...(current||selected),draft:content}
      await saveOne(next);setSelected(next);s.notify(apply?'版本已应用，新建调用使用此版本':'草稿已保存，已应用版本保持不变')
    }catch(e){fail(e)}
  }
  async function importFiles(files:FileList|null,directory=false){
    if(!files?.length)return
    try{
      const list=Array.from(files);if(list.reduce((n,f)=>n+f.size,0)>2e6)throw Error('导入文件总量不能超过 2 MB')
      let imported:Skill[]
      if(directory){const rows=await Promise.all(list.map(async f=>({path:f.webkitRelativePath.split('/').slice(1).join('/'),content:await f.text()})));imported=[fromFiles(rows,list[0].webkitRelativePath.split('/')[0])]}
      else {const f=list[0];imported=/\.md$/i.test(f.name)?[fromFiles([{path:'SKILL.md',content:await f.text()}],f.name.replace(/\.md$/i,''))]:importSkills(await f.text())}
      if(imported.length+(s.settings.skills?.length||0)>100)throw Error('自定义技能最多 100 个')
      await save([...(s.settings.skills||[]),...imported]);s.notify(`已导入 ${imported.length} 个技能，请检查内容后启用`)
    }catch(e){fail(e)}
  }
  function preview(k:Skill){
    setPlan(k);setEditor(null);setError('');setInput(p.draft.prompt||'')
    setBindings(Object.fromEntries(skillSteps(k).map(step=>{const pr=stepProviders(s.settings.providers,step,k.vision)[0];return [step.id,{providerId:pr?.id||'',model:pr?.models[0]||''}]})))
  }
  function expand(){if(!plan)return;try{if(useStudio.getState().settings.skills?.find(k=>k.id===plan.id)?.enabled===false)throw Error('该技能已停用，请先启用');const result=buildSkillFlow(plan,p,input,bindings);s.patch({nodes:result.nodes,edges:result.edges,mode:'canvas'},true);s.notify('技能已展开为节点；检查参数后点击运行工作流');close()}catch(e){fail(e)}}
  function patchStep(i:number,patch:Partial<SkillStep>){if(editor)setEditor({...editor,steps:editor.steps?.map((x,n)=>n===i?{...x,...patch}:x)})}
  const jobs=s.jobs.filter(j=>j.projectId===p.id&&j.skillId)
  return <div className="skills-page">
    <div className="creative-toolbar"><p>技能包与创作流程</p><button className="button" disabled={saving} onClick={newSkill}><Plus size={14}/>新建技能</button><button className="button" disabled={saving} onClick={()=>picker.current?.click()}><Upload size={14}/>导入文件</button><button className="button" disabled={saving} onClick={()=>folder.current?.click()}>导入目录</button><button className="button" onClick={()=>downloadFile('创作技能包.json',exportSkills(skills))}><Download size={14}/>导出技能包</button>
      <input className="hidden" aria-label="导入技能文件" ref={picker} type="file" accept=".json,.md" onChange={e=>{void importFiles(e.target.files);e.target.value=''}}/>
      <input className="hidden" aria-label="导入技能目录" ref={folder} type="file" {...{webkitdirectory:''}} onChange={e=>{void importFiles(e.target.files,true);e.target.value=''}}/>
    </div>
    {error&&<p className="skill-error" role="alert">{error}</p>}
    {editor&&selected&&<section className="package-editor" aria-label="技能包编辑器">
      <header><b>{selected.name} · v{selected.version||1}{selected.draft?' · 有草稿':''}</b><span>{selected.origin||'本地自定义'}</span><button className="button" disabled={saving} onClick={()=>{setEditor(null);setSelected(null)}}>关闭编辑</button></header>
      <div className="package-metadata"><label>技能名称<input aria-label="技能名称" value={editor.name} onChange={e=>setEditor({...editor,name:e.target.value})}/></label><label>简介<input aria-label="技能简介" value={editor.description} onChange={e=>setEditor({...editor,description:e.target.value})}/></label><label>输出格式<select value={editor.outputFormat} onChange={e=>setEditor({...editor,outputFormat:e.target.value as Skill['outputFormat']})}><option value="text">文本</option><option value="storyboard">故事板 JSON</option></select></label><label className="check-label"><input type="checkbox" checked={!!editor.vision} onChange={e=>setEditor({...editor,vision:e.target.checked})}/>需要视觉模型</label></div>
      <div className="package-files"><aside>{editor.files?.map(f=><button className={file===f.path?'active':''} key={f.path} onClick={()=>setFile(f.path)}>{f.path}</button>)}<input aria-label="新文件路径" placeholder="references/style.md" value={fileName} onChange={e=>setFileName(e.target.value)}/><button className="button" onClick={()=>{if(!fileName.trim()||editor.files?.some(f=>f.path===fileName))return;setEditor({...editor,files:[...(editor.files||[]),{path:fileName,content:''}]});setFile(fileName);setFileName('')}}>添加文本文件</button></aside><div><label>{file}<textarea aria-label="技能文件正文" rows={12} value={editor.files?.find(f=>f.path===file)?.content||''} onChange={e=>setEditor({...editor,files:editor.files?.map(f=>f.path===file?{...f,content:e.target.value}:f)})}/></label>{file!=='SKILL.md'&&<button className="text-button" onClick={()=>{setEditor({...editor,files:editor.files?.filter(f=>f.path!==file)});setFile('SKILL.md')}}>删除此文件</button>}</div></div>
      <details open><summary>执行步骤 · {editor.steps?.length||1} 步</summary><p>不添加步骤时，使用 SKILL.md 调用一次文本模型。辅助文件仅在勾选后发送。媒体生成放在最后一步。</p>{editor.steps?.map((step,i)=><div className="skill-step-editor" key={step.id}><label>步骤 {i+1}<input aria-label={`步骤名称 ${i+1}`} value={step.name} onChange={e=>patchStep(i,{name:e.target.value})}/></label><label>能力<select aria-label={`步骤能力 ${i+1}`} value={step.kind} onChange={e=>patchStep(i,{kind:e.target.value as SkillStep['kind']})}>{[['text','文本'],['image','图片'],['video','视频'],['audio','声音']].map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label><label>指令文件<select aria-label={`步骤文件 ${i+1}`} value={step.file} onChange={e=>patchStep(i,{file:e.target.value})}>{editor.files?.map(f=><option key={f.path}>{f.path}</option>)}</select></label><label>输出<select value={step.outputFormat} onChange={e=>patchStep(i,{outputFormat:e.target.value as SkillStep['outputFormat']})}><option value="text">文本 / 媒体</option><option value="storyboard">故事板 JSON</option></select></label><div className="step-resources">{editor.files?.filter(f=>f.path!==step.file).map(f=><label className="check-label" key={f.path}><input type="checkbox" checked={step.resources.includes(f.path)} onChange={e=>patchStep(i,{resources:e.target.checked?[...step.resources,f.path]:step.resources.filter(p=>p!==f.path)})}/>{f.path}</label>)}</div><button className="text-button" onClick={()=>setEditor({...editor,steps:editor.steps?.filter((_,n)=>n!==i)})}>删除步骤</button></div>)}<button className="button" disabled={(editor.steps?.length||0)>=12} onClick={()=>setEditor({...editor,steps:[...(editor.steps||[]),{id:crypto.randomUUID(),name:`步骤 ${(editor.steps?.length||0)+1}`,kind:'text',file:'SKILL.md',resources:[],outputFormat:editor.outputFormat}]})}>添加步骤</button></details>
      {!!selected.revisions?.length&&<details><summary>历史版本 · 最近 10 版</summary>{selected.revisions.map(r=><button className="button" key={r.version} onClick={()=>{setEditor({...r.content,files:r.content.files||[{path:'SKILL.md',content:r.content.instructions}]});setFile('SKILL.md');s.notify('历史内容已载入编辑器，应用后生成新版本')}}>载入 v{r.version}</button>)}</details>}
      <footer><small>保存草稿不改变当前调用；应用版本后已有节点仍保留原指令快照。</small><button className="button" disabled={saving} onClick={()=>persist(false)}>保存草稿</button><button className="button primary" disabled={saving} onClick={()=>persist(true)}>应用版本</button></footer>
    </section>}
    {plan&&<section className="skill-plan" aria-label="技能执行预览"><header><h3>{plan.name} · v{plan.version||1}</h3><button className="button" onClick={()=>setPlan(null)}>关闭预览</button></header><label>本次创作输入<textarea aria-label="技能创作输入" value={input} onChange={e=>setInput(e.target.value)} rows={3}/></label>{skillSteps(plan).map((step,i)=>{const ps=stepProviders(s.settings.providers,step,plan.vision),binding=bindings[step.id],pr=ps.find(p=>p.id===binding?.providerId);return <div className="skill-plan-step" key={step.id}><b>{i+1}. {step.name}</b><label>API 服务<select aria-label={`步骤服务 ${i+1}`} value={binding?.providerId||''} onChange={e=>{const p=ps.find(p=>p.id===e.target.value);setBindings({...bindings,[step.id]:{providerId:p?.id||'',model:p?.models[0]||''}})}}><option value="">稍后在节点配置</option>{ps.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>模型<select aria-label={`步骤模型 ${i+1}`} value={binding?.model||''} onChange={e=>setBindings({...bindings,[step.id]:{...binding,model:e.target.value}})}><option value="">选择模型</option>{pr?.models.map(m=><option key={m}>{m}</option>)}</select></label><details><summary>查看发送的指令与辅助文件</summary><pre>{compileInstruction(plan,step)}</pre></details></div>})}<footer><small>仅创建节点，不提交 API。完成后在画布检查并运行，可逐步执行。</small><button className="button primary" disabled={!input.trim()} onClick={expand}>展开到画布</button></footer></section>}
    <div className="skill-filters"><input aria-label="搜索技能" placeholder="搜索技能名称、用途…" value={query} onChange={e=>setQuery(e.target.value)}/><select aria-label="技能来源筛选" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">全部技能</option><option value="mine">本地技能</option><option value="flow">多步骤工作流</option></select></div>
    <div className="skill-grid">{skills.filter(k=>(filter!=='mine'||!k.id.startsWith('builtin-'))&&(filter!=='flow'||(k.steps?.length||0)>1)&&(k.name+k.description).includes(query)).map(k=><article key={k.id}><small>{k.origin|| (k.id.startsWith('builtin-')?'Viasgen-AI Studio原创':'本地自定义')} · v{k.version||1}{k.enabled===false?' · 已停用':''}{k.draft?' · 有草稿':''}</small><h3>{k.name}</h3><p>{k.description}</p><small>{k.files?.length||1} 个文件 · {k.steps?.length||1} 个步骤</small><details><summary>查看技能内容</summary>{(k.files||[{path:'SKILL.md',content:k.instructions}]).map(f=><div key={f.path}><b>{f.path}</b><pre>{f.content}</pre></div>)}</details><footer><button className="button primary" disabled={k.enabled===false} onClick={()=>preview(k)}>执行预览</button><button className="button" onClick={()=>edit(k)}>{k.id.startsWith('builtin-')?'另存编辑':'编辑'}</button><button className="button" onClick={()=>downloadFile(k.name+'.skill.json',exportSkills([k]))}>导出</button>{!k.id.startsWith('builtin-')&&<button className="button" disabled={saving} onClick={()=>saveOne({...k,enabled:k.enabled===false}).catch(fail)}>{k.enabled===false?'启用':'停用'}</button>}{!k.id.startsWith('builtin-')&&<button className="text-button" disabled={saving} onClick={()=>{if(window.confirm('删除技能“'+k.name+'”及其草稿和历史版本？已有节点和执行记录会保留。'))void save((s.settings.skills||[]).filter(x=>x.id!==k.id)).then(()=>{if(selected?.id===k.id){setSelected(null);setEditor(null)}if(plan?.id===k.id)setPlan(null)}).catch(fail)}}>删除</button>}</footer></article>)}</div>
    <details className="skill-history"><summary>本项目技能执行记录 · {jobs.length}</summary>{jobs.map(j=><article key={j.id}><b>{j.skillStep||skills.find(k=>k.id===j.skillId)?.name||'技能调用'} · v{j.skillVersion||1}</b><span>{({draft:'待执行',queued:'排队',running:'运行中',succeeded:'完成',failed:'失败',cancelled:'停止'})[j.status]} · {j.model}</span><small>{j.skillRunId?'链路 '+j.skillRunId.slice(0,8):'独立调用'}</small><details><summary>实际输入与结果</summary><b>系统指令</b><pre>{j.systemPrompt||'无'}</pre><b>输入</b><pre>{j.prompt}</pre><b>结果</b><pre>{j.outputText||j.error||'查看媒体结果'}</pre>{j.outputIds.map(id=>{const a=s.assets.find(a=>a.id===id);return a?<a key={id} href={a.url} target="_blank" rel="noreferrer">{a.name}</a>:null})}</details></article>)}</details>
  </div>
}
