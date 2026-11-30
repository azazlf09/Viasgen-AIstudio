import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {randomUUID} from 'node:crypto'
import {catalog,installEngine,managedDirectory} from './install-recipes.mjs'
import {downloadVerified,sourceUrl} from './install-download.mjs'
import {plugins,pluginState,pluginTarget,installPlugin} from './install-plugins.mjs'
import {registerWorkflowLibrary} from './workflow-library.mjs'
import {modelDirectory,localDirectory} from './install-paths.mjs'
const exec=promisify(execFile),GiB=1024**3
const fail=message=>Object.assign(Error(message),{status:400})
const size=file=>{try{return fs.statSync(file).size}catch{return 0}}
export function diskFree(folder){let p=path.resolve(folder);while(!fs.existsSync(p)){const parent=path.dirname(p);if(parent===p)throw fail('安装磁盘不存在');p=parent}const s=fs.statfsSync(p);return Number(s.bavail)*Number(s.bsize)}
export function modelState(model,root){return model.files.map(f=>({...f,target:path.join(root,f.path),present:size(path.join(root,f.path))===f.bytes,partial:size(path.join(root,f.path)+'.part')}))}
async function version(exe,args){try{const r=await exec(exe,args,{windowsHide:true,timeout:10000,maxBuffer:1024*1024});return r.stdout.trim().split('\n').slice(0,3).join('\n')}catch{return ''}}
async function voiceCall(route,method='GET',body){const r=await fetch('http://127.0.0.1:3900'+route,{method,headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000),redirect:'error'});const data=await r.json();if(!r.ok)throw fail(typeof data.detail==='string'?data.detail:`VoiceStudio 请求失败 (${r.status})`);return data}
export function registerInstaller({app,dataDir,engines}) {
  registerWorkflowLibrary(app)
  const file=path.join(dataDir,'installation.json')
  const state=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{source:'official',root:path.join(os.homedir(),'Viasgen-AI-engines'),jobs:[]}
  state.jobs??=[]
  for(const j of state.jobs)if(['running','cancelling'].includes(j.state)){j.state='interrupted';j.error='应用上次退出时安装未完成，可重试；保留已下载文件'}
  let controller=null,active=null
  const persist=()=>{fs.writeFileSync(file+'.tmp',JSON.stringify(state,null,2));fs.renameSync(file+'.tmp',file)}
  const applyFFmpeg=()=>{const root=state.ffmpegRoot;if(root){process.env.STUDIO_FFMPEG=path.join(root,'bin/bin/ffmpeg.exe');process.env.STUDIO_FFPROBE=path.join(root,'bin/bin/ffprobe.exe')}}
  applyFFmpeg()
  function checkOptions(body){if(!['official','china'].includes(body.source)||!['cuda','cpu'].includes(body.compute))throw fail('请选择有效的下载源和运算方式');if(typeof body.root!=='string'||!path.isAbsolute(body.root)||!fs.existsSync(path.parse(body.root).root))throw fail('请填写已存在磁盘上的绝对安装路径');return {root:path.resolve(body.root),source:body.source,compute:body.compute}}
  async function runJob(job) {
    active=job;controller=new AbortController();const signal=controller.signal
    let last=0
    const log=text=>{job.bytes=0;job.total=0;job.log=(job.log+'\n'+String(text).replace(/https?:\/\/\S+/g,'[下载地址]').replace(/\x1b\[[0-9;]*m/g,'')).slice(-12000);if(Date.now()-last>1000){last=Date.now();persist()}}
    const onProgress=(bytes,total)=>{job.bytes=bytes;job.total=total;if(Date.now()-last>1000){last=Date.now();persist()}}
    try {
      job.state='running';job.error='';persist()
      if(job.kind==='engine') {
        job.resultRoot=await installEngine(job.item,job.options,{signal,log,onProgress})
        if(job.item==='ffmpeg'){state.ffmpegRoot=job.resultRoot;applyFFmpeg()}
        log(job.item==='ffmpeg'?'音频工具已启用':'安装完成。点击“用于后台”后，可在后台引擎页开启。')
      } else if(job.kind==='plugin') {
        job.resultRoot=await installPlugin(job.item,{root:job.engineRoot,source:job.options.source},{signal,log,onProgress,assertOffline:async()=>{const states=await Promise.all(['comfy','video'].map(engines.status));if(states.some(s=>s.online||s.owned))throw fail('请先在后台引擎关闭 ComfyUI（包括旧视频后台），完成当前任务后再安装插件')}})
      } else {
        const model=catalog.models.find(m=>m.id===job.item)
        for(const item of model.files){log(`下载 / 校验 ${item.path}`);await downloadVerified({...item,url:sourceUrl(item.url,job.options.source)},path.join(job.modelRoot,item.path),{signal,onProgress});log('SHA-256 已通过')}
        log('模型文件就绪。启动后台后，到本地工作流的内置工作流库检测并添加方案。')
      }
      job.state='succeeded'
    } catch(e){job.state=signal.aborted?'cancelled':'failed';job.error=e.message+(job.options.source==='china'&&/registry|resolve|resolution|unsatisfiable|not found/i.test(e.message)?'；国内源可能尚未同步，请切换官方源重试，已有下载会复用。':'')}
    finally{job.finishedAt=Date.now();active=null;controller=null;persist()}
  }
  async function inspection(){
    const config=engines.getConfig(),modelRoot=modelDirectory('comfy',config.comfy)
    const [gpu,ffmpeg,ffprobe,engineStates]=await Promise.all([version('nvidia-smi',['--query-gpu=name,memory.total,driver_version','--format=csv,noheader']),version(process.env.STUDIO_FFMPEG||'ffmpeg',['-version']),version(process.env.STUDIO_FFPROBE||'ffprobe',['-version']),Promise.all(['comfy','voice'].map(engines.status))])
    return {platform:process.platform,arch:process.arch,node:process.versions.node,gpu,ffmpeg:!!ffmpeg,ffprobe:!!ffprobe,engines:engineStates,modelRoot,plugins:plugins.map(p=>pluginState(p,config.comfy.root)),models:catalog.models.map(m=>{const files=modelState(m,modelRoot);return {id:m.id,name:m.name,note:m.note,page:m.page,bytes:files.reduce((n,f)=>n+f.bytes,0),present:files.filter(f=>f.present).length,count:files.length,missingBytes:files.filter(f=>!f.present).reduce((n,f)=>n+Math.max(0,f.bytes-f.partial),0),files:files.map(f=>({path:f.path,bytes:f.bytes,present:f.present}))}})}
  }
  const paths=()=>{const config=engines.getConfig();return {modelRoot:modelDirectory('comfy',config.comfy),voiceModelRoot:config.voice?modelDirectory('voice',config.voice):''}}
  app.get('/api/install',(_req,res)=>res.json({source:state.source,root:state.root,...paths(),jobs:state.jobs,firstRun:!state.completed&&!state.onboardingSeen}))
  app.post('/api/install/detect',async(_req,res)=>res.json(await inspection()))
  app.post('/api/install/preferences',async(req,res)=>{
    const options=checkOptions({...req.body,compute:'cpu'});if(active)throw fail('请先等待安装结束或取消，再修改下载源和目录')
    localDirectory(options.root)
    const selected={};if(req.body.modelRoot!==undefined)selected.comfy=localDirectory(req.body.modelRoot);if(req.body.voiceModelRoot!==undefined)selected.voice=localDirectory(req.body.voiceModelRoot)
    if(Object.keys(selected).length)await engines.configureModelPaths(selected)
    state.source=options.source;state.root=options.root;persist();res.json({ok:true,...paths()})
  })
  app.post('/api/install/onboarding',(_req,res)=>{state.onboardingSeen=true;persist();res.json({ok:true})})
  app.post('/api/install/complete',(_req,res)=>{state.completed=true;persist();res.json({ok:true})})
  app.post('/api/install/plan',(req,res)=>{
    const {kind,item}=req.body,options=checkOptions(req.body)
    if(!['engine','model','plugin'].includes(kind))throw fail('安装类型无效')
    if(kind==='plugin'){
      const plugin=pluginTarget(item,engines.getConfig().comfy.root),free=diskFree(plugin.target),required=GiB+plugin.bytes
      return res.json({kind,item,target:plugin.target,bytes:plugin.bytes,required,free,enough:free>=required,options,note:'固定版本 '+plugin.revision.slice(0,12)+'；请先关闭 ComfyUI。只补缺失依赖，保留已有包版本。插件安装后需启动后台检测；源码归档走官方 GitHub，Python 依赖遵循所选源。'})
    }
    if(kind==='engine'&&!['comfy','voice','ffmpeg'].includes(item))throw fail('未知引擎')
    const model=kind==='model'&&catalog.models.find(m=>m.id===item)
    if(kind==='model'&&!model)throw fail('未知模型')
    const target=kind==='engine'?managedDirectory(options.root,item):paths().modelRoot
    if(kind==='model'&&!fs.existsSync(path.join(engines.getConfig().comfy.root,'core/main.py')))throw fail('请先安装或在后台引擎配置有效的 ComfyUI 目录')
    const files=model?modelState(model,target):[]
    const bytes=model?files.filter(f=>!f.present).reduce((n,f)=>n+Math.max(0,f.bytes-f.partial),0):item==='ffmpeg'?catalog.engines.ffmpeg.bytes:0
    const required=kind==='engine'?(item==='ffmpeg'?.5:18)*GiB:bytes+GiB
    const free=model?Math.min(...files.map(f=>diskFree(f.target))):diskFree(target)
    res.json({kind,item,target,bytes,required,free,enough:free>=required,options,files:files.map(f=>({path:f.path,present:f.present})),note:kind==='engine'?'安装 Python 与依赖可能需要较长时间；预留空间为估计值，不包含模型。':'已有文件会做 SHA-256 校验，不匹配时保留原文件并停止。'})
  })
  app.post('/api/install/start',(req,res)=>{
    if(active)throw fail('已有安装任务，请完成或取消后继续')
    const {kind,item}=req.body,options=checkOptions(req.body)
    const model=catalog.models.find(m=>m.id===item)
    if(kind==='engine'){if(!['comfy','voice','ffmpeg'].includes(item))throw fail('未知引擎');managedDirectory(options.root,item);if(diskFree(options.root)<(item==='ffmpeg'?.5:18)*GiB)throw fail('安装磁盘空间不足')}
    else if(kind==='model'&&model){const root=engines.getConfig().comfy.root,target=paths().modelRoot;if(!fs.existsSync(path.join(root,'core/main.py')))throw fail('请先配置有效的 ComfyUI 目录');if(req.body.target&&path.resolve(req.body.target)!==path.resolve(target))throw fail('模型目录已改变，请重新查看安装计划');const needed=modelState(model,target).filter(f=>!f.present).reduce((n,f)=>n+Math.max(0,f.bytes-f.partial),0);if(Math.min(...model.files.map(f=>diskFree(path.join(target,f.path))))<needed+GiB)throw fail('模型磁盘空间不足')}
    else if(kind==='plugin'){const p=pluginTarget(item,engines.getConfig().comfy.root);if(diskFree(p.target)<GiB+p.bytes)throw fail('插件磁盘空间不足')}
    else throw fail('未知安装项目')
    const job={id:randomUUID(),kind,item,options,engineRoot:kind==='plugin'?engines.getConfig().comfy.root:undefined,modelRoot:kind==='model'?paths().modelRoot:undefined,state:'running',log:'',bytes:0,total:0,createdAt:Date.now()}
    state.source=options.source;state.root=options.root;state.jobs.unshift(job);state.jobs=state.jobs.slice(0,30);persist();void runJob(job);res.json(job)
  })
  app.post('/api/install/jobs/:id/cancel',(req,res)=>{if(active?.id!==req.params.id)throw fail('任务已经结束');active.state='cancelling';controller.abort();persist();res.json({ok:true})})
  app.post('/api/install/jobs/:id/use',async(req,res)=>{const job=state.jobs.find(j=>j.id===req.params.id);if(job?.state!=='succeeded'||job.kind!=='engine'||!['voice','comfy'].includes(job.item))throw fail('请选择已安装完成的后台引擎');const current=await engines.status(job.item);if(current.online||current.owned)throw fail('已有后台在运行，请先手动关闭再切换');await engines.configure(job.item,{root:job.resultRoot,autoStart:false,allowDownloads:job.item==='voice'});res.json({ok:true})})
  app.get('/api/install/voice',async(_req,res)=>{const [models,jobs]=await Promise.all([voiceCall('/models'),voiceCall('/models/install/status')]);res.json({models:models.models,free:models.disk_free_gb,jobs:jobs.jobs})})
  app.post('/api/install/voice/start',async(req,res)=>{
    if(active)throw fail('请先完成当前本地安装')
    if(!['official','china'].includes(req.body.source))throw fail('下载源无效')
    const voiceStatus=await engines.status('voice');if(voiceStatus.owned&&!engines.getConfig().voice.allowDownloads)throw fail('语音后台当前为离线模式，请在后台引擎允许在线下载并手动重启');
    if(engines.getConfig().voice.modelRoot){const actual=await voiceCall('/api/settings/storage/models-dir');if(!actual.effective||path.resolve(actual.effective).toLowerCase()!==path.resolve(paths().voiceModelRoot).toLowerCase())throw fail('语音后台实际模型目录与所选目录不同，请关闭原语音服务并从本工作台重新启动后再下载')}
    const list=await voiceCall('/models'),model=list.models?.find(m=>m.repo_id===req.body.repo)
    if(!model||!model.supported||model.installed)throw fail('模型已安装或不支持当前系统')
    const tasks=await voiceCall('/models/install/status');if(tasks.jobs?.some(j=>['downloading','cancelling'].includes(j.state)))throw fail('VoiceStudio 已有下载任务，请完成后再切换来源')
    await voiceCall('/api/settings/hf-mirror','PUT',{url:req.body.source==='china'?'https://hf-mirror.com':'',mode:'manual'})
    res.json(await voiceCall('/models/install','POST',{repo_id:model.repo_id}))
  })
  app.post('/api/install/voice/cancel',async(req,res)=>{const tasks=await voiceCall('/models/install/status');if(!tasks.jobs?.some(j=>j.repo_id===req.body.repo&&j.state==='downloading'))throw fail('没有对应的语音下载任务');res.json(await voiceCall('/models/install/cancel','POST',{repo_id:req.body.repo}))})
  return {isBusy:()=>!!active}
}
