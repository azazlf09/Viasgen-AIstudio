import fs from 'node:fs'
import path from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {randomUUID} from 'node:crypto'
import {comfyUrl,inspectComfy} from './comfy.mjs'
import {downloadMedia} from './media.mjs'
const fail=message=>Object.assign(Error(message),{status:400})
export function relayWorkflow(file){return {
 '1':{class_type:'LoadVideo',inputs:{file}},
 '2':{class_type:'GetVideoComponents',inputs:{video:['1',0]}},
 '3':{class_type:'UNETLoader',inputs:{unet_name:'relayvsr_x2_lightx2v_int8_convrot.safetensors',weight_dtype:'default'}},
 '4':{class_type:'RelayVSRConditioning',inputs:{model:['3',0],images:['2',0]}},
 '5':{class_type:'KSampler',inputs:{model:['3',0],positive:['4',0],negative:['4',0],latent_image:['4',1],seed:42,steps:1,cfg:1,sampler_name:'euler',scheduler:'simple',denoise:1}},
 '6':{class_type:'VAELoader',inputs:{vae_name:'relayvsr_flash_vae_x2_fp32.safetensors'}},
 '7':{class_type:'VSRDecode',inputs:{vae:['6',0],samples:['5',0],images:['2',0],detail:1}},
 '8':{class_type:'CreateVideo',inputs:{images:['7',0],audio:['2',1],fps:['2',2]}},
 '9':{class_type:'SaveVideo',inputs:{video:['8',0],filename_prefix:'Viasgen/RelayVSR-2x',format:'mp4','format.codec':'h264'}}
}}
export function registerVideoTools({app,store,dataDir,jobsRunning,controllers}){
 async function enqueue(source,provider,{parentJobId}={}){
  const base=comfyUrl(provider.baseUrl),check=await inspectComfy(base,relayWorkflow('pending.mp4'))
  if(!check.ok)throw fail(check.message)
  const folder=path.resolve(dataDir,'assets'),file=path.resolve(folder,source.filename)
  if(path.dirname(file)!==folder)throw fail('素材路径无效')
  const job={id:randomUUID(),projectId:source.projectId,kind:'video',providerId:provider.id,model:'RelayVSR · 2× 高清',prompt:'高清放大 · '+source.name,ratio:'1:1',count:1,references:[],sourceAssetId:source.id,operation:'relay2',parentJobId,status:'queued',createdAt:Date.now(),outputIds:[]}
  const controller=new AbortController(),signal=AbortSignal.any([controller.signal,AbortSignal.timeout(7200000)])
  jobsRunning.add(job.id);controllers.set(job.id,controller);store.data.jobs.unshift(job);store.save()
  const done=(async()=>{try{
   job.status='running';store.save()
   const form=new FormData();form.append('image',new Blob([fs.readFileSync(file)],{type:source.mime}),'viasgen-video-'+job.id+path.extname(file));form.append('type','input');form.append('overwrite','false')
   const upload=await fetch(base+'/upload/image',{method:'POST',body:form,signal,redirect:'error'});if(!upload.ok)throw Error('视频上传失败 HTTP '+upload.status)
   const v=await upload.json();if(!v.name)throw Error('后台未返回视频文件名')
   const graph=relayWorkflow(v.subfolder?v.subfolder+'/'+v.name:v.name)
   const submit=await fetch(base+'/prompt',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt:graph,client_id:randomUUID()}),signal,redirect:'error'}),queued=await submit.json()
   if(!submit.ok||!queued.prompt_id||Object.keys(queued.node_errors||{}).length)throw Error('高清工作流提交失败：'+JSON.stringify(queued).slice(0,800))
   job.remoteId=queued.prompt_id;job.remoteStatus='RelayVSR 处理中';job.comfyRuns=[{promptId:queued.prompt_id,workflow:graph}];store.save()
   while(true){
    signal.throwIfAborted();const response=await fetch(base+'/history/'+encodeURIComponent(job.remoteId),{signal,redirect:'error'});if(!response.ok)throw Error('高清任务查询失败');const history=await response.json(),entry=history[job.remoteId]
    if(entry?.status?.status_str==='error'||entry?.status?.messages?.some(m=>['execution_error','execution_interrupted'].includes(m[0])))throw Error('RelayVSR 执行失败：'+JSON.stringify(entry.status.messages).slice(-1000))
    if(entry?.status?.completed){const result=entry.outputs?.['9']?.images?.[0];if(!result)throw Error('高清任务未返回视频')
     const media=await downloadMedia({url:base+'/view?'+new URLSearchParams({filename:result.filename,subfolder:result.subfolder||'',type:result.type||'output'})},'video/mp4',signal)
     signal.throwIfAborted();const id=randomUUID(),filename=id+'.mp4';fs.writeFileSync(path.join(folder,filename),media.buffer)
     store.data.assets.unshift({id,filename,url:'/media/'+filename,mime:media.mime,projectId:source.projectId,jobId:job.id,sourceAssetId:source.id,source:'video-upscale',name:source.name.slice(0,60)+' · 2× 高清',prompt:source.prompt,model:job.model,createdAt:Date.now(),favorite:false});job.outputIds.push(id);job.status='succeeded';job.remoteStatus='高清版本已保存';break
    }
    await delay(1000,undefined,{signal})
   }
  }catch(e){if(job.status!=='cancelled'){job.status='failed';job.error=e.message}}
  finally{job.finishedAt=Date.now();jobsRunning.delete(job.id);controllers.delete(job.id);store.save()}
  })()
  return {job,done}
 }
 app.post('/api/video/:id/upscale',async(req,res)=>{
  const source=store.data.assets.find(a=>a.id===req.params.id&&a.projectId===req.body.projectId&&a.mime.startsWith('video/'))
  if(!source)throw fail('当前项目中找不到这份视频')
  if(req.body.confirm!==true)throw fail('请确认生成独立的 2× 高清版本')
  const provider=store.data.settings.providers.find(p=>p.id===req.body.providerId&&p.enabled&&p.protocol==='comfyui'&&p.comfy?.kind==='video')
  if(!provider)throw fail('请选择已启用的本地视频后台')
  res.json((await enqueue(source,structuredClone(provider))).job)
 })
 return {enqueue}
}
