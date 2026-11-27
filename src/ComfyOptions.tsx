import {useEffect,useState} from 'react'
import {request,type Draft,type Provider,type ComfyLora} from './types'
import {workflowLoras,loraError} from './comfy-loras.mjs'
import './comfy-options.css'

export default function ComfyOptions({draft,provider,change}:{draft:Draft;provider?:Provider;change:(value:Partial<Draft>)=>void}) {
  const [files,setFiles]=useState<string[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[search,setSearch]=useState('')
  useEffect(()=>{setFiles([]);setError('');setSearch('')},[provider?.id])
  if (draft.kind!=='image'||provider?.protocol!=='comfyui') return null
  const config=provider.comfy,loras=draft.comfyLoras??workflowLoras(config),validation=loraError(draft.comfyLoras,provider)
  const clip=!!config?.workflow[config.loraNodeId||'']?.inputs.clip
  const update=(index:number,value:Partial<ComfyLora>)=>change({comfyLoras:loras.map((l,i)=>i===index?{...l,...value}:l)})
  async function refresh(){setBusy(true);setError('');try{const r=await request('POST','/api/comfy/loras',{providerId:provider!.id});setFiles(r.files)}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
  return <div className="comfy-options"><p className="comfy-caption">ComfyUI · 本地工作流参数</p>{config?.qwenReferences&&<p className="comfy-hint">Qwen 2.1 · 0～10 张参考，按顺序引用图 1、图 2。图 1 会居中裁切到输出尺寸；保留构图请选择相同比例。自定义宽高须为 32 的倍数。描述原样传入，无自动扩写。</p>}{config?.h3References&&<p className="comfy-hint">多图参考：0～4 张。图 1 为主要编辑对象；可写“保留 &lt;Picture 1&gt; 的人物，参考 &lt;Picture 2&gt; 的服装”。{config.h3References.expansionNodeId?'按参考顺序传入自动扩写与生成。':'描述原样传入生成，不经过扩写。'}无图时文生图。</p>}{!config?.loraNodeId?<p className="comfy-hint">此工作流尚未设置 LoRA 入口。请在“设置与连接 → 本地工作流”导入带加载器的 API 工作流并选择 LoRA 节点。</p>:<details onToggle={e=>{if(e.currentTarget.open&&!files.length&&!busy)void refresh()}}><summary>LoRA · {loras.filter(l=>l.enabled&&l.strength!==0).length} 个启用</summary>
    <div className="comfy-lora-body"><div className="comfy-lora-actions"><button type="button" disabled={busy} onClick={refresh}>{busy?'读取中…':'刷新本地 LoRA'}</button><button type="button" onClick={()=>change({comfyLoras:undefined})}>恢复工作流默认</button><button type="button" onClick={()=>change({comfyLoras:[]})}>全部停用</button></div>
    <p className="comfy-hint">{draft.comfyLoras===undefined?'当前沿用工作流默认值':'当前任务独立设置'} · 强度 0 不生效。文件需与基础模型匹配，列表存在不代表兼容。</p>
    <label>筛选 LoRA<input aria-label="筛选 LoRA" placeholder="输入模型名或目录，例如 MiniMax-H3" value={search} onChange={e=>setSearch(e.target.value)}/></label>
    <label>添加 LoRA<select aria-label="添加 LoRA" value="" disabled={busy||loras.length>=10} onChange={e=>{if(e.target.value)change({comfyLoras:[...loras,{name:e.target.value,enabled:true,strength:1}]})}}><option value="">从 ComfyUI 本地模型列表选择</option>{files.filter(f=>!loras.some(l=>l.name===f)&&f.toLowerCase().includes(search.toLowerCase())).map(f=><option key={f} value={f}>{f}</option>)}</select></label>
    {loras.map((l,i)=><div className="comfy-lora-row" key={i}><div className="comfy-lora-title"><label><input aria-label={`启用 LoRA ${i+1}`} type="checkbox" checked={l.enabled} onChange={e=>update(i,{enabled:e.target.checked})}/><span title={l.name}>{l.name}</span></label><button type="button" aria-label={`移除 LoRA ${i+1}`} onClick={()=>change({comfyLoras:loras.filter((_,n)=>n!==i)})}>移除</button></div><div className="comfy-lora-strength"><label>模型强度<input aria-label={`LoRA ${i+1} 强度`} type="number" min={-10} max={10} step={0.05} value={Number.isFinite(l.strength)?l.strength:''} onChange={e=>update(i,{strength:e.target.value===''?NaN:Number(e.target.value)})}/></label><input aria-label={`LoRA ${i+1} 强度滑块`} type="range" min={-2} max={2} step={0.05} value={Number.isFinite(l.strength)?Math.max(-2,Math.min(2,l.strength)):0} onChange={e=>update(i,{strength:Number(e.target.value)})}/>{clip&&<label>CLIP 强度<input aria-label={`LoRA ${i+1} CLIP 强度`} type="number" min={-10} max={10} step={0.05} placeholder="跟随模型" value={l.clipStrength??''} onChange={e=>update(i,{clipStrength:e.target.value===''?undefined:Number(e.target.value)})}/></label>}</div></div>)}
    {!loras.length&&<p className="comfy-hint">不加载 LoRA，使用基础模型生成。</p>}{(error||validation)&&<p role="alert" className="comfy-error">{error||validation}</p>}
    </div></details>}</div>
}
