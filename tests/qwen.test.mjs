import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import {qwen21Workflow} from '../src/qwen-workflow.mjs'
import {normalizeComfy,validateComfyJob,generateComfy} from '../server/comfy.mjs'
import {applyQwenReferences} from '../server/qwen-references.mjs'

test('Qwen 模板保留文生图、拒绝错接多参与非对齐尺寸',()=>{
 const c=normalizeComfy(qwen21Workflow()),job={kind:'image',ratio:'1:1'}
 const before=structuredClone(c.workflow);applyQwenReferences(c.workflow,c,[]);assert.deepEqual(c.workflow,before)
 validateComfyJob(c,job,[])
 assert.throws(()=>validateComfyJob(c,{...job,sizeMode:'custom',width:1000,height:777}),/32 的倍数/)
 assert.throws(()=>validateComfyJob(c,job,[{mime:'video/mp4'}]),/0～10/)
 assert.throws(()=>validateComfyJob(c,job,Array(11).fill({mime:'image/png'})),/0～10/)
 const bad=qwen21Workflow();bad.workflow['7'].inputs.negative=['4',0]
 assert.throws(()=>normalizeComfy(bad),/连线不完整/)
 const fixed=qwen21Workflow();fixed.workflow['11']={class_type:'LoadImage',inputs:{image:'old.png'}};fixed.workflow['4'].inputs['images.image_1']=['11',0]
 assert.throws(()=>normalizeComfy(fixed),/不能预置/)
})

test('Qwen 十图按序连入、第一图与输出对齐，动态图 ID 不覆盖已有节点',()=>{
 const c=normalizeComfy(qwen21Workflow()),g=structuredClone(c.workflow)
 g.qwen_ref_1={class_type:'TestMarker',inputs:{}}
 g['5'].inputs.width=768;g['5'].inputs.height=512
 applyQwenReferences(g,c,Array.from({length:10},(_,i)=>`${i+1}.png`))
 assert.equal(g.qwen_ref_1.class_type,'TestMarker');assert.equal(g.qwen_ref_1_.inputs.image,'1.png')
 assert.equal(g['4'].inputs.resolution,0);assert.deepEqual(g['7'].inputs.latent_image,['4',2])
 assert.equal(g.qwen_scale_1.inputs.width,768);assert.equal(g.qwen_scale_1.inputs.height,512)
 assert.equal(g.qwen_scale_1.inputs.crop,'center');assert.equal(g.qwen_scale_10.inputs.resolution_steps,32)
 assert.deepEqual(g['4'].inputs['images.image_10'],['qwen_scale_10',0])
 assert.equal(c.workflow['4'].inputs['images.image_1'],undefined)
})

test('Qwen 完整提交保留提示词、尺寸、LoRA、参考顺序并接收输出',async t=>{
 const c=qwen21Workflow(),graphs=[];let uploads=0
 const backend=http.createServer(async(req,res)=>{
  const chunks=[];for await(const chunk of req)chunks.push(chunk)
  res.setHeader('Content-Type','application/json')
  if(req.url==='/system_stats')return res.end(JSON.stringify({devices:[{name:'fixture'}]}))
  if(req.url==='/object_info')return res.end(JSON.stringify({...Object.fromEntries(Object.values(c.workflow).map(n=>[n.class_type,{}])),SaveImage:{output_node:true},LoraLoader:{input:{required:{lora_name:[['qwen-style.safetensors']]}}}}))
  if(req.url==='/upload/image')return res.end(JSON.stringify({name:`ref${++uploads}.png`}))
  if(req.url==='/prompt'){graphs.push(JSON.parse(Buffer.concat(chunks)).prompt);return res.end(JSON.stringify({prompt_id:'test'}))}
  if(req.url==='/history/test')return res.end(JSON.stringify({test:{status:{completed:true},outputs:{'10':{images:[{filename:'result.png'}]}}}}))
  res.statusCode=404;res.end('{}')
 })
 await new Promise(r=>backend.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>backend.close(r)))
 const job={kind:'image',prompt:'图 1 的杯子换为图 2 的蓝色',ratio:'3:2',sizeMode:'custom',width:768,height:512,seed:123,count:1,comfyLoras:[{name:'qwen-style.safetensors',enabled:true,strength:.65}]}
 const result=await generateComfy({job,provider:{baseUrl:`http://127.0.0.1:${backend.address().port}`,comfy:c},inputs:[1,2].map(()=>({mime:'image/png',buffer:Buffer.from('fixture')})),signal:AbortSignal.timeout(5000),save(){},pollMs:1})
 assert.equal(result.length,1);assert.equal(uploads,2);assert.equal(graphs[0]['4'].inputs.prompt,job.prompt)
 assert.equal(graphs[0].qwen_ref_2.inputs.image,'ref2.png');assert.equal(graphs[0]['9'].inputs.lora_1.strength,.65)
 assert.equal(job.comfyRuns[0].width,768);assert.equal(job.comfyRuns[0].seed,123)
 assert.equal(c.workflow['7'].inputs.seed,0)
})
