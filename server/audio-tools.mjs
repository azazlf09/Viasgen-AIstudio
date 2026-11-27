import fs from 'node:fs'
import path from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {uid} from './store.mjs'
import {generateComfy,normalizeComfy} from './comfy.mjs'
import {downloadMedia} from './media.mjs'
import {musicDefaults,musicError} from '../src/music.mjs'
const exec=promisify(execFile)
const fail=message=>Object.assign(new Error(message),{status:400})
const ffmpeg=()=>process.env.STUDIO_FFMPEG||'ffmpeg',ffprobe=()=>process.env.STUDIO_FFPROBE||'ffprobe'
async function run(program,args,signal,binary=false) {
  try{return await exec(program,args,{windowsHide:true,shell:false,signal,timeout:120000,maxBuffer:32*1024*1024,encoding:binary?'buffer':'utf8'})}
  catch(e){if(signal?.aborted)throw e;throw fail(e.code==='ENOENT'?'未检测到 FFmpeg / ffprobe，请安装后重新启动创作间':`音频处理失败：${String(e.stderr||e.message).slice(-600)}`)}
}
export async function audioInfo(file,signal) {
  const {stdout}=await run(ffprobe(),['-v','error','-select_streams','a:0','-show_entries','stream=sample_rate,channels:format=duration','-of','json',file],signal)
  const r=JSON.parse(stdout),duration=Number(r.format?.duration),stream=r.streams?.[0]
  if(!stream||!Number.isFinite(duration)||duration<=0||duration>600)throw fail('音频编辑支持有效的 10 分钟以内音频')
  return {duration,sampleRate:Number(stream.sample_rate),channels:stream.channels}
}
export function audioRange(body,duration) {
  const start=body.start??0,end=body.end??duration,fadeIn=body.fadeIn??0,fadeOut=body.fadeOut??0,gain=body.gain??0
  if([start,end,fadeIn,fadeOut,gain].some(v=>typeof v!=='number'||!Number.isFinite(v))||start<0||end>duration+.01||end-start<.1||fadeIn<0||fadeOut<0||fadeIn+fadeOut>end-start||gain < -36||gain>12)throw fail('请检查选区、淡入淡出长度与音量（-36～12 dB）')
  return {start,end:Math.min(end,duration),fadeIn,fadeOut,gain}
}
export async function trimAudio(source,target,range,format='flac',signal) {
  if(!['flac','wav','mp3'].includes(format))throw fail('导出格式只支持 FLAC、WAV、MP3')
  const {start,end,fadeIn,fadeOut,gain}=range,len=end-start
  const filter=[`atrim=start=${start}:end=${end}`,'asetpts=PTS-STARTPTS',`volume=${gain}dB`,...(fadeIn?[`afade=t=in:st=0:d=${fadeIn}`]:[]),...(fadeOut?[`afade=t=out:st=${len-fadeOut}:d=${fadeOut}`]:[]),'alimiter=limit=1:level=false:latency=true'].join(',')
  await run(ffmpeg(),['-v','error','-nostdin','-n','-i',source,'-map','0:a:0','-af',filter,...(format==='mp3'?['-c:a','libmp3lame','-q:a','2']:format==='wav'?['-c:a','pcm_s24le']:['-c:a','flac']),target],signal)
}
function assetFile(dataDir,a){const base=path.resolve(dataDir,'assets'),file=path.resolve(base,a.filename);if(path.dirname(file)!==base)throw fail('素材路径无效');return file}
export function registerAudioTools({app,store,dataDir,jobsRunning,controllers}) {
  const cache=new Map(),busy=new Set()
  const lookup=(id,projectId)=>{store.project(projectId);const a=store.data.assets.find(a=>a.id===id&&a.projectId===projectId&&a.mime.startsWith('audio/'));if(!a)throw fail('当前项目中找不到这份音频');return a}
  const aceProvider=()=>store.data.settings.providers.find(p=>p.enabled&&p.protocol==='comfyui'&&p.comfy?.kind==='audio'&&p.comfy.music&&(!p.comfy.music.engine||p.comfy.music.engine==='ace-step15')&&p.comfy.bindings.seed&&p.comfy.workflow[p.comfy.bindings.seed.nodeId]?.class_type==='KSampler')
  const addAsset=(source,filename,name,edit,job)=>{
    const ext=path.extname(filename),a={id:uid(),projectId:source.projectId,filename,url:'/media/'+filename,name,mime:ext==='.mp3'?'audio/mpeg':ext==='.wav'?'audio/wav':'audio/flac',prompt:job?.prompt||source.prompt,model:job?.model||source.model,createdAt:Date.now(),favorite:false,source:'audio-edit',sourceAssetId:source.id,audioEdit:edit,...(job?{jobId:job.id}:{})}
    store.data.assets.unshift(a);if(job)job.outputIds.push(a.id);store.save();return a
  }
  app.get('/api/audio/:id/info',async(req,res)=>{
    const a=lookup(req.params.id,req.query.projectId),file=assetFile(dataDir,a)
    if(!cache.has(a.id)) {
      const info=await audioInfo(file),{stdout}=await run(ffmpeg(),['-v','error','-nostdin','-i',file,'-map','0:a:0','-ac','1','-ar','8000','-f','f32le','pipe:1'],undefined,true)
      const count=Math.floor(stdout.length/4),peaks=Array.from({length:800},(_,i)=>{let peak=0;for(let j=Math.floor(i*count/800);j<Math.floor((i+1)*count/800);j++)peak=Math.max(peak,Math.abs(stdout.readFloatLE(j*4)));return Math.min(1,peak)})
      cache.set(a.id,{...info,peaks})
    }
    res.json({...cache.get(a.id),ace:!!aceProvider()})
  })
  app.post('/api/audio/:id/edit',async(req,res)=>{
    const source=lookup(req.params.id,req.body.projectId),file=assetFile(dataDir,source)
    if(busy.has(source.id))throw fail('这份音频正在处理，请稍候')
    busy.add(source.id)
    try {
      const info=await audioInfo(file),range=audioRange(req.body,info.duration),format=req.body.format||'flac'
      if(!['flac','wav','mp3'].includes(format))throw fail('导出格式无效')
      const filename=uid()+'.'+format
      await trimAudio(file,path.join(dataDir,'assets',filename),range,format)
      res.json(addAsset(source,filename,`${source.name.slice(0,50)} · ${range.start.toFixed(1)}–${range.end.toFixed(1)} 秒`,{operation:'trim',...range,format}))
    }finally{busy.delete(source.id)}
  })
  app.post('/api/audio/:id/remix',async(req,res)=>{
    const source=lookup(req.params.id,req.body.projectId),provider=aceProvider()
    if(!provider)throw fail('请先配置 ACE-Step 1.5 音乐工作流')
    const snapshot=structuredClone(provider);snapshot.comfy=normalizeComfy(snapshot.comfy)
    const operation=req.body.operation,prompt=req.body.prompt,strength=req.body.strength??.65
    if(!['remix','region'].includes(operation)||typeof prompt!=='string'||!prompt.trim()||prompt.length>20000||typeof strength!=='number'||!Number.isFinite(strength)||strength<.2||strength>1)throw fail('请填写改编描述，变化强度须在 0.2～1 之间')
    const file=assetFile(dataDir,source),info=await audioInfo(file),range=audioRange(operation==='region'?req.body:{},info.duration),duration=range.end-range.start
    if(duration<10||duration>180)throw fail('ACE 改编区间须为 10～180 秒')
    const music={...musicDefaults,...req.body.music,duration,generateAudioCodes:false},issue=musicError(music,snapshot)
    if(issue)throw fail(issue)
    const job={id:uid(),projectId:source.projectId,prompt:prompt.trim(),kind:'audio',providerId:snapshot.id,model:snapshot.models[0],ratio:'1:1',count:1,references:[],music,sourceAssetId:source.id,audioEdit:{operation,...range,strength},status:'queued',createdAt:Date.now(),outputIds:[]}
    store.data.jobs.unshift(job);store.save();res.json(job)
    const controller=new AbortController();controllers.set(job.id,controller);jobsRunning.add(job.id)
    void (async()=>{
      try {
        job.status='running';store.save()
        const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(7200000)]),folder=path.join(dataDir,'audio-work',job.id);fs.mkdirSync(folder,{recursive:true})
        const clip=path.join(folder,'source.flac');await trimAudio(file,clip,{...range,fadeIn:0,fadeOut:0,gain:0},'flac',signal)
        const form=new FormData();form.append('image',new Blob([fs.readFileSync(clip)],{type:'audio/flac'}),'studio-audio-'+job.id+'.flac');form.append('type','input');form.append('overwrite','false')
        const upload=await fetch(snapshot.baseUrl+'/upload/image',{method:'POST',body:form,signal,redirect:'error'});if(!upload.ok)throw fail('参考音频上传失败')
        const data=await upload.json(),audio=data.subfolder?data.subfolder+'/'+data.name:data.name;if(!audio)throw fail('ComfyUI 未返回音频文件名')
        const results=await generateComfy({job,provider:snapshot,inputs:[],signal,save:()=>store.save(),prepareGraph:graph=>{
          const c=graph[snapshot.comfy.music.conditioningNodeId],sampler=graph[snapshot.comfy.bindings.seed.nodeId]
          const decode=Object.values(graph).find(n=>n.class_type==='VAEDecodeAudio'||n.class_type==='VAEDecodeAudioTiled')
          if(!decode?.inputs.vae)throw fail('ACE 工作流缺少音频 VAE 解码节点')
          const id='studio_'+job.id.replaceAll('-',''),load=id+'_load',encode=id+'_encode',reference=id+'_ref'
          graph[load]={class_type:'LoadAudio',inputs:{audio}}
          graph[encode]={class_type:'VAEEncodeAudio',inputs:{audio:[load,0],vae:decode.inputs.vae}}
          graph[reference]={class_type:'ReferenceTimbreAudio',inputs:{conditioning:[snapshot.comfy.music.conditioningNodeId,0],latent:[encode,0]}}
          c.inputs.generate_audio_codes=false;sampler.inputs.positive=[reference,0];sampler.inputs.latent_image=[encode,0];sampler.inputs.denoise=strength
        }})
        const result=await downloadMedia(results[0],'audio/flac',signal),generated=path.join(folder,'generated.flac');fs.writeFileSync(generated,result.buffer)
        const filename=uid()+'.flac',target=path.join(dataDir,'assets',filename)
        if(operation==='region') {
          const parts=[],labels=[]
          if(range.start>0){parts.push(`[0:a]atrim=end=${range.start},asetpts=PTS-STARTPTS[pre]`);labels.push('[pre]')}
          parts.push(`[1:a]aresample=${info.sampleRate},apad,atrim=duration=${duration},asetpts=PTS-STARTPTS,afade=t=in:d=0.02,afade=t=out:st=${duration-.02}:d=0.02[mid]`);labels.push('[mid]')
          if(range.end<info.duration){parts.push(`[0:a]atrim=start=${range.end},asetpts=PTS-STARTPTS[post]`);labels.push('[post]')}
          parts.push(labels.join('')+`concat=n=${labels.length}:v=0:a=1[out]`)
          await run(ffmpeg(),['-v','error','-nostdin','-n','-i',file,'-i',generated,'-filter_complex',parts.join(';'),'-map','[out]','-c:a','flac',target],signal)
        }else await run(ffmpeg(),['-v','error','-nostdin','-n','-i',generated,'-map','0:a:0','-c:a','flac',target],signal)
        signal.throwIfAborted();addAsset(source,filename,source.name.slice(0,50)+(operation==='region'?' · 局部重做':' · 参考改编'),job.audioEdit,job);job.status='succeeded'
      } catch(e){if(job.status!=='cancelled'){job.status='failed';job.error=e.message}}
      finally{job.finishedAt=Date.now();jobsRunning.delete(job.id);controllers.delete(job.id);store.save()}
    })()
  })
}
