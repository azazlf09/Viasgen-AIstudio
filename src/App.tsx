import VideoOptions from './VideoOptions'
import DeleteJob from './DeleteJob'
import JobTiming from './JobTiming'
import MusicRunInfo from './MusicRunInfo'
import Tutorial, {tutorialSeenKey} from './Tutorial'
import AudioEditor from './AudioEditor'
import MusicAssistant from './MusicAssistant'
import WorkflowRunner from './WorkflowRunner'
import CreativePanel from './CreativePanel'
import MaskEditor from './MaskEditor'
import { supports, builtInSkills } from './creative'
import { useCallback, useEffect, useRef, useState } from 'react'
import { HelpCircle, ArrowUp, ArrowUpRight, Check, CheckCircle2, ChevronDown, Clock3, Copy, Download, FolderOpen, Grid2X2, ImagePlus, Images, Layers3, LayoutGrid, Loader2, MoreHorizontal, Network, Plus, Search, Settings2, SlidersHorizontal, Sparkles, Star, Terminal, Upload, Video, X, Type, AlertCircle, PanelLeftClose, PanelLeftOpen, Pencil, FileJson, Pin, Music2 } from 'lucide-react'
import { useStudio, resolveTask, nodeDraft } from './store'
import { request, type Asset, type Job, type Kind, type Draft } from './types'
import Canvas from './Canvas'
import CreationFeed from './CreationFeed'
import Settings from './Settings'
import LLMOptions from './LLMOptions'
import TextOutput from './TextOutput'
import FeedComposer from './FeedComposer'
import VoiceOptions from './VoiceOptions'
import { acceptsReference, ratioChoices, referenceLimit, selectModel, switchKind } from './feed-options'
import ImageSizeOptions from './ImageSizeOptions'
import ComfyOptions from './ComfyOptions'
import ImageViewer from './ImageViewer'
import {voiceDurationLabel} from './voice-duration.mjs'
import {isMusic} from './music.mjs'
import {imageSizeLabel} from './image-size.mjs'

const time = (t: number) => new Date(t).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
const labels = { draft: '待执行', queued: '排队中', running: '生成中', succeeded: '已完成', failed: '失败', cancelled: '已停止' }

function AssetMedia({ asset, controls = false }: { asset: Asset; controls?: boolean }) { return asset.mime.startsWith('audio/') ? <audio src={asset.url} controls preload="metadata"/> : asset.mime.startsWith('video/') ? <video src={asset.url} controls={controls} muted={!controls} preload="metadata"/> : <img src={asset.url} alt={asset.name} loading="lazy"/> }

export default function App() {
  const s = useStudio()
  const p = s.projects.find(p => p.id === s.currentId)
  const draft = p ? nodeDraft(p, p.mode === 'canvas' ? s.selectedNode : undefined) : undefined!
  const [tutorialOpen,setTutorialOpen]=useState(false),tutorialChecked=useRef(false)
  const dismissTutorial=useCallback(async()=>{try{await request('POST','/api/install/onboarding',{});setTutorialOpen(false);try{localStorage.setItem(tutorialSeenKey,'1')}catch{}}catch(e){useStudio.getState().notify('首次设置状态保存失败：'+(e as Error).message)}},[])
  useEffect(()=>{if(!s.ready||!p||tutorialChecked.current)return;tutorialChecked.current=true;request('GET','/api/install').then(r=>{try{if(r.firstRun||!localStorage.getItem(tutorialSeenKey))setTutorialOpen(true)}catch{setTutorialOpen(true)}}).catch(()=>setTutorialOpen(true))},[s.ready,p?.id])
  const [workflowOpen,setWorkflowOpen]=useState(false)
  const [creativeOpen,setCreativeOpen]=useState(false)
  const [maskAsset,setMaskAsset]=useState<Asset|null>(null)
  const [favorites, setFavorites] = useState(false)
  const [sidebar, setSidebar] = useState(true)
  const [newProject, setNewProject] = useState(false)
  const [projectName, setProjectName] = useState('')
  const [rename, setRename] = useState(false)
  const [assetPanel, setAssetPanel] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [dropActive, setDropActive] = useState(false)
  const [command, setCommand] = useState('')
  const [cliTask,setCliTask]=useState<(Draft & {projectId:string;nodeId?:string})|null>(null)
  const [detailPrompt, setDetailPrompt] = useState('')
  const uploadRef = useRef<HTMLInputElement>(null)
  const composerRef = useRef<HTMLDivElement>(null)
  const uploadAsReference = useRef(false)
  const preview = s.assets.find(a=>a.id===s.previewAsset&&a.mime.startsWith('image/'))
  const detail = s.assets.find(a => a.id === s.selectedAsset)
  const projectAssets = s.assets.filter(a => a.projectId === s.currentId)
  const projectJobs = s.jobs.filter(j => j.projectId === s.currentId&&!j.deletedAt)
  useEffect(() => { s.load() }, [])
  useEffect(() => { const timer = setInterval(() => useStudio.getState().refresh().catch(() => {}), 900); return () => clearInterval(timer) }, [])
  useEffect(() => { setDetailPrompt(detail?.prompt || '') }, [detail?.id])
  useEffect(() => {
    const element = composerRef.current
    if (!element || p?.mode !== 'feed') return
    const observer = new ResizeObserver(() => document.documentElement.style.setProperty('--composer-space', `${element.getBoundingClientRect().height + 40}px`))
    observer.observe(element)
    return () => observer.disconnect()
  }, [p?.id, p?.mode, s.ready])
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { useStudio.setState({ selectedAsset: '', settingsOpen: false, tasksOpen: false }); setNewProject(false); setRename(false); setCommand(''); setCreativeOpen(false); setMaskAsset(null); return }
      if (document.querySelector('[role="dialog"]') || useStudio.getState().settingsOpen || (e.target as HTMLElement).closest('input,textarea,select,[contenteditable="true"]')) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? s.redo() : s.undo() }
    }; window.addEventListener('keydown', listener); return () => window.removeEventListener('keydown', listener)
  }, [])
  async function upload(files: FileList | File[]) {
    setDropActive(false)
    let count = 0
    try { for (const f of Array.from(files)) {
      if(uploadAsReference.current){const state=useStudio.getState(),project=state.projects.find(p=>p.id===state.currentId)!,current=nodeDraft(project,project.mode==='canvas'?state.selectedNode:undefined),provider=state.settings.providers.find(p=>p.id===current.providerId);if(current.references.length>=referenceLimit(current,provider)||!acceptsReference(current,{mime:f.type} as Asset,provider))throw Error('当前模型不支持该参考，或参考数量已满')}
      const asset = await s.addAsset(f); count++
      if (uploadAsReference.current) {
        const state = useStudio.getState(), project = state.projects.find(p => p.id === state.currentId)!
        const current = nodeDraft(project, project.mode === 'canvas' ? state.selectedNode : undefined)
        state.draft({ references:[...current.references, asset.id] })
      }
    } s.notify(`已导入 ${count} 个素材${uploadAsReference.current ? '并加入参考' : '，两种模式共用'}`) }
    catch (e) { s.notify(`已导入 ${count} 个；${(e as Error).message}`) }
    finally { uploadAsReference.current = false }
  }
  function pickFiles(reference = false) { uploadAsReference.current = reference; uploadRef.current?.click() }
  async function copy(text: string) { try { await navigator.clipboard.writeText(text); s.notify('已复制') } catch { s.notify('浏览器未允许剪贴板访问，请选中文字复制') } }
  function reuse(a: Asset) { s.draft({ prompt: a.prompt }); useStudio.setState({ selectedAsset: '' }); s.notify('提示词已填入创作栏') }
  function reference(a: Asset) { if (!p) return; s.draft({ references: Array.from(new Set([...draft.references, a.id])) }); useStudio.setState({ selectedAsset: '' }); s.notify('已加入参考素材') }
  function exportProject() {
    if (!p) return
    const blob = new Blob([JSON.stringify({ ...p, assets: projectAssets.map(({ url, ...a }) => a) }, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = p.name + '.project.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
    s.notify('已导出项目结构；素材文件请在设置中的数据目录备份')
  }
  async function submit(asDraft = false) {
    if (!p) return
    if (submitting) return
    const nodeId = p.mode === 'canvas' && p.nodes.find(n => n.id === s.selectedNode)?.type === 'generator' ? s.selectedNode : undefined
    const task = resolveTask(p, s.assets, nodeId, s.jobs)
    setSubmitting(true)
    try {
      if (!asDraft && draft.providerId === 'tool:dreamina') {
        if(task.inputIssues.length) throw new Error(task.inputIssues.join('；'))
        const snapshot={...task,duration:task.duration||5,resolution:task.resolution||'720p',projectId:p.id,nodeId}
        const preview=await request('POST','/api/tools/dreamina/preview',snapshot)
        setCliTask(snapshot);setCommand(JSON.stringify(preview,null,2));return
      }
      await s.submit(asDraft || !draft.providerId, nodeId)
    } catch (e) { s.notify((e as Error).message) }
    finally { setSubmitting(false) }
  }
  if (!s.ready) return <div className="loading-screen"><Loader2 size={28} className="spin"/><p>正在打开Viasgen-AI Studio</p></div>
  if (!p) return <div className="loading-screen"><AlertCircle/><h2>本地服务尚未连接</h2><p>{s.error || '请通过启动程序打开工作台，不要直接打开 index.html。'}</p><button className="button" onClick={s.load}>重试连接</button></div>
  const selectedProvider = s.settings.providers.find(x => x.id === draft.providerId)
  const activeTask = resolveTask(p, s.assets, p.mode === 'canvas' && p.nodes.find(n => n.id === s.selectedNode)?.type === 'generator' ? s.selectedNode : undefined, s.jobs)
  const executable = !!selectedProvider && supports(selectedProvider,draft.kind) || ['image','video'].includes(draft.kind) && draft.providerId === 'tool:dreamina'
  const running = p.mode === 'canvas' && s.jobs.some(j => j.nodeId === s.selectedNode && ['queued','running'].includes(j.status))
  const isCLI = draft.providerId === 'tool:dreamina'
  const models = isCLI ? (draft.kind === 'video' ? ['seedance2.0fast','seedance2.0','seedance2.0_vip','seedance2.0fast_vip','seedance2.0mini'] : ['5.0', '5.0Pro', '4.7', '4.6', '4.5', '4.0']) : selectedProvider?.models || []
  const composer = <div ref={composerRef} className={'composer-wrap ' + (assetPanel ? 'with-assets' : '')}><div className="composer">
      <div className="composer-tabs">{([['image',Images,'图片'],['video',Video,'视频'],['text',Type,'文本'],['audio',Music2,'声音']] as const).map(([key,Icon,label]) => <button key={key} className={draft.kind === key ? 'active' : ''} onClick={() => { s.draft(switchKind(draft,key,s.settings)) }}><Icon size={14}/>{label}</button>)}<span>{p.mode === 'canvas' && s.selectedNode ? '节点参数' : '创作参数'}</span><button className="icon-button" title="模型设置" aria-label="模型设置" onClick={() => useStudio.setState({ settingsOpen: true })}><SlidersHorizontal size={15}/></button></div>
      {!!draft.references.length && <div className="reference-strip">{draft.references.map((id,index) => { const a = s.assets.find(a => a.id === id); return a ? <div key={id} title={`参考 ${index+1}：${a.name}`}><AssetMedia asset={a}/>{index>0&&<button className="move-reference" aria-label={'前移参考 '+a.name} onClick={()=>{const refs=[...draft.references];[refs[index-1],refs[index]]=[refs[index],refs[index-1]];s.draft({references:refs})}}>←</button>}<button aria-label={'移除参考 ' + a.name} onClick={() => s.draft({ references: draft.references.filter(x => x !== id) })}><X size={12}/></button></div> : null })}<small>{draft.references.length} 个参考素材 · 随任务保存</small></div>}
      {draft.kind === 'text' && <div className="skill-selector"><select aria-label="创作技能" value={draft.skillId||''} onChange={e=>{const k=[...builtInSkills,...(s.settings.skills||[])].filter(k=>k.enabled!==false&&!k.steps?.length).find(k=>k.id===e.target.value);s.draft({skillId:k?.id,skillVersion:k?.version||1,skillStep:undefined,skillRunId:undefined,systemPrompt:k?.instructions||'',outputFormat:k?.outputFormat||'text'})}}><option value="">自定义创作指令</option>{[...builtInSkills,...(s.settings.skills||[])].filter(k=>k.enabled!==false&&!k.steps?.length).map(k=><option key={k.id} value={k.id}>{k.name}</option>)}</select></div>}{draft.kind === 'text' && <LLMOptions draft={draft} change={s.draft}/>}
      {draft.kind === 'video' && <VideoOptions draft={draft} provider={selectedProvider} change={s.draft}/>}
      {draft.kind === 'audio' && <div className="media-options"><VoiceOptions draft={draft} provider={selectedProvider} change={s.draft}/>{isMusic(selectedProvider)&&<MusicAssistant draft={draft} change={s.draft}/>}<small>{isMusic(selectedProvider)?'本地音乐模型 · 时长与歌词在上方设置':selectedProvider?.protocol==='voicestudio'?'本机语音模型 · 单次最多 4096 字符':'填写模型支持的音色，描述框中填写朗读文本。'}</small></div>}
      <ImageSizeOptions draft={draft} provider={selectedProvider} change={s.draft}/>
      {draft.kind==='image'&&selectedProvider?.protocol==='comfyui'&&<details className="comfy-local-panel" key={selectedProvider.id}><summary>本地工作流参数</summary><ComfyOptions draft={draft} provider={selectedProvider} change={s.draft}/></details>}
      {draft.maskAssetId && <div className="mask-note">已附加局部重绘遮罩<button className="text-button" onClick={()=>s.draft({maskAssetId:undefined,operation:undefined})}>移除遮罩</button></div>}
      {!!activeTask.inputIssues.length && <div className="input-issues">{activeTask.inputIssues.join('；')}</div>}
      {p.mode === 'canvas' && p.edges.some(e => e.target === s.selectedNode) && <details className="input-preview"><summary>连线输入 · {p.edges.filter(e => e.target === s.selectedNode).length} 个上游</summary><pre>{activeTask.prompt || '等待上游结果'}</pre><small>{activeTask.references.length} 个参考素材</small></details>}
      <textarea aria-label="创作描述" placeholder={draft.kind === 'image' ? '描述你想看到的画面，或从素材中选择参考…' : draft.kind === 'video' ? '描述镜头、动作和节奏…' : draft.kind==='audio'?(isMusic(selectedProvider)?'描述曲风、乐器、节奏和情绪…':'输入需要朗读的文本…'):'写下故事、分镜或提示词构思…'} value={draft.prompt} onChange={e => s.draft({ prompt: e.target.value })} onKeyDown={e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); void submit(!executable) } }}/>
      <div className="composer-bottom"><button className="icon-button attach" title="导入参考素材" aria-label="导入参考素材" disabled={referenceLimit(draft,selectedProvider)===0} onClick={() => pickFiles(true)}><Plus size={20}/></button><select className="provider-select" aria-label="生成服务" value={draft.providerId} onChange={e => { const pr = s.settings.providers.find(x => x.id === e.target.value); s.draft(selectModel(draft,e.target.value,pr?.models[0] || (e.target.value === 'tool:dreamina' ? (draft.kind==='video'?'seedance2.0fast':'5.0') : ''),s.settings)) }}><option value="">选择生成服务</option>{s.settings.providers.filter(x => supports(x,draft.kind)).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}{['image','video'].includes(draft.kind) && s.settings.tools.some(t => t.id === 'dreamina' && t.enabled) && <option value="tool:dreamina">即梦 CLI · 命令预览</option>}</select>{models.length > 0 && <select className="model-select" aria-label="生成模型" value={draft.model} onChange={e => s.draft({ model: e.target.value,speechDuration:undefined })}>{models.map(m => <option key={m} value={m}>{m}</option>)}</select>}<span className="composer-divider"/>{!['text','audio'].includes(draft.kind) && <><select aria-label="画面比例" value={draft.sizeMode==='custom'?'custom':draft.ratio} onChange={e => s.draft({ ratio: e.target.value,sizeMode:'preset' })}>{draft.sizeMode==='custom'&&<option value="custom" disabled>自定义 {imageSizeLabel(draft)}</option>}{ratioChoices(draft,selectedProvider).map(r => <option key={r} value={r}>{selectedProvider?.protocol==='comfyui'&&!selectedProvider.comfy?.bindings.width?'工作流原尺寸':r}</option>)}</select><select aria-label="生成数量" value={draft.count} onChange={e => s.draft({ count: Number(e.target.value) })}>{[1,2,3,4].map(n => <option key={n} value={n}>{n} 份</option>)}</select></>}<div className="composer-spacer"/>{draft.providerId && <button className="icon-button save-draft" title="仅保存待执行任务" aria-label="仅保存待执行任务" disabled={submitting || !!running || !activeTask.prompt.trim() || !!activeTask.inputIssues.length} onClick={() => submit(true)}><Pin size={16}/></button>}<button className="generate-button" disabled={submitting || !!running || !activeTask.prompt.trim() || !!activeTask.inputIssues.length} onClick={() => submit(!executable)}>{submitting ? <Loader2 size={16} className="spin"/> : <ArrowUp size={17}/>}<span>{running ? '生成中' : selectedProvider?.protocol === 'openai-chat' && draft.kind === 'text' ? '生成文本' : isCLI ? '预览命令' : executable ? (draft.kind === 'audio' ? '生成声音' : draft.kind === 'video' ? '生成视频' : '生成图片') : '保存任务'}</span></button></div>
    </div><div className="composer-footnote">{selectedProvider?.protocol === 'openai-chat' && draft.kind === 'text' ? '文本发送至所选 API · 按服务商计费' : selectedProvider?.protocol === 'openai-image' && draft.kind === 'image' ? `实际请求 ${draft.ratio === '1:1' ? '1024 × 1024' : draft.ratio === '3:2' ? '1536 × 1024' : '1024 × 1536'} · 按服务商计费` : isCLI ? '本机即梦 CLI · 预览后确认提交' : selectedProvider?.protocol === 'comfyui' ? 'ComfyUI · 本机生成 · 保留工作流扩写与采样' : selectedProvider?.protocol === 'voicestudio' ? 'VoiceStudio · 本机生成' : executable ? '发送至所选 API · 按服务商计费' : '本地保存 · 接入模型后可提交生成'}<span>Ctrl + Enter</span></div></div>
  return <div className={'app ' + (sidebar ? '' : 'sidebar-collapsed') + (p.mode === 'canvas' ? ' canvas-mode' : ' feed-mode')} onDragOver={e => {if(e.dataTransfer.types.includes('application/studio-asset')||e.dataTransfer.types.includes('Files')){e.preventDefault();e.dataTransfer.dropEffect=(e.target as HTMLElement).closest('.composer-wrap')?'copy':e.dataTransfer.types.includes('application/studio-asset')?'none':'copy'}}} onDrop={e => {e.preventDefault();setDropActive(false);const inside=!!(e.target as HTMLElement).closest('.composer-wrap'),id=e.dataTransfer.getData('application/studio-asset');if(id){if(inside){const asset=projectAssets.find(a=>a.id===id);if(asset&&acceptsReference(draft,asset,selectedProvider)&&draft.references.length<referenceLimit(draft,selectedProvider))reference(asset);else s.notify('当前模型不支持该参考，或参考数量已满')}return}if(e.dataTransfer.files.length){uploadAsReference.current=inside;void upload(e.dataTransfer.files)}}}>
    <input ref={uploadRef} className="hidden" type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,audio/mpeg,audio/wav,audio/ogg,audio/mp4,audio/flac" onChange={e => { if (e.target.files) void upload(e.target.files); e.target.value = '' }}/>
    <aside className="sidebar"><div className="brand"><span className="brand-mark">◈</span><div><b>Viasgen-AI</b><small>STUDIO · 本地创作</small></div><button className="icon-button collapse" aria-label="收起侧栏" onClick={() => setSidebar(false)}><PanelLeftClose size={17}/></button></div>
      <button className="new-project" onClick={() => { setProjectName(''); setRename(false); setNewProject(true) }}><Plus size={18}/>新建项目<span>＋</span></button>
      <nav><button className={!favorites ? 'active' : ''} onClick={() => setFavorites(false)}><LayoutGrid size={18}/>创作空间</button><button className={favorites ? 'active' : ''} onClick={() => { setFavorites(true); s.patch({ mode: 'feed' }) }}><Star size={18}/>我的收藏<span className="nav-count">{projectAssets.filter(a => a.favorite).length || ''}</span></button><button onClick={() => useStudio.setState({ tasksOpen: !s.tasksOpen })}><Clock3 size={18}/>创作任务<span className="nav-count">{projectJobs.length || ''}</span></button></nav>
      <div className="projects-label"><span>我的项目</span><button className="icon-button" title="新建项目" onClick={() => { setProjectName(''); setRename(false); setNewProject(true) }}><Plus size={15}/></button></div><div className="project-list">{s.projects.map(item => <button key={item.id} className={item.id === p.id ? 'selected' : ''} onClick={() => { s.selectProject(item.id); setFavorites(false) }}><FolderOpen size={16}/><span>{item.name}</span>{item.id === p.id && <span className="project-active-dot"/>}</button>)}</div>
      <div className="sidebar-footer"><div className="local-note"><span className="status-dot"/><div>本地工作空间<small>素材与项目，始终在手边</small></div></div><button onClick={() => useStudio.setState({ settingsOpen: true })}><Settings2 size={18}/>设置与连接<ChevronDown size={14}/></button><button className="tutorial-entry" onClick={()=>setTutorialOpen(true)}><HelpCircle size={15}/>使用教程</button><div className="profile"><span>V</span><div>我的工作台<small>个人工作台</small></div><span className="version">v0.2</span></div></div>
    </aside>
    <main className="workspace"><header className="topbar"><div className="breadcrumb">{(!sidebar || p.mode === 'canvas') && <button className="icon-button" aria-label="展开侧栏" onClick={() => { if (p.mode === 'canvas') s.patch({ mode: 'feed' }); setSidebar(true) }}><PanelLeftOpen size={19}/></button>}<span>工作空间</span><ChevronDown className="crumb-arrow" size={12}/><button title="重命名项目" onClick={() => { setProjectName(p.name); setRename(true); setNewProject(true) }}>{p.name}<Pencil size={12}/></button></div>
      <div className="mode-switch" aria-label="创作模式"><button className={p.mode === 'feed' ? 'active' : ''} onClick={() => s.patch({ mode: 'feed' })}><Grid2X2 size={16}/>瀑布流</button><button className={p.mode === 'canvas' ? 'active' : ''} onClick={() => s.patch({ mode: 'canvas' })}><Network size={16}/>画布</button></div>
      <div className="top-actions">{(!sidebar||p.mode==='canvas')&&<button className="icon-button" aria-label="使用教程" title="使用教程" onClick={()=>setTutorialOpen(true)}><HelpCircle size={17}/></button>}{p.mode==='canvas'&&<button className="button" onClick={()=>setWorkflowOpen(true)}>运行工作流</button>}<button className="button creative-entry" aria-label="创作助手" onClick={()=>setCreativeOpen(true)}><Sparkles size={16}/>创作助手</button><button className="icon-button" aria-label="设置与连接" title="设置与连接" onClick={() => useStudio.setState({ settingsOpen: true })}><Settings2 size={18}/></button><span className={'save-status ' + (s.saveState === '保存失败' ? 'error' : '')}><CheckCircle2 size={13}/>{s.saveState}</span><button className={'icon-button ' + (assetPanel ? 'active' : '')} title="项目素材" aria-label="项目素材" onClick={() => setAssetPanel(!assetPanel)}><Images size={19}/></button><button className="icon-button" title="导出项目结构" aria-label="导出项目结构" onClick={exportProject}><FileJson size={18}/></button></div>
    </header>
    <div className="workspace-body">
      {p.mode === 'canvas' ? <Canvas editor={composer} onAssets={() => setAssetPanel(!assetPanel)} onUpload={() => pickFiles()}/> : <CreationFeed key={p.id} favorites={favorites} onUpload={() => pickFiles()}/>}
      {assetPanel && <aside className="asset-panel"><header><b>项目素材 <small>{projectAssets.length}</small></b><button className="icon-button" aria-label="关闭素材面板" onClick={() => setAssetPanel(false)}><X size={17}/></button></header><button className="button" onClick={() => pickFiles()}><Plus size={16}/>导入素材</button><p>拖到画布，或点击 + 添加节点</p><div className="asset-panel-grid">{projectAssets.map(a => <div key={a.id} draggable onDragStart={e => e.dataTransfer.setData('application/studio-asset', a.id)}><button onClick={() => useStudio.setState({ selectedAsset: a.id })}><AssetMedia asset={a}/></button><button className="add-to-canvas" aria-label={'添加素材节点 ' + a.name} onClick={() => s.addNode('asset', a.id)}><Plus size={15}/></button><small>{a.name}</small></div>)}</div>{!projectAssets.length && <div className="panel-empty"><Images size={27}/><p>还没有素材<br/>先导入一张参考图</p></div>}</aside>}
    </div>
    {p.mode === 'feed' && <FeedComposer key={p.id} project={p} draft={draft} composerRef={composerRef} withAssets={assetPanel} submitting={submitting} issues={activeTask.inputIssues} onUpload={()=>pickFiles(true)} onSubmit={submit} onAssistant={()=>setCreativeOpen(true)}/>}
    </main>
    {tutorialOpen&&<Tutorial close={dismissTutorial} settings={async()=>{await dismissTutorial();useStudio.setState({settingsOpen:true})}}/>}
    {workflowOpen && <WorkflowRunner close={()=>setWorkflowOpen(false)}/>}
    {creativeOpen && <CreativePanel key={p.id} close={()=>setCreativeOpen(false)}/>}
    {maskAsset && <MaskEditor asset={maskAsset} close={()=>setMaskAsset(null)}/>}
    {s.settingsOpen && <Settings/>}
    {s.tasksOpen && <div className="drawer-backdrop" onClick={() => useStudio.setState({ tasksOpen: false })}><aside className="task-drawer" onClick={e => e.stopPropagation()}><header><div><h2>创作任务</h2><p>{p.name} · {projectJobs.length} 个任务</p></div><button className="icon-button" aria-label="关闭任务" onClick={() => useStudio.setState({ tasksOpen: false })}><X size={20}/></button></header><div className="task-list">{projectJobs.length ? projectJobs.map(j => <article className="job-card" key={j.id}><div><span className={'job-status ' + j.status}>{j.status === 'running' && <Loader2 size={12} className="spin"/>}{labels[j.status]}</span><small>{time(j.createdAt)}</small></div><p>{j.prompt}</p><JobTiming job={j}/><DeleteJob job={j}/><footer><span>{j.model || '待选择模型'} · {j.kind === 'text' ? '文本' : j.kind === 'audio' ? voiceDurationLabel(j) : `${imageSizeLabel(j)} · ${j.count} 份`}</span><button className="text-button" onClick={() => { s.draft({ prompt: j.prompt, providerId: j.providerId, model: j.model, ratio: j.ratio, comfyLoras:s.settings.providers.find(p=>p.id===j.providerId)?.comfy?.loraNodeId?(j.comfyLoras??[]):undefined,sizeMode:j.sizeMode||'preset',width:j.width,height:j.height,count: j.count, kind: j.kind, references: j.references, systemPrompt:j.systemPrompt, temperature:j.temperature, maxTokens:j.maxTokens, stream:j.stream,outputFormat:j.outputFormat,skillId:j.skillId,skillVersion:j.skillVersion,skillStep:j.skillStep,skillRunId:undefined,voice:j.voice,music:j.music,speechDuration:j.speechDuration,duration:j.duration,resolution:j.resolution,videoPostprocess:j.videoPostprocess,maskAssetId:j.maskAssetId,operation:j.operation,history:[],purpose:undefined }); useStudio.setState({ tasksOpen: false }) }}>复用参数<ArrowUpRight size={12}/></button></footer>{j.kind === 'text' && j.status !== 'draft' && <TextOutput job={j}/>} {j.music&&<MusicRunInfo job={j}/>} {j.error && j.kind !== 'text' && <div className="job-error">{j.error}</div>}{j.remoteId && <small>远端任务：{j.remoteId} · {j.remoteStatus}</small>}{j.kind !== 'text' && ['running','queued'].includes(j.status) && <button className="text-button" onClick={()=>request('POST',`/api/jobs/${j.id}/cancel`,{}).then(s.refresh).catch(e=>s.notify(e.message))}>{s.settings.providers.find(p=>p.id===j.providerId)?.protocol==='comfyui'?'停止接收（ComfyUI 队列仍需自行管理）':'停止本地接收（不取消远端计费）'}</button>}{j.status === 'draft' && <small className="draft-note">仅保存在本地，未提交生成</small>}{!!j.outputIds.length && <div className="job-outputs">{j.outputIds.map(id => { const a = s.assets.find(a => a.id === id); return a && <button key={id} onClick={() => useStudio.setState({ selectedAsset: id })}><AssetMedia asset={a}/></button> })}</div>}</article>) : <div className="panel-empty"><Clock3 size={30}/><h3>创作从一个想法开始</h3><p>保存或提交的任务会出现在这里。</p></div>}</div></aside></div>}
    {preview&&<ImageViewer key={preview.id} asset={preview} close={()=>useStudio.setState({previewAsset:''})} onDetails={()=>useStudio.setState({previewAsset:'',selectedAsset:preview.id})}/>}
    {detail?.mime.startsWith('audio/')&&<AudioEditor key={detail.id} asset={detail} close={()=>useStudio.setState({selectedAsset:''})}/>}{detail && !detail.mime.startsWith('audio/') && <div className="modal-backdrop asset-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) useStudio.setState({ selectedAsset: '' }) }}><section className="asset-dialog" role="dialog" aria-label="素材详情"><div className={'asset-full '+(detail.mime.startsWith('image/')?'image-previewable':'')} onDoubleClick={()=>{if(detail.mime.startsWith('image/'))useStudio.setState({previewAsset:detail.id})}}><AssetMedia asset={detail} controls/>{detail.mime.startsWith('image/')&&<button className="button image-expand-button" onClick={()=>useStudio.setState({previewAsset:detail.id})}>全屏看图</button>}</div><aside><header><span className="eyebrow">素材详情</span><button className="icon-button" aria-label="关闭素材详情" onClick={() => useStudio.setState({ selectedAsset: '' })}><X size={19}/></button></header><h2>{detail.name}</h2><p className="detail-meta">{time(detail.createdAt)} · {detail.model || '本地导入'}</p><label>提示词 / 创作备注<textarea rows={7} aria-label="素材创作备注" value={detailPrompt} onChange={e => setDetailPrompt(e.target.value)} placeholder="记录这份素材的创作描述…"/></label><button className="button" onClick={async () => { try { await request('PATCH', '/api/assets/' + detail.id, { prompt: detailPrompt }); await s.refresh(); s.notify('备注已保存') } catch (e) { s.notify((e as Error).message) } }}><Check size={15}/>保存备注</button><div className="detail-actions">{detail.mime.startsWith('image/') && <button className="button" onClick={()=>{setMaskAsset(detail);useStudio.setState({selectedAsset:''})}}>局部重绘遮罩</button>}<button className="button" onClick={() => { s.addNode('asset', detail.id); useStudio.setState({ selectedAsset: '' }) }}><Network size={16}/>送入画布</button><button className="button" onClick={() => reference(detail)}><ImagePlus size={16}/>用作参考</button><button className="button" onClick={() => reuse({ ...detail, prompt: detailPrompt })}><Copy size={15}/>复用提示词</button><button className={'button ' + (detail.favorite ? 'favorited' : '')} onClick={() => s.favorite(detail).catch(e => s.notify(e.message))}><Star size={15} fill={detail.favorite ? 'currentColor' : 'none'}/>{detail.favorite ? '已收藏' : '收藏素材'}</button></div><a className="button primary download" href={detail.url} download={detail.name}><Download size={16}/>下载原文件</a></aside></section></div>}
    {newProject && <div className="modal-backdrop"><form className="small-dialog" onSubmit={async e => { e.preventDefault(); if (!projectName.trim()) return; try { if (rename) s.patch({ name: projectName.trim() }); else await s.createProject(projectName.trim()); setNewProject(false); setRename(false) } catch (e) { s.notify((e as Error).message) } }}><h2>{rename ? '重命名项目' : '新建项目'}</h2><p>素材、画布和创作记录会保存在这个项目里。</p><label>项目名称<input autoFocus aria-label="项目名称" value={projectName} maxLength={100} onChange={e => setProjectName(e.target.value)} placeholder="例如：秋日短片 · 视觉探索"/></label><footer><button type="button" className="button ghost" onClick={() => { setNewProject(false); setRename(false) }}>取消</button><button className="button primary" disabled={!projectName.trim()}>{rename ? '保存名称' : '创建项目'}</button></footer></form></div>}
    {command && <div className="modal-backdrop"><section className="small-dialog command-dialog" role="dialog" aria-label="即梦调用预览"><header><h2>即梦 CLI 调用预览</h2><button className="icon-button" aria-label="关闭调用预览" onClick={() => setCommand('')}><X size={19}/></button></header><p>以下为真实 CLI 参数格式。点击“确认提交”会使用本机即梦登录账户并消耗积分；可仅保存任务。</p><pre>{command}</pre><footer><button className="button" onClick={() => copy(command)}><Copy size={15}/>复制调用参数</button><button className="button" disabled={submitting} onClick={async()=>{try{await request('POST','/api/jobs',{...cliTask,draft:true});await s.refresh();setCommand('')}catch(e){s.notify((e as Error).message)}}}>保存为待执行任务</button><button className="button primary" disabled={submitting||!cliTask} onClick={async()=>{setSubmitting(true);try{await request('POST','/api/jobs',{...cliTask,confirmCLI:true});await s.refresh();setCommand('');s.notify('即梦任务已提交，结果将回到项目')}catch(e){s.notify((e as Error).message)}finally{setSubmitting(false)}}}>确认提交（消耗积分）</button></footer></section></div>}
    {dropActive && <div className="drop-overlay" onDragLeave={() => setDropActive(false)}><Upload size={38}/><h2>松开，加入当前项目</h2><p>图片或视频 · 单个文件不超过 50 MB</p></div>}
    {s.toast && <div className="toast" role="status"><CheckCircle2 size={17}/>{s.toast}</div>}
    {s.error && p && <div className="persistent-error"><AlertCircle size={16}/>{s.error}<button onClick={() => useStudio.setState({ error: '' })}><X size={13}/></button></div>}
  </div>
}
