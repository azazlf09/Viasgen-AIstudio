import {switchKind} from './feed-options'
import VideoUpscale from './VideoUpscale'
import DeleteJob from './DeleteJob'
import MusicRunInfo from './MusicRunInfo'
import './feed-navigation.css'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowUp, ArrowDown, Clock3, Copy, ImagePlus, Images, Network, Pencil, Search, Star, Upload, Video } from 'lucide-react'
import { useStudio } from './store'
import type { Asset, Job } from './types'
import TextOutput from './TextOutput'
import {parseMusicSuggestion} from './music-assistant.mjs'
import {voiceDurationLabel} from './voice-duration.mjs'
import {imageSizeLabel} from './image-size.mjs'

function displayText(job:Job){
  if(job.purpose!=='music-assistant'||job.status!=='succeeded')return job
  try{const r=parseMusicSuggestion(job.outputText||'');return {...job,outputText:'音乐描述\n'+r.prompt+(r.lyrics?'\n\n歌词\n'+r.lyrics:'')}}catch{return job}
}
const status = { draft: '待执行', queued: '排队中', running: '生成中', succeeded: '已完成', failed: '失败', cancelled: '已停止' }
export default function CreationFeed({ favorites, onUpload }: { favorites: boolean; onUpload: () => void }) {
  const s = useStudio()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const scroll = useRef<HTMLDivElement>(null)
  const assets = s.assets.filter(a => a.projectId === s.currentId)
  const allJobs = s.jobs.filter(j => j.projectId === s.currentId)
  const jobs = allJobs.filter(j=>!j.deletedAt)
  const history=useRef<HTMLDivElement>(null),follow=useRef(true)
  const [edges,setEdges]=useState({top:true,bottom:true})
  function measure(){const el=scroll.current;if(!el)return;const bottom=el.scrollHeight-el.clientHeight-el.scrollTop<24;setEdges({top:el.scrollTop<24,bottom});follow.current=bottom}
  function jump(bottom:boolean,smooth=true){const el=scroll.current;if(!el)return;follow.current=bottom;el.scrollTo({top:bottom?el.scrollHeight:0,behavior:smooth&&!matchMedia('(prefers-reduced-motion: reduce)').matches?'smooth':'instant'});if(!smooth)measure()}
  useLayoutEffect(()=>{follow.current=true;jump(true,false)},[s.currentId,query,filter,favorites])
  useEffect(()=>{const el=scroll.current,content=history.current;if(!el||!content)return;const observer=new ResizeObserver(()=>{if(follow.current)jump(true,false);else measure()});observer.observe(content);observer.observe(el);return()=>observer.disconnect()},[s.currentId])
  useLayoutEffect(()=>{if(follow.current)jump(true,false)},[jobs.length,assets.length])
  const generated = new Set(allJobs.flatMap(j => j.outputIds))
  const rows: { id: string; createdAt: number; prompt: string; assets: Asset[]; job?: Job }[] = [
    ...jobs.map(j => ({ id: j.id, createdAt: j.createdAt, prompt: j.prompt, assets: assets.filter(a => j.outputIds.includes(a.id)), job: j })),
    ...assets.filter(a => !generated.has(a.id)).map(a => ({ id: a.id, createdAt: a.createdAt, prompt: a.prompt || a.name, assets: [a], job: undefined }))
  ].sort((a, b) => a.createdAt - b.createdAt).filter(r =>
    (!favorites || r.assets.some(a => a.favorite)) &&
    (filter === 'all' || (r.job ? r.job.kind === filter : r.assets.some(a => a.mime.startsWith(filter + '/')))) &&
    (!query || (r.prompt + ' ' + (r.job?.model || '') + ' ' + r.assets.map(a => a.name).join(' ')).toLowerCase().includes(query.toLowerCase())))
  function edit(row: typeof rows[number]) {
    if (row.job) { const j = row.job; s.draft({ prompt: j.prompt, kind: j.kind, model: j.model, providerId: j.providerId, ratio: j.ratio,comfyLoras:s.settings.providers.find(p=>p.id===j.providerId)?.comfy?.loraNodeId?(j.comfyLoras??[]):undefined,sizeMode:j.sizeMode||'preset',width:j.width,height:j.height,count: j.count, references: j.references, systemPrompt:j.systemPrompt, temperature:j.temperature, maxTokens:j.maxTokens, stream:j.stream,outputFormat:j.outputFormat,skillId:j.skillId,skillVersion:j.skillVersion,skillStep:j.skillStep,skillRunId:undefined,voice:j.voice,music:j.music,speechDuration:j.speechDuration,duration:j.duration,resolution:j.resolution,videoPostprocess:j.videoPostprocess,maskAssetId:j.maskAssetId,operation:j.operation,history:[],purpose:undefined }) }
    else s.draft({ prompt: row.prompt })
    document.querySelector<HTMLTextAreaElement>('[aria-label="创作描述"]')?.focus()
  }
  function reference(a: Asset) {
    const p = s.projects.find(p => p.id === s.currentId)!
    s.draft({ references: [...new Set([...p.draft.references, a.id])] }); s.notify('已加入参考素材')
  }
  return <div className="feed-frame"><div className="feed-scroll creation-feed" ref={scroll} onScroll={measure}>
    <div className="feed-controls"><div className="filter-tabs">{[['all', '全部'], ['image', '图片'], ['video', '视频'], ['text', '文本'], ['audio','声音']].map(([key, label]) => <button key={key} className={key === filter ? 'active' : ''} onClick={() => setFilter(key)}>{label}</button>)}</div><div className="search"><Search size={16}/><input aria-label="搜索创作记录" placeholder="搜索创作记录" value={query} onChange={e => setQuery(e.target.value)}/></div><button className="icon-button" title="导入素材" aria-label="导入素材" onClick={onUpload}><Upload size={18}/></button></div>
    <div className="creation-history" ref={history}>{rows.map(row => <article className="creation-batch" key={row.id}>
      <header><span>{new Date(row.createdAt).toLocaleString('zh-CN', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span><span>{row.job ? status[row.job.status] : '本地导入'}</span></header>
      <p className="batch-prompt">{row.prompt}</p>
      <div className="batch-meta">{row.job ? <>{row.job.model || '未选择模型'}<i/> {row.job.kind === 'text' ? '文本' : row.job.kind === 'audio' ? voiceDurationLabel(row.job) : `${imageSizeLabel(row.job)} · ${row.job.count} 份`} {row.job.references.length > 0 && <> · {row.job.references.length} 个参考</>}</> : <>{row.assets[0]?.name}</>}</div>
      {row.job?.music&&<MusicRunInfo job={row.job}/>}
      {!!row.job?.references.length && <div className="batch-references">{row.job.references.map(id => { const a = assets.find(a => a.id === id); return a && <button key={id} title={a.name} draggable onDragStart={e=>{e.dataTransfer.clearData();e.dataTransfer.setData('application/studio-asset',a.id)}} onClick={() => useStudio.setState({ selectedAsset: id })}>{a.mime.startsWith('image/')?<img draggable={false} src={a.url} alt={a.name}/>:<span>{a.mime.startsWith('audio/')?'音频':'视频'}</span>}</button> })}</div>}
      {row.job?.kind === 'text' && row.job.status !== 'draft' ? <TextOutput job={displayText(row.job)}/> : row.assets.length > 0 ? <div className={'batch-results count-' + row.assets.length}>{row.assets.filter(a => !favorites || a.favorite).map(a => <div className="batch-result" key={a.id} draggable onDragStart={e => {e.dataTransfer.clearData();e.dataTransfer.setData('application/studio-asset', a.id);e.dataTransfer.effectAllowed='copy'}}>
        <button className="result-image" aria-label={'预览 ' + a.name} onClick={() => useStudio.setState(a.mime.startsWith('image/')?{previewAsset:a.id}:{selectedAsset:a.id})}>{a.mime.startsWith('audio/') ? <audio src={a.url} controls onClick={e=>e.stopPropagation()}/> : a.mime.startsWith('video/') ? <video src={a.url} muted preload="metadata"/> : <img draggable={false} src={a.url} alt={a.name} loading="lazy"/>}</button>
        <div className="result-tools">{!a.mime.startsWith('audio/')&&<button title="用作参考" aria-label={'参考 ' + a.name} onClick={() => reference(a)}><ImagePlus size={16}/></button>}<button title="送入画布" aria-label={'送入画布 ' + a.name} onClick={() => s.addNode('asset', a.id)}><Network size={16}/></button><button title="收藏" aria-label={'收藏 ' + a.name} className={a.favorite ? 'favorited' : ''} onClick={() => s.favorite(a).catch(e => s.notify(e.message))}><Star size={16} fill={a.favorite ? 'currentColor' : 'none'}/></button></div>
      </div>)}</div> : <div className={'batch-pending ' + row.job?.status}><Clock3 size={21}/><span>{row.job?.error || (row.job?.status === 'draft' ? '任务已保存，等待连接生成服务' : status[row.job!.status])}</span></div>}
      <footer>{row.assets.filter(a=>a.mime.startsWith('video/')).map(a=><details key={a.id}><summary>更多</summary><VideoUpscale asset={a}/></details>)}{row.assets.filter(a=>a.mime.startsWith('audio/')).map(a=><button key={a.id} onClick={()=>useStudio.setState({selectedAsset:a.id})}><Pencil size={14}/>编辑音频</button>)}<button onClick={() => edit(row)}><Pencil size={14}/>重新编辑</button><button onClick={async () => { try { await navigator.clipboard.writeText(row.prompt); s.notify('已复制提示词') } catch { s.notify('请在重新编辑后选择文字复制') } }}><Copy size={14}/>复制提示词</button>{row.job && <button onClick={() => useStudio.setState({ tasksOpen: true })}><Clock3 size={14}/>任务详情</button>}{row.job&&<DeleteJob job={row.job}/>}</footer>
    </article>)}{!rows.length && <div className="feed-empty"><span className="feed-empty-symbol">✧</span><h1>{query || filter !== 'all' || favorites ? '暂无匹配记录' : '今天，想创作什么？'}</h1><p>{query || filter !== 'all' || favorites ? '调整筛选条件，或开始一次新的创作。' : '写下画面描述，或添加一张参考图。'}</p><div><button className="button" onClick={onUpload}><ImagePlus size={17}/>上传参考</button><button className="button" onClick={() => s.draft(switchKind(s.projects.find(p=>p.id===s.currentId)!.draft,'image',s.settings))}><Images size={17}/>图片生成</button><button className="button" onClick={() => s.draft(switchKind(s.projects.find(p=>p.id===s.currentId)!.draft,'video',s.settings))}><Video size={17}/>视频构思</button></div></div>}</div>
  </div><nav className="feed-jumps" aria-label="瀑布流位置">{!edges.top&&<button title="回到最顶" aria-label="回到最顶" onClick={()=>jump(false)}><ArrowUp size={18}/></button>}{!edges.bottom&&<button title="回到最新" aria-label="回到最低" onClick={()=>jump(true)}><ArrowDown size={18}/></button>}</nav></div>
}
