import {registerVideoTools} from './video-tools.mjs'
import {registerRuntimeLog} from './runtime-log.mjs'
import {registerEngines} from './engines.mjs'
import {registerInstaller} from './installer.mjs'
import {registerAudioTools} from './audio-tools.mjs'
import {flacDuration} from './flac-duration.mjs'
import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { Store, newProject, uid } from './store.mjs'
import { generateText } from './chat.mjs'
import { mediaExtensions, generateMedia, downloadMedia, validateAdapter } from './media.mjs'
import { dreaminaCommand, generateDreamina } from './dreamina.mjs'
import { normalizeSkill } from '../src/skill-package.mjs'
import { normalizeAgent } from './agent-runtime.mjs'
import { registerAgents } from './agents.mjs'
import { detectVoice, generateVoice, voiceUrl } from './voice.mjs'
import { comfyUrl, normalizeComfy, inspectComfy, validateComfyJob, generateComfy, listComfyLoras } from './comfy.mjs'
import {loraError,workflowLoras} from '../src/comfy-loras.mjs'

import {customSizeError} from '../src/image-size.mjs'
import {voiceDurationError} from '../src/voice-duration.mjs'
import {isMusic,musicError,normalizeMusic} from '../src/music.mjs'

const exec = promisify(execFile)
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const fail = (message, status = 400) => Object.assign(new Error(message), { status })
const clean = (value, max = 2000) => String(value ?? '').slice(0, max)
const extensions = mediaExtensions

function serviceUrl(value) {
  let u
  try { u = new URL(value) } catch { throw fail('请输入完整的 http:// 或 https:// 服务地址') }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.search || u.hash) throw fail('服务地址格式不正确，请勿把密钥放在地址里')
  if (u.protocol === 'http:' && !['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname)) throw fail('远端 API 请使用 HTTPS，本机服务可以使用 HTTP')
  return u.href.replace(/\/$/, '')
}

export function createApp({ dataDir = path.join(root, 'data'), secretStore, cliRunner, agentRunner, agentDetector } = {}) {
  const store = new Store(dataDir)
  const secrets = new Map()
  const app = express()
  const jobsRunning = new Set()
  const controllers = new Map()
  app.disable('x-powered-by')
  app.use((req, res, next) => {
    if (req.headers.origin) {
      let origin
      try { origin = new URL(req.headers.origin) } catch { return res.status(403).json({ error: '请求来源无效' }) }
      if (!['127.0.0.1', 'localhost'].includes(origin.hostname)) return res.status(403).json({ error: '仅允许本机界面访问' })
    }
    if (req.path.startsWith('/api') && !['GET', 'HEAD'].includes(req.method) && !req.is('application/json')) return res.status(415).json({ error: '需要 JSON 请求' })
    res.setHeader('X-Content-Type-Options', 'nosniff')
    next()
  })
  app.use(express.json({ limit: '70mb' }))
  const runtime=registerRuntimeLog({app,store,dataDir})
  app.use((req,res,next)=>{res.on('finish',()=>{if(res.statusCode>=400)runtime.record('error','请求失败',{method:req.method,statusCode:res.statusCode})});next()})
  const engines=registerEngines({app,store,dataDir})
  const installer=registerInstaller({app,dataDir,engines})
  registerAudioTools({app,store,dataDir,jobsRunning,controllers})
  const videoTools=registerVideoTools({app,store,dataDir,jobsRunning,controllers})
  registerAgents({ app, store, dataDir, controllers, jobsRunning, runner: agentRunner, detector: agentDetector })
  app.post('/api/voice/detect', async (req,res) => res.json(await detectVoice(req.body.baseUrl)))
  app.post('/api/comfy/inspect', async (req,res) => res.json(await inspectComfy(req.body.baseUrl, req.body.workflow)))
  app.post('/api/comfy/validate', (req,res) => res.json({baseUrl:comfyUrl(req.body.baseUrl),comfy:normalizeComfy(req.body.comfy)}))
  app.post('/api/comfy/loras', async (req,res) => {
    const provider=store.data.settings.providers.find(p=>p.id===req.body.providerId&&p.protocol==='comfyui'&&p.enabled)
    if(!provider)throw fail('请选择已保存的本地工作流')
    res.json(await listComfyLoras(provider.baseUrl))
  })
  const getKey = id => secrets.get(id) || secretStore?.get(id) || ''
  const publicSettings = () => ({ ...store.data.settings, secretStorage: secretStore ? '系统加密' : '仅本次会话', providers: store.data.settings.providers.map(p => ({ ...p, hasKey: Boolean(getKey(p.id)) })) })
  app.get('/api/health', (_req, res) => res.json({ app: 'local-canvas-studio', version: '0.2.1' }))
  app.get('/api/state', (_req, res) => res.json({ ...store.data, settings: publicSettings(), dataDir }))
  app.post('/api/projects', (req, res) => {
    const p = newProject(clean(req.body.name, 100).trim() || '未命名项目')
    store.data.projects.unshift(p); store.save(); res.json(p)
  })
  app.patch('/api/projects/:id', (req, res) => {
    const existing = store.project(req.params.id)
    const p = structuredClone(existing)
    for (const key of ['name', 'mode', 'nodes', 'edges', 'viewport', 'draft', 'shots', 'directorThread', 'subjects']) if (req.body[key] !== undefined) p[key] = req.body[key]
    if (p.shots && (!Array.isArray(p.shots) || p.shots.length > 200)) throw fail('故事板最多 200 个镜头')
    if (!Array.isArray(p.nodes) || !Array.isArray(p.edges)) throw fail('画布数据格式错误')
    p.name = clean(p.name, 100).trim() || '未命名项目'; p.updatedAt = Date.now()
    Object.assign(existing, p)
    store.save(); res.json(p)
  })
  app.post('/api/assets', (req, res) => {
    const p = store.project(req.body.projectId)
    const mime = req.body.mime
    if (!extensions[mime]) throw fail('支持常用图片、MP4 / WebM 视频和 MP3 / WAV / OGG 等音频')
    const buffer = Buffer.from(req.body.base64 || '', 'base64')
    if (!buffer.length || buffer.length > 50 * 1024 * 1024) throw fail('素材不能为空，单文件上限为 50 MB')
    const id = uid(), filename = id + extensions[mime]
    fs.writeFileSync(path.join(dataDir, 'assets', filename), buffer)
    const a = { id, projectId: p.id, name: clean(req.body.name, 200), mime, filename, url: '/media/' + filename, createdAt: Date.now(), favorite: false, prompt: clean(req.body.prompt, 20000), source: 'import', width: Number(req.body.width) || 0, height: Number(req.body.height) || 0 }
    store.data.assets.unshift(a); store.save(); res.json(a)
  })
  app.patch('/api/assets/:id', (req, res) => {
    const a = store.data.assets.find(a => a.id === req.params.id)
    if (!a) throw fail('素材不存在', 404)
    if (typeof req.body.favorite === 'boolean') a.favorite = req.body.favorite
    if (typeof req.body.name === 'string') a.name = clean(req.body.name, 200)
    if (typeof req.body.prompt === 'string') a.prompt = clean(req.body.prompt, 20000)
    store.save(); res.json(a)
  })
  app.put('/api/settings', (req, res) => {
    const s = req.body
    if (!Array.isArray(s.providers) || !Array.isArray(s.tools)) throw fail('设置格式错误')
    const providers = s.providers.map(p => ({ id: clean(p.id, 80) || uid(), name: clean(p.name, 100), protocol: ['openai-image', 'openai-chat', 'openai-speech', 'voicestudio', 'comfyui', 'http-task', 'custom'].includes(p.protocol) ? p.protocol : 'custom', baseUrl: p.baseUrl ? p.protocol === 'comfyui' ? comfyUrl(p.baseUrl) : p.protocol === 'voicestudio' ? voiceUrl(p.baseUrl) : serviceUrl(p.baseUrl) : '', models: [...new Set((p.models || []).map(m => clean(m, 150).trim()).filter(Boolean))], enabled: p.enabled !== false, vision: p.vision === true, imageEdit: p.protocol === 'comfyui' ? !!(p.comfy?.video||p.comfy?.h3References||p.comfy?.qwenReferences||p.comfy?.bindings?.images?.length) : p.imageEdit === true, ...(p.protocol === 'comfyui' ? {comfy: normalizeComfy(p.comfy)} : {}), ...(p.protocol === 'voicestudio' ? {voices: (Array.isArray(p.voices)?p.voices:[]).slice(0,200).map(v=>({id:clean(v.id,100),name:clean(v.name,100),type:clean(v.type,40)}))} : {}), ...(p.protocol === 'http-task' ? { adapter: validateAdapter(p.adapter, p.baseUrl) } : {}) }))
    const rawSkills = s.skills ?? store.data.settings.skills ?? []
    if (!Array.isArray(rawSkills) || rawSkills.length>100) throw fail('自定义技能最多 100 个')
    const skills = rawSkills.map(normalizeSkill)
    if (new Set(skills.map(k=>k.id)).size!==skills.length) throw fail('技能 ID 重复')
    const tools = s.tools.map(t => ({ id: clean(t.id, 80), name: clean(t.name, 100), executable: clean(t.executable, 1000), enabled: t.enabled !== false }))
    for (const p of s.providers) {
      if (p.clearKey) { secrets.delete(p.id); secretStore?.remove(p.id) }
      if (typeof p.apiKey === 'string' && p.apiKey.trim()) {
        if (secretStore) secretStore.set(p.id, p.apiKey.trim())
        else secrets.set(p.id, p.apiKey.trim())
      }
    }
    const retained = new Set(providers.map(p => p.id))
    for (const p of store.data.settings.providers) if (!retained.has(p.id)) { secrets.delete(p.id); secretStore?.remove(p.id) }
    store.data.settings = { providers, tools, skills, agent: normalizeAgent(s.agent ?? store.data.settings.agent), comfyUrl: clean(s.comfyUrl, 1000) || 'http://127.0.0.1:8188' }
    store.save(); res.json(publicSettings())
  })
  app.post('/api/providers/test', async (req, res) => {
    const p = req.body
    if (p.protocol === 'voicestudio') return res.json(await detectVoice(p.baseUrl))
    if (p.protocol === 'comfyui') return res.json(await inspectComfy(p.baseUrl, p.comfy?.workflow))
    const base = serviceUrl(p.baseUrl)
    const key = p.apiKey || getKey(p.id)
    const response = await fetch(base + '/models', { headers: key ? { Authorization: 'Bearer ' + key } : {}, signal: AbortSignal.timeout(15000), redirect: 'error' })
    if (!response.ok) throw fail(`连接失败：HTTP ${response.status}。请检查地址、密钥和 /models 接口。`)
    const result = await response.json()
    const models = Array.isArray(result.data) ? result.data.map(m => m.id).filter(v => typeof v === 'string') : []
    res.json({ ok: true, models, message: models.length ? `连接成功，返回 ${models.length} 个模型` : '服务可达，未返回标准模型列表；可手动填写模型 ID' })
  })
  app.post('/api/tools/detect', async (req, res) => {
    const tool = req.body
    const defaultPath = path.join(os.homedir(), 'bin', 'dreamina.exe')
    const executable = tool.executable || (tool.id === 'dreamina' && fs.existsSync(defaultPath) ? defaultPath : tool.id === 'dreamina' ? 'dreamina' : '')
    if (!executable) throw fail('请填写工具可执行文件的绝对路径')
    if (tool.id !== 'dreamina' && !path.isAbsolute(executable)) throw fail('其他工具请使用可执行文件绝对路径')
    if (/\.(cmd|bat|ps1|sh)$/i.test(executable)) throw fail('请选择程序可执行文件，不支持 shell 脚本')
    try {
      const { stdout, stderr } = await exec(executable, tool.id === 'dreamina' ? ['version'] : ['--version'], { timeout: 15000, windowsHide: true, maxBuffer: 256 * 1024, shell: false })
      res.json({ ok: true, executable, version: (stdout || stderr).trim().slice(0, 2000) })
    } catch { throw fail('工具检测失败：请检查程序路径，或先安装工具。只执行版本查询，不登录、不提交生成。') }
  })
  app.post('/api/tools/dreamina/preview', (req,res) => {
    const p=store.project(req.body.projectId), tool=store.data.settings.tools.find(t=>t.id==='dreamina')
    const inputs=(req.body.references||[]).map(id=>{const a=store.data.assets.find(a=>a.id===id&&a.projectId===p.id);if(!a)throw fail('参考图不存在');return {...a,file:path.join(dataDir,'assets',a.filename)}})
    res.json(dreaminaCommand(req.body,tool,inputs))
  })
  app.post('/api/jobs', async (req, res) => {
    const p = store.project(req.body.projectId)
    const prompt = String(req.body.prompt ?? '').trim()
    if (prompt.length > 100000) throw fail('输入超过 10 万字符，请缩短上游文本后再生成')
    if (!prompt) throw fail('请先输入创作描述')
    const isCLI=req.body.providerId==='tool:dreamina'
    const cliTool=store.data.settings.tools.find(t=>t.id==='dreamina' && t.enabled)
    const provider = isCLI && cliTool ? {id:'tool:dreamina',protocol:'dreamina',baseUrl:'local-cli',tool:cliTool,models:[req.body.model]} : store.data.settings.providers.find(v => v.id === req.body.providerId && v.enabled)
    const isDraft = req.body.draft === true
    if (!isDraft && isCLI && req.body.confirmCLI !== true) throw fail('请先预览即梦命令并确认提交')
    if (!isDraft && (!provider || !provider.baseUrl)) throw fail('请先配置并选择模型 API，或保存为待执行任务')
    const kind = req.body.kind || 'image'
    if (!['image', 'video', 'text', 'audio'].includes(kind)) throw fail('任务类型不受支持')
    const matches = provider && (provider.protocol === 'comfyui' && kind === (provider.comfy?.kind||'image') || provider.protocol === 'dreamina' && ['image','video'].includes(kind) || provider.protocol === 'voicestudio' && kind === 'audio' || provider.protocol === ({text:'openai-chat',image:'openai-image',audio:'openai-speech'}[kind]) || provider.protocol === 'http-task' && provider.adapter?.kind === kind)
    if (!isDraft && !matches) throw fail('所选服务不支持该任务类型，请在设置中配置对应协议')
    const references = Array.isArray(req.body.references) ? [...new Set(req.body.references)] : []
    const inputs = references.map(id => store.data.assets.find(a => a.id === id && a.projectId === p.id))
    if (inputs.some(a => !a) || inputs.length > 10) throw fail('参考素材无效，或超过 10 个')
    const mask = req.body.maskAssetId && store.data.assets.find(a => a.id === req.body.maskAssetId && a.projectId === p.id)
    if (req.body.maskAssetId && (!mask || mask.mime !== 'image/png' || !inputs.length)) throw fail('遮罩必须是本项目 PNG，且至少包含一张参考图')
    if (!isDraft && inputs.length && !['http-task','dreamina'].includes(provider.protocol)) {
      if (kind === 'text' && !provider.vision) throw fail('当前服务未启用视觉输入，请在模型设置中确认能力')
      if (kind === 'image' && !provider.imageEdit) throw fail('当前服务未启用参考图编辑，请在模型设置中确认能力')
      if (kind === 'audio' || inputs.some(a => !a.mime.startsWith('image/'))) throw fail('当前接口仅支持图片参考')
    }
    if (!isDraft && !provider.models.includes(req.body.model)) throw fail('请选择该服务已配置的模型')
    if (!isDraft && provider.protocol === 'openai-image' && !['1:1', '3:2', '2:3'].includes(req.body.ratio)) throw fail('当前图片接口支持 1:1、3:2、2:3，请重新选择比例')
    if (!isDraft && req.body.nodeId && store.data.jobs.some(j => j.projectId === p.id && j.nodeId === req.body.nodeId && jobsRunning.has(j.id))) throw fail('这个节点已有任务运行中，请等待完成')
    const number = (value, fallback, min, max) => Number.isFinite(Number(value)) && value !== undefined ? Math.max(min, Math.min(max, Number(value))) : fallback
    const job = { id: uid(), projectId: p.id, nodeId: clean(req.body.nodeId, 100), prompt, providerId: req.body.providerId || '', model: clean(req.body.model, 150), ratio: ['1:1','16:9','9:16','3:2','2:3','4:3','3:4'].includes(req.body.ratio) ? req.body.ratio : '1:1', count: kind === 'text' ? 1 : Math.max(1, Math.min(4, Number(req.body.count) || 1)), kind, systemPrompt: clean(req.body.systemPrompt, 20000), temperature: number(req.body.temperature, .7, 0, 2), maxTokens: Math.floor(number(req.body.maxTokens, 2048, 64, 32768)), stream: req.body.stream !== false, references: (req.body.references || []).filter(id => store.data.assets.some(a => a.id === id && a.projectId === p.id)), status: isDraft ? 'draft' : 'queued', createdAt: Date.now(), outputIds: [] }
    Object.assign(job, { references, duration:number(req.body.duration,5,1,120), resolution:clean(req.body.resolution,30)||'720p', voice:clean(req.body.voice,100)||'alloy', maskAssetId:mask?.id, operation:clean(req.body.operation,100), skillId:clean(req.body.skillId,80), outputFormat:req.body.outputFormat === 'storyboard' ? 'storyboard' : 'text', purpose:clean(req.body.purpose,100), history:(Array.isArray(req.body.history)?req.body.history:[]).slice(-20).filter(m=>['user','assistant'].includes(m.role)).map(m=>({role:m.role,content:clean(m.content,20000)})) })
    if (req.body.sizeMode && !['preset','custom'].includes(req.body.sizeMode)) throw fail('分辨率模式无效')
    job.sizeMode=req.body.sizeMode==='custom'?'custom':'preset'
    if (job.sizeMode==='custom') { job.width=req.body.width; job.height=req.body.height; const error=customSizeError(job,provider); if(error)throw fail(error) }
    const loras=req.body.comfyLoras ?? (provider?.protocol==='comfyui'&&kind==='image'&&provider.comfy?.loraNodeId ? workflowLoras(provider.comfy) : undefined)
    if(req.body.comfyLoras===null)throw fail('LoRA 参数无效')
    const loraIssue=loraError(loras,provider,kind)
    if(loraIssue)throw fail(loraIssue)
    if(loras!==undefined)job.comfyLoras=structuredClone(loras)
    const voiceIssue=voiceDurationError(req.body.speechDuration,provider,job.model,kind)
    if(voiceIssue)throw fail(voiceIssue)
    if(req.body.speechDuration!==undefined)job.speechDuration=req.body.speechDuration
    const musicIssue=musicError(req.body.music,provider,kind)
    if(musicIssue)throw fail(musicIssue)
    if(isMusic(provider)&&kind==='audio')job.music=normalizeMusic(req.body.music,provider)
    if(req.body.videoPostprocess!==undefined){if(req.body.videoPostprocess!=='relay2'||kind!=='video'||!provider?.comfy?.video)throw fail('自动高清仅支持本地视频工作流');job.videoPostprocess='relay2'}
    if(req.body.seed!==undefined){if(provider?.protocol!=='comfyui'||!Number.isSafeInteger(req.body.seed)||req.body.seed<0||req.body.seed>=2**48)throw fail('固定种子须为 0～2⁴⁸−1 的整数，且仅用于本地工作流');job.seed=req.body.seed}
    if(req.body.sourceAssetId){if(!store.data.assets.some(a=>a.id===req.body.sourceAssetId&&a.projectId===p.id))throw fail('原始素材不属于当前项目');job.sourceAssetId=req.body.sourceAssetId}
    Object.assign(job,{skillVersion:Number.isInteger(req.body.skillVersion)?req.body.skillVersion:undefined,skillStep:clean(req.body.skillStep,100),skillRunId:clean(req.body.skillRunId,80)})
    if (!isDraft && provider.protocol === 'comfyui') validateComfyJob(normalizeComfy(provider.comfy), job, inputs)
    store.data.jobs.unshift(job); store.save(); res.json(job)
    if (!isDraft) execute(job, structuredClone(provider), getKey(provider.id))
  })
  app.delete('/api/jobs/:id',(req,res)=>{
    const job=store.data.jobs.find(j=>j.id===req.params.id);if(!job)throw fail('任务不存在',404)
    if(req.body.confirm!==true)throw fail('请确认删除任务')
    if(jobsRunning.has(job.id)||['running','queued'].includes(job.status))throw fail('请先等待任务结束或停止接收，再删除',409)
    job.deletedAt=Date.now();store.save();runtime.record('info','任务从频道删除',{jobId:job.id});res.json({ok:true})
  })
  app.post('/api/jobs/:id/cancel', (req, res) => {
    const job = store.data.jobs.find(j => j.id === req.params.id)
    if (!job) throw fail('任务不存在', 404)
    if (!controllers.has(job.id)) throw fail('该任务当前不能停止')
    job.status = 'cancelled'; controllers.get(job.id).abort(); if (job.comfyRuns) job.remoteStatus = '已停止接收结果；ComfyUI 中的任务可能仍在执行，请在其队列中管理'; store.save(); res.json(job)
  })
  async function execute(job, provider, key) {
    jobsRunning.add(job.id)
    const controller = new AbortController(); controllers.set(job.id, controller)
    try {
      job.status = 'running'; store.save()
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(provider.protocol === 'comfyui' ? 7200000 : job.kind === 'video' ? 1800000 : 300000)])
      const readAsset = id => { const a=store.data.assets.find(a=>a.id===id && a.projectId===job.projectId); return a ? {...a,file:path.join(dataDir,'assets',a.filename),buffer:fs.readFileSync(path.join(dataDir,'assets',a.filename))} : null }
      const inputs=job.references.map(readAsset).filter(Boolean), mask=readAsset(job.maskAssetId)
      if (job.kind === 'text') {
        await generateText({ job, url: serviceUrl(provider.baseUrl), key, inputs, signal, save: () => store.save() })
        if (job.status !== 'cancelled') job.status = 'succeeded'
        return
      }
      const results = provider.protocol === 'comfyui' ? await generateComfy({job,provider,inputs,signal,save:()=>store.save()}) : provider.protocol === 'voicestudio' ? await generateVoice({job,provider,signal}) : provider.protocol === 'dreamina' ? await generateDreamina({job,tool:provider.tool,inputs,dataDir,signal,save:()=>store.save(),runner:cliRunner}) : await generateMedia({job,provider,key,inputs,mask,signal,save:()=>store.save()})
      for (const item of results) {
        const expected = job.kind === 'image' ? 'image/png' : job.kind === 'video' ? 'video/mp4' : 'audio/mpeg'
        const {buffer,mime} = await downloadMedia(item,expected,signal)
        signal.throwIfAborted()
        const id = uid(), filename = id + extensions[mime]
        fs.writeFileSync(path.join(dataDir, 'assets', filename), buffer)
        if(job.musicRun){const seconds=flacDuration(buffer);if(seconds!==undefined)(job.musicRun.outputs??=[]).push({assetId:id,seconds})}
        const a = { id, projectId: job.projectId, nodeId: job.nodeId, jobId: job.id, name: job.prompt.slice(0, 30), filename, url: '/media/' + filename, mime, prompt: job.prompt, model: job.model, createdAt: Date.now(), favorite: false, source: 'generated',...(job.sourceAssetId?{sourceAssetId:job.sourceAssetId}:{}) }
        store.data.assets.unshift(a); job.outputIds.push(id)
      }
      if (!job.outputIds.length) throw new Error('未找到可保存的媒体结果')
      if (job.status !== 'cancelled') job.status = 'succeeded'
    } catch (e) { if (job.status !== 'cancelled') { job.status = 'failed'; job.error = clean(e.message, 1500) } }
    finally { job.finishedAt = Date.now(); jobsRunning.delete(job.id); controllers.delete(job.id); store.save() }
    if(job.status==='succeeded'&&job.videoPostprocess==='relay2'){
      for(const id of job.outputIds){try{const source=store.data.assets.find(a=>a.id===id);const next=await videoTools.enqueue(source,provider,{parentJobId:job.id});(job.postprocessJobIds??=[]).push(next.job.id);store.save();await next.done}catch(e){job.postprocessError=clean(e.message,500);store.save()}}
    }
  }
  app.use('/media', express.static(path.join(dataDir, 'assets'), { dotfiles: 'deny', setHeaders: res => res.setHeader('Content-Security-Policy', "default-src 'none'") }))
  app.use(express.static(path.join(root, 'dist')))
  app.use((error, _req, res, _next) => res.status(error.status || 500).json({ error: error.status ? error.message : error.name === 'TimeoutError' ? '请求超时，请检查服务是否在线' : '操作失败：' + clean(error.message, 300) }))
  return { app, store, jobsRunning, engines, installer }
}

export async function startServer(options = {}) {
  const result = createApp(options)
  const server = await new Promise((resolve, reject) => {
    const s = result.app.listen(options.port ?? 4317, '127.0.0.1', () => resolve(s)); s.on('error', reject)
  })
  void result.engines.autoStart()
  return { ...result, server, url: `http://127.0.0.1:${server.address().port}` }
}
