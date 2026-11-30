import fs from 'node:fs'
import path from 'node:path'
import {spawn} from 'node:child_process'
import {downloadVerified,sourceUrl} from './install-download.mjs'
export const catalog=JSON.parse(fs.readFileSync(new URL('./install-catalog.json',import.meta.url),'utf8'))
const marker='.viasgen-managed.json'
export function managedDirectory(root,id) {
  if(typeof root!=='string'||!path.isAbsolute(root)||root.startsWith('\\\\')||root.includes('\0'))throw Error('请选择本机磁盘下的独立安装文件夹')
  const folder=path.join(path.resolve(root),id),file=path.join(folder,marker)
  if(fs.existsSync(folder)&&fs.readdirSync(folder).length&&!fs.existsSync(file))throw Error('目录已有文件且不由本应用管理，不会覆盖；请选择新目录或复用现有引擎')
  if(fs.existsSync(file)&&JSON.parse(fs.readFileSync(file,'utf8')).id!==id)throw Error('安装目录标记不匹配')
  if(fs.existsSync(file)&&JSON.parse(fs.readFileSync(file,'utf8')).complete)throw Error('此目录已经安装完成，请复用后台或为独立副本选择新目录')
  const lock=path.join(folder,'.install-process.json')
  if(fs.existsSync(lock)){const {pid}=JSON.parse(fs.readFileSync(lock,'utf8'));if(Number.isInteger(pid)){let live=false;try{process.kill(pid,0);live=true}catch{}if(live)throw Error('上次安装进程仍在运行，请等待完成后重试')}}
  return folder
}
export function runCommand(exe,args,{cwd,env,signal,log=()=>{},onChild=()=>{}}={}) {
  return new Promise((resolve,reject)=>{
    signal?.throwIfAborted()
    const child=spawn(exe,args,{cwd,env:{...process.env,...env},windowsHide:true,shell:false,stdio:['ignore','pipe','pipe']})
    if(child.pid)onChild(child.pid)
    const abort=()=>{if(process.platform==='win32'&&child.pid){const kill=spawn('taskkill',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});kill.on('error',()=>child.kill())}else child.kill()}
    signal?.addEventListener('abort',abort,{once:true})
    let tail='';const receive=b=>{tail=(tail+b.toString()).slice(-2000);log(b.toString())}
    child.stdout.on('data',receive);child.stderr.on('data',receive)
    child.on('error',e=>{onChild(null);signal?.removeEventListener('abort',abort);reject(e)})
    child.on('close',code=>{onChild(null);signal?.removeEventListener('abort',abort);signal?.aborted?reject(Error('安装已取消')):code===0?resolve():reject(Error(`安装命令退出 (${code})：${tail.slice(-700)}`))})
  })
}
export async function installEngine(id,options,ctx) {
  if(process.platform!=='win32'||process.arch!=='x64')throw Error('自动安装目前支持 Windows x64')
  const {root,source,compute}=options,folder=managedDirectory(root,id)
  fs.mkdirSync(folder,{recursive:true});fs.writeFileSync(path.join(folder,marker),JSON.stringify({id,recipe:1}))
  const cache=path.join(folder,'.downloads'),tools=path.join(folder,'.tools'),env={UV_PYTHON_INSTALL_DIR:path.join(folder,'runtime/python'),UV_CACHE_DIR:path.join(folder,'runtime/cache'),UV_HTTP_TIMEOUT:'900',...(source==='china'?{UV_PYTHON_INSTALL_MIRROR:'https://gh-proxy.com/https://github.com/astral-sh/python-build-standalone/releases/download'}:{}),UV_DEFAULT_INDEX:source==='china'?'https://pypi.tuna.tsinghua.edu.cn/simple':'https://pypi.org/simple',UV_INDEX_PYPI:source==='china'?'https://pypi.tuna.tsinghua.edu.cn/simple':'https://pypi.org/simple'}
  const run=(exe,args,cwd=folder)=>runCommand(exe,args,{...ctx,cwd,env,onChild:pid=>fs.writeFileSync(path.join(folder,'.install-process.json'),JSON.stringify({pid}))})
  const temp=path.join(folder,'.downloads/tmp');fs.mkdirSync(temp,{recursive:true});Object.assign(env,{TEMP:temp,TMP:temp,PIP_CACHE_DIR:path.join(folder,'runtime/pip-cache')})
  async function archive(item,key,dest,strip=true){
    ctx.log(`下载与校验 ${key}`)
    const zip=await downloadVerified({...item,url:sourceUrl(item.url,source)},path.join(cache,key+'.zip'),ctx)
    fs.mkdirSync(dest,{recursive:true})
    await run('tar.exe',['-xf',zip,'-C',dest,...(strip?['--strip-components','1']:[])])
  }
  if(id==='ffmpeg') {
    await archive(catalog.engines.ffmpeg,'ffmpeg',path.join(folder,'bin'),true)
    // Gyan 压缩包包含 bin 子目录。
    await run(path.join(folder,'bin/bin/ffmpeg.exe'),['-version'])
    await run(path.join(folder,'bin/bin/ffprobe.exe'),['-version'])
    fs.writeFileSync(path.join(folder,marker),JSON.stringify({id,recipe:1,complete:true,source}))
    return folder
  }
  const uv=path.join(tools,'uv.exe')
  if(!fs.existsSync(uv))await archive(catalog.engines.uv,'uv',tools,false)
  const python=id==='voice'?'3.11.14':'3.12.12'
  ctx.log(`安装独立 Python ${python}；不修改系统 Python`)
  await run(uv,['python','install',python])
  const project=path.join(folder,id==='voice'?'runtime/project':'core')
  await archive(catalog.engines[id],id,project)
  if(id==='voice'){
    ctx.log(`按 VoiceStudio 锁文件安装 ${compute==='cuda'?'CUDA':'CPU'} 依赖`)
    await run(uv,['sync','--frozen','--no-dev','--no-default-groups','--group',compute,'--python',python],project)
    await run(path.join(project,'.venv/Scripts/python.exe'),['-c','import uvicorn,fastapi,torch; print(torch.__version__)'],project)
    for(const name of ['data','models','tmp'])fs.mkdirSync(path.join(folder,'runtime',name),{recursive:true})
  }else {
    const venv=path.join(folder,'runtime/current'),py=path.join(venv,'Scripts/python.exe')
    if(!fs.existsSync(py))await run(uv,['venv','--python',python,venv])
    const torchIndex=`https://download.pytorch.org/whl/${compute==='cuda'?'cu130':'cpu'}`
    ctx.log('安装固定版本 PyTorch；显卡版仍使用 PyTorch 官方下载源')
    await run(uv,['pip','install','--python',py,'torch==2.14.1','torchvision==0.29.1','--index-url',torchIndex])
    // 官方示例图片/视频包不参与推理，避免首次后台安装额外下载整套模板媒体。
    const requirementsFile=path.join(folder,'.viasgen-requirements.txt')
    fs.writeFileSync(requirementsFile,fs.readFileSync(path.join(project,'requirements.txt'),'utf8').split(/\r?\n/).filter(line=>!/^comfyui-(workflow-templates|embedded-docs)[=<>]/.test(line)).join('\n'))
    ctx.log('安装推理与网页依赖；官方示例媒体和离线文档可在 ComfyUI 单独补装')
    await run(uv,['pip','install','--python',py,'-r',requirementsFile])
    await archive(catalog.engines.rgthree,'rgthree',path.join(folder,'custom_nodes/rgthree-comfy'))
    const requirements=path.join(folder,'custom_nodes/rgthree-comfy/requirements.txt')
    if(fs.existsSync(requirements))await run(uv,['pip','install','--python',py,'-r',requirements])
    for(const name of ['models','input','output','temp','profiles/h3'])fs.mkdirSync(path.join(folder,name),{recursive:true})
    await run(py,['-c','import torch, aiohttp, safetensors; print(torch.__version__)'])
  }
  fs.writeFileSync(path.join(folder,marker),JSON.stringify({id,recipe:1,complete:true,compute,source,revision:catalog.engines[id].revision}))
  return folder
}
