import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {startServer} from '../server/app.mjs'
import {engineSpec,prepareUnified} from '../server/engines.mjs'
test('统一后台只引用指定插件版本，保留原节点与用户工作流目录',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'studio-unified-'))
 for(const dir of ['profiles/h3/custom_nodes/rgthree-comfy','profiles/h3/custom_nodes/ComfyUI-KJNodes','profiles/video/custom_nodes/ComfyUI-KJNodes','profiles/video/custom_nodes/ComfyUI-piFlow'])fs.mkdirSync(path.join(root,dir),{recursive:true})
 prepareUnified(root);prepareUnified(root)
 assert.equal(fs.realpathSync(path.join(root,'profiles/studio/custom_nodes/ComfyUI-KJNodes')),fs.realpathSync(path.join(root,'profiles/video/custom_nodes/ComfyUI-KJNodes')))
 assert.ok(fs.existsSync(path.join(root,'profiles/h3/custom_nodes/ComfyUI-KJNodes')))
 const spec=engineSpec('comfy',root)
 assert.equal(spec.port,8189);assert.ok(spec.args.includes(path.join(root,'profiles/studio')));assert.ok(spec.args.includes(path.join(root,'profiles/h3/user')))
 assert.ok(spec.args.includes(path.join(root,'models')))
 assert.ok(spec.args.includes('rgthree-comfy')&&spec.args.includes('ComfyUI-piFlow'))
})
test('引擎配置独立保存，未知引擎、相对路径及停止外部进程被拒绝',async()=>{
 const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-engine-')),r=await startServer({port:0,dataDir})
 const call=(route,body,method='POST')=>fetch(r.url+route,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
 try{
  const list=await(await fetch(r.url+'/api/engines')).json();assert.equal(list.length,3);assert.equal(list.find(e=>e.id==='video').port,8191);assert.ok(list.every(e=>!e.autoStart))
  assert.equal((await call('/api/engines/no/start',{})).status,500)
  assert.equal((await call('/api/engines/voice',{root:'relative'},'PUT')).status,500)
  assert.equal((await call('/api/engines/voice/stop',{})).status,500)
  const root=path.join(dataDir,'not-installed');assert.equal((await call('/api/engines/voice',{root,autoStart:false},'PUT')).status,200)
  const start=await call('/api/engines/voice/start',{})
  // 用户可能已经启动语音服务；此时只复用外部实例，不能取得关闭权。
  assert.ok([200,500].includes(start.status))
  if(start.status===200){const state=await start.json();assert.equal(state.owned,false);assert.equal(state.installed,false)}
  else assert.match((await start.json()).error,/未找到 Python/)
  assert.equal(JSON.parse(fs.readFileSync(path.join(dataDir,'engines.json'))).voice.root,root)
  assert.equal(JSON.parse(fs.readFileSync(path.join(dataDir,'studio.json'))).settings.providers.some(p=>p.root===root),false)
 }finally{await new Promise(resolve=>r.server.close(resolve))}
})
