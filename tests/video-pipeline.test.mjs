import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {startServer} from '../server/app.mjs'
import {relayWorkflow} from '../server/video-tools.mjs'
import {videoPresets} from '../src/video-presets.mjs'
test('自动高清串联独立任务，后处理失败保留成功原片，不向普通 API 传递选项',async t=>{
 const submitted=[],graphs=new Map();let failRelay=false
 const preset=videoPresets()[0]
 const schema=Object.fromEntries([...Object.values(preset.comfy.workflow),...Object.values(relayWorkflow('x'))].map(n=>[n.class_type,{output_node:n.class_type==='SaveVideo'}]))
 const mock=http.createServer(async(req,res)=>{const chunks=[];for await(const b of req)chunks.push(b);res.setHeader('Content-Type','application/json')
  if(req.url==='/system_stats')return res.end('{}')
  if(req.url==='/object_info')return res.end(JSON.stringify(schema))
  if(req.url==='/upload/image')return res.end('{"name":"original.mp4"}')
  if(req.url==='/prompt'){const graph=JSON.parse(Buffer.concat(chunks)).prompt,id=String(submitted.length+1);graphs.set(id,graph);submitted.push(graph);return res.end(JSON.stringify({prompt_id:id}))}
  if(req.url.startsWith('/history/')){const id=req.url.split('/').pop(),g=graphs.get(id),relay=g['1'].class_type==='LoadVideo';return res.end(JSON.stringify({[id]:{status:{completed:true,status_str:relay&&failRelay?'error':'success',messages:[]},outputs:{[relay?'9':'14']:{images:[{filename:relay?'up.mp4':'raw.mp4'}]}}}}))}
  if(req.url.startsWith('/view?')){res.setHeader('Content-Type','video/mp4');return res.end('mock-video')}
  res.statusCode=404;res.end('{}')
 });await new Promise(resolve=>mock.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>mock.close(resolve)))
 const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'viasgen-pipeline-')),r=await startServer({port:0,dataDir});t.after(()=>new Promise(resolve=>r.server.close(resolve)))
 preset.baseUrl=`http://127.0.0.1:${mock.address().port}`;r.store.data.settings.providers=[preset]
 const body={projectId:r.store.data.projects[0].id,providerId:preset.id,model:preset.models[0],prompt:'test',kind:'video',duration:5,resolution:'480p',ratio:'16:9',count:1,references:[],videoPostprocess:'relay2'}
 const call=async b=>{const q=await fetch(r.url+'/api/jobs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});return {status:q.status,body:await q.json()}}
 const wait=async id=>{for(let i=0;i<300;i++){const j=r.store.data.jobs.find(j=>j.id===id),child=r.store.data.jobs.find(c=>c.parentJobId===id);if(child&&!r.jobsRunning.has(id)&&!r.jobsRunning.has(child.id))return {j,child};await new Promise(resolve=>setTimeout(resolve,10))}throw Error('timeout')}
 const first=await wait((await call(body)).body.id)
 assert.equal(first.j.status,'succeeded');assert.equal(first.child.status,'succeeded');assert.deepEqual(first.j.postprocessJobIds,[first.child.id])
 assert.equal(first.child.sourceAssetId,first.j.outputIds[0]);assert.ok(first.child.startedAt>=first.j.finishedAt);assert.equal(submitted.length,2)
 failRelay=true;const second=await wait((await call(body)).body.id)
 assert.equal(second.j.status,'succeeded');assert.equal(second.child.status,'failed');assert.equal(second.j.outputIds.length,1);assert.equal(r.store.data.assets.length,3)
 assert.equal((await call({...body,videoPostprocess:'unsupported'})).status,400)
 r.store.data.settings.providers.push({id:'api',enabled:true,models:['image'],baseUrl:'https://example.com',protocol:'openai-image'})
 assert.equal((await call({...body,providerId:'api',model:'image',kind:'image',ratio:'1:1'})).status,400)
})
