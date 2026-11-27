import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {startServer} from '../server/app.mjs'
import {audioInfo,audioRange} from '../server/audio-tools.mjs'
import {parseMusicSuggestion} from '../src/music-assistant.mjs'
import {musicDefaults} from '../src/music.mjs'

const hash=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const provider={id:'ace-test',name:'ACE 测试',enabled:true,protocol:'comfyui',models:['ACE'],comfy:{kind:'audio',music:{conditioningNodeId:'94',latentNodeId:'98'},bindings:{prompt:{nodeId:'94',input:'tags'},seed:{nodeId:'3',input:'seed'},images:[]},outputNodes:['106'],workflow:{
 '94':{class_type:'TextEncodeAceStepAudio1.5',inputs:{tags:'piano',lyrics:'',seed:1,duration:30,bpm:120,language:'zh',keyscale:'C major',timesignature:'4',generate_audio_codes:true}},
 '98':{class_type:'EmptyAceStep1.5LatentAudio',inputs:{seconds:30,batch_size:1}},
 '3':{class_type:'KSampler',inputs:{positive:['94',0],latent_image:['98',0],seed:1,denoise:1}},
 '97':{class_type:'VAELoader',inputs:{vae_name:'test'}},
 '18':{class_type:'VAEDecodeAudio',inputs:{samples:['3',0],vae:['97',0]}},
 '106':{class_type:'SaveAudioAdvanced',inputs:{audio:['18',0],format:'flac'}}
}}}
async function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-audio-tools-')),file=path.join(dir,'tone.wav')
 execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=12','-ac','2',file],{windowsHide:true})
 const app=await startServer({port:0,dataDir:dir});t.after(()=>new Promise(r=>app.server.close(r)))
 const request=async(method,route,body)=>{const r=await fetch(app.url+route,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:r.status,data:await r.json()}}
 const projectId=app.store.data.projects[0].id
 const a=await request('POST','/api/assets',{projectId,name:'测试正弦波',mime:'audio/wav',base64:fs.readFileSync(file).toString('base64')});assert.equal(a.status,200)
 const asset=a.data,source=path.join(dir,'assets',asset.filename)
 const wait=async id=>{for(let n=0;n<300;n++){if(!app.jobsRunning.has(id))return app.store.data.jobs.find(j=>j.id===id);await new Promise(r=>setTimeout(r,20))}throw Error('生成超时')}
 return {...app,dir,request,projectId,asset,source,wait}
}
test('真实 FFmpeg 波形、淡入淡出、裁剪及三格式导出，原文件保持不变',async t=>{
 const f=await fixture(t),before=hash(f.source)
 const info=await f.request('GET',`/api/audio/${f.asset.id}/info?projectId=${f.projectId}`)
 assert.equal(info.status,200);assert.equal(info.data.duration,12);assert.equal(info.data.peaks.length,800);assert.ok(info.data.peaks.some(n=>n>0));assert.equal(info.data.ace,false)
 for(const format of ['flac','wav','mp3']){
  const r=await f.request('POST',`/api/audio/${f.asset.id}/edit`,{projectId:f.projectId,start:1.25,end:3.25,fadeIn:.2,fadeOut:.3,gain:-6,format})
  assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.sourceAssetId,f.asset.id)
  const target=path.join(f.dir,'assets',r.data.filename),meta=await audioInfo(target);assert.ok(Math.abs(meta.duration-2)<.06)
  const raw=execFileSync('ffmpeg',['-v','error','-i',target,'-ac','1','-f','f32le','pipe:1'],{windowsHide:true})
  const rms=(lo,hi)=>{let sum=0;for(let i=lo;i<hi;i++)sum+=raw.readFloatLE(i*4)**2;return Math.sqrt(sum/(hi-lo))}
  assert.ok(rms(0,480)<rms(24000,24480)/3,'淡入起始幅度应低于中段')
 }
 assert.equal(hash(f.source),before);assert.equal(f.store.data.assets.length,4)
})
test('编辑拒绝跨项目、非法选区及输出格式，不产生新素材',async t=>{
 const f=await fixture(t),p=await f.request('POST','/api/projects',{name:'其他项目'})
 for(const body of [{start:-1},{start:3,end:2},{end:20},{fadeIn:20},{gain:13},{start:'1'},{format:'exe'},{projectId:p.data.id}]){
  const r=await f.request('POST',`/api/audio/${f.asset.id}/edit`,{projectId:f.projectId,...body});assert.equal(r.status,400,JSON.stringify(body))
 }
 assert.equal(f.store.data.assets.length,1)
 assert.throws(()=>audioRange({start:NaN},12));assert.throws(()=>audioRange({gain:Infinity},12))
})
test('参考改编及局部重做上传音频、生成动态图并回存；同种子变体与血缘有效',async t=>{
 const f=await fixture(t),graphs=[],before=hash(f.source)
 const generated=path.join(f.dir,'generated.flac');execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','sine=frequency=880:sample_rate=44100:duration=10','-ac','2',generated],{windowsHide:true})
 let uploaded=false
 const mock=http.createServer(async(req,res)=>{
  res.setHeader('Content-Type','application/json')
  if(req.url==='/upload/image'){let bytes=0;for await(const b of req)bytes+=b.length;uploaded=bytes>100;return res.end('{"name":"reference.flac"}')}
  if(req.url==='/system_stats')return res.end('{"devices":[]}')
  if(req.url==='/object_info')return res.end(JSON.stringify(Object.fromEntries(Object.values(provider.comfy.workflow).map(n=>[n.class_type,{output_node:n.class_type==='SaveAudioAdvanced'}]))))
  if(req.url==='/prompt'){let body='';for await(const c of req)body+=c;graphs.push(JSON.parse(body).prompt);return res.end('{"prompt_id":"audio-task","node_errors":{}}')}
  if(req.url.startsWith('/history/'))return res.end(JSON.stringify({'audio-task':{status:{completed:true},outputs:{'106':{audio:[{filename:'generated.flac',type:'output'}]}}}}))
  if(req.url.startsWith('/view?')){res.setHeader('Content-Type','audio/flac');return res.end(fs.readFileSync(generated))}
  res.statusCode=404;res.end('{}')
 });await new Promise(r=>mock.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>mock.close(r)))
 const p={...provider,baseUrl:`http://127.0.0.1:${mock.address().port}`}
 assert.equal((await f.request('PUT','/api/settings',{...f.store.data.settings,providers:[p]})).status,200)
 for(const operation of ['region','remix']){
  const r=await f.request('POST',`/api/audio/${f.asset.id}/remix`,{projectId:f.projectId,operation,start:1,end:11,prompt:'piano',strength:.65,music:musicDefaults})
  assert.equal(r.status,200,JSON.stringify(r.data));const job=await f.wait(r.data.id);assert.equal(job.status,'succeeded',job.error);assert.ok(uploaded)
  const graph=graphs.at(-1),ref=Object.values(graph).find(n=>n.class_type==='ReferenceTimbreAudio');assert.ok(ref);assert.equal(graph['3'].inputs.denoise,.65);assert.equal(graph['94'].inputs.generate_audio_codes,false)
  const a=f.store.data.assets.find(a=>a.id===job.outputIds[0]);assert.equal(a.sourceAssetId,f.asset.id)
  const target=path.join(f.dir,'assets',a.filename);assert.ok(Math.abs((await audioInfo(target)).duration-(operation==='region'?12:10))<.01)
  if(operation==='region'){
   const pcm=file=>execFileSync('ffmpeg',['-v','error','-i',file,'-ac','1','-ar','48000','-f','s16le','pipe:1'],{windowsHide:true,maxBuffer:8*1024*1024})
   const original=pcm(f.source),edited=pcm(target);assert.deepEqual(edited.subarray(0,48000*2),original.subarray(0,48000*2));assert.deepEqual(edited.subarray(11*48000*2),original.subarray(11*48000*2))
  }
 }
 assert.equal(hash(f.source),before);assert.equal(f.store.data.settings.providers[0].comfy.workflow['3'].inputs.denoise,1)
 const body={projectId:f.projectId,kind:'audio',providerId:p.id,model:p.models[0],prompt:'piano',music:musicDefaults,ratio:'1:1',count:1,references:[],sourceAssetId:f.asset.id,seed:123456}
 for(let i=0;i<2;i++){const r=await f.request('POST','/api/jobs',body);assert.equal(r.status,200);assert.equal((await f.wait(r.data.id)).status,'succeeded');assert.equal(graphs.at(-1)['3'].inputs.seed,123456);assert.equal(graphs.at(-1)['94'].inputs.seed,123456)}
 assert.equal((await f.request('POST','/api/jobs',{...body,seed:-1})).status,400)
})
test('歌词助手接受结构化中英文结果，拒绝损坏或非文本字段',()=>{
 assert.deepEqual(parseMusicSuggestion('```json\n{"音乐描述":"钢琴","歌词":"[Verse] 夜色"}\n```'),{prompt:'钢琴',lyrics:'[Verse] 夜色'})
 for(const text of ['不完整','{}','{"prompt":{},"lyrics":""}','{"prompt":"piano","lyrics":[]}'])assert.throws(()=>parseMusicSuggestion(text))
})
