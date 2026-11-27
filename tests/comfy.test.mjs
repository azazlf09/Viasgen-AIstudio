import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {startServer} from '../server/app.mjs'
import {apiGraph, normalizeComfy, comfyUrl, generateComfy} from '../server/comfy.mjs'

const config={workflow:{'1':{class_type:'Text',inputs:{value:'原提示词',system:'保留扩写'}},'2':{class_type:'Sampler',inputs:{text:['1',0],width:4736,height:3552,seed:42,steps:6}},'3':{class_type:'SaveImage',inputs:{images:['2',0]}}},bindings:{prompt:{nodeId:'1',input:'value'},width:{nodeId:'2',input:'width'},height:{nodeId:'2',input:'height'},seed:{nodeId:'2',input:'seed'},images:[]},outputNodes:['3'],pixels:1048576}
async function fixture(t) {
  const calls=[],graphs=[];let mode='ok'
  const image=fs.readFileSync(new URL('./fixtures/local-study.png',import.meta.url))
  const mock=http.createServer(async(req,res)=>{
    const chunks=[];for await(const c of req)chunks.push(c)
    const raw=Buffer.concat(chunks);calls.push(req.url)
    res.setHeader('Content-Type','application/json')
    if(req.url==='/system_stats')return res.end(JSON.stringify({devices:[{name:'test GPU'}]}))
    if(req.url==='/object_info'||req.url==='/object_info/LoraLoader')return res.end(JSON.stringify({Text:{},Sampler:{},SaveImage:{output_node:true},LoadImage:{},'Power Lora Loader (rgthree)':{},LoraLoader:{input:{required:{lora_name:[['H3/a.safetensors','H3/b.safetensors']]}}}}))
    if(req.url==='/upload/image'){assert.match(raw.toString(),/canvas-/);return res.end(JSON.stringify({name:'unique.png',subfolder:'studio'}))}
    if(req.url==='/prompt'){graphs.push(JSON.parse(raw).prompt);return res.end(JSON.stringify(mode==='reject'?{node_errors:{'2':{errors:['bad input']}}}:{prompt_id:'p'+graphs.length,node_errors:{}}))}
    if(req.url.startsWith('/history/')){const id=req.url.split('/').at(-1);return res.end(JSON.stringify(mode==='waiting'?{}:{[id]:{status:{completed:true,status_str:mode==='error'?'error':'success',messages:mode==='error'?[['execution_error',{exception_message:'GPU error'}]]:[]},outputs:{'3':{images:[{filename:'output.png',type:'output'}]},'99':{images:[{filename:'not-selected.png'}]}}}}))}
    if(req.url.startsWith('/view?')){res.setHeader('Content-Type','image/png');return res.end(image)}
    res.statusCode=404;res.end('{}')
  })
  await new Promise(r=>mock.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>mock.close(r)))
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'canvas-comfy-'))
  const f=await startServer({port:0,dataDir:dir});t.after(()=>new Promise(r=>f.server.close(r)))
  const request=async(method,route,body)=>{const r=await fetch(f.url+route,{method,headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json()}}
  const provider={id:'comfy',name:'H3 fixture',protocol:'comfyui',baseUrl:`http://127.0.0.1:${mock.address().port}`,models:['H3'],enabled:true,comfy:structuredClone(config)}
  const settings={...f.store.data.settings,providers:[provider]}
  assert.equal((await request('PUT','/api/settings',settings)).status,200)
  const draft={projectId:f.store.data.projects[0].id,prompt:'新提示词',kind:'image',providerId:'comfy',model:'H3',ratio:'16:9',count:1,references:[]}
  const wait=async id=>{for(let n=0;n<200;n++){const j=f.store.data.jobs.find(j=>j.id===id);if(!f.jobsRunning.has(id))return j;await new Promise(r=>setTimeout(r,10))}throw Error('timeout')}
  return {...f,request,provider,settings,draft,calls,graphs,wait,mode:value=>{mode=value}}
}
test('ComfyUI 配置拒绝普通画布、失效映射、循环与外部地址',()=>{
  assert.throws(()=>apiGraph({nodes:[]}),/API 格式/)
  assert.throws(()=>comfyUrl('https://example.com'),/本机/)
  assert.throws(()=>normalizeComfy({...config,bindings:{...config.bindings,prompt:{nodeId:'2',input:'text'}}}),/未连线/)
  const orphan=structuredClone(config);orphan.workflow['4']={class_type:'Text',inputs:{value:'orphan'}};orphan.bindings.prompt.nodeId='4'
  assert.throws(()=>normalizeComfy(orphan),/孤立/)
  const cycle=structuredClone(config);cycle.workflow['1'].inputs.cycle=['3',0]
  assert.throws(()=>normalizeComfy(cycle),/循环/)
})
test('ComfyUI 检测不提交任务；完整生成回流并保留扩写、种子和模板',async t=>{
  const f=await fixture(t)
  const check=await f.request('POST','/api/comfy/inspect',{baseUrl:f.provider.baseUrl,workflow:config.workflow})
  assert.equal(check.data.ok,true);assert.equal(f.graphs.length,0)
  const r=await f.request('POST','/api/jobs',f.draft),job=await f.wait(r.data.id)
  assert.equal(job.status,'succeeded',job.error);assert.equal(job.outputIds.length,1)
  assert.equal(f.graphs[0]['1'].inputs.value,'新提示词');assert.equal(f.graphs[0]['1'].inputs.system,'保留扩写')
  assert.equal(f.graphs[0]['2'].inputs.steps,6);assert.equal(f.graphs[0]['2'].inputs.width%64,0)
  assert.equal(job.comfyRuns[0].seed,f.graphs[0]['2'].inputs.seed)
  assert.equal(f.store.data.settings.providers[0].comfy.workflow['1'].inputs.value,'原提示词')
  assert.equal(f.store.data.assets[0].mime,'image/png')
  const saved=await fetch(f.url+f.store.data.assets[0].url);assert.ok((await saved.arrayBuffer()).byteLength>100)
})
test('ComfyUI 串行多图、参考上传、缺少参考拒绝和错误反馈',async t=>{
  const f=await fixture(t)
  f.provider.comfy.workflow['4']={class_type:'LoadImage',inputs:{image:'private-old.png'}}
  f.provider.comfy.workflow['2'].inputs.image=['4',0];f.provider.comfy.bindings.images=[{nodeId:'4',input:'image'}]
  await f.request('PUT','/api/settings',f.settings)
  assert.equal((await f.request('POST','/api/jobs',f.draft)).status,400)
  const asset=await f.request('POST','/api/assets',{projectId:f.draft.projectId,mime:'image/png',name:'参考图',base64:fs.readFileSync(new URL('./fixtures/local-study.png',import.meta.url)).toString('base64')})
  const r=await f.request('POST','/api/jobs',{...f.draft,count:2,references:[asset.data.id]})
  assert.equal((await f.wait(r.data.id)).outputIds.length,2)
  assert.equal(f.graphs[0]['4'].inputs.image,'studio/unique.png');assert.equal(f.calls.filter(c=>c==='/upload/image').length,1)
  assert.notEqual(f.graphs[0]['2'].inputs.seed,f.graphs[1]['2'].inputs.seed)
  f.mode('error');const err=await f.request('POST','/api/jobs',{...f.draft,references:[asset.data.id]});assert.match((await f.wait(err.data.id)).error,/GPU error/)
})
test('ComfyUI 停止接收不调用全局中断，验证错误不重复提交',async t=>{
  const f=await fixture(t);f.mode('waiting')
  const r=await f.request('POST','/api/jobs',f.draft)
  while(!f.graphs.length)await new Promise(r=>setTimeout(r,10))
  await f.request('POST',`/api/jobs/${r.data.id}/cancel`,{})
  assert.equal((await f.wait(r.data.id)).status,'cancelled');assert.equal(f.calls.some(c=>c==='/interrupt'),false)
  f.mode('reject')
  await assert.rejects(()=>generateComfy({job:{...f.draft},provider:f.provider,inputs:[],signal:AbortSignal.timeout(5000),save(){},pollMs:1}),/验证失败/)
})
test('自定义尺寸精确传入工作流、持久化到任务，预设模式保持原行为',async t=>{
  const f=await fixture(t)
  const r=await f.request('POST','/api/jobs',{...f.draft,sizeMode:'custom',width:1000,height:777})
  assert.equal(r.status,200)
  const job=await f.wait(r.data.id)
  assert.equal(job.status,'succeeded',job.error)
  assert.equal(f.graphs[0]['2'].inputs.width,1000);assert.equal(f.graphs[0]['2'].inputs.height,777)
  assert.equal(job.width,1000);assert.equal(job.height,777);assert.equal(job.comfyRuns[0].height,777)
  const disk=JSON.parse(fs.readFileSync(path.join(f.store.directory,'studio.json'),'utf8'))
  assert.equal(disk.jobs[0].sizeMode,'custom');assert.equal(disk.jobs[0].width,1000)
  assert.equal(f.store.data.settings.providers[0].comfy.workflow['2'].inputs.width,4736)
  const preset=await f.request('POST','/api/jobs',{...f.draft,sizeMode:'preset',width:1000,height:777})
  await f.wait(preset.data.id);assert.equal(f.graphs[1]['2'].inputs.width%64,0)
})
test('无效自定义尺寸、缺少宽高映射和不支持的服务在提交前拒绝',async t=>{
  const f=await fixture(t)
  for(const size of [{width:0,height:1024},{width:1024},{width:100.5,height:100},{width:20000,height:100},{width:8192,height:8192},{width:'512',height:512}]) {
    const r=await f.request('POST','/api/jobs',{...f.draft,sizeMode:'custom',...size});assert.equal(r.status,400)
  }
  delete f.provider.comfy.bindings.width;delete f.provider.comfy.bindings.height
  await f.request('PUT','/api/settings',f.settings)
  assert.equal((await f.request('POST','/api/jobs',{...f.draft,sizeMode:'custom',width:512,height:512})).status,400)
  assert.equal(f.graphs.length,0)
  f.provider.protocol='openai-image';await f.request('PUT','/api/settings',f.settings)
  const unsupported=await f.request('POST','/api/jobs',{...f.draft,ratio:'1:1',sizeMode:'custom',width:512,height:512})
  assert.equal(unsupported.status,400);assert.match(unsupported.data.error,/不支持自定义/)
})

function withLoras(provider) {
  provider.comfy.workflow['4']={class_type:'Power Lora Loader (rgthree)',inputs:{model:['1',0],lora_1:{on:true,lora:'H3/a.safetensors',strength:1,strengthTwo:null}}}
  provider.comfy.workflow['2'].inputs.model=['4',0]
  provider.comfy.loraNodeId='4'
}
test('本地 LoRA 文件只读检测；多 LoRA 的开关和强度精确提交、持久化且不污染模板',async t=>{
  const f=await fixture(t);withLoras(f.provider)
  assert.equal((await f.request('PUT','/api/settings',f.settings)).status,200)
  const list=await f.request('POST','/api/comfy/loras',{providerId:'comfy'})
  assert.deepEqual(list.data.files,['H3/a.safetensors','H3/b.safetensors']);assert.equal(f.graphs.length,0)
  const loras=[{name:'H3/a.safetensors',enabled:true,strength:.65},{name:'H3/b.safetensors',enabled:false,strength:-.2}]
  const r=await f.request('POST','/api/jobs',{...f.draft,comfyLoras:loras}),job=await f.wait(r.data.id)
  assert.equal(job.status,'succeeded',job.error);assert.deepEqual(job.comfyLoras,loras)
  assert.deepEqual(f.graphs[0]['4'].inputs.lora_1,{on:true,lora:'H3/a.safetensors',strength:.65,strengthTwo:null})
  assert.equal(f.graphs[0]['4'].inputs.lora_2.on,false)
  assert.equal(f.store.data.settings.providers[0].comfy.workflow['4'].inputs.lora_1.strength,1)
  assert.deepEqual(JSON.parse(fs.readFileSync(f.store.file,'utf8')).jobs[0].comfyLoras,loras)
  const defaults=await f.request('POST','/api/jobs',{...f.draft,draft:true})
  assert.equal(defaults.data.comfyLoras[0].strength,1)
  const disabled=await f.request('POST','/api/jobs',{...f.draft,comfyLoras:[]});await f.wait(disabled.data.id)
  assert.deepEqual(Object.keys(f.graphs[1]['4'].inputs),['model'])
})
test('LoRA 参数拒绝非法权重、重复文件和孤立映射；缺失文件不静默生成',async t=>{
  const f=await fixture(t);withLoras(f.provider)
  await f.request('PUT','/api/settings',f.settings)
  const valid={name:'H3/a.safetensors',enabled:true,strength:1}
  for(const values of [null,{},[valid,valid],[{...valid,strength:11}],[{...valid,strength:'0.6'}],[{...valid,clipStrength:1}],[{...valid,name:'../secret'}]]) {
    assert.equal((await f.request('POST','/api/jobs',{...f.draft,comfyLoras:values})).status,400)
  }
  const missing=await f.request('POST','/api/jobs',{...f.draft,comfyLoras:[{...valid,name:'missing.safetensors'}]})
  assert.match((await f.wait(missing.data.id)).error,/缺少 LoRA/);assert.equal(f.graphs.length,0)
  const c=structuredClone(f.provider.comfy);delete c.workflow['2'].inputs.model
  assert.throws(()=>normalizeComfy(c),/LoRA 入口/)
  f.provider.protocol='openai-image';await f.request('PUT','/api/settings',f.settings)
  const api=await f.request('POST','/api/jobs',{...f.draft,ratio:'1:1',comfyLoras:[valid]})
  assert.equal(api.status,400);assert.match(api.data.error,/本地 LoRA/)
})
