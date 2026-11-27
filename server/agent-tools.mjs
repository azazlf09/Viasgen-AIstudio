import {isMusic,musicError,normalizeMusic} from '../src/music.mjs'
import { randomUUID } from 'node:crypto'

const object = (properties = {}, required = []) => ({ type: 'object', properties, required, additionalProperties: false })
export const canvasTools = [
  { name: 'read_canvas', description: '读取用户本轮明确选择分享的画布文本、节点关系和素材清单。不读取文件。', inputSchema: object() },
  { name: 'list_models', description: '读取创作间当前已配置的模型和 CLI 能力，不包含密钥。生成方案前调用。', inputSchema: object() },
  { name: 'list_skills', description: '读取已启用的本地创作技能名称与说明。', inputSchema: object() },
  { name: 'read_skill', description: '读取指定创作技能的指令，只作为创作参考，不执行脚本。', inputSchema: object({ id: { type: 'string' } }, ['id']) },
  { name: 'propose_generation', description: '创建待用户确认的图片、视频或音频方案。不会立即生成、扣费或改动画布。必须使用 list_models 中的服务和模型。', inputSchema: object({ title: { type: 'string' }, kind: { type: 'string', enum: ['image', 'video', 'audio'] }, prompt: { type: 'string' }, providerId: { type: 'string' }, model: { type: 'string' }, ratio: { type: 'string', enum: ['1:1','3:2','2:3','16:9','9:16','4:3','3:4'] }, references: { type: 'array', items: { type: 'string' }, maxItems: 10 }, duration: { type: 'integer', minimum: 1, maximum: 120 }, voice: { type: 'string' }, music: object({instrumental:{type:'boolean'},lyrics:{type:'string',maxLength:10000},duration:{type:'number',minimum:10,maximum:180},bpm:{type:'integer',minimum:10,maximum:300},language:{type:'string'},keyscale:{type:'string'},timesignature:{type:'string'},generateAudioCodes:{type:'boolean'}}) }, ['title','kind','prompt','providerId','model']) }
].map(tool => ({ ...tool, annotations: { readOnlyHint: tool.name !== 'propose_generation', destructiveHint: false, openWorldHint: false } }))

export function availableModels(settings) {
  const rows = settings.providers.filter(p => p.enabled).map(p => ({ id: p.id, name: p.name, models: p.models, music: isMusic(p), kind: p.protocol==='comfyui'?(p.comfy?.kind||'image'):({ 'openai-image':'image','openai-chat':'text','openai-speech':'audio','voicestudio':'audio','comfyui':'image' })[p.protocol] || p.adapter?.kind, references: p.protocol === 'http-task' || p.imageEdit || p.vision || false, ratios: p.protocol === 'openai-image' ? ['1:1','3:2','2:3'] : undefined, voices: p.voices || [] })).filter(p => p.kind)
  if (settings.tools.some(t => t.id === 'dreamina' && t.enabled)) rows.push({ id: 'tool:dreamina', name: '即梦 CLI', kind: 'image', models: ['5.0','5.0Pro','4.7','4.6','4.5','4.0'], references: true }, { id: 'tool:dreamina', name: '即梦 CLI', kind: 'video', models: ['seedance2.0fast','seedance2.0','seedance2.0_vip','seedance2.0fast_vip','seedance2.0mini'], references: true })
  return rows
}
export function invokeCanvasTool({ store, job, canvas, name, args = {} }) {
  if (!canvasTools.some(t => t.name === name)) throw Error('未开放此创作工具')
  if (name === 'read_canvas') {
    if (!canvas) throw Error('本轮没有授权读取画布，请用户勾选发送画布上下文')
    return canvas
  }
  if (name === 'list_models') return availableModels(store.data.settings)
  const skills = (store.data.settings.skills || []).filter(s => s.enabled !== false)
  if (name === 'list_skills') return skills.map(({ id, name, description }) => ({ id, name, description }))
  if (name === 'read_skill') {
    const skill = skills.find(s => s.id === args.id)
    if (!skill) throw Error('技能不存在或未启用')
    return { name: skill.name, instructions: skill.instructions, outputFormat: skill.outputFormat }
  }
  if ((job.agentProposals || []).length >= 12) throw Error('单轮最多 12 个方案，请拆分任务')
  if (typeof args.prompt !== 'string' || !args.prompt.trim() || args.prompt.length > 20000) throw Error('方案提示词需要 1～20000 字符')
  const model = availableModels(store.data.settings).find(p => p.id === args.providerId && p.kind === args.kind && p.models.includes(args.model))
  if (!model || !['image','video','audio'].includes(args.kind)) throw Error('该服务或模型未配置，不能创建生成方案')
  const references = args.references ?? []
  const allowed = new Set((canvas?.assets || []).map(a => a.id))
  if (!Array.isArray(references) || references.length > 10 || references.some(id => !allowed.has(id) || !store.data.assets.some(a => a.id === id && a.projectId === job.projectId))) throw Error('只能引用本轮已分享的当前项目素材')
  if (references.length && (!model.references || args.kind === 'audio')) throw Error('当前服务不支持参考素材')
  const ratio = args.ratio || '1:1'
  if (!['1:1','3:2','2:3','16:9','9:16','4:3','3:4'].includes(ratio) || model.ratios && !model.ratios.includes(ratio)) throw Error('该服务不支持此比例')
  const proposal = { id: randomUUID(), title: String(args.title || '创作方案').slice(0, 100), draft: { prompt: args.prompt.trim(), kind: args.kind, providerId: model.id, model: args.model, ratio, count: 1, references, duration: Math.max(1,Math.min(120,Number(args.duration)||5)), resolution: '720p', voice: String(args.voice || model.voices?.[0]?.id || 'alloy').slice(0, 100) } }
  const provider=store.data.settings.providers.find(p=>p.id===args.providerId)
  const issue=musicError(args.music,provider,args.kind);if(issue)throw Error(issue)
  if(isMusic(provider))proposal.draft.music=normalizeMusic(args.music,provider)
  job.agentProposals ||= []; job.agentProposals.push(proposal); store.save()
  return { proposalId: proposal.id, status: 'awaiting_user_confirmation', message: '方案已显示在对话中，尚未创建节点或提交生成。' }
}
