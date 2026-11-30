import {h3RawWorkflow} from './h3-raw-workflow.mjs'
import WorkflowLibrary from './WorkflowLibrary'
import {videoPresets} from './video-presets.mjs'
import {pikaVideoWorkflow,piVideoWorkflow,detectVideoWorkflow} from './video-workflow.mjs'
import {qwen21Workflow} from './qwen-workflow.mjs'
import {detectMusicWorkflow,musicNames} from './music-workflow.mjs'
import { useState } from 'react'
import {powerLoraClass} from './comfy-loras.mjs'
import { request, type Provider, type ComfyConfig, type ComfyBinding } from './types'

export default function ComfySettings({providers,baseUrl,change,onBusy}:{providers:Provider[];baseUrl:string;change:(providers:Provider[],url:string)=>void;onBusy:(busy:boolean)=>void}) {
  const existing=providers.filter(p=>p.protocol==='comfyui')
  const [selected,setSelected]=useState(existing[0]?.id||'')
  const provider=providers.find(p=>p.id===selected)
  const [url,setUrl]=useState(provider?.baseUrl||baseUrl||'http://127.0.0.1:8189')
  const [name,setName]=useState(provider?.name||'本地 ComfyUI')
  const empty:ComfyConfig={workflow:{},bindings:{images:[]},outputNodes:[],pixels:1048576}
  const [config,setConfig]=useState<ComfyConfig>(provider?.comfy||empty)
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('')
  function reset(id:string){const p=providers.find(p=>p.id===id);setSelected(id);setUrl(p?.baseUrl||baseUrl);setName(p?.name||'本地 ComfyUI');setConfig(p?.comfy||empty);setMessage('');setError('')}
  function update(next:ComfyConfig){setConfig(next);setMessage('');setError('')}
  async function check(){setBusy(true);onBusy(true);setError('');setMessage('');try{const r=await request('POST','/api/comfy/inspect',{baseUrl:url,...(Object.keys(config.workflow).length?{workflow:config.workflow}:{})});if(!r.ok)throw Error(r.message);setMessage(r.message+' · '+r.device)}catch(e){setError((e as Error).message)}finally{setBusy(false);onBusy(false)}}
  async function importFile(file?:File){if(!file)return;setError('');setMessage('');try{if(file.size>5*1024*1024)throw Error('工作流文件最大 5 MB');const value=JSON.parse(await file.text()),workflow=value.prompt||value;if(!workflow||Array.isArray(workflow)||workflow.nodes||!Object.keys(workflow).length||Object.values(workflow).some((n:any)=>!n?.class_type||!n.inputs))throw Error('请选择 ComfyUI 导出的 API 格式 JSON，普通画布 JSON 需要先在 ComfyUI 中导出');const ids=Object.keys(workflow),detected=detectMusicWorkflow(workflow),video=detectVideoWorkflow(workflow),music=!!detected,loraNodes=ids.filter(id=>workflow[id].class_type===powerLoraClass);update({...empty,workflow,kind:video?'video':music?'audio':'image',video:video?.video,music:detected?.music,bindings:video?.bindings||detected?.bindings||empty.bindings,loraNodeId:music||video?undefined:loraNodes.length===1?loraNodes[0]:undefined,outputNodes:ids.filter(id=>video?workflow[id].class_type==='SaveVideo':music?['SaveAudio','SaveAudioAdvanced','SaveAudioMP3','SaveAudioOpus'].includes(workflow[id].class_type):workflow[id].class_type==='SaveImage')});setName(file.name.replace(/\.json$/i,''));setMessage('已导入，请检查并选择参数映射，然后添加或更新配置。')}catch(e){setError((e as Error).message)}}
  const fields=(type:string)=>Object.entries(config.workflow).flatMap(([nodeId,node])=>Object.entries(node.inputs).filter(([,v])=>typeof v===type).map(([input])=>({nodeId,input,label:`${nodeId} · ${node._meta?.title||node.class_type} → ${input}`})))
  const h3=Object.keys(config.workflow).filter(id=>config.workflow[id].class_type==='MiniMaxH3ImageConditioning'),expansion=Object.keys(config.workflow).filter(id=>config.workflow[id].class_type==='TextGenerateV2')
  const encode=(b?:ComfyBinding)=>b?JSON.stringify([b.nodeId,b.input]):''
  const decode=(v:string):ComfyBinding|undefined=>{if(!v)return;const [nodeId,input]=JSON.parse(v);return {nodeId,input}}
  const select=(label:string,key:'prompt'|'width'|'height'|'seed',type:string)=><label>{label}<select aria-label={label} value={encode(config.bindings[key])} onChange={e=>update({...config,bindings:{...config.bindings,[key]:decode(e.target.value)}})}><option value="">{key==='prompt'?'请选择提示词入口':'不映射，沿用工作流'}</option>{fields(type).map(b=><option key={encode(b)} value={encode(b)}>{b.label}</option>)}</select></label>
  async function add(){setError('');if(!config.bindings.prompt||!config.outputNodes.length){setError('请先选择提示词入口和结果输出节点');return}setBusy(true);onBusy(true);try{
    const r=await request('POST','/api/comfy/validate',{baseUrl:url,comfy:config})
    const next:Provider={id:selected||crypto.randomUUID(),name:name.trim()||'本地 ComfyUI',protocol:'comfyui',baseUrl:r.baseUrl,models:[name.trim()||'本地 ComfyUI'],enabled:true,imageEdit:!!(r.comfy.video||r.comfy.h3References||r.comfy.qwenReferences||r.comfy.bindings.images.length),comfy:r.comfy}
    change([...providers.filter(p=>p.id!==next.id),next],r.baseUrl);setSelected(next.id);setMessage('已更新待保存配置，请点击右下角“保存设置”。')
  }catch(e){setError((e as Error).message)}finally{setBusy(false);onBusy(false)}}
  async function addVideoPresets(){setBusy(true);onBusy(true);setError('');setMessage('');try{
    const ready:Provider[]=[],missing:string[]=[]
    for(const p of videoPresets(url)){if(providers.some(v=>v.id===p.id)){missing.push(p.name+'：已有配置，请在模型 API 中启用');continue}const r=await request('POST','/api/comfy/inspect',{baseUrl:url,workflow:p.comfy!.workflow});if(r.ok)ready.push(p);else missing.push(p.name+'：'+r.message)}
    if(ready.length)change([...providers,...ready],url)
    setMessage(`已准备 ${ready.length} 个视频方案，请保存设置。`+(missing.length?' '+missing.join('；'):''))
  }catch(e){setError((e as Error).message)}finally{setBusy(false);onBusy(false)}}
  return <div className="agent-settings"><div className="agent-intro"><div><h3>ComfyUI 本地工作流</h3><p>复用已有模型和扩写链，生成结果回到画布与瀑布流。</p></div></div>
    <label>工作流配置<select aria-label="工作流配置" disabled={busy} value={selected} onChange={e=>reset(e.target.value)}><option value="">新增工作流</option>{existing.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    <label>ComfyUI 地址<input aria-label="ComfyUI 地址" disabled={busy} value={url} onChange={e=>{setUrl(e.target.value);setMessage('')}}/></label>
    <div className="tool-buttons"><button className="button" disabled={busy} onClick={check}>{busy?'正在检查…':'检测连接与工作流'}</button></div>
    <WorkflowLibrary providers={providers} url={url} change={change} disabled={busy} onBusy={v=>{setBusy(v);onBusy(v)}}/>
    <button className="button" disabled={busy} onClick={addVideoPresets}>检测并添加四套视频方案</button>
    <details><summary>视频方案与进阶组合</summary><p>基础选择：Pika 标准／节省显存、pi-H3 四步／两步。新增方案会出现在视频模型菜单。pi-H3 为实验方案，步数少不代表首次加载更快。</p><p>生成后自动高清：在视频参数的高级选项中开启；原片与 RelayVSR 2× 结果分别保存，也可在结果更多菜单单独放大。</p><p>基础对照、二采、Ref2VA 已有短片实测和可导出实验图，位于上方工作流库的“实验”分类。当前需在 ComfyUI 操作，尚未接入创作栏参数和素材上传。</p></details>
    <div className="tool-buttons"><button className="button" disabled={busy} onClick={()=>{setSelected('');setName('Qwen-Image-2.1 · 本地');update(qwen21Workflow());setMessage('已载入独立 Qwen 2.1 模板，请检测模型文件后添加并保存；缺失权重可在依赖与安装下载。')}}>载入 Qwen-Image-2.1 模板</button></div>
    <button className="button" disabled={busy} onClick={()=>{setSelected('');setUrl('http://127.0.0.1:8189');setName('MiniMax H3 视频 · Pika 六步');update(pikaVideoWorkflow());setMessage('已载入视频模板，请检测模型与节点后添加。')}}>载入 Pika 六步视频模板</button><button className="button" disabled={busy} onClick={()=>{setSelected('');setUrl('http://127.0.0.1:8189');setName('MiniMax H3 视频 · Pika 节省显存');update(pikaVideoWorkflow(true));setMessage('需要 KJ Low VRAM Attention 节点，检测后添加。')}}>载入 Pika 节省显存模板</button>
    <details><summary>实验视频模板</summary>{([4,2] as const).map(steps=><button key={steps} className="button" disabled={busy} onClick={()=>{setSelected('');setUrl('http://127.0.0.1:8189');setName(`MiniMax H3 视频 · pi-H3 ${steps} 步`);update(piVideoWorkflow(steps));setMessage('独立 pi-H3 DWD 适配，不叠加 Pika。需要 piFlow 节点及对应权重；实际效果与显存需本机测试。')}}>载入 pi-H3 {steps} 步模板</button>)}</details>
    {config.h3References?.expansionNodeId&&<button className="button" onClick={()=>{setSelected('');setName('MiniMax-H3 · 原始提示词');update(h3RawWorkflow(config));setMessage('已移除扩写链；多参、LoRA 和采样保留。添加并保存为独立工作流。')}}>另建不扩写版本</button>}
    {config.qwenReferences&&<p className="notice">Qwen 2.1：无图文生图，1～10 图编辑。图 1 居中裁切到所选输出尺寸，其余参考保留比例；保持原构图时请选择图 1 的比例。自定义宽高为 32 的倍数。提示词原样传入，不自动扩写。<button className="button ghost" onClick={()=>update({...config,qwenReferences:undefined})}>改为手动映射</button></p>}
    <label>导入 API 工作流<input aria-label="导入 API 工作流" type="file" accept=".json,application/json" disabled={busy} onChange={e=>{void importFile(e.target.files?.[0]);e.target.value=''}}/></label>
    {!!Object.keys(config.workflow).length&&<><label>工作流名称<input aria-label="工作流名称" value={name} onChange={e=>setName(e.target.value)}/></label><p className="fine-print">{Object.keys(config.workflow).length} 个节点。{config.kind==='audio'?'音乐参数随任务传入，模型与采样配置沿用工作流。':'按下方映射传入参数；启用 H3 多参后，有图任务使用多图编辑扩写指令，模型和采样步骤保持原值。'}</p>
      {config.kind==='audio'&&<p className="notice">{musicNames[config.music?.engine||'ace-step15']} 音乐 · 条件节点 {config.music?.conditioningNodeId} · 时长节点 {config.music?.latentNodeId}。在声音模式中选择此工作流，设置歌词、时长与节奏。</p>}{select('提示词入口','prompt','string')}{select('随机种子输入','seed','number')}{config.kind==='video'&&<p className="notice">视频参数在创作栏设置：5～15 秒、480p / 768p、0～2 张首尾帧；加速适配器已固定在模板中。</p>}{!['audio','video'].includes(config.kind||'image')&&<><div className="form-row">{select('宽度输入','width','number')}{select('高度输入','height','number')}</div>
      <label>LoRA 入口<select aria-label="LoRA 入口" value={config.loraNodeId||''} onChange={e=>update({...config,loraNodeId:e.target.value||undefined})}><option value="">不开放任务级 LoRA 调整</option>{Object.entries(config.workflow).filter(([,n])=>n.class_type===powerLoraClass).map(([id,n])=><option key={id} value={id}>{id} · {n._meta?.title||n.class_type}</option>)}</select><small>支持已连入模型链的 Power Lora Loader (rgthree)。选择后在本地参数内调整多个 LoRA 和各自强度。</small></label>
      <label>生成像素预算<input aria-label="生成像素预算" type="number" min={65536} max={33554432} step={65536} value={config.pixels} onChange={e=>update({...config,pixels:Number(e.target.value)})}/><small>映射宽高后按创作栏比例计算，尺寸对齐 64 像素。1048576 约为 1024 × 1024；不映射时沿用原尺寸。</small></label>
      {h3.length===1&&expansion.length===1&&<label className="check-label"><input aria-label="H3 自动多图参考" type="checkbox" checked={!!config.h3References} onChange={e=>update({...config,h3References:e.target.checked?{conditioningNodeId:h3[0],expansionNodeId:expansion[0]}:undefined})}/>H3 自动多图参考（0～4 张，按当前选择动态连接）</label>}
      {config.h3References&&<p className="notice">无图时沿用文生图；{config.h3References.expansionNodeId?'有图时同时送入视觉扩写与 H3。':'描述原样传入 H3，无自动扩写。'}第一张为主要编辑对象，后续按 &lt;Picture 2&gt; 等编号引用。请先移除固定参考图映射。</p>}
      {!config.qwenReferences&&<><label>参考图入口（按选择顺序上传）<select aria-label="添加参考图映射" value="" onChange={e=>{const b=decode(e.target.value);if(b)update({...config,bindings:{...config.bindings,images:[...config.bindings.images,b]}})}}><option value="">选择 LoadImage 的 image 字段；文生图可留空</option>{fields('string').filter(b=>config.workflow[b.nodeId].class_type==='LoadImage'&&b.input==='image'&&!config.bindings.images.some(x=>encode(x)===encode(b))).map(b=><option key={encode(b)} value={encode(b)}>{b.label}</option>)}</select></label>
      {config.bindings.images.map((b,i)=><div className="tool-buttons" key={encode(b)}><span>参考 {i+1} → {b.nodeId}.{b.input}</span><button className="button ghost" onClick={()=>update({...config,bindings:{...config.bindings,images:config.bindings.images.filter((_,n)=>n!==i)}})}>移除</button></div>)}</>}
      </>}<label>结果输出节点 ID<input aria-label="结果输出节点 ID" value={config.outputNodes.join(',')} onChange={e=>update({...config,outputNodes:e.target.value.split(',').map(v=>v.trim()).filter(Boolean)})}/><small>例如 SaveImage 或 SaveAudioAdvanced 节点的 ID，多项用英文逗号分隔。</small></label>
      <button className="button primary" disabled={busy} onClick={add}>{selected?'更新工作流配置':'添加到Viasgen-AI Studio'}</button></>}
    {error&&<p role="alert" className="agent-error">{error}</p>}{message&&<div className="agent-checks" role="status">{message}</div>}
    <div className="notice">先启动对应的 ComfyUI 环境。本页只检测节点和模型文件，完整可运行性以实际生成为准。多份结果按顺序执行；停止任务仅停止Viasgen-AI Studio接收结果，ComfyUI 中的任务请到其队列管理。</div>
  </div>
}
