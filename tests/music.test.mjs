import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import {startServer} from '../server/app.mjs'
import {normalizeComfy} from '../server/comfy.mjs'
import {musicDefaults} from '../src/music.mjs'
import {modelChoices,selectModel,switchKind} from '../src/feed-options.ts'
import {availableModels,invokeCanvasTool} from '../server/agent-tools.mjs'

const config={kind:'audio',music:{conditioningNodeId:'1',latentNodeId:'2'},workflow:{
 '1':{class_type:'TextEncodeAceStepAudio1.5',inputs:{tags:'original',lyrics:'[Instrumental]',seed:31,duration:30,bpm:120,language:'unknown',keyscale:'C major',timesignature:'4',generate_audio_codes:true}},
 '2':{class_type:'EmptyAceStep1.5LatentAudio',inputs:{seconds:30,batch_size:1}},
 '3':{class_type:'KSampler',inputs:{positive:['1',0],latent_image:['2',0],seed:31,steps:8,cfg:1}},
 '4':{class_type:'SaveAudioAdvanced',inputs:{audio:['3',0],filename_prefix:'audio/test',format:'flac'}}
},bindings:{prompt:{nodeId:'1',input:'tags'},seed:{nodeId:'3',input:'seed'},images:[]},outputNodes:['4'],pixels:1048576}
const provider={id:'music',name:'本地音乐',protocol:'comfyui',enabled:true,models:['ACE'],baseUrl:'http://127.0.0.1:8189',comfy:config}
async function fixture(t){
 const graphs=[]
 const mock=http.createServer(async(req,res)=>{
  res.setHeader('Content-Type','application/json')
  if(req.url==='/system_stats')return res.end('{"devices":[]}')
  if(req.url==='/object_info')return res.end(JSON.stringify(Object.fromEntries(Object.values(config.workflow).map(n=>[n.class_type,{output_node:n.class_type==='SaveAudioAdvanced'}]))))
  if(req.url==='/prompt'){let body='';for await(const chunk of req)body+=chunk;graphs.push(JSON.parse(body).prompt);return res.end('{"prompt_id":"music-task","node_errors":{}}')}
  if(req.url.startsWith('/history/'))return res.end(JSON.stringify({'music-task':{status:{completed:true},outputs:{'4':{audio:[{filename:'music.flac',type:'output'}]},'9':{images:[{filename:'ignore.png'}]}}}}))
  if(req.url.startsWith('/view?')){res.setHeader('Content-Type','audio/x-flac');return res.end(Buffer.from('fLaCfixture'))}
  res.statusCode=404;res.end('{}')
 })
 await new Promise(r=>mock.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>mock.close(r)))
 const f=await startServer({port:0,dataDir:fs.mkdtempSync(path.join(os.tmpdir(),'studio-music-'))})
 t.after(()=>new Promise(r=>f.server.close(r)))
 const request=async(method,route,body)=>{const r=await fetch(f.url+route,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:r.status,data:await r.json()}}
 const p={...provider,baseUrl:`http://127.0.0.1:${mock.address().port}`}
 assert.equal((await request('PUT','/api/settings',{...f.store.data.settings,providers:[p]})).status,200)
 const draft={projectId:f.store.data.projects[0].id,prompt:'piano',kind:'audio',providerId:'music',model:'ACE',ratio:'16:9',count:1,references:[]}
 const wait=async(id)=>{for(let i=0;i<200;i++){if(!f.jobsRunning.has(id))return f.store.data.jobs.find(j=>j.id===id);await new Promise(r=>setTimeout(r,10))}throw Error('timeout')}
 return {...f,request,graphs,draft,wait}
}
test('音乐任务同时更新两处时长和种子，音频回流并持久化；模板保持不变',async t=>{
 const f=await fixture(t),music={...musicDefaults,instrumental:false,lyrics:'[Verse]\n灯火沿河流向远方',duration:25.5,bpm:88,language:'zh',keyscale:'D minor'}
 const r=await f.request('POST','/api/jobs',{...f.draft,music});assert.equal(r.status,200)
 const job=await f.wait(r.data.id);assert.equal(job.status,'succeeded',job.error)
 const graph=f.graphs[0];assert.equal(graph['1'].inputs.duration,25.5);assert.equal(graph['2'].inputs.seconds,25.5)
 assert.equal(graph['1'].inputs.seed,graph['3'].inputs.seed);assert.equal(graph['1'].inputs.lyrics,music.lyrics);assert.equal(graph['1'].inputs.bpm,88)
 assert.deepEqual(job.music,music);assert.equal(job.outputIds.length,1);assert.equal(f.store.data.assets[0].mime,'audio/flac')
 assert.deepEqual(JSON.parse(fs.readFileSync(f.store.file)).jobs[0].music,music)
 assert.equal(f.store.data.settings.providers[0].comfy.workflow['1'].inputs.tags,'original')
 const pure=await f.request('POST','/api/jobs',{...f.draft,music:{...music, instrumental:true}});await f.wait(pure.data.id)
 assert.equal(f.graphs[1]['1'].inputs.lyrics,'[Instrumental]');assert.equal(f.graphs[1]['1'].inputs.language,'unknown');assert.match(f.graphs[1]['1'].inputs.tags,/no vocals/)
})
test('音乐非法参数及图片任务在排队前拒绝，默认音乐参数保存到草稿',async t=>{
 const f=await fixture(t)
 for(const music of [null,[],{duration:0},{duration:181},{duration:'30'},{bpm:120.2},{lyrics:3},{instrumental:false,lyrics:''},{language:'bad'},{keyscale:'wrong'},{generateAudioCodes:'true'}])assert.equal((await f.request('POST','/api/jobs',{...f.draft,music})).status,400)
 assert.equal((await f.request('POST','/api/jobs',{...f.draft,kind:'image'})).status,400)
 assert.equal((await f.request('POST','/api/jobs',{...f.draft,speechDuration:30})).status,400)
 assert.equal(f.graphs.length,0)
 const draft=await f.request('POST','/api/jobs',{...f.draft,draft:true});assert.deepEqual(draft.data.music,musicDefaults)
})
test('音乐映射拒绝孤立时长节点、连线参数、图片映射和错误输出',()=>{
 assert.equal(normalizeComfy(config).kind,'audio')
 for(const modify of [c=>{delete c.workflow['3'].inputs.latent_image},c=>{c.workflow['1'].inputs.duration=['2',0]},c=>{c.music.latentNodeId='1'},c=>{c.workflow['4'].class_type='SaveImage'},c=>{c.bindings.seed={nodeId:'1',input:'duration'}}]){const c=structuredClone(config);modify(c);assert.throws(()=>normalizeComfy(c))}
})
test('音乐模型只出现在声音模式，语音切换清理参数，历史模式能恢复，Agent 可提案',()=>{
 const voice={id:'voice',name:'voice',protocol:'voicestudio',enabled:true,models:['omnivoice']},settings={providers:[provider,voice],tools:[]}
 assert.equal(modelChoices(settings,'image').length,0);assert.equal(modelChoices(settings,'audio').length,2)
 const draft={kind:'audio',providerId:'music',model:'ACE',prompt:'piano',ratio:'1:1',references:[],count:1,music:{...musicDefaults,duration:42}}
 assert.equal(selectModel(draft,'voice','omnivoice',settings).music,undefined)
 assert.equal(selectModel({...draft,speechDuration:10},'music','ACE',settings).speechDuration,undefined)
 assert.equal(switchKind(draft,'audio',settings,draft).music.duration,42)
 assert.equal(availableModels(settings)[0].kind,'audio')
 const job={projectId:'p'},store={data:{settings,assets:[]},save(){}}
 invokeCanvasTool({store,job,name:'propose_generation',args:{title:'配乐',kind:'audio',providerId:'music',model:'ACE',prompt:'piano',music:{duration:42}}})
 assert.equal(job.agentProposals[0].draft.music.duration,42)
})
