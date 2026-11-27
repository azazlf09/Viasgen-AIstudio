export const musicDefaults = {instrumental:true,lyrics:'',duration:30,bpm:120,language:'zh',keyscale:'C major',timesignature:'4',generateAudioCodes:true,useTheory:false}
export const musicLanguages = ['ar','az','bg','bn','ca','cs','da','de','el','en','es','fa','fi','fr','he','hi','hr','ht','hu','id','is','it','ja','ko','la','lt','ms','ne','nl','no','pa','pl','pt','ro','ru','sa','sk','sr','sv','sw','ta','te','th','tl','tr','uk','ur','vi','yue','zh','unknown']
export const musicKeys = ['C','C#','Db','D','D#','Eb','E','F','F#','Gb','G','G#','Ab','A','A#','Bb','B'].flatMap(k=>[k+' major',k+' minor'])
export function isMusic(provider) {return provider?.protocol==='comfyui'&&provider.comfy?.kind==='audio'}
export function musicError(value,provider,kind='audio') {
  if(value===undefined&&!isMusic(provider))return ''
  if(kind!=='audio'||!isMusic(provider))return '音乐参数仅适用于本地音乐工作流'
  if(value!==undefined&&(!value||typeof value!=='object'||Array.isArray(value)))return '音乐参数格式无效'
  const m={...musicDefaults,...(provider?.comfy?.music?.engine==='yue2'?{instrumental:false}:{}),...value}
  if(typeof m.instrumental!=='boolean'||typeof m.generateAudioCodes!=='boolean')return '音乐模式与音乐规划开关无效'
  if(typeof m.useTheory!=='boolean')return '附加节奏条件开关无效'
  if(typeof m.duration!=='number'||!Number.isFinite(m.duration)||m.duration<10||m.duration>180)return '音乐时长须为 10～180 秒'
  if(!Number.isInteger(m.bpm)||m.bpm<10||m.bpm>300)return 'BPM 须为 10～300 的整数'
  if(!musicLanguages.includes(m.language)||!musicKeys.includes(m.keyscale)||!['2','3','4','6'].includes(m.timesignature))return '音乐语言、调式或拍号无效'
  if(typeof m.lyrics!=='string'||m.lyrics.length>10000)return '歌词最多 10000 字符'
  if(provider?.comfy?.music?.engine==='yue2'&&m.instrumental)return 'YuE2 当前入口支持带歌词歌曲；纯音乐请使用 ACE-Step 或 MiniMax'
  if(!m.instrumental&&!m.lyrics.trim())return '歌曲模式请填写歌词'
  return ''
}
export function normalizeMusic(value,provider) {const defaults={...musicDefaults,...(provider?.comfy?.music?.engine==='yue2'?{instrumental:false}:{})};return Object.fromEntries(Object.keys(defaults).map(k=>[k,value?.[k]??defaults[k]]))}
