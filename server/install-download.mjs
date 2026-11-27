import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'

export async function sha256(file,signal) {
  const hash=createHash('sha256')
  for await(const chunk of fs.createReadStream(file)){signal?.throwIfAborted();hash.update(chunk)}
  return hash.digest('hex')
}
export function sourceUrl(url,source) {
  if(!['official','china'].includes(source))throw Error('下载源无效')
  if(source==='official')return url
  if(url.startsWith('https://github.com/'))return 'https://gh-proxy.com/'+url
  return url.replace('https://huggingface.co/','https://hf-mirror.com/')
}
export async function downloadVerified(item,target,{signal,onProgress=()=>{},fetcher=fetch}={}) {
  if(!/^[a-f0-9]{64}$/.test(item.sha256))throw Error('下载项缺少校验值')
  fs.mkdirSync(path.dirname(target),{recursive:true})
  if(fs.existsSync(target)) {
    if(await sha256(target,signal)===item.sha256)return target
    throw Error('目标文件已存在但校验不一致；保留原文件，请选择其他目录')
  }
  const partial=target+'.part'
  let offset=fs.existsSync(partial)?fs.statSync(partial).size:0
  if(item.bytes&&offset>item.bytes){fs.renameSync(partial,partial+'.invalid-'+Date.now());offset=0}
  if(offset&&await sha256(partial,signal)===item.sha256){fs.renameSync(partial,target);return target}
  const response=await fetcher(item.url,{headers:offset?{Range:`bytes=${offset}-`}:{},signal:signal?AbortSignal.any([signal,AbortSignal.timeout(24*3600000)]):AbortSignal.timeout(24*3600000)})
  if(!response.ok)throw Error(`下载失败 HTTP ${response.status}；可切换下载源后重试`)
  if(response.status===206) {
    const range=response.headers.get('content-range')?.match(/^bytes (\d+)-(\d+)\/(\d+)$/)
    if(!range||Number(range[1])!==offset)throw Error('断点响应不匹配，已保留临时文件')
  } else offset=0
  const total=item.bytes||offset+Number(response.headers.get('content-length')||0)
  const handle=await fs.promises.open(partial,offset?'a':'w')
  let received=offset
  try {
    for await(const chunk of response.body){signal?.throwIfAborted();await handle.writeFile(chunk);received+=chunk.length;onProgress(received,total)}
  } finally {await handle.close()}
  signal?.throwIfAborted()
  if(item.bytes&&received!==item.bytes)throw Error('文件长度不匹配；已保留断点，可重试')
  if(await sha256(partial,signal)!==item.sha256){fs.renameSync(partial,partial+'.invalid-'+Date.now());throw Error('SHA-256 校验失败，损坏文件已隔离；请重试')}
  if(fs.existsSync(target))throw Error('目标文件已出现，未覆盖')
  fs.renameSync(partial,target);return target
}
