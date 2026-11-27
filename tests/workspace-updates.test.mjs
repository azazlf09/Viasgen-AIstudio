import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {startServer} from '../server/app.mjs'
import {normalizeComfy,validateComfyJob} from '../server/comfy.mjs'
import {applyVideo} from '../server/video-workflow.mjs'
import {pikaVideoWorkflow} from '../src/video-workflow.mjs'
import {h3RawWorkflow} from '../src/h3-raw-workflow.mjs'
import {applyH3References} from '../server/h3-references.mjs'

test('视频六步模板映射真实时长、比例、首尾帧并拒绝无效参数',()=>{
 const c=normalizeComfy(pikaVideoWorkflow()),job={kind:'video',prompt:'a cup',duration:5,resolution:'480p',ratio:'16:9',count:1}
 validateComfyJob(c,job,[]);assert.throws(()=>validateComfyJob(c,{...job,duration:3},[]),/5～15/)
 assert.throws(()=>validateComfyJob(c,{...job,resolution:'4K'},[]),/480p/)
 const graph=structuredClone(c.workflow);applyVideo(graph,c,job,['first.png','last.png'])
 assert.equal(graph['5'].inputs.length,124);assert.equal(graph['5'].inputs.width,832);assert.equal(graph['5'].inputs.height,480)
 assert.deepEqual(graph['5'].inputs.last_frame,['studio_frame_1',0]);assert.equal(graph.studio_frame_1.inputs.image,'last.png')
 assert.equal(graph['9'].inputs.sampler_name,'lcm');assert.equal(job.videoRun.seconds,124/24)
 assert.equal(c.workflow['5'].inputs.first_frame,undefined);assert.equal(normalizeComfy(pikaVideoWorkflow(true)).workflow['16'].inputs.head_chunks,4)
})
test('无扩写模板移除扩写依赖但保留采样和动态多参',()=>{
 const c={workflow:{'1':{class_type:'TextGenerateV2',inputs:{prompt:'source'}},'2':{class_type:'MiniMaxH3ImageConditioning',inputs:{prompt:['1',0],width:512,height:512}},'3':{class_type:'SaveImage',inputs:{images:['2',0]}}},bindings:{prompt:{nodeId:'1',input:'prompt'},width:{nodeId:'2',input:'width'},height:{nodeId:'2',input:'height'},images:[]},outputNodes:['3'],pixels:262144,h3References:{conditioningNodeId:'2',expansionNodeId:'1'}}
 const raw=normalizeComfy(h3RawWorkflow(c));assert.equal(raw.workflow['1'],undefined);assert.equal(raw.bindings.prompt.nodeId,'2')
 applyH3References(raw.workflow,raw,['reference.png'],'literal');assert.deepEqual(raw.workflow['2'].inputs['images.image_1'],['studio_ref_1',0]);assert.ok(c.workflow['1'])
})
test('删除确认保留任务引用与素材，日志不写敏感正文且可清理',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'viasgen-updates-')),r=await startServer({port:0,dataDir:dir});t.after(()=>new Promise(resolve=>r.server.close(resolve)))
 const call=async(method,route,body)=>{const res=await fetch(r.url+route,{method,headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});return {status:res.status,data:await res.json()}}
 const projectId=r.store.data.projects[0].id
 const job=(await call('POST','/api/jobs',{projectId,prompt:'SECRET_PROMPT',kind:'image',draft:true})).data
 assert.equal((await call('DELETE','/api/jobs/'+job.id,{})).status,400)
 const saved=r.store.data.jobs[0];saved.status='running';r.store.save();assert.ok(saved.startedAt)
 assert.equal((await call('DELETE','/api/jobs/'+job.id,{confirm:true})).status,409)
 saved.status='succeeded';saved.finishedAt=Date.now();saved.outputIds=['asset'];r.store.data.assets.push({id:'asset',projectId});r.store.save()
 assert.equal((await call('DELETE','/api/jobs/'+job.id,{confirm:true})).status,200)
 assert.ok(saved.deletedAt);assert.equal(r.store.data.assets.length,1);assert.deepEqual(saved.outputIds,['asset'])
 const log=await call('GET','/api/logs/export');assert.ok(log.data.rows.some(x=>x.jobId===job.id));assert.ok(!JSON.stringify(log).includes('SECRET_PROMPT'))
 assert.equal((await call('DELETE','/api/logs',{})).status,400);assert.equal((await call('DELETE','/api/logs',{confirm:true})).status,200)
 assert.equal((await call('GET','/api/logs')).data.rows.length,1)
})
