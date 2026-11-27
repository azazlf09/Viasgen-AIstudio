import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomBytes } from 'node:crypto'
import { uid } from './store.mjs'
import { detectAgent, normalizeAgent, runAgent } from './agent-runtime.mjs'
import { invokeCanvasTool } from './agent-tools.mjs'

export function registerAgents({ app, store, dataDir, controllers, jobsRunning, runner = runAgent, detector = detectAgent }) {
  const cwd = path.join(dataDir, 'agent-workspace')
  fs.mkdirSync(cwd, { recursive: true })
  const active = new Map()
  app.post('/api/agents/detect', async (req,res) => res.json(await detector(req.body, cwd)))
  app.post('/api/agents/bridge/:id', (req,res) => {
    const run = active.get(req.params.id)
    if (!run || req.headers.authorization !== 'Bearer ' + run.token) return res.status(403).json({ error: '创作工具连接无效或已结束' })
    if (run.signal.aborted) return res.status(409).json({ error: '任务已停止' })
    try {
      const result = invokeCanvasTool({ store, job: run.job, canvas: run.canvas, name: req.body.name, args: req.body.args })
      run.job.agentActivity = '已调用 ' + req.body.name; store.save(); res.json(result)
    } catch (e) { res.status(400).json({ error: e.message }) }
  })
  app.post('/api/agents/jobs', async (req,res) => {
    const project = store.project(req.body.projectId), config = normalizeAgent(store.data.settings.agent)
    if (!config.enabled) return res.status(400).json({ error: '请先在设置中检测并启用本地 Agent' })
    if (store.data.jobs.some(j => j.projectId === project.id && j.agentEngine && jobsRunning.has(j.id))) return res.status(409).json({ error: '本项目已有 Agent 在运行，请先等待或停止' })
    const prompt = typeof req.body.prompt === 'string' ? req.body.prompt.trim() : ''
    if (!prompt || prompt.length > 20000) return res.status(400).json({ error: '消息需要 1～20000 字符' })
    let canvas = null
    if (req.body.shareCanvas === true) {
      const raw = req.body.canvas
      if (!raw || !Array.isArray(raw.nodes) || !Array.isArray(raw.edges) || JSON.stringify(raw).length > 100000) return res.status(400).json({ error: '画布上下文为空或超过 10 万字符' })
      canvas = { nodes: raw.nodes, edges: raw.edges, assets: store.data.assets.filter(a => a.projectId === project.id).map(({id,name,mime}) => ({id,name,mime})) }
    }
    const purpose = 'agent:' + String(req.body.conversation || 'main').slice(0,80)
    const history = store.data.jobs.filter(j => j.projectId === project.id && j.purpose === purpose && !j.deletedAt && j.status === 'succeeded').slice(0,10).reverse().flatMap(j => [{role:'user',content:j.prompt},{role:'assistant',content:(j.outputText || '').slice(0,20000)}])
    const job = { id: uid(), projectId: project.id, kind: 'text', providerId: 'agent:' + config.engine, model: config.model || '本地默认模型', prompt, systemPrompt: String(req.body.systemPrompt || '').slice(0,20000), history, purpose, ratio: '1:1', count: 1, references: [], status: 'queued', createdAt: Date.now(), outputIds: [], outputText: '', agentEngine: config.engine, agentProposals: [], agentActivity: '正在启动本地 Agent' }
    const controller = new AbortController(), signal = AbortSignal.any([controller.signal, AbortSignal.timeout(600000)])
    const token = randomBytes(32).toString('hex')
    active.set(job.id, { token, job, canvas, signal }); controllers.set(job.id, controller); jobsRunning.add(job.id)
    store.data.jobs.unshift(job); store.save(); res.json(job)
    const mcp = { command: process.execPath, args: [fileURLToPath(new URL('./agent-mcp.mjs', import.meta.url))], env: { CANVAS_BRIDGE_URL: `http://127.0.0.1:${req.socket.localPort}/api/agents/bridge/${job.id}`, CANVAS_BRIDGE_TOKEN: token, ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {}) } }
    let lastSave = 0
    const save = () => { if ((job.outputText || '').length > 500000) controller.abort(Error('Agent 输出超过 50 万字符')); if (Date.now()-lastSave>350) { store.save(); lastSave = Date.now() } }
    try {
      job.status = 'running'; store.save()
      await runner({ config, cwd, job, signal, save, mcp, onActivity: text => { job.agentActivity = text; save() } })
      signal.throwIfAborted()
      if (!job.outputText?.trim() && !job.agentProposals.length) throw Error('Agent 没有返回文本或方案')
      if (job.status !== 'cancelled') job.status = 'succeeded'
    } catch (e) { if (job.status !== 'cancelled') { job.status = 'failed'; job.error = String(e.message || 'Agent 执行失败').slice(0,700) } }
    finally { active.delete(job.id); controllers.delete(job.id); jobsRunning.delete(job.id); job.finishedAt = Date.now(); store.save() }
  })
  app.post('/api/agents/proposals/:job/:proposal/mark', (req,res) => {
    const job = store.data.jobs.find(j => j.id === req.params.job)
    const proposal = job?.agentProposals?.find(p => p.id === req.params.proposal)
    if (!proposal) return res.status(404).json({ error: '方案不存在' })
    proposal.nodeId = String(req.body.nodeId || '').slice(0,100); store.save(); res.json({ ok: true })
  })
}
