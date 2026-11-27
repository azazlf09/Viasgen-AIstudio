import {musicAssistantInstruction} from './music-assistant.mjs'
import type { Provider, Kind, Skill, Shot } from './types'

export function supports(provider: Provider, kind: Kind) {
  return provider.enabled && (provider.protocol === 'comfyui' && kind === (provider.comfy?.kind||'image') || provider.protocol === 'voicestudio' && kind === 'audio' || provider.protocol === ({text:'openai-chat',image:'openai-image',audio:'openai-speech'} as Record<string,string>)[kind] || provider.protocol === 'http-task' && provider.adapter?.kind === kind)
}
const storyboard = '只输出 JSON 对象 {"shots":[{"title":"镜头名","description":"可拍摄的画面","camera":"景别与运镜","duration":5,"dialogue":"台词或旁白","prompt":"独立可用的画面生成提示词"}]}。不要 Markdown 围栏。镜头之间保持人物、场景和时间连续；不要凭空补全用户要求保留的事实。'
export const builtInSkills: Skill[] = [
  {id:'builtin-director',name:'导演协作',category:'策划',description:'从想法推进到剧本、镜头和制作清单',instructions:'你是创作导演助手。用中文给出具体、可执行的建议，保留用户意图。分清已知事实和创作假设。根据当前请求完成一项产出；不要声称你已生成图片或视频。',outputFormat:'text'},
  {id:'builtin-storyboard',name:'剧本拆分镜',category:'分镜',description:'输出可编辑的结构化故事板',instructions:'根据用户的故事或剧本拆分镜头。'+storyboard,outputFormat:'storyboard'},
  {id:'builtin-adapt',name:'故事改编',category:'编剧',description:'将大纲整理为场景、冲突与对白',instructions:'将提供的故事改编为短片剧本，明确场景、人物、动作和对白。保持原有主题与关键事件，标记补写部分。控制场景数量并给出预计时长。',outputFormat:'text'},
  {id:'builtin-character',name:'角色造型',category:'角色',description:'建立角色外观、服装和一致性提示词',instructions:'为用户创建原创角色设定：身份、体态、面部、发型、服装、配饰、配色、不变特征。给出正面、侧面和背面全身造型提示词，保持同一人物。不要声称已训练角色模型。',outputFormat:'text'},
  {id:'builtin-polish',name:'提示词优化',category:'提示词',description:'保留意图，补齐构图、光线与材质',instructions:'把输入优化为可直接用于图像模型的提示词。依次描述主体、动作、环境、构图、光线、色彩、材质。保留明确约束，避免空洞形容词和彼此冲突的描述。只输出优化结果。',outputFormat:'text'},
  {id:'builtin-batch',name:'批量提示词',category:'提示词',description:'保持风格统一，逐条优化多段描述',instructions:'逐条处理输入中的镜头或提示词，保留编号、一一对应，不合并不遗漏。统一角色特征和视觉风格，同时保留每个镜头的差异。输出编号和可独立使用的提示词。',outputFormat:'text'},
  {id:'builtin-motion',name:'镜头运动',category:'视频',description:'把静态画面转为动作与运镜描述',instructions:'根据输入写视频生成提示词。描述可观察的主体动作、镜头运动、空间关系、光线变化和结束状态，动作按时间排列；避免在短镜头堆叠过多事件。给出时长建议。',outputFormat:'text'},
  {id:'builtin-vision',name:'参考图解读',category:'参考',description:'视觉模型分析构图、风格与造型',instructions:'分析用户提供的参考图，区分可见内容与推测。描述主体、景别、视角、构图、光线、颜色、材质，最后给出复现视觉特征的提示词。不要推断图中人物真实身份。',outputFormat:'text',vision:true},
  {id:'builtin-copy',name:'旁白与配音稿',category:'声音',description:'把画面脚本整理成可朗读的旁白',instructions:'根据目标受众和时长撰写中文旁白。句子简短自然，避免书面套话，标注停顿和情绪建议，并额外提供不含标注的纯朗读稿。',outputFormat:'text'},
  {id:'builtin-review',name:'连续性检查',category:'审阅',description:'检查人物、道具、时间和镜头衔接',instructions:'检查输入剧本或分镜中的连续性、动机、时间、道具和空间问题。只指出有依据的问题，为每项提供原句、影响和可执行修改。若未发现问题直接说明。',outputFormat:'text'},
  {id:'builtin-music',name:'歌词与编曲',category:'声音',description:'原创歌词、主副歌结构和音乐生成描述',instructions:musicAssistantInstruction,outputFormat:'text'}
]
export function parseShots(text: string): Shot[] {
  let value
  try { value=JSON.parse(text.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'')) } catch { throw new Error('故事板需要完整 JSON；可先用“剧本拆分镜”技能生成，或修正文本后导入') }
  const rows = Array.isArray(value) ? value : value?.shots || value?.['镜头'] || value?.['分镜']
  if (!Array.isArray(rows) || !rows.length || rows.length>200) throw new Error('故事板应包含 1～200 个镜头')
  return rows.map((r,i)=>{
    if (!r || typeof r !== 'object') throw new Error(`第 ${i+1} 个镜头格式错误`)
    const str=(v:unknown)=>typeof v==='string'?v.slice(0,20000):''
    const description=str(r.description||r['画面']), prompt=str(r.prompt||r['提示词'])||description
    if (!description && !prompt) throw new Error(`第 ${i+1} 个镜头缺少画面或提示词`)
    return {id:crypto.randomUUID(),title:str(r.title||r['标题'])||`镜头 ${i+1}`,description,camera:str(r.camera||r['运镜']),duration:Math.max(1,Math.min(120,Number(r.duration||r['时长'])||5)),dialogue:str(r.dialogue||r['对白']),prompt}
  })
}
export function parseSkills(text:string):Skill[] {
  const value=JSON.parse(text), rows=Array.isArray(value)?value:[value]
  if(!rows.length||rows.length>100) throw new Error('一次最多导入 100 个技能')
  return rows.map(r=>{
    if(!r || typeof r.name!=='string' || typeof r.instructions!=='string' || !r.instructions.trim() || r.instructions.length>20000) throw new Error('技能需要 name 和 instructions，指令上限 2 万字')
    return {id:crypto.randomUUID(),name:r.name.slice(0,100),description:String(r.description||'').slice(0,1000),category:String(r.category||'自定义').slice(0,100),instructions:r.instructions,outputFormat:r.outputFormat==='storyboard'?'storyboard':'text',vision:r.vision===true}
  })
}
export function downloadFile(name:string, text:string, mime='application/json') {
  const url=URL.createObjectURL(new Blob([text],{type:mime+';charset=utf-8'})), a=document.createElement('a')
  a.href=url; a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000)
}
export function shotsCSV(shots:Shot[]) {
  const cell=(s:unknown)=>'"'+String(s??'').replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"'
  return '\ufeff'+[['序号','标题','画面','运镜','时长','对白','提示词'],...shots.map((s,i)=>[i+1,s.title,s.description,s.camera,s.duration,s.dialogue,s.prompt])].map(row=>row.map(cell).join(',')).join('\r\n')
}
