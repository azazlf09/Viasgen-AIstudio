import {normalizeVideo,validateVideo,applyVideo} from './video-workflow.mjs'
import {normalizeH3References,applyH3References} from './h3-references.mjs'
import {normalizeQwenReferences,applyQwenReferences} from './qwen-references.mjs'
import {normalizeMusicWorkflow,applyMusicWorkflow} from './music-workflow.mjs'
import {musicError,normalizeMusic} from '../src/music.mjs'
import {customSizeError} from '../src/image-size.mjs'
import {powerLoraClass,workflowLoras,loraError,applyLoras} from '../src/comfy-loras.mjs'
import { randomInt, randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'

const fail = message => Object.assign(new Error(message), { status: 400 })
export function comfyUrl(value) {
  let u
  try { u = new URL(value) } catch { throw fail('请输入 ComfyUI 本机服务地址') }
  if (!['http:', 'https:'].includes(u.protocol) || !['127.0.0.1','localhost','[::1]'].includes(u.hostname) || u.username || u.password || u.search || u.hash || u.pathname !== '/') throw fail('ComfyUI 仅连接本机根地址，例如 http://127.0.0.1:8189')
  return u.origin
}
export function apiGraph(value) {
  const graph = value?.prompt || value
  if (!graph || typeof graph !== 'object' || Array.isArray(graph) || graph.nodes || !Object.keys(graph).length || Object.keys(graph).length > 1000) throw fail('请导入 ComfyUI 导出的 API 格式 JSON，普通画布 JSON 不能直接执行')
  for (const [id, n] of Object.entries(graph)) {
    if (!/^[\w:-]+$/.test(id) || !n || typeof n.class_type !== 'string' || !n.inputs || typeof n.inputs !== 'object' || Array.isArray(n.inputs)) throw fail('API 工作流节点格式无效')
    for (const v of Object.values(n.inputs)) if (Array.isArray(v) && (v.length !== 2 || !graph[String(v[0])] || !Number.isInteger(v[1]) || v[1] < 0)) throw fail(`节点 ${id} 存在无效连线`)
  }
  return structuredClone(graph)
}
export function normalizeComfy(value) {
  const workflow = apiGraph(value?.workflow), bindings = {}
  const binding = (v, type) => {
    const nodeId = String(v?.nodeId || ''), input = String(v?.input || '')
    const current = workflow[nodeId]?.inputs?.[input]
    if (!Object.hasOwn(workflow[nodeId]?.inputs || {}, input) || typeof current !== type) throw fail(`参数映射 ${nodeId}.${input} 必须指向未连线的${type === 'string' ? '文本' : '数值'}输入`)
    return {nodeId, input}
  }
  bindings.prompt = binding(value?.bindings?.prompt, 'string')
  for (const key of ['width','height','seed']) if (value.bindings[key]) bindings[key] = binding(value.bindings[key], 'number')
  if (!!bindings.width !== !!bindings.height) throw fail('宽度和高度需要同时映射')
  bindings.images = (value.bindings.images || []).map(v => binding(v, 'string'))
  if (bindings.images.length > 10) throw fail('参考图映射最多 10 个')
  const all = [bindings.prompt, bindings.width, bindings.height, bindings.seed, ...bindings.images].filter(Boolean).map(b => b.nodeId + '.' + b.input)
  if (new Set(all).size !== all.length) throw fail('不同参数不能映射到同一个输入')
  const outputNodes = [...new Set(value.outputNodes || [])].map(String)
  if (!outputNodes.length || outputNodes.some(id => !workflow[id])) throw fail('请选择至少一个图片输出节点')
  const reachable = new Set(), visiting = new Set()
  function visit(id) {
    if (visiting.has(id)) throw fail('工作流存在循环连线')
    if (reachable.has(id)) return
    visiting.add(id)
    for (const v of Object.values(workflow[id].inputs)) if (Array.isArray(v)) visit(String(v[0]))
    visiting.delete(id); reachable.add(id)
  }
  outputNodes.forEach(visit)
  if ([bindings.prompt,bindings.width,bindings.height,bindings.seed,...bindings.images].filter(Boolean).some(b=>!reachable.has(b.nodeId))) throw fail('参数映射必须连接到选定的输出节点，孤立节点不会参与生成')
  const pixels = Number(value.pixels ?? 1048576)
  if (!Number.isInteger(pixels) || pixels < 65536 || pixels > 33554432) throw fail('生成像素预算应在 256²～33554432 之间')
  const loraNodeId = value.loraNodeId ? String(value.loraNodeId) : undefined
  if (loraNodeId && (workflow[loraNodeId]?.class_type !== powerLoraClass || !reachable.has(loraNodeId) || !Array.isArray(workflow[loraNodeId].inputs.model))) throw fail('LoRA 入口必须为已连接模型且参与输出的 Power Lora Loader (rgthree) 节点')
  const h3References=normalizeH3References(value.h3References,workflow,reachable)
  const qwenReferences=normalizeQwenReferences(value.qwenReferences,workflow,reachable,bindings)
  if((h3References||qwenReferences)&&bindings.images.length)throw fail('自动多参与固定参考图映射不能同时启用')
  if(h3References&&qwenReferences)throw fail('H3 图像与 Qwen 多参不能同时启用')
  if(value.kind!==undefined&&!['image','audio','video'].includes(value.kind))throw fail('ComfyUI 工作流类型无效')
  const kind=value.kind||'image'
  if(kind==='audio'&&(h3References||qwenReferences||loraNodeId||bindings.images.length||bindings.width))throw fail('音乐工作流不能使用图片、尺寸或图片 LoRA 映射')
  if(kind!=='audio'&&value.music)throw fail('音乐节点只能用于音频工作流')
  const music=kind==='audio'?normalizeMusicWorkflow(value.music,workflow,reachable,bindings):undefined
  if(kind==='audio'&&outputNodes.some(id=>!['SaveAudio','SaveAudioAdvanced','SaveAudioMP3','SaveAudioOpus'].includes(workflow[id].class_type)))throw fail('音乐结果必须选择音频保存节点')
  const video=kind==='video'?normalizeVideo(value.video,workflow,reachable,bindings):undefined
  if(kind==='video'&&(!video||h3References||qwenReferences||loraNodeId||outputNodes.some(id=>workflow[id].class_type!=='SaveVideo')))throw fail('视频模板需配置专用参数并选择 SaveVideo 输出')
  const result = {...(video?{kind,video}:{}),workflow, bindings, outputNodes, pixels, ...(music?{kind,music}:{}), ...(h3References?{h3References}:{}), ...(qwenReferences?{qwenReferences}:{}), ...(loraNodeId ? {loraNodeId} : {})}
  if (loraNodeId) { const error=loraError(workflowLoras(result),{protocol:'comfyui',comfy:result}); if(error)throw fail(error) }
  return result
}
async function json(base, route, signal, body) {
  const r = await fetch(base + route, {method: body === undefined ? 'GET' : 'POST', headers: {'Content-Type':'application/json'}, ...(body === undefined ? {} : {body:JSON.stringify(body)}), signal, redirect:'error'})
  const data = await r.json()
  if (!r.ok) throw fail(`ComfyUI ${route}：${JSON.stringify(data.error || data).slice(0,1200)}`)
  return data
}
export async function listComfyLoras(baseUrl) {
  const schema=await json(comfyUrl(baseUrl),'/object_info/LoraLoader',AbortSignal.timeout(15000))
  const files=schema.LoraLoader?.input?.required?.lora_name?.[0]
  if (!Array.isArray(files)) throw fail('ComfyUI 未返回本地 LoRA 文件列表')
  return {files:files.filter(f=>typeof f==='string')}
}
export async function inspectComfy(baseUrl, value, parentSignal) {
  const base = comfyUrl(baseUrl), signal = parentSignal ? AbortSignal.any([parentSignal,AbortSignal.timeout(30000)]) : AbortSignal.timeout(30000)
  const [stats, schema] = await Promise.all([json(base,'/system_stats',signal), json(base,'/object_info',signal)])
  const graph = value ? apiGraph(value) : null, issues = []
  if (graph) for (const [id,n] of Object.entries(graph)) {
    const s = schema[n.class_type]
    if (!s) { issues.push(`缺少节点 ${id}：${n.class_type}`); continue }
    for (const key of ['ckpt_name','unet_name','clip_name','vae_name','lora_name','adapter_name','model_name']) {
      const choices = (s.input?.required?.[key] || s.input?.optional?.[key])?.[0]
      if (typeof n.inputs[key] === 'string' && Array.isArray(choices) && !choices.includes(n.inputs[key])) issues.push(`节点 ${id} 缺少模型：${n.inputs[key]}`)
    }
    if (n.class_type===powerLoraClass) {
      const files=schema.LoraLoader?.input?.required?.lora_name?.[0]
      for (const [key,l] of Object.entries(n.inputs)) if (/^lora_/i.test(key) && l?.on && (l.strength!==0 || (l.strengthTwo??0)!==0)) {
        if (!Array.isArray(files) || !files.includes(l.lora)) issues.push(`节点 ${id} 缺少 LoRA：${l.lora}`)
      }
    }
  }
  return {ok:!issues.length, models:[], message:issues.length ? issues.join('\n') : `连接成功${graph ? `，${Object.keys(graph).length} 个节点与模型文件检查通过` : ''}`, issues, device:stats.devices?.[0]?.name || '未知设备', outputNodes:graph ? Object.keys(graph).filter(id => schema[graph[id].class_type]?.output_node) : []}
}
export function validateComfyJob(config, job, inputs = []) {
  if((config.kind||'image')!==job.kind)throw fail('任务类型与 ComfyUI 工作流不一致')
  validateVideo(config,job,inputs)
  const musicIssue=musicError(job.music,{protocol:'comfyui',comfy:config},job.kind)
  if(musicIssue)throw fail(musicIssue)
  const error=loraError(job.comfyLoras,{protocol:'comfyui',comfy:config},job.kind)
  if(error)throw fail(error)
  const sizeError=customSizeError(job,{protocol:'comfyui',comfy:config})
  if(sizeError)throw fail(sizeError)
  if (job.maskAssetId) throw fail('此 ComfyUI 适配尚未映射遮罩输入')
  if(config.h3References&&(inputs.length>4||inputs.some(a=>!a.mime?.startsWith('image/'))))throw fail('H3 多参支持 0～4 张图片')
  if(config.qwenReferences&&(inputs.length>10||inputs.some(a=>!a.mime?.startsWith('image/'))))throw fail('Qwen 2.1 多参支持 0～10 张图片')
  if (!config.video && !config.h3References && !config.qwenReferences && inputs.length !== config.bindings.images.length) throw fail(`此工作流需要 ${config.bindings.images.length} 张参考图，当前为 ${inputs.length} 张`)
  if (job.kind==='image' && !config.bindings.width && job.ratio !== '1:1') throw fail('工作流未映射宽高，请先在本地工作流设置中配置；1:1 选项此时表示沿用原始尺寸')
}
export async function generateComfy({job, provider, inputs, signal, save, pollMs = 1000, prepareGraph}) {
  const base = comfyUrl(provider.baseUrl), config = normalizeComfy(provider.comfy)
  validateComfyJob(config, job, inputs)
  if(config.kind==='audio')job.music=normalizeMusic(job.music,provider)
  const template=structuredClone(config.workflow)
  applyLoras(template,config,job.comfyLoras)
  const check = await inspectComfy(base, template, signal)
  signal.throwIfAborted()
  if (!check.ok) throw fail(check.message)
  if (config.outputNodes.some(id=>!check.outputNodes.includes(id))) throw fail('所选结果节点不是 ComfyUI 输出节点，请检查映射')
  const uploaded = []
  for (const asset of inputs) {
    const form = new FormData()
    form.append('image', new Blob([asset.buffer], {type:asset.mime}), `canvas-${randomUUID()}.${asset.mime.split('/')[1]}`)
    form.append('type','input'); form.append('overwrite','false')
    const r = await fetch(base+'/upload/image', {method:'POST', body:form, signal, redirect:'error'})
    if (!r.ok) throw fail(`参考图上传失败：HTTP ${r.status}`)
    const data = await r.json()
    if (!data.name) throw fail('ComfyUI 未返回上传文件名')
    uploaded.push(data.subfolder ? `${data.subfolder}/${data.name}` : data.name)
  }
  const results = []
  job.comfyRuns = []
  for (let i=0; i<(job.count || 1); i++) {
    signal.throwIfAborted()
    const graph = structuredClone(template), b = config.bindings
    const put = (binding, value) => {if (binding) graph[binding.nodeId].inputs[binding.input] = value}
    put(b.prompt, job.prompt)
    const seed = job.seed??randomInt(0, 2**48 - 1)
    put(b.seed,seed)
    if (job.sizeMode==='custom') {
      put(b.width,job.width); put(b.height,job.height)
    } else if (b.width) {
      const [w,h] = job.ratio.split(':').map(Number), ratio = w/h
      put(b.width, Math.max(64,Math.round(Math.sqrt(config.pixels*ratio)/64)*64))
      put(b.height,Math.max(64,Math.round(Math.sqrt(config.pixels/ratio)/64)*64))
    }
    b.images.forEach((binding,n)=>put(binding,uploaded[n]))
    applyH3References(graph,config,uploaded,job.prompt)
    applyQwenReferences(graph,config,uploaded)
    applyMusicWorkflow(graph,config,job,seed)
    applyVideo(graph,config,job,uploaded)
    if(prepareGraph)await prepareGraph(graph,seed)
    const queued = await json(base,'/prompt',signal,{prompt:graph,client_id:randomUUID()})
    if (!queued.prompt_id || Object.keys(queued.node_errors || {}).length) throw fail(`工作流验证失败：${JSON.stringify(queued.node_errors || queued).slice(0,1200)}`)
    job.remoteId = queued.prompt_id; job.remoteStatus = `ComfyUI 排队 / 执行中（${i+1}/${job.count || 1}）`
    job.comfyRuns.push({promptId:queued.prompt_id,seed:b.seed ? seed : undefined,width:b.width ? graph[b.width.nodeId].inputs[b.width.input] : undefined,height:b.height ? graph[b.height.nodeId].inputs[b.height.input] : undefined,workflow:graph})
    save()
    while (true) {
      const history = await json(base,'/history/'+encodeURIComponent(queued.prompt_id),signal)
      const entry = history[queued.prompt_id]
      if (entry) {
        if (entry.status?.status_str === 'error' || entry.status?.messages?.some(m => ['execution_error','execution_interrupted'].includes(m[0]))) throw fail(`ComfyUI 执行失败：${JSON.stringify(entry.status.messages).slice(0,1200)}`)
        if (entry.status?.completed) {
          const images = config.outputNodes.flatMap(id => entry.outputs?.[id]?.[config.kind==='audio'?'audio':'images'] || [])
          if (!images.length) throw fail('工作流已结束，但所选输出节点没有对应的媒体结果')
          for (const image of images) {
            const query = new URLSearchParams({filename:image.filename,subfolder:image.subfolder || '',type:image.type || 'output'})
            results.push({url:base+'/view?'+query})
          }
          job.remoteStatus = `已完成 ${i+1}/${job.count || 1}`; save(); break
        }
      }
      await delay(pollMs,undefined,{signal})
    }
  }
  return results
}
