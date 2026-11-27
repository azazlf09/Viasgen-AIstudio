import type { Draft, Provider } from './types'
import {supportsVoiceDuration,voiceDurationError} from './voice-duration.mjs'
import MusicOptions from './MusicOptions'
import {isMusic} from './music.mjs'
export default function VoiceOptions({draft,provider,change}:{draft:Draft;provider?:Provider;change:(change:Partial<Draft>)=>void}) {
  if(isMusic(provider))return <MusicOptions draft={draft} provider={provider} change={change}/>
  const supported=supportsVoiceDuration(provider,draft.model),error=voiceDurationError(draft.speechDuration,provider,draft.model)
  return <><label className="fc-field">音色{provider?.protocol==='voicestudio'&&provider.voices?.length?<select aria-label="音色" value={draft.voice||'alloy'} onChange={e=>change({voice:e.target.value})}>{!provider.voices.some(v=>v.id===(draft.voice||'alloy'))&&<option value={draft.voice||'alloy'}>{draft.voice||'alloy'}</option>}{provider.voices.map(v=><option key={v.id} value={v.id}>{v.name}{v.type==='openai_alias'?' · 默认别名':''}</option>)}</select>:<input aria-label="音色 ID" value={draft.voice||'alloy'} onChange={e=>change({voice:e.target.value})}/>}</label>
    {supported?<><label className="fc-field">语音时长<select aria-label="语音时长模式" value={draft.speechDuration===undefined?'auto':'target'} onChange={e=>change({speechDuration:e.target.value==='auto'?undefined:10})}><option value="auto">自动 · 随文本生成</option><option value="target">指定目标时长</option></select></label>{draft.speechDuration!==undefined&&<label className="fc-field">目标时长（秒）<input aria-label="语音目标时长" type="number" min={1} max={120} step={0.1} value={Number.isFinite(draft.speechDuration)?draft.speechDuration:''} onChange={e=>change({speechDuration:e.target.value===''?NaN:Number(e.target.value)})}/></label>}<small>目标时长交给 OmniVoice 控制，实际以生成音频为准。文本过长或过短可能影响语速与自然度。</small></>:<small>当前接口未适配固定总时长，按文本自然生成。</small>}{error&&<small role="alert">{error}</small>}
  </>
}
