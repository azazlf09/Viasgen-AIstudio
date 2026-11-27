import { setTimeout as delay } from 'node:timers/promises'

export const mediaExtensions = { 'image/png':'.png','image/jpeg':'.jpg','image/webp':'.webp','image/gif':'.gif','video/mp4':'.mp4','video/webm':'.webm','audio/mpeg':'.mp3','audio/wav':'.wav','audio/ogg':'.ogg','audio/mp4':'.m4a','audio/flac':'.flac' }
export function apiPath(base, route, id) {
  if (typeof route !== 'string' || !route.startsWith('/') || route.startsWith('//') || /[\\?#]/.test(route)) throw new Error('接口路径须以单个 / 开头，不能包含查询或域名')
  const url = new URL(base + route.replaceAll('{id}',encodeURIComponent(id || '')))
  if (url.origin !== new URL(base).origin) throw new Error('接口路径不能改变服务地址')
  return url.href
}
export function readPath(value, selector='') {
  return selector ? selector.split('.').reduce((v,k)=>v != null && Object.hasOwn(v,k) ? v[k] : undefined,value) : value
}
export function fillTemplate(value, context) {
  if (typeof value === 'string' && /^\{\{[a-z_]+\}\}$/.test(value)) {
    const key=value.slice(2,-2)
    if (!Object.hasOwn(context,key)) throw new Error(`未知请求变量：${key}`)
    return context[key]
  }
  if (Array.isArray(value)) return value.map(v=>fillTemplate(v,context))
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,fillTemplate(v,context)]))
  return value
}
export function validateAdapter(a, base) {
  if (!a || !['image','video','audio'].includes(a.kind) || !a.body || Array.isArray(a.body) || typeof a.body !== 'object') throw new Error('请配置任务类型与 JSON 请求模板')
  apiPath(base || 'https://example.invalid',a.submitPath)
  if (a.pollPath) apiPath(base || 'https://example.invalid',a.pollPath,'test')
  if (!mediaExtensions[a.resultMime] || !a.resultMime.startsWith(a.kind+'/')) throw new Error('结果 MIME 必须与任务类型一致')
  if (typeof a.resultPath !== 'string') throw new Error('请配置结果字段路径')
  return structuredClone(a)
}
export async function limitedBuffer(response, max, signal) {
  if (Number(response.headers.get('content-length')) > max) throw new Error('返回文件超过本地大小限制')
  const chunks=[]; let size=0
  for await(const chunk of response.body) { signal?.throwIfAborted(); size+=chunk.length; if(size>max) throw new Error('返回文件超过本地大小限制'); chunks.push(chunk) }
  return Buffer.concat(chunks)
}
export async function downloadMedia(item, expected, signal) {
  let mime = item.mime || expected, buffer
  if (item.buffer) buffer=item.buffer
  else if (typeof item.b64_json === 'string') buffer=Buffer.from(item.b64_json,'base64')
  else if (typeof item.url === 'string') {
    const u=new URL(item.url)
    if (u.username || u.password || u.protocol !== 'https:' && !(u.protocol==='http:' && ['127.0.0.1','localhost','[::1]'].includes(u.hostname))) throw new Error('结果下载地址不受支持')
    const response=await fetch(u,{signal,redirect:'error'})
    if (!response.ok) throw new Error(`结果下载失败 HTTP ${response.status}，请保留任务记录，勿重复提交`)
    mime=response.headers.get('content-type')?.split(';')[0] || mime
    buffer=await limitedBuffer(response,150*1024*1024,signal)
  }
  mime=({'audio/x-flac':'audio/flac','audio/x-wav':'audio/wav','audio/wave':'audio/wav'})[mime]||mime
  if (!mediaExtensions[mime] || !mime.startsWith(expected.split('/')[0]+'/')) throw new Error('返回文件类型与任务不一致')
  if (!buffer?.length || buffer.length>150*1024*1024) throw new Error('返回文件为空或过大')
  return {buffer,mime}
}
export async function generateMedia({job,provider,key,inputs,mask,signal,save}) {
  const base=provider.baseUrl.replace(/\/$/,''), auth=key?{Authorization:'Bearer '+key}:{}
  if (provider.protocol==='openai-speech') {
    const res=await fetch(base+'/audio/speech',{method:'POST',headers:{...auth,'Content-Type':'application/json'},body:JSON.stringify({model:job.model,input:job.prompt,voice:job.voice||'alloy',response_format:'mp3'}),signal,redirect:'error'})
    if(!res.ok) throw new Error(`语音接口返回 HTTP ${res.status}`)
    return [{buffer:await limitedBuffer(res,150*1024*1024,signal),mime:'audio/mpeg'}]
  }
  if (provider.protocol==='http-task') {
    const a=validateAdapter(provider.adapter,base)
    const references=inputs.map(a=>`data:${a.mime};base64,${a.buffer.toString('base64')}`)
    const context={prompt:job.prompt,model:job.model,ratio:job.ratio,count:job.count,duration:job.duration,resolution:job.resolution,operation:job.operation,references,first_frame:references[0]||'',last_frame:references.at(-1)||'',voice:job.voice||'alloy',mask:mask?`data:${mask.mime};base64,${mask.buffer.toString('base64')}`:''}
    const res=await fetch(apiPath(base,a.submitPath),{method:'POST',headers:{...auth,'Content-Type':'application/json'},body:JSON.stringify(fillTemplate(a.body,context)),signal,redirect:'error'})
    if(!res.ok) throw new Error(`任务提交返回 HTTP ${res.status}`)
    let payload=await res.json()
    if(a.pollPath) {
      const id=readPath(payload,a.idPath||'id')
      if(typeof id!=='string' && typeof id!=='number') throw new Error('提交成功但未找到任务 ID，请核对字段映射，勿重复提交')
      job.remoteId=String(id); save()
      for(let attempt=0;attempt<300;attempt++) {
        signal.throwIfAborted()
        const poll=await fetch(apiPath(base,a.pollPath,String(id)),{headers:auth,signal,redirect:'error'})
        if(!poll.ok) throw new Error(`任务查询返回 HTTP ${poll.status}；远端任务 ID：${id}`)
        payload=await poll.json()
        const state=String(readPath(payload,a.statusPath||'status'))
        job.remoteStatus=state; save()
        if((a.successValues||['succeeded','success','completed']).includes(state)) break
        if((a.failureValues||['failed','error','cancelled']).includes(state)) throw new Error('远端任务失败：'+state)
        if(attempt===299) throw new Error('轮询已达上限，请保留远端任务 ID 后查询')
        await delay(Math.max(1,Math.min(30,Number(a.pollSeconds)||3))*1000,undefined,{signal})
      }
    }
    const output=readPath(payload,a.resultPath)
    const results=(Array.isArray(output)?output:[output]).filter(Boolean).map(v=>typeof v==='string'?{url:v,mime:a.resultMime}:{...v,mime:v.mime||a.resultMime})
    if(!results.length) throw new Error('没有找到结果，请检查 resultPath 字段映射')
    return results
  }
  const sizes={'1:1':'1024x1024','3:2':'1536x1024','2:3':'1024x1536'}
  job.requestSize=sizes[job.ratio] || '1024x1024'
  let body, headers={...auth}, route='/images/generations'
  if(inputs.length) {
    route='/images/edits'; body=new FormData()
    for(const [key,value] of Object.entries({model:job.model,prompt:job.prompt,n:job.count,size:job.requestSize})) body.append(key,String(value))
    for(const input of inputs) body.append(inputs.length===1?'image':'image[]',new Blob([input.buffer],{type:input.mime}),input.name||'input.png')
    if(mask) body.append('mask',new Blob([mask.buffer],{type:'image/png'}),'mask.png')
  } else { headers['Content-Type']='application/json'; body=JSON.stringify({model:job.model,prompt:job.prompt,n:job.count,size:job.requestSize}) }
  const res=await fetch(base+route,{method:'POST',headers,body,signal,redirect:'error'})
  if(!res.ok) throw new Error(`图片接口返回 HTTP ${res.status}；请核对模型、编辑能力和参数`)
  const result=await res.json()
  if(!Array.isArray(result.data) || !result.data.length) throw new Error('图片接口未返回 data 数组')
  return result.data
}
