import { limitedBuffer } from './media.mjs'
import {voiceDurationError} from '../src/voice-duration.mjs'
import {wavDuration} from './wav-duration.mjs'

export function voiceUrl(value = 'http://127.0.0.1:3900') {
  const url = new URL(value)
  if (!['http:','https:'].includes(url.protocol) || !['127.0.0.1','localhost','[::1]'].includes(url.hostname) || url.username || url.password || url.search || url.hash || !['/','/v1','/v1/'].includes(url.pathname)) throw Error('VoiceStudio 请填写本机服务根地址，例如 http://127.0.0.1:3900')
  return url.origin
}
async function readJson(base, route, signal) {
  const res = await fetch(base + route, { signal, redirect: 'error' })
  if (!res.ok) throw Error(res.status === 503 ? 'VoiceStudio 正在加载环境，请稍后重新检测' : `VoiceStudio ${route} 返回 HTTP ${res.status}`)
  return res.json()
}
export async function detectVoice(value) {
  const baseUrl = voiceUrl(value), signal = AbortSignal.timeout(20000)
  try {
    const health = await readJson(baseUrl, '/health', signal)
    if (health.status !== 'ok') throw Error('VoiceStudio 尚未就绪')
    const [catalog, api, voices] = await Promise.all([readJson(baseUrl,'/models',signal), readJson(baseUrl,'/v1/models',signal), readJson(baseUrl,'/v1/audio/voices',signal)])
    const installed = (catalog.models || []).filter(m => m.installed)
    const engines = new Set(installed.flatMap(m => Array.isArray(m.engines) ? m.engines : []))
    const models = (api.data || []).filter(m => m.voicestudio?.kind === 'tts' && !m.voicestudio.alias_for_active_engine && engines.has(m.id)).map(m => m.id)
    return { ok: true, baseUrl, version: health.version, device: health.device, models, voices: (voices.voices || []).map(v => ({ id: String(v.voice_id || v.id), name: String(v.name || v.voice_id || v.id), type: String(v.type || '') })), installedCount: installed.length, message: models.length ? '本地语音服务与模型已就绪，可添加到创作间' : '服务已连接，但没有检测到可用的已下载语音模型，请先在 VoiceStudio 中安装' }
  } catch (e) { if (e.cause?.code === 'ECONNREFUSED' || e.message === 'fetch failed') throw Error('未连接到 VoiceStudio，请先打开桌面 VoiceStudio，再检测此地址'); throw e }
}
export async function generateVoice({ job, provider, signal }) {
  const base = voiceUrl(provider.baseUrl)
  const error=voiceDurationError(job.speechDuration,provider,job.model,job.kind)
  if(error)throw Error(error)
  if (job.prompt.length > 4096) throw Error('VoiceStudio 单次朗读最多 4096 字符，请分段生成')
  const res = await fetch(base + '/v1/audio/speech', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({model:job.model,input:job.prompt,voice:job.voice || 'default',response_format:'wav',...(job.speechDuration!==undefined?{duration:job.speechDuration}:{})}), signal, redirect:'error' })
  if (!res.ok) {
    let detail = ''
    try { const body = await res.json(); detail = body.error?.message || (typeof body.detail === 'string' ? body.detail : '') } catch { /* 非 JSON 错误保留状态码。 */ }
    throw Error(`VoiceStudio 返回 HTTP ${res.status}${detail ? '：' + detail.slice(0,400) : '，请检查模型与音色是否就绪'}`)
  }
  const mime = res.headers.get('content-type')?.split(';')[0]
  if (!['audio/wav','audio/x-wav','audio/wave'].includes(mime)) throw Error('VoiceStudio 没有返回预期的 WAV 音频')
  const buffer=await limitedBuffer(res,150*1024*1024,signal)
  job.audioDurationSeconds=wavDuration(buffer)
  return [{ buffer, mime:'audio/wav' }]
}
