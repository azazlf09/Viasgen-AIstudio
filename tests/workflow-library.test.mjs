import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import express from 'express'
import {registerInstaller} from '../server/installer.mjs'
import {startServer} from '../server/app.mjs'
import {workflowLibrary} from '../server/workflow-library.mjs'
import {builtinWorkflows} from '../src/builtin-workflows.mjs'
import {normalizeComfy} from '../server/comfy.mjs'
import {catalog} from '../server/install-recipes.mjs'
import {plugins,pluginState,pluginTarget,installPlugin} from '../server/install-plugins.mjs'
import {pluginInstallBusy,lockPluginInstall} from '../server/plugin-lock.mjs'
const tmp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'viasgen-library-'))
test('十套内置工作流映射有效、默认提示词为空；正式模板依赖均在安装清单',()=>{
 const items=builtinWorkflows();assert.equal(items.length,10)
 const files=catalog.models.flatMap(m=>m.files.map(f=>path.basename(f.path)))
 for(const item of items){
  const config=normalizeComfy(item.provider.comfy),prompt=config.bindings.prompt
  assert.equal(config.workflow[prompt.nodeId].inputs[prompt.input],'')
  assert.equal(item.provider.enabled,true)
  for(const id of item.models)assert.ok(catalog.models.some(m=>m.id===id))
  for(const id of item.plugins)assert.ok(plugins.some(p=>p.id===id))
  for(const node of Object.values(config.workflow))for(const [key,value] of Object.entries(node.inputs))if(['ckpt_name','unet_name','clip_name','vae_name','lora_name','adapter_name'].includes(key))assert.ok(files.includes(value),value)
 }
 const exp=items.find(i=>i.id==='comfy-h3-expansion').provider.comfy
 assert.equal(exp.workflow['21'].inputs.key,'expanded_caption');assert.deepEqual(exp.workflow['5'].inputs.prompt,['21',0])
 const experiments=workflowLibrary().filter(i=>i.exportOnly);assert.equal(experiments.length,6);assert.ok(experiments.every(i=>!i.provider))
})
test('插件检测保留现有 profile，锁定版本，不覆盖已有目录',async()=>{
 const root=tmp(),plugin=plugins.find(p=>p.id==='kj'),existing=path.join(root,'profiles/video/custom_nodes',plugin.directory)
 fs.mkdirSync(existing,{recursive:true});fs.writeFileSync(path.join(existing,'user.txt'),'keep')
 assert.equal(pluginState(plugin,root).target,existing);assert.equal(pluginState(plugin,root).managed,false)
 fs.mkdirSync(path.join(root,'core'));fs.writeFileSync(path.join(root,'core/main.py'),'')
 fs.mkdirSync(path.join(root,'runtime/current/Scripts'),{recursive:true});fs.writeFileSync(path.join(root,'runtime/current/Scripts/python.exe'),'')
 assert.throws(()=>pluginTarget('kj',root),/不会覆盖/)
 if(process.platform==='win32')await assert.rejects(installPlugin('kj',{root,source:'official'},{}),/不会覆盖/)
 assert.equal(fs.readFileSync(path.join(existing,'user.txt'),'utf8'),'keep')
 for(const p of plugins){assert.match(p.revision,/^[a-f0-9]{40}$/);assert.match(p.sha256,/^[a-f0-9]{64}$/);assert.ok(p.url.includes(p.revision))}
 const unlock=lockPluginInstall(root);assert.equal(pluginInstallBusy(root),true);assert.throws(()=>lockPluginInstall(root),/已有插件安装/);unlock();assert.equal(pluginInstallBusy(root),false)
})
test('工作流库只返回检测通过的配置；导出和检测不改项目、不提交生成',async()=>{
 const app=await startServer({port:0,dataDir:tmp()}),template=builtinWorkflows().find(i=>i.id==='comfy-h3-raw'),schema={}
 for(const n of Object.values(template.provider.comfy.workflow)){schema[n.class_type]={input:{required:{}},output_node:n.class_type==='SaveImage'};for(const [key,value] of Object.entries(n.inputs))if(/_name$/.test(key))schema[n.class_type].input.required[key]=[[value]]}
 let missing=false,submitted=0
 const comfy=http.createServer((req,res)=>{res.setHeader('Content-Type','application/json');if(req.url==='/prompt')submitted++;res.end(JSON.stringify(req.url==='/system_stats'?{system:{},devices:[{name:'fixture'}]}:missing?{}:schema))})
 await new Promise(r=>comfy.listen(0,'127.0.0.1',r));const baseUrl=`http://127.0.0.1:${comfy.address().port}`
 const check=async id=>{const r=await fetch(app.url+`/api/workflow-library/${id}/check`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({baseUrl})});return r.json()}
 try{
  const list=await(await fetch(app.url+'/api/workflow-library')).json();assert.equal(list.length,16);assert.ok(list.every(i=>!i.provider&&!i.workflow))
  const ready=await check(template.id);assert.ok(ready.ok);assert.equal(ready.provider.baseUrl,baseUrl)
  missing=true;const blocked=await check(template.id);assert.equal(blocked.ok,false);assert.equal(blocked.provider,undefined)
  const exported=await(await fetch(app.url+`/api/workflow-library/${template.id}/export`)).json();assert.deepEqual(exported,template.provider.comfy.workflow)
  assert.equal((await fetch(app.url+'/api/workflow-library/unknown/export')).status,404)
  assert.equal(app.store.data.settings.providers.length,0);assert.equal(app.store.data.jobs.length,0);assert.equal(submitted,0)
 }finally{await new Promise(r=>comfy.close(r));await new Promise(r=>app.server.close(r))}
})
test('插件安装计划不落盘；运行中的后台阻止安装，任务保存目标快照',async()=>{
 const root=tmp(),dataDir=tmp();fs.mkdirSync(path.join(root,'core'));fs.writeFileSync(path.join(root,'core/main.py'),'')
 fs.mkdirSync(path.join(root,'runtime/current/Scripts'),{recursive:true});fs.writeFileSync(path.join(root,'runtime/current/Scripts/python.exe'),'')
 const app=express();app.use(express.json());registerInstaller({app,dataDir,engines:{getConfig:()=>({comfy:{root}}),status:async()=>({online:true,owned:false})}})
 app.use((e,req,res,next)=>res.status(e.status||500).json({error:e.message}))
 const server=await new Promise(resolve=>{const server=app.listen(0,'127.0.0.1',()=>resolve(server))}),base=`http://127.0.0.1:${server.address().port}`
 const post=(route,body)=>fetch(base+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
 const options={kind:'plugin',item:'kj',root:path.join(dataDir,'unused'),source:'official',compute:'cpu'}
 try{
  const plan=await(await post('/api/install/plan',options)).json();assert.equal(plan.target,path.join(root,'custom_nodes/ComfyUI-KJNodes'));assert.equal(fs.existsSync(plan.target),false)
  const job=await(await post('/api/install/start',options)).json();assert.equal(job.engineRoot,root)
  let jobs=[];for(let i=0;i<20;i++){jobs=(await(await fetch(base+'/api/install')).json()).jobs;if(jobs[0].state==='failed')break;await new Promise(r=>setTimeout(r,10))}
  assert.equal(jobs[0].state,'failed');assert.match(jobs[0].error,/关闭 ComfyUI/);assert.equal(fs.existsSync(path.join(root,'.viasgen-plugins')),false);assert.equal(pluginInstallBusy(root),false)
  assert.equal((await post('/api/install/plan',{...options,item:'unknown'})).status,400)
 }finally{await new Promise(r=>server.close(r))}
})
