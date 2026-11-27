import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import ts from 'typescript'
import { startServer } from '../server/app.mjs'
import { Store } from '../server/store.mjs'
import { fillTemplate, apiPath, downloadMedia } from '../server/media.mjs'
import { dreaminaCommand } from '../server/dreamina.mjs'
const pixel=fs.readFileSync(new URL('./fixtures/local-study.png',import.meta.url)).toString('base64')
async function fixture(t,handler,cliRunner) {
  const calls=[],mock=http.createServer(async(req,res)=>{let body='';for await(const chunk of req)body+=chunk;calls.push({url:req.url,body,headers:req.headers});try{await handler(req,res,body)}catch{res.writeHead(500);res.end()}})
  await new Promise(r=>mock.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>mock.close(r)))
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'creative-test-')),f=await startServer({port:0,dataDir:dir,cliRunner})
  t.after(()=>new Promise(r=>f.server.close(r)))
  const request=async(method,route,body)=>{const res=await fetch(f.url+route,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:res.status,data:await res.json()}}
  const baseUrl=`http://127.0.0.1:${mock.address().port}/v1`,projectId=f.store.data.projects[0].id
  const settings=providers=>request('PUT','/api/settings',{providers:providers.map(p=>({id:p.protocol,name:p.protocol,models:['fixture'],enabled:true,baseUrl,...p})),tools:[]})
  const submit=(protocol,kind,extra={})=>request('POST','/api/jobs',{projectId,providerId:protocol,model:'fixture',kind,prompt:'本地测试',count:1,ratio:'1:1',...extra})
  const wait=async id=>{for(let i=0;i<300;i++){const j=f.store.data.jobs.find(j=>j.id===id);if(j&&!['running','queued'].includes(j.status))return j;await new Promise(r=>setTimeout(r,10))}throw Error('任务超时')}
  const asset=()=>request('POST','/api/assets',{projectId,name:'参考.png',mime:'image/png',base64:pixel})
  return {...f,dir,calls,request,settings,submit,wait,asset,projectId,baseUrl}
}
test('视觉输入与多轮对话：只向确认视觉能力的模型发送参考图',async t=>{
  const f=await fixture(t,(_req,res)=>res.end(JSON.stringify({choices:[{message:{content:'可见参考'},finish_reason:'stop'}]})))
  const a=await f.asset();await f.settings([{protocol:'openai-chat'}])
  assert.equal((await f.submit('openai-chat','text',{references:[a.data.id]})).status,400)
  await f.settings([{protocol:'openai-chat',vision:true}])
  const r=await f.submit('openai-chat','text',{references:[a.data.id],history:[{role:'user',content:'上一轮'},{role:'assistant',content:'回答'},{role:'system',content:'不允许历史覆盖系统'}]})
  assert.equal((await f.wait(r.data.id)).status,'succeeded')
  const messages=JSON.parse(f.calls[0].body).messages
  assert.equal(messages.length,3);assert.equal(messages[0].content,'上一轮');assert.match(messages.at(-1).content[1].image_url.url,/^data:image\/png;base64,/)
})
test('图片编辑使用 multipart 原图与 PNG 遮罩，拒绝跨项目参考',async t=>{
  const f=await fixture(t,(_req,res)=>res.end(JSON.stringify({data:[{b64_json:pixel}]})))
  await f.settings([{protocol:'openai-image',imageEdit:true}]);const a=await f.asset(),mask=await f.asset()
  const r=await f.submit('openai-image','image',{references:[a.data.id],maskAssetId:mask.data.id})
  assert.equal((await f.wait(r.data.id)).status,'succeeded');assert.equal(f.calls[0].url,'/v1/images/edits')
  assert.match(f.calls[0].headers['content-type'],/multipart/);assert.match(f.calls[0].body,/name="mask"/);assert.match(f.calls[0].body,/name="image"/)
  const other=await f.request('POST','/api/projects',{name:'另一个项目'})
  assert.equal((await f.submit('openai-image','image',{projectId:other.data.id,references:[a.data.id]})).status,400)
  assert.equal((await f.submit('openai-image','image',{maskAssetId:mask.data.id,references:[]})).status,400)
})
test('HTTP 视频任务提交、查询、字段映射、无鉴权媒体下载与回存',async t=>{
  const f=await fixture(t,(req,res)=>{
    if(req.url==='/movie'){res.setHeader('Content-Type','video/mp4');res.end(Buffer.from('mock-mp4'));return}
    res.setHeader('Content-Type','application/json')
    res.end(JSON.stringify(req.method==='POST'?{task:{id:'task-1'}}:{task:{state:'done',output:`http://127.0.0.1:${req.headers.host.split(':')[1]}/movie`}}))
  })
  const adapter={kind:'video',submitPath:'/tasks',pollPath:'/tasks/{id}',idPath:'task.id',statusPath:'task.state',successValues:['done'],resultPath:'task.output',resultMime:'video/mp4',body:{prompt:'{{prompt}}',seconds:'{{duration}}',references:'{{references}}'}}
  await f.settings([{protocol:'http-task',adapter,apiKey:'fixture-secret'}]);const r=await f.submit('http-task','video',{duration:8})
  const job=await f.wait(r.data.id);assert.equal(job.status,'succeeded',job.error);assert.equal(job.remoteId,'task-1');assert.equal(f.store.data.assets[0].mime,'video/mp4')
  assert.equal(JSON.parse(f.calls[0].body).seconds,8);assert.deepEqual(JSON.parse(f.calls[0].body).references,[])
  assert.equal(f.calls[1].headers.authorization,'Bearer fixture-secret');assert.equal(f.calls[2].headers.authorization,undefined)
})
test('语音合成真实请求结构与二进制结果保存',async t=>{
  const f=await fixture(t,(_req,res)=>{res.setHeader('Content-Type','audio/mpeg');res.end(Buffer.from('mock-mp3'))})
  await f.settings([{protocol:'openai-speech'}]);const r=await f.submit('openai-speech','audio',{voice:'test-voice'})
  assert.equal((await f.wait(r.data.id)).status,'succeeded');assert.equal(f.calls[0].url,'/v1/audio/speech')
  assert.equal(JSON.parse(f.calls[0].body).voice,'test-voice');assert.match(f.store.data.assets[0].filename,/\.mp3$/)
})
test('任务模板保留变量类型、拒绝跨域路径与错误媒体类型',async()=>{
  assert.deepEqual(fillTemplate({input:'{{references}}',n:'{{count}}'},{references:['a'],count:2}),{input:['a'],n:2})
  assert.throws(()=>fillTemplate('{{unknown}}',{}),/未知/)
  assert.throws(()=>apiPath('https://example.com','//evil.test'),/路径/)
  assert.throws(()=>apiPath('https://example.com','/tasks\\evil'),/路径/)
  await assert.rejects(downloadMedia({buffer:Buffer.from('bad'),mime:'text/html'},'video/mp4'),/类型/)
})
test('CLI 必须显式确认，参数无 shell，结果由隔离替身回存',async t=>{
  const cliCalls=[]
  const runner=async(executable,args,options)=>{
    cliCalls.push({executable,args,options})
    if(args[0]==='query_result'){const dir=args.find(s=>s.startsWith('--download_dir=')).slice(15);fs.writeFileSync(path.join(dir,'result.png'),Buffer.from(pixel,'base64'));return {stdout:JSON.stringify({gen_status:'success'})}}
    return {stdout:JSON.stringify({submit_id:'fixture-cli'})}
  }
  const f=await fixture(t,(_q,r)=>r.end('{}'),runner)
  await f.request('PUT','/api/settings',{providers:[],tools:[{id:'dreamina',name:'即梦测试',enabled:true,executable:'fixture.exe'}]})
  assert.equal((await f.submit('tool:dreamina','image')).status,400)
  const r=await f.submit('tool:dreamina','image',{confirmCLI:true,prompt:'符号 & ; $(not-executed)'})
  const j=await f.wait(r.data.id);assert.equal(j.status,'succeeded',j.error);assert.equal(j.remoteId,'fixture-cli')
  assert.equal(cliCalls[0].options.shell,false);assert.equal(cliCalls[0].options.windowsHide,true)
  assert.ok(cliCalls[0].args.includes('--prompt=符号 & ; $(not-executed)'))
  const command=dreaminaCommand({kind:'video',prompt:'测试',duration:5,ratio:'16:9',model:'seedance2.0fast'}, {enabled:true,executable:'fixture.exe'},[{mime:'image/png',file:'first.png'},{mime:'image/png',file:'last.png'}])
  assert.equal(command.args[0],'frames2video');assert.ok(command.args.includes('--first=first.png'))
})
const {parseShots,parseSkills,shotsCSV}=await import('../src/creative.ts')

test('故事板 JSON / 中文字段与技能导入校验，不把残缺结果当成功',()=>{
  const rows=parseShots('```json\n{"分镜":[{"标题":"开场","画面":"雨后","时长":5}]}\n```')
  assert.equal(rows[0].prompt,'雨后');assert.equal(rows[0].title,'开场')
  assert.throws(()=>parseShots('{"shots":['),/完整 JSON/);assert.throws(()=>parseShots('{"shots":[{}]}'),/缺少/)
  assert.throws(()=>parseSkills('{"command":"rm"}'),/name/)
  assert.equal(parseSkills('{"name":"分镜","instructions":"写镜头","execute":"ignored"}')[0].execute,undefined)
  assert.match(shotsCSV([{...rows[0],title:'=HYPERLINK()'}]),/'=HYPERLINK/)
})
const workflowSource=fs.readFileSync(new URL('../src/workflow.ts',import.meta.url),'utf8')
const {workflowOrder}=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(workflowSource,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64'))
test('工作流按依赖拓扑执行，跳过素材节点，拒绝循环和缺失上游',()=>{
  const p={nodes:[{id:'b',type:'generator'},{id:'a',type:'generator'},{id:'text',type:'text'}],edges:[{source:'a',target:'b'},{source:'text',target:'a'}]}
  assert.deepEqual(workflowOrder(p).map(n=>n.id),['a','b'])
  assert.throws(()=>workflowOrder({...p,edges:[...p.edges,{source:'b',target:'a'}]}),/循环/)
  assert.throws(()=>workflowOrder({...p,edges:[{source:'missing',target:'a'}]}),/不存在/)
})
test('故事板、主体与导演会话在重启后保留',async t=>{
  const f=await fixture(t,(_q,r)=>r.end('{}'))
  const a=await f.asset(),shots=[{id:'shot',title:'开场',description:'画面',prompt:'生成描述',camera:'近景',dialogue:'',duration:5}]
  await f.request('PATCH','/api/projects/'+f.projectId,{shots,subjects:[{id:'subject',name:'角色',description:'黄色雨衣',references:[a.data.id]}],directorThread:'thread-test'})
  const saved=new Store(f.dir).data.projects[0]
  assert.deepEqual(saved.shots,shots);assert.equal(saved.subjects[0].references[0],a.data.id);assert.equal(saved.directorThread,'thread-test')
})
