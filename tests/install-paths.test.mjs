import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import http from 'node:http'
import net from 'node:net'
import {EventEmitter} from 'node:events'
import {createHash} from 'node:crypto'
import {startServer} from '../server/app.mjs'
import {engineSpec} from '../server/engines.mjs'
import {catalog} from '../server/install-recipes.mjs'
import {localDirectory,modelDirectory} from '../server/install-paths.mjs'
const tmp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'viasgen-paths-'))
test('独立模型路径接入两类启动参数，旧配置继续使用原目录',()=>{
 const root=tmp(),models=path.join(tmp(),'模型 storage')
 assert.equal(modelDirectory('comfy',{root}),path.join(root,'models'));assert.equal(modelDirectory('voice',{root}),path.join(root,'runtime/models'))
 const comfy=engineSpec('comfy',root,false,models);assert.equal(comfy.args[comfy.args.indexOf('--models-directory')+1],models)
 const voice=engineSpec('voice',root,true,models);assert.equal(voice.env.OMNIVOICE_CACHE_DIR,models);assert.ok(voice.env.OMNIVOICE_ENV_FILE.startsWith(root));assert.notEqual(voice.env.OMNIVOICE_ENV_FILE,engineSpec('voice',root,true,models+'2').env.OMNIVOICE_ENV_FILE)
 assert.throws(()=>localDirectory('relative'));assert.throws(()=>localDirectory('\\\\host\\share'));const file=path.join(root,'file');fs.writeFileSync(file,'keep');assert.throws(()=>localDirectory(path.join(file,'child')))
})
test('后台与模型可分别选择目录；实际下载落到选定路径，重启保留，原文件不移动',async t=>{
 let backendOnline=true
 const connect=net.connect;t.mock.method(net,'connect',function(options,...rest){if(![8189,8191,3900].includes(options?.port))return connect.call(this,options,...rest);const socket=new EventEmitter();socket.setTimeout=()=>socket;socket.destroy=()=>{};queueMicrotask(()=>backendOnline?socket.emit('connect'):socket.emit('error',Error('isolated offline backend')));return socket})
 const dataDir=tmp(),volume=process.platform==='win32'&&fs.existsSync('G:/Viasgen-Installer-Verification')?'G:/Viasgen-Installer-Verification':os.tmpdir(),selected=fs.mkdtempSync(path.join(volume,'paths-')),root=path.join(dataDir,'existing'),models=path.join(selected,'模型 library'),voiceModels=path.join(selected,'语音 library'),engineRoot=path.join(selected,'新后台')
 fs.mkdirSync(path.join(root,'core'),{recursive:true});fs.writeFileSync(path.join(root,'core/main.py'),'');fs.mkdirSync(path.join(root,'models'));fs.writeFileSync(path.join(root,'models/keep.txt'),'original')
 fs.writeFileSync(path.join(dataDir,'engines.json'),JSON.stringify({comfy:{root,autoStart:false},voice:{root:path.join(dataDir,'voice'),autoStart:false}}))
 const bytes=Buffer.from('local path download fixture'),download=http.createServer((req,res)=>res.end(bytes));await new Promise(r=>download.listen(0,'127.0.0.1',r))
 const model={id:'path-fixture',files:[{path:'diffusion_models/path-test.bin',url:`http://127.0.0.1:${download.address().port}`,sha256:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length}]};catalog.models.push(model)
 let app=await startServer({port:0,dataDir});const call=async(route,body)=>{const r=await fetch(app.url+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:r.status,body:await r.json()}}
 const options={root:engineRoot,source:'official',compute:'cpu',modelRoot:models,voiceModelRoot:voiceModels}
 try{
  const blocked=await call('/api/install/preferences',options);assert.notEqual(blocked.status,200);assert.match(blocked.body.error,/关闭对应后台/);assert.equal(JSON.parse(fs.readFileSync(path.join(dataDir,'engines.json'))).comfy.modelRoot,undefined);backendOnline=false
  const saved=await call('/api/install/preferences',options);assert.equal(saved.status,200,JSON.stringify(saved.body));assert.equal(fs.existsSync(models),false)
  for(const item of ['comfy','voice']){const plan=await call('/api/install/plan',{...options,kind:'engine',item});assert.equal(plan.status,200);assert.equal(plan.body.target,path.join(engineRoot,item))}
  const plan=await call('/api/install/plan',{...options,kind:'model',item:model.id});assert.equal(plan.body.target,models)
  assert.equal((await call('/api/install/start',{...options,kind:'model',item:model.id,target:path.join(dataDir,'wrong')})).status,400)
  const started=await call('/api/install/start',{...options,kind:'model',item:model.id,target:models});assert.equal(started.status,200)
  let job;for(let i=0;i<100;i++){job=(await(await fetch(app.url+'/api/install')).json()).jobs[0];if(job.state!=='running')break;await new Promise(r=>setTimeout(r,20))}
  assert.equal(job.state,'succeeded',job.error);assert.equal(job.modelRoot,models);assert.deepEqual(fs.readFileSync(path.join(models,model.files[0].path)),bytes)
  assert.equal(fs.readFileSync(path.join(root,'models/keep.txt'),'utf8'),'original');assert.equal(fs.existsSync(path.join(root,'models',model.files[0].path)),false)
  assert.equal((await(await fetch(app.url+'/api/install')).json()).firstRun,true);await call('/api/install/onboarding',{})
  await new Promise(r=>app.server.close(r));app=await startServer({port:0,dataDir})
  const state=await(await fetch(app.url+'/api/install')).json();assert.equal(state.modelRoot,models);assert.equal(state.voiceModelRoot,voiceModels);assert.equal(state.root,engineRoot);assert.equal(state.firstRun,false)
  const engines=JSON.parse(fs.readFileSync(path.join(dataDir,'engines.json')));assert.equal(engines.comfy.root,root);assert.equal(engines.comfy.modelRoot,models)
 }finally{catalog.models.splice(catalog.models.indexOf(model),1);await new Promise(r=>app.server.close(r));await new Promise(r=>download.close(r))}
})
