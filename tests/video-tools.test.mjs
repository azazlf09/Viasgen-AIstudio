import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {startServer} from '../server/app.mjs'
import {relayWorkflow} from '../server/video-tools.mjs'
import {piVideoWorkflow,pikaVideoWorkflow,detectVideoWorkflow} from '../src/video-workflow.mjs'
import {normalizeComfy} from '../server/comfy.mjs'

test('pi-H3 两步四步使用对应适配器、DWD 与独立调度',()=>{
 for(const steps of [2,4]){
  const c=normalizeComfy(piVideoWorkflow(steps))
  assert.equal(c.video.steps,steps);assert.match(c.workflow['6'].inputs.adapter_name,new RegExp(`${steps}step_dwd`))
  assert.equal(c.workflow['10'].inputs.steps,steps);assert.equal(c.workflow['12'].class_type,'DWD Decode')
  assert.ok(!Object.values(c.workflow).some(n=>n.class_type==='LoraLoaderModelOnly'))
 }
 for(const original of [pikaVideoWorkflow(),pikaVideoWorkflow(true),piVideoWorkflow(2),piVideoWorkflow(4)]){const detected=detectVideoWorkflow(original.workflow);assert.deepEqual(normalizeComfy({...original,...detected}).video,original.video)}
 assert.throws(()=>piVideoWorkflow(6))
})

test('高清处理确认、音轨帧率连线、回存、失败与取消均保留原视频',async t=>{
 let mode='ok',submitted,submits=0
 const mock=http.createServer(async(req,res)=>{
  const chunks=[];for await(const b of req)chunks.push(b)
  res.setHeader('Content-Type','application/json')
  if(req.url==='/system_stats')return res.end('{}')
  if(req.url==='/object_info')return res.end(JSON.stringify(Object.fromEntries(Object.values(relayWorkflow('x')).map(n=>[n.class_type,{output_node:n.class_type==='SaveVideo'}]))))
  if(req.url==='/upload/image')return res.end(JSON.stringify({name:'clip.mp4',subfolder:'refs'}))
  if(req.url==='/prompt'){submitted=JSON.parse(Buffer.concat(chunks)).prompt;submits++;return res.end(JSON.stringify({prompt_id:'test',node_errors:{}}))}
  if(req.url.startsWith('/history/'))return res.end(JSON.stringify(mode==='waiting'?{}:{test:{status:{completed:true,status_str:mode==='error'?'error':'success',messages:[]},outputs:{'9':{images:[{filename:'new.mp4'}]}}}}))
  if(req.url.startsWith('/view?')){res.setHeader('Content-Type','video/mp4');return res.end('mock video bytes')}
  res.statusCode=404;res.end('{}')
 })
 await new Promise(resolve=>mock.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>mock.close(resolve)))
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'viasgen-relay-')),r=await startServer({port:0,dataDir:dir});t.after(()=>new Promise(resolve=>r.server.close(resolve)))
 const projectId=r.store.data.projects[0].id
 r.store.data.settings.providers=[{id:'v',enabled:true,protocol:'comfyui',baseUrl:`http://127.0.0.1:${mock.address().port}`,comfy:{kind:'video'}}]
 r.store.data.assets.push({id:'original',projectId,mime:'video/mp4',filename:'original.mp4',name:'原片',prompt:'原描述'})
 fs.writeFileSync(path.join(dir,'assets/original.mp4'),'original unchanged')
 const call=async(route,body)=>{const q=await fetch(r.url+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:q.status,body:await q.json()}}
 const body={projectId,providerId:'v'},route='/api/video/original/upscale'
 assert.equal((await call(route,body)).status,400);assert.equal(submits,0)
 const wait=async id=>{for(let i=0;i<200;i++){if(!r.jobsRunning.has(id))return r.store.data.jobs.find(j=>j.id===id);await new Promise(resolve=>setTimeout(resolve,10))}throw Error('timeout')}
 const first=await call(route,{...body,confirm:true}),job=await wait(first.body.id)
 assert.equal(job.status,'succeeded',job.error);assert.ok(job.finishedAt>=job.startedAt)
 assert.deepEqual(submitted['8'].inputs.audio,['2',1]);assert.deepEqual(submitted['8'].inputs.fps,['2',2]);assert.equal(submitted['1'].inputs.file,'refs/clip.mp4')
 assert.equal(r.store.data.assets[0].sourceAssetId,'original');assert.equal(fs.readFileSync(path.join(dir,'assets/original.mp4'),'utf8'),'original unchanged')
 mode='error';assert.equal((await wait((await call(route,{...body,confirm:true})).body.id)).status,'failed')
 mode='waiting';const cancelled=await call(route,{...body,confirm:true});await call('/api/jobs/'+cancelled.body.id+'/cancel',{});assert.equal((await wait(cancelled.body.id)).status,'cancelled')
 assert.equal(r.store.data.assets.length,2)
})
