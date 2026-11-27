import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

export const uid = () => randomUUID()
export const newProject = (name = '我的第一个项目') => ({ id: uid(), name, createdAt: Date.now(), updatedAt: Date.now(), mode: 'feed', nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 }, draft: { prompt: '', providerId: '', model: '', ratio: '1:1', count: 1, kind: 'image', references: [] } })

export class Store {
  constructor(directory) {
    this.directory = directory
    fs.mkdirSync(path.join(directory, 'assets'), { recursive: true })
    this.file = path.join(directory, 'studio.json')
    this.data = fs.existsSync(this.file) ? JSON.parse(fs.readFileSync(this.file, 'utf8')) : {
      version: 1, projects: [newProject()], assets: [], jobs: [],
      settings: { providers: [], tools: [{ id: 'dreamina', name: '即梦 CLI', executable: '', enabled: true }], comfyUrl: 'http://127.0.0.1:8188' }
    }
    const textDefaults = { systemPrompt: '', temperature: .7, maxTokens: 2048, stream: true }
    for (const p of this.data.projects) {
      p.draft = { ...textDefaults, ...p.draft }
      for (const n of p.nodes) if (n.type === 'generator' && n.data.params) n.data.params = { ...textDefaults, ...n.data.params }
    }
    this.data.version = 2
    this.data.settings.agent ??= { enabled: false, engine: 'codex', executable: '', model: '' }
    for (const j of this.data.jobs) if (['running', 'queued'].includes(j.status)) { j.status = 'failed'; j.error = '应用已重启，请手动重试任务，避免重复扣费。' }
    this.save()
  }
  save() {
    for(const j of this.data.jobs){if(j.status==='running'&&!j.startedAt)j.startedAt=Date.now()}
    this.onSave?.()
    fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.data, null, 2))
    fs.renameSync(this.file + '.tmp', this.file)
  }
  project(id) {
    const project = this.data.projects.find(p => p.id === id)
    if (!project) throw Object.assign(new Error('项目不存在'), { status: 404 })
    return project
  }
}
