export function supportsVoiceDuration(provider,model) {
  return provider?.protocol==='voicestudio' && ['omnivoice','omnivoice-subprocess','omnivoice-gguf'].includes(model)
}
export function voiceDurationError(value,provider,model,kind='audio') {
  if(value===undefined)return ''
  if(kind!=='audio'||!supportsVoiceDuration(provider,model))return '所选语音服务或模型尚未适配目标时长'
  if(typeof value!=='number'||!Number.isFinite(value)||value<1||value>120)return '语音目标时长须为 1～120 秒的数值'
  return ''
}
export function voiceDurationLabel(job) {
  if(job.music){const capped=job.musicRun||job.comfyRuns?.some(r=>Object.values(r.workflow||{}).some(n=>['YuE2GenerateMusic','MiniMaxMusic3TextEncode'].includes(n.class_type)));return `${job.music.instrumental?'纯音乐':'歌曲'} · ${capped?'上限':'请求'} ${job.music.duration} 秒${!capped||job.music.useTheory?' · '+job.music.bpm+' BPM':''}${job.musicRun?.outputs?.length===1?' · 实际 '+job.musicRun.outputs[0].seconds.toFixed(2)+' 秒':''}`}
  return ['声音',job.speechDuration!==undefined?`目标 ${job.speechDuration} 秒`:'自动时长',job.audioDurationSeconds?`实际 ${job.audioDurationSeconds.toFixed(2)} 秒`:''].filter(Boolean).join(' · ')
}
