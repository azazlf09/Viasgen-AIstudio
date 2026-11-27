import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'
import { mediaExtensions } from './media.mjs'
const exec=promisify(execFile)
export function dreaminaCommand(job,tool,inputs) {
  if(!tool?.enabled) throw new Error('请先启用即梦 CLI')
  const fallback=path.join(os.homedir(),'bin','dreamina.exe')
  const executable=tool.executable || (fs.existsSync(fallback)?fallback:'dreamina')
  if(/\.(cmd|bat|ps1|sh)$/i.test(executable)) throw new Error('即梦 CLI 需要可执行程序')
  if(job.maskAssetId) throw new Error('当前即梦 CLI 适配不支持遮罩，请改用图片编辑 API')
  if(!['image','video'].includes(job.kind) || inputs.some(a=>!a.mime.startsWith('image/'))) throw new Error('即梦 CLI 支持图片与视频生成，参考素材须为图片')
  if(!job.prompt?.trim()) throw new Error('请填写创作描述')
  let args
  if(job.kind==='image') {
    if(inputs.length>10) throw new Error('图像编辑最多 10 张参考图')
    args=[inputs.length?'image2image':'text2image','--prompt='+job.prompt,'--model_version='+(job.model||'5.0'),'--ratio='+job.ratio,'--resolution_type=2k','--generate_num='+Math.max(1,Math.min(4,job.count||1)),'--poll=0']
    for(const input of inputs) args.push('--images='+input.file)
  } else {
    if(inputs.length>2) throw new Error('当前视频适配支持 0～2 张参考图，按首帧和尾帧排序')
    if(job.duration<4 || job.duration>15) throw new Error('当前即梦视频时长为 4～15 秒')
    const model=job.model||'seedance2.0fast',resolution=job.resolution||'720p'
    if(resolution!=='720p' && model!=='seedance2.0_vip') throw new Error('当前所选模型只支持 720p')
    args=[inputs.length===2?'frames2video':inputs.length?'image2video':'text2video','--prompt='+job.prompt,'--model_version='+model,'--duration='+job.duration,'--video_resolution='+resolution,'--poll=0']
    if(inputs.length===2) args.push('--first='+inputs[0].file,'--last='+inputs[1].file)
    else if(inputs.length) args.push('--image='+inputs[0].file)
    else {if(!['1:1','3:4','16:9','4:3','9:16','21:9'].includes(job.ratio))throw new Error('请选择即梦视频支持的比例，例如 16:9');args.push('--ratio='+job.ratio)}
  }
  return {executable,args}
}
export async function generateDreamina({job,tool,inputs,dataDir,signal,save,runner=exec}) {
  const command=dreaminaCommand(job,tool,inputs)
  const run=async args=>{
    let result
    try {result=await runner(command.executable,args,{shell:false,windowsHide:true,timeout:120000,maxBuffer:4*1024*1024,signal})} catch(error) {if(signal.aborted)throw error;throw new Error('即梦 CLI 执行失败，请检查本机授权、版本及账户任务记录；未自动重试')}
    try{return JSON.parse(result.stdout.trim())}catch{throw new Error('即梦 CLI 未返回标准 JSON，请检查工具版本；未自动重试')}
  }
  let result=await run(command.args)
  if(!result.submit_id) throw new Error('即梦未返回任务 ID，请检查账户任务记录，勿重复提交')
  job.remoteId=String(result.submit_id);save()
  const folder=path.join(dataDir,'cli-jobs',job.id)
  fs.mkdirSync(folder,{recursive:true})
  for(let i=0;i<300;i++) {
    signal.throwIfAborted()
    result=await run(['query_result','--submit_id='+job.remoteId,'--download_dir='+folder])
    job.remoteStatus=String(result.gen_status||'pending');save()
    if(result.gen_status==='success') {
      const results=[]
      for(const entry of fs.readdirSync(folder,{withFileTypes:true})) {
        if(!entry.isFile())continue
        const mime=Object.entries(mediaExtensions).find(([,ext])=>ext===path.extname(entry.name).toLowerCase())?.[0]
        if(!mime?.startsWith(job.kind+'/'))continue
        const file=path.join(folder,entry.name), stat=fs.statSync(file)
        if(stat.size>150*1024*1024)throw new Error('即梦结果超过 150 MB，请在任务下载目录查看')
        results.push({buffer:fs.readFileSync(file),mime})
      }
      if(!results.length)throw new Error('即梦任务成功，但未在下载目录找到媒体；请检查工具版本与远端任务')
      return results
    }
    if(['fail','failed'].includes(result.gen_status))throw new Error('即梦生成失败，请在即梦任务记录中查看详情')
    await delay(3000,undefined,{signal})
  }
  throw new Error('即梦任务仍未完成，请保留远端任务 ID 后查询')
}
