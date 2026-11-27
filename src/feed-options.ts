import type { Asset, Draft, Kind, Provider, Settings } from './types'
import { supports } from './creative.ts'
import {supportsVoiceDuration} from './voice-duration.mjs'
import {isMusic,musicDefaults} from './music.mjs'
import {supportsCustomSize} from './image-size.mjs'

export const kindNames: Record<Kind,string> = {image:'图片生成',video:'视频生成',text:'文本创作',audio:'音频生成'}
export function modelChoices(settings:Settings, kind:Kind) {
  const rows=settings.providers.filter(p=>supports(p,kind)).flatMap(p=>p.models.map(model=>({providerId:p.id,provider:p.name,model})))
  if (['image','video'].includes(kind) && settings.tools.some(t=>t.id==='dreamina'&&t.enabled)) {
    const models=kind==='video'?['seedance2.0fast','seedance2.0','seedance2.0_vip','seedance2.0fast_vip','seedance2.0mini']:['5.0','5.0Pro','4.7','4.6','4.5','4.0']
    rows.push(...models.map(model=>({providerId:'tool:dreamina',provider:'即梦 CLI',model})))
  }
  return rows
}
export function ratioChoices(draft:Draft, provider?:Provider) {
  if (draft.kind==='text'||draft.kind==='audio') return []
  if (provider?.protocol==='comfyui'&&!provider.comfy?.bindings.width) return ['1:1']
  if (draft.providerId==='tool:dreamina'&&draft.kind==='video') return ['1:1','3:4','16:9','4:3','9:16']
  if (provider?.protocol==='openai-image') return ['1:1','3:2','2:3']
  return ['1:1','3:4','16:9','4:3','9:16','2:3','3:2']
}
export function selectModel(draft:Draft, providerId:string, model:string, settings:Settings):Draft {
  const next={...draft,providerId,model}, ratios=ratioChoices(next,settings.providers.find(p=>p.id===providerId))
  if(next.kind!=='video'||!settings.providers.find(p=>p.id===providerId)?.comfy?.video)next.videoPostprocess=undefined
  if(next.kind!=='audio'||!isMusic(settings.providers.find(p=>p.id===providerId)))next.music=undefined
  if(next.kind==='audio'&&settings.providers.find(p=>p.id===providerId)?.comfy?.music?.engine==='yue2')next.music={...musicDefaults,...next.music,instrumental:false}
  if(next.kind!=='audio'||!supportsVoiceDuration(settings.providers.find(p=>p.id===providerId),model))next.speechDuration=undefined
  if(providerId!==draft.providerId||next.kind!=='image'||settings.providers.find(p=>p.id===providerId)?.protocol!=='comfyui')next.comfyLoras=undefined
  if (!supportsCustomSize(next,settings.providers.find(p=>p.id===providerId))) next.sizeMode='preset'
  if (ratios.length&&!ratios.includes(next.ratio)) next.ratio=ratios[0]
  if(settings.providers.find(p=>p.id===providerId)?.comfy?.video){next.duration=Math.max(5,Math.min(15,Math.round(next.duration||5)));if(!['480p','768p'].includes(next.resolution||''))next.resolution='480p'}
  if (providerId==='tool:dreamina'&&next.kind==='video') {
    next.count=1;next.duration=Math.max(4,Math.min(15,next.duration||5))
    if(model!=='seedance2.0_vip')next.resolution='720p'
  }
  return next
}
export function switchKind(draft:Draft,kind:Kind,settings:Settings,saved?:Draft):Draft {
  const choices=modelChoices(settings,kind), candidate=saved||{prompt:draft.prompt,kind,providerId:'',model:'',ratio:kind==='video'?'16:9':'1:1',count:1,references:[],duration:5,resolution:'720p'}
  const selected=choices.find(c=>c.providerId===candidate.providerId&&c.model===candidate.model)||choices[0]
  return selectModel({videoPostprocess:undefined,music:undefined,speechDuration:undefined,comfyLoras:undefined,sizeMode:'preset',width:undefined,height:undefined,systemPrompt:'',temperature:.7,maxTokens:2048,stream:true,skillId:undefined,skillVersion:undefined,skillStep:undefined,skillRunId:undefined,outputFormat:'text',maskAssetId:undefined,operation:undefined,history:[],purpose:undefined,voice:undefined,duration:5,resolution:'720p',...candidate,kind},selected?.providerId||'',selected?.model||'',settings)
}
export function referenceLimit(draft:Draft,provider?:Provider) {
  if(draft.kind==='audio')return 0
  if(provider?.protocol==='comfyui')return provider.comfy?.video?2:provider.comfy?.qwenReferences?10:provider.comfy?.h3References?4:provider.comfy?.bindings.images.length||0
  if(provider?.protocol==='openai-chat'&&!provider.vision||provider?.protocol==='openai-image'&&!provider.imageEdit)return 0
  return draft.providerId==='tool:dreamina'&&draft.kind==='video'?2:10
}
export function acceptsReference(draft:Draft,asset:Asset,provider?:Provider) {
  return referenceLimit(draft,provider)>0&&(provider?.protocol==='http-task'||asset.mime.startsWith('image/'))
}
export function closestRatio(width:number,height:number,ratios:string[]) {
  if(!width||!height||!ratios.length)return undefined
  return [...ratios].sort((a,b)=>{const value=(r:string)=>{const [w,h]=r.split(':').map(Number);return Math.abs(Math.log(w/h/(width/height)))};return value(a)-value(b)})[0]
}
