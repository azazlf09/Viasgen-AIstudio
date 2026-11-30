import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {catalog,runCommand} from './install-recipes.mjs'
import {downloadVerified,sourceUrl} from './install-download.mjs'
import {lockPluginInstall} from './plugin-lock.mjs'
export const plugins=JSON.parse(fs.readFileSync(new URL('./plugin-catalog.json',import.meta.url),'utf8'))
const exec=promisify(execFile)
const fail=message=>Object.assign(Error(message),{status:400})
export async function assertPluginEnvironmentOffline(root){
 if(process.platform!=='win32')return
 const {stdout}=await exec('powershell.exe',['-NoProfile','-Command',"@(Get-CimInstance Win32_Process -Filter \"Name = 'python.exe'\" | Where-Object { $_.ExecutablePath -eq $env:VIASGEN_PLUGIN_PYTHON -and $_.CommandLine -match 'main\\.py' } | Select-Object -ExpandProperty ProcessId) | ConvertTo-Json -Compress"],{windowsHide:true,timeout:15000,env:{...process.env,VIASGEN_PLUGIN_PYTHON:path.join(root,'runtime/current/Scripts/python.exe')}})
 if(stdout.trim()&&JSON.parse(stdout).length!==0)throw Error('这个 Python 环境仍有 ComfyUI 进程运行，请从原窗口关闭后再安装插件')
}
export function pluginState(plugin,root){
 const folders=plugin.id==='rgthree'?['custom_nodes','profiles/h3/custom_nodes','core/custom_nodes','profiles/studio/custom_nodes']:['profiles/video/custom_nodes','custom_nodes','profiles/h3/custom_nodes','core/custom_nodes','profiles/studio/custom_nodes']
 const found=folders.map(dir=>path.join(root,dir,plugin.directory)).find(dir=>fs.existsSync(dir))
 let marker;try{marker=JSON.parse(fs.readFileSync(path.join(found,'.viasgen-plugin.json'),'utf8'))}catch{}
 return {...plugin,present:!!found,target:found||path.join(root,'custom_nodes',plugin.directory),managed:!!marker?.complete,installedRevision:marker?.revision||'',note:plugin.note+(found?' 已有目录保留；版本和节点是否可用以在线工作流检测为准。':'')}
}
export function pluginTarget(id,root){
 const plugin=plugins.find(p=>p.id===id);if(!plugin)throw fail('未知插件')
 if(!path.isAbsolute(root)||!fs.existsSync(path.join(root,'core/main.py'))||!fs.existsSync(path.join(root,'runtime/current/Scripts/python.exe')))throw fail('请先配置有效的 ComfyUI 环境')
 const current=pluginState(plugin,root);if(current.present)throw fail('插件目录已存在，不会覆盖或升级；请启动后台后检测节点')
 return current
}
export async function installPlugin(id,{root,source},ctx){
 if(process.platform!=='win32')throw Error('自动安装插件目前支持 Windows')
 const plugin=pluginTarget(id,root),unlock=lockPluginInstall(root)
 try{
  await ctx.assertOffline();await assertPluginEnvironmentOffline(root)
  const cache=path.join(root,'.viasgen-plugins/downloads'),stage=path.join(root,'.viasgen-plugins/staging',id+'-'+randomUUID()),py=path.join(root,'runtime/current/Scripts/python.exe')
  fs.mkdirSync(stage,{recursive:true})
  const env={PYTHONUTF8:'1',PYTHONIOENCODING:'utf-8',UV_DEFAULT_INDEX:source==='china'?'https://pypi.tuna.tsinghua.edu.cn/simple':'https://pypi.org/simple'}
  const temp=path.join(root,'.viasgen-plugins/tmp');fs.mkdirSync(temp,{recursive:true});Object.assign(env,{TEMP:temp,TMP:temp,UV_CACHE_DIR:path.join(root,'runtime/cache'),PIP_CACHE_DIR:path.join(root,'runtime/pip-cache')})
  const run=(exe,args)=>runCommand(exe,args,{...ctx,cwd:root,env,onChild:unlock.onChild})
  ctx.log('下载固定版本 '+plugin.name+' @ '+plugin.revision.slice(0,12))
  const zip=await downloadVerified({...plugin,url:sourceUrl(plugin.url,source)},path.join(cache,id+'-'+plugin.revision+'.zip'),ctx)
  await run('tar.exe',['-xf',zip,'-C',stage,'--strip-components','1'])
  const requirements=path.join(stage,'requirements.txt')
  if(fs.existsSync(requirements)){
   let uv=path.join(root,'.tools/uv.exe')
   if(!fs.existsSync(uv)){
    const tools=path.join(root,'.viasgen-plugins/tools');fs.mkdirSync(tools,{recursive:true});uv=path.join(tools,'uv.exe')
    if(!fs.existsSync(uv)){const uvzip=await downloadVerified({...catalog.engines.uv,url:sourceUrl(catalog.engines.uv.url,source)},path.join(cache,'uv.zip'),ctx);await run('tar.exe',['-xf',uvzip,'-C',tools])}
   }
   const constraints=path.join(stage,'.installed-constraints.txt')
   await run(py,['-c','import importlib.metadata as m,sys; from pathlib import Path; Path(sys.argv[1]).write_text("\\n".join(sorted({d.metadata["Name"]+"=="+d.version for d in m.distributions() if d.metadata["Name"]})),encoding="utf-8")',constraints])
   ctx.log('只补缺失依赖；锁住已有包版本，冲突时停止，不升级现有环境')
   await run(uv,['pip','install','--python',py,'-r',requirements,'--constraint',constraints,'--index-url',env.UV_DEFAULT_INDEX])
  }
  await ctx.assertOffline();await assertPluginEnvironmentOffline(root);ctx.signal?.throwIfAborted()
  if(pluginState(plugin,root).present)throw Error('安装期间出现同名插件目录，保留原目录并停止')
  fs.writeFileSync(path.join(stage,'.viasgen-plugin.json'),JSON.stringify({id,revision:plugin.revision,sha256:plugin.sha256,complete:true}))
  fs.mkdirSync(path.dirname(plugin.target),{recursive:true});fs.renameSync(stage,plugin.target)
  ctx.log('插件文件与依赖已安装。启动后台后，在内置工作流库检测实际节点；未自动启动引擎。')
  return plugin.target
 }finally{unlock()}
}
