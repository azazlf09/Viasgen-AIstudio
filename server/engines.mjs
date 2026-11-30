import fs from 'node:fs'
import path from 'node:path'
import net from 'node:net'
import os from 'node:os'
import {spawn,execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {pluginInstallBusy} from './plugin-lock.mjs'
import {modelDirectory,localDirectory} from './install-paths.mjs'
import {createHash} from 'node:crypto'
const exec=promisify(execFile)
const defaults=Object.fromEntries(Object.entries({voice:'G:/VoiceStudio',comfy:'G:/ComfyUI-Images',video:'G:/ComfyUI-Images'}).map(([id,root])=>[id,{root:fs.existsSync(root)?root:path.join(os.homedir(),'Viasgen-AI-engines',id),autoStart:false}]))
export function unifiedPaths(root){return 'viasgen_video_nodes:\n  base_path: '+JSON.stringify(root.replaceAll('\\','/'))+'\n'+['diffusion_models','text_encoders','vae','loras','checkpoints','configs','clip_vision','style_models','embeddings','diffusers','vae_approx','gligen','upscale_models','latent_upscale_models','hypernetworks','photomaker','classifiers','model_patches','audio_encoders','background_removal','frame_interpolation','geometry_estimation','optical_flow','detection'].map(name=>'  '+name+': models/'+name+'\n').join('')+'  unet: models/unet\n  clip: models/clip\n  controlnet: |\n    models/controlnet\n    models/t2i_adapter\n'}
const unifiedArgs=(root,modelRoot)=>['--models-directory',modelRoot||path.join(root,'models'),'--extra-model-paths-config',path.join(root,'profiles/studio-extra-paths.yaml'),'--user-directory',fs.existsSync(path.join(root,'.viasgen-managed.json'))?path.join(root,'user'):path.join(root,'profiles/h3/user')]
export function prepareUnified(root){
 const base=path.join(root,'profiles/studio');fs.mkdirSync(path.join(base,'custom_nodes'),{recursive:true})
 fs.mkdirSync(fs.existsSync(path.join(root,'.viasgen-managed.json'))?path.join(root,'user'):path.join(root,'profiles/h3/user'),{recursive:true})
 fs.writeFileSync(path.join(root,'profiles/studio-extra-paths.yaml'),unifiedPaths(root))
 for(const name of ['rgthree-comfy','ComfyUI-KJNodes','ComfyUI-piFlow','Comfyui_Minimax_h3_latent_Upscaler']){
  const candidates=(name==='rgthree-comfy'?['custom_nodes','profiles/h3/custom_nodes','core/custom_nodes']:['profiles/video/custom_nodes','custom_nodes','profiles/h3/custom_nodes','core/custom_nodes']).map(p=>path.join(root,p,name))
  const source=candidates.find(p=>fs.existsSync(p));if(!source)continue
  const target=path.join(base,'custom_nodes',name)
  if(fs.existsSync(target)){if(fs.realpathSync(target)!==fs.realpathSync(source))throw Error('统一后台节点路径已存在且版本来源不同：'+name)}else fs.symlinkSync(source,target,'junction')
 }
}
export function engineSpec(id,root,allowDownloads=false,modelRoot=''){
  if(!['voice','comfy','video'].includes(id)||!path.isAbsolute(root))throw Error('请选择有效的引擎安装目录')
  if(modelRoot&&!path.isAbsolute(modelRoot))throw Error('模型目录必须为绝对路径')
  if(id==='voice')return {port:3900,route:'/health',exe:path.join(root,'runtime/project/.venv/Scripts/python.exe'),cwd:path.join(root,'runtime/project'),args:['-m','uvicorn','main:app','--app-dir','backend','--host','127.0.0.1','--port','3900'],env:{PYTHONUTF8:'1',PYTHONIOENCODING:'utf-8',OMNIVOICE_DATA_DIR:path.join(root,'runtime/data'),OMNIVOICE_CACHE_DIR:modelRoot||path.join(root,'runtime/models'),...(modelRoot?{OMNIVOICE_ENV_FILE:path.join(root,'runtime','viasgen-'+createHash('sha256').update(modelRoot).digest('hex').slice(0,16)+'.env')}:{}),TEMP:path.join(root,'runtime/tmp'),TMP:path.join(root,'runtime/tmp'),HF_HUB_OFFLINE:allowDownloads?'0':'1',TRANSFORMERS_OFFLINE:allowDownloads?'0':'1'}}
  if(id==='video')return {port:8191,route:'/system_stats',exe:path.join(root,'runtime/current/Scripts/python.exe'),cwd:path.join(root,'core'),args:['-s',path.join(root,'core/main.py'),'--base-directory',path.join(root,'profiles/video'),'--extra-model-paths-config',path.join(root,'profiles/video/model_paths.yaml'),'--input-directory',path.join(root,'profiles/video/input'),'--output-directory',path.join(root,'profiles/video/output'),'--temp-directory',path.join(root,'profiles/video/temp'),'--listen','127.0.0.1','--port','8191','--disable-all-custom-nodes','--whitelist-custom-nodes','ComfyUI-KJNodes','ComfyUI-piFlow','--disable-assets','--disable-partner-nodes'],env:{PYTHONUTF8:'1',PYTHONIOENCODING:'utf-8',HF_HOME:path.join(root,'cache/huggingface'),NO_PROXY:'localhost,127.0.0.1,::1'}}
  if(fs.existsSync(path.join(root,'.viasgen-managed.json')))return {port:8189,route:'/system_stats',exe:path.join(root,'runtime/current/Scripts/python.exe'),cwd:path.join(root,'core'),args:['main.py',...unifiedArgs(root,modelRoot),...(JSON.parse(fs.readFileSync(path.join(root,'.viasgen-managed.json'),'utf8')).compute==='cpu'?['--cpu']:[]),'--listen','127.0.0.1','--port','8189','--base-directory',path.join(root,'profiles/studio'),'--input-directory',path.join(root,'input'),'--output-directory',path.join(root,'output'),'--temp-directory',path.join(root,'temp'),'--disable-all-custom-nodes','--whitelist-custom-nodes','rgthree-comfy','ComfyUI-KJNodes','ComfyUI-piFlow','Comfyui_Minimax_h3_latent_Upscaler'],env:{PYTHONUTF8:'1',PYTHONIOENCODING:'utf-8',HF_HOME:path.join(root,'cache/huggingface'),NO_PROXY:'localhost,127.0.0.1,::1'}}
  return {port:8189,route:'/system_stats',exe:path.join(root,'runtime/current/Scripts/python.exe'),cwd:path.join(root,'core'),args:['-s',path.join(root,'core/main.py'),...unifiedArgs(root,modelRoot),'--windows-standalone-build','--base-directory',path.join(root,'profiles/studio'),'--extra-model-paths-config',path.join(root,'model_paths.yaml'),'--input-directory',path.join(root,'input'),'--output-directory',path.join(root,'output'),'--temp-directory',path.join(root,'temp'),'--port','8189','--listen','127.0.0.1','--disable-all-custom-nodes','--enable-manager','--disable-assets','--disable-partner-nodes','--whitelist-custom-nodes','rgthree-comfy','ComfyUI-KJNodes','ComfyUI-piFlow','Comfyui_Minimax_h3_latent_Upscaler'],env:{PYTHONUTF8:'1',PYTHONIOENCODING:'utf-8',TEMP:path.join(root,'temp'),TMP:path.join(root,'temp'),HF_HOME:path.join(root,'cache/huggingface'),HF_HUB_DISABLE_TELEMETRY:'1',DO_NOT_TRACK:'1',ALBUMENTATIONS_NO_VERSION_CHECK:'1',YOLO_CONFIG_DIR:path.join(root,'user/ultralytics'),UV_CACHE_DIR:path.join(root,'runtime/cache'),NO_PROXY:'localhost,127.0.0.1,::1'}}
}
const occupied=port=>new Promise(resolve=>{const c=net.connect({host:'127.0.0.1',port});c.setTimeout(600);c.once('connect',()=>{c.destroy();resolve(true)});c.once('error',()=>resolve(false));c.once('timeout',()=>{c.destroy();resolve(false)})})
export function registerEngines({app,store,dataDir}){
  const file=path.join(dataDir,'engines.json'),config=fs.existsSync(file)?{...defaults,...JSON.parse(fs.readFileSync(file,'utf8'))}:structuredClone(defaults)
  const children=new Map(),errors=new Map(),locks=new Set(),starting=new Set()
  let changingPaths=false
  const registryFile=path.join(dataDir,'engine-processes.json'),registry=fs.existsSync(registryFile)?JSON.parse(fs.readFileSync(registryFile,'utf8')):{}
  const writeRegistry=()=>fs.writeFileSync(registryFile,JSON.stringify(registry,null,2))
  async function identity(pid){if(process.platform!=='win32'||!Number.isInteger(pid))return null;try{const {stdout}=await exec('powershell.exe',['-NoProfile','-Command',`Get-CimInstance Win32_Process -Filter "ProcessId = ${pid}" | Select-Object ProcessId,CreationDate,ExecutablePath | ConvertTo-Json -Compress`],{windowsHide:true,timeout:10000});return stdout.trim()?JSON.parse(stdout):null}catch{return null}}
  const restored=Promise.all(Object.entries(registry).map(async([id,record])=>{const live=await identity(record.pid);if(live&&JSON.stringify(live)===record.identity)children.set(id,{pid:record.pid,exitCode:null,recovered:true});else{delete registry[id];writeRegistry()}}))
  const valid=id=>{if(!Object.hasOwn(defaults,id))throw Error('未知引擎');return engineSpec(id,config[id].root,config[id].allowDownloads,config[id].modelRoot)}
  async function status(id){await restored;const recovered=children.get(id);if(recovered?.recovered&&JSON.stringify(await identity(recovered.pid))!==registry[id]?.identity){children.delete(id);delete registry[id];writeRegistry()}const spec=valid(id);let online=false;try{const r=await fetch(`http://127.0.0.1:${spec.port}${spec.route}`,{signal:AbortSignal.timeout(1000)});const b=await r.json();online=r.ok&&(id==='voice'?b.status==='ok':!!b.system)}catch{}
    return {id,...config[id],legacy:id==='video',port:spec.port,installed:fs.existsSync(spec.exe)&&(!fs.existsSync(path.join(config[id].root,'.viasgen-managed.json'))||JSON.parse(fs.readFileSync(path.join(config[id].root,'.viasgen-managed.json'),'utf8')).complete===true),online,owned:children.has(id),state:online?'运行中':children.has(id)?'启动中':'已关闭',error:errors.get(id)||''}}
  async function start(id){await restored;if(starting.has(id))throw Error('引擎正在启动，请稍候');starting.add(id);try{const spec=valid(id);if(children.has(id))return status(id);if(await occupied(spec.port)){const current=await status(id);if(!current.online)errors.set(id,'端口已占用但服务尚未就绪，请查看原启动窗口');return status(id)}
    if(!fs.existsSync(spec.exe))throw Error('未找到 Python 环境，请检查安装目录')
    if(changingPaths)throw Error('正在保存模型目录，请稍后启动')
    fs.mkdirSync(modelDirectory(id,config[id]),{recursive:true})
    if(id!=='voice'&&pluginInstallBusy(config[id].root))throw Error('插件正在安装，请等待完成后启动后台')
    const marker=path.join(config[id].root,'.viasgen-managed.json');if(fs.existsSync(marker)&&!JSON.parse(fs.readFileSync(marker,'utf8')).complete)throw Error('此环境尚未安装完成，请先在依赖与安装中继续任务')
    if(id==='comfy')prepareUnified(config[id].root)
    if(id==='video'){const base=path.join(config[id].root,'profiles/video');for(const sub of ['input','output','temp','user/default/workflows','custom_nodes'])fs.mkdirSync(path.join(base,sub),{recursive:true});const yaml=path.join(base,'model_paths.yaml');if(!fs.existsSync(yaml))fs.writeFileSync(yaml,'viasgen_shared:\n  base_path: '+JSON.stringify(config[id].root.replaceAll('\\','/'))+'\n  diffusion_models: models/diffusion_models\n  text_encoders: models/text_encoders\n  vae: models/vae\n  loras: models/loras\n')}
    errors.delete(id);const log=fs.openSync(path.join(dataDir,`engine-${id}.log`),'a')
    const child=spawn(spec.exe,spec.args,{cwd:spec.cwd,env:{...process.env,...spec.env},windowsHide:true,detached:true,shell:false,stdio:['ignore',log,log]});fs.closeSync(log);child.unref();children.set(id,child)
    child.on('error',e=>{errors.set(id,e.message);children.delete(id);delete registry[id];writeRegistry()});child.on('exit',(code)=>{if(children.get(id)===child){children.delete(id);delete registry[id];writeRegistry();if(code)errors.set(id,`进程退出 (${code})，请查看 engine-${id}.log`)}})
    const live=await identity(child.pid);if(live&&children.get(id)===child){registry[id]={pid:child.pid,identity:JSON.stringify(live)};writeRegistry()}
    return status(id)
    }finally{starting.delete(id)}
  }
  app.get('/api/engines',async(_req,res)=>res.json(await Promise.all(Object.keys(defaults).map(status))))
  async function configure(id,value){valid(id);if(children.has(id)||changingPaths)throw Error('请先关闭此引擎再修改启动配置');const root=String(value.root||'');engineSpec(id,root);config[id]={...config[id],root,autoStart:value.autoStart===true,allowDownloads:value.allowDownloads===true};fs.writeFileSync(file,JSON.stringify(config,null,2));return status(id)}
  async function configureModelPaths(paths){
    if(changingPaths)throw Error('正在保存目录，请稍候')
    changingPaths=true
    try{
      await restored
      const next=Object.entries(paths).filter(([id])=>['comfy','voice'].includes(id)).map(([id,dir])=>[id,localDirectory(dir)])
      const changed=next.filter(([id,dir])=>dir!==path.resolve(modelDirectory(id,config[id])))
      for(const [id] of changed){if(starting.has(id)||children.has(id)||await occupied(valid(id).port)||(id==='comfy'&&await occupied(8191)))throw Error('请先关闭对应后台再修改模型目录；外部启动的后台请从原窗口关闭')}
      for(const [id,dir] of next)config[id]={...config[id],modelRoot:dir}
      fs.writeFileSync(file,JSON.stringify(config,null,2))
    }finally{changingPaths=false}
  }
  app.put('/api/engines/:id',async(req,res)=>res.json(await configure(req.params.id,req.body)))
  app.post('/api/engines/:id/:action',async(req,res)=>{await restored;const {id,action}=req.params,spec=valid(id);if(locks.has(id))throw Error('正在操作，请稍候');locks.add(id)
    try{if(action==='start')return res.json(await start(id));if(action!=='stop')throw Error('未知操作');const child=children.get(id);if(!child)throw Error('此引擎在外部启动，请从原窗口关闭')
      if(store.data.jobs.some(j=>['running','queued'].includes(j.status)&&store.data.settings.providers.find(p=>p.id===j.providerId)?.protocol===(id==='voice'?'voicestudio':'comfyui')))throw Error('引擎仍有生成任务，请完成后关闭')
      if(id!=='voice'&&(await status(id)).online){const r=await fetch(`http://127.0.0.1:${spec.port}/queue`,{signal:AbortSignal.timeout(2000)});if(!r.ok)throw Error('无法确认队列，暂不关闭');const q=await r.json();if(!Array.isArray(q.queue_running)||!Array.isArray(q.queue_pending)||q.queue_running.length||q.queue_pending.length)throw Error('ComfyUI 队列仍有任务，请完成后关闭')}
      if(registry[id]&&JSON.stringify(await identity(child.pid))!==registry[id].identity){children.delete(id);delete registry[id];writeRegistry();throw Error('后台进程已变化，请刷新状态')}
      if(child.exitCode===null){if(process.platform==='win32')await exec('taskkill',['/PID',String(child.pid),'/T','/F'],{windowsHide:true});else child.kill()}
      children.delete(id);delete registry[id];writeRegistry();errors.delete(id);res.json(await status(id))
    }finally{locks.delete(id)}})
  return {getConfig:()=>structuredClone(config),configure,configureModelPaths,status,autoStart:()=>Promise.all(Object.keys(defaults).filter(id=>id!=='video'&&config[id].autoStart).map(id=>start(id).catch(e=>errors.set(id,e.message))))}
}
