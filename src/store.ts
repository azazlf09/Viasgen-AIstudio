import {selectModel} from './feed-options'
import { supports } from './creative'
import {supportsCustomSize} from './image-size.mjs'
import { create } from 'zustand'
import { request, type Snapshot, type Project, type Asset, type Draft, type StudioNode, type Kind } from './types'
import { nodeDraft, resolveTask, appendNode } from './graph'
export { nodeDraft, resolveTask } from './graph'

type Studio = Snapshot & {
  currentId: string; ready: boolean; error: string; toast: string; saveState: string
  previewAsset:string; settingsOpen: boolean; selectedAsset: string; selectedNode: string; tasksOpen: boolean
  load: () => Promise<void>; refresh: () => Promise<void>; notify: (text: string) => void
  selectProject: (id: string) => void; createProject: (name: string) => Promise<void>
  patch: (change: Partial<Project>, history?: boolean) => void; draft: (change: Partial<Draft>) => void
  checkpoint: () => void; undo: () => void; redo: () => void
  addNode: (kind: 'text' | 'generator' | 'asset', assetId?: string, position?: {x:number;y:number}, options?: { kind?: Kind; source?: string; target?: string; text?: string }) => void
  addAsset: (file: File) => Promise<Asset>; favorite: (asset: Asset) => Promise<void>
  submit: (asDraft: boolean, nodeId?: string) => Promise<void>
}
const histories = new Map<string, { past: Project[]; future: Project[] }>()
const timers = new Map<string, ReturnType<typeof setTimeout>>()
const pending = new Map<string, Project>()
let saves: Promise<unknown> = Promise.resolve()
let toastTimer: ReturnType<typeof setTimeout>

function schedule(project: Project) {
  pending.set(project.id, structuredClone(project))
  clearTimeout(timers.get(project.id))
  useStudio.setState({ saveState: '保存中…' })
  timers.set(project.id, setTimeout(() => {
    const snapshot = pending.get(project.id)!
    saves = saves.catch(() => {}).then(() => request('PATCH', '/api/projects/' + project.id, snapshot)).then(() => {
      if (pending.get(project.id) === snapshot) pending.delete(project.id)
      useStudio.setState({ saveState: pending.size ? '保存中…' : '已保存到本地' })
    }).catch((e: Error) => useStudio.setState({ saveState: '保存失败', error: e.message }))
  }, 350))
}
window.addEventListener('beforeunload', () => {
  for (const [id, project] of pending) fetch('/api/projects/' + id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(project), keepalive: true }).catch(() => {})
})

export const useStudio = create<Studio>((set, get) => ({
  projects: [], assets: [], jobs: [], settings: { providers: [], tools: [], comfyUrl: 'http://127.0.0.1:8189' }, dataDir: '', currentId: '', ready: false, error: '', toast: '', saveState: '已保存到本地', previewAsset:'', settingsOpen: false, selectedAsset: '', selectedNode: '', tasksOpen: false,
  async load() {
    try { const data = await request<Snapshot>('GET', '/api/state'); const last = localStorage.getItem('studio-project'); set({ ...data, currentId: data.projects.some(p => p.id === last) ? last! : data.projects[0]?.id || '', ready: true }) }
    catch (e) { set({ error: (e as Error).message, ready: true }) }
  },
  async refresh() { const { assets, jobs } = await request<Snapshot>('GET', '/api/state'); set({ assets, jobs }) },
  notify(toast) { clearTimeout(toastTimer); set({ toast }); toastTimer = setTimeout(() => set({ toast: '' }), 4500) },
  selectProject(id) { localStorage.setItem('studio-project', id); set({ currentId: id, previewAsset:'', selectedNode: '', selectedAsset: '' }) },
  async createProject(name) { const p = await request<Project>('POST', '/api/projects', { name }); set({ projects: [p, ...get().projects] }); get().selectProject(p.id) },
  checkpoint() { const p = get().projects.find(p => p.id === get().currentId); if (!p) return; const h = histories.get(p.id) || { past: [], future: [] }; h.past.push(structuredClone(p)); h.past = h.past.slice(-40); h.future = []; histories.set(p.id, h) },
  patch(change, history = false) {
    const current = get().projects.find(p => p.id === get().currentId); if (!current) return
    if (history) get().checkpoint()
    const p = { ...current, ...change, updatedAt: Date.now() }
    set({ projects: get().projects.map(old => old.id === p.id ? p : old) }); schedule(p)
  },
  draft(change) {
    const p = get().projects.find(p => p.id === get().currentId); if (!p) return
    const node = p.mode === 'canvas' && p.nodes.find(n => n.id === get().selectedNode && n.type === 'generator')
    if (node) get().patch({ nodes: p.nodes.map(n => n.id === node.id ? { ...n, data: { ...n.data, kind: change.kind || n.data.kind, params: { ...nodeDraft(p, node.id), ...change } } } : n) })
    else get().patch({ draft: { ...p.draft, ...change } })
  },
  undo() { const p = get().projects.find(p => p.id === get().currentId), h = histories.get(get().currentId); if (!p || !h?.past.length) return; h.future.push(structuredClone(p)); const old = h.past.pop()!; get().patch({ nodes: old.nodes, edges: old.edges }); get().notify('已撤销') },
  redo() { const p = get().projects.find(p => p.id === get().currentId), h = histories.get(get().currentId); if (!p || !h?.future.length) return; h.past.push(structuredClone(p)); const next = h.future.pop()!; get().patch({ nodes: next.nodes, edges: next.edges }); get().notify('已重做') },
  addNode(kind, assetId, position, options = {}) {
    const p = get().projects.find(p => p.id === get().currentId); if (!p) return
    if (!position) {
      let cell = 0
      do { position = { x: 100 + cell % 3 * 350, y: 100 + Math.floor(cell / 3) * 370 }; cell++ }
      while (p.nodes.some(n => Math.abs(n.position.x - position!.x) < 300 && Math.abs(n.position.y - position!.y) < 330))
    }
    const modality = options.kind || 'image'
    const provider = get().settings.providers.find(v => supports(v,modality))
    const node: StudioNode = { id: crypto.randomUUID(), type: kind, position, data: { title: kind === 'text' ? '文本节点' : kind === 'generator' ? '生成节点' : '素材', text: kind === 'text' ? options.text ?? '' : '', assetId, kind: modality, ...(kind === 'generator' ? { params: { ...p.draft, music:modality==='audio'&&provider?.id===p.draft.providerId?p.draft.music:undefined, speechDuration:modality==='audio'&&provider?.id===p.draft.providerId?p.draft.speechDuration:undefined,comfyLoras:modality==='image'&&provider?.id===p.draft.providerId?p.draft.comfyLoras:undefined,sizeMode:supportsCustomSize({kind:modality},provider)?p.draft.sizeMode:'preset',providerId: provider?.id || '', model: provider?.models[0] || '', prompt: '', references: [], maskAssetId:undefined, operation:undefined, history:[], purpose:undefined, skillId:undefined, skillVersion:undefined, skillStep:undefined, skillRunId:undefined, systemPrompt:'', outputFormat:'text', kind: modality } } : {}) } }
    if(kind==='generator'&&node.data.params)node.data.params=selectModel(node.data.params,provider?.id||'',provider?.models[0]||'',get().settings)
    get().patch({ ...appendNode(p, node, options.source || options.target ? options : undefined), mode: 'canvas' }, true); set({ selectedNode: node.id })
  },
  async addAsset(file) {
    if (file.size > 50 * 1024 * 1024) throw new Error('单个素材不能超过 50 MB')
    const projectId = get().currentId
    let width=0,height=0
    if(file.type.startsWith('image/')) {
      try { const bitmap=await createImageBitmap(file);width=bitmap.width;height=bitmap.height;bitmap.close() } catch { /* 部分浏览器不能解码的素材仍可导入。 */ }
    }
    const base64 = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = reject; reader.readAsDataURL(file) })
    const asset = await request<Asset>('POST', '/api/assets', { projectId, name: file.name, mime: file.type, base64, width, height })
    set({ assets: [asset, ...get().assets] })
    return asset
  },
  async favorite(asset) { const a = await request<Asset>('PATCH', '/api/assets/' + asset.id, { favorite: !asset.favorite }); set({ assets: get().assets.map(old => old.id === a.id ? a : old) }) },
  async submit(asDraft, nodeId) {
    const p = get().projects.find(p => p.id === get().currentId); if (!p) return
    const task = resolveTask(p, get().assets, nodeId, get().jobs)
    if (task.inputIssues.length) throw new Error(task.inputIssues.join('；'))
    await request('POST', '/api/jobs', { ...task, projectId: p.id, nodeId, draft: asDraft })
    await get().refresh(); get().notify(asDraft ? '已保存待执行任务，未调用生成服务' : '任务已提交，结果会出现在当前节点和创作记录中')
  }
}))
