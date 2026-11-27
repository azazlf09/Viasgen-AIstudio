import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { spawn } from 'node:child_process'
import { startServer } from '../server/app.mjs'
import { Store } from '../server/store.mjs'
import { resolveAgent, startCanvasThread } from '../server/agent-runtime.mjs'
import { voiceUrl } from '../server/voice.mjs'

const delay = ms => new Promise(r => setTimeout(r, ms))
async function fixture(t, options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-agents-'))
  const f = await startServer({ port: 0, dataDir: dir, ...options })
  t.after(() => new Promise(r => f.server.close(r)))
  const request = async (method, route, body) => {
    const res = await fetch(f.url + route, { method, headers: { 'Content-Type': 'application/json' }, ...(body ? {body: JSON.stringify(body)} : {}) })
    return { status: res.status, data: await res.json() }
  }
  const wait = async id => { for (let i=0;i<200;i++) { const j=f.store.data.jobs.find(j=>j.id===id); if(j&&!['queued','running'].includes(j.status)&&!f.jobsRunning.has(id))return j; await delay(10) } throw Error('任务超时') }
  const settings={providers:[{id:'image',name:'模拟图片',protocol:'openai-image',baseUrl:'https://example.com/v1',models:['fixture-image'],enabled:true}],tools:[],agent:{enabled:true,engine:'codex',executable:'',model:''}}
  await request('PUT','/api/settings',settings)
  return {...f,dir,request,wait,settings,project:f.store.data.projects[0]}
}
const tool = async (mcp, name, args={}, token=mcp.env.CANVAS_BRIDGE_TOKEN) => {
  const r=await fetch(mcp.env.CANVAS_BRIDGE_URL,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({name,args})})
  return {status:r.status,data:await r.json()}
}
const proposal={title:'雨夜',kind:'image',prompt:'雨夜的街道',providerId:'image',model:'fixture-image',ratio:'3:2'}

test('Codex 会话禁用继承的插件与 MCP，并拒绝隔离失败的运行时',async()=>{
  let start,extra=false
  const rpc={call:async(method,params)=>{
    if(method==='config/read')return {config:{plugins:{'fixture@local':{enabled:true}},mcp_servers:{unrelated:{}}}}
    if(method==='thread/start'){start=params;return {thread:{id:'isolated'}}}
    if(method==='mcpServerStatus/list')return {data:[{name:'canvas',tools:{propose_generation:{}}},...(extra?[{name:'unexpected',tools:{execute:{}}}]:[])],nextCursor:null}
    throw Error('不得启动推理')
  }}
  const params={cwd:process.cwd(),system:'test',mcp:{command:'node',args:[]}}
  assert.equal((await startCanvasThread(rpc,params)).thread.id,'isolated')
  assert.equal(start.config['mcp_servers.unrelated.enabled'],false)
  assert.equal(start.config.plugins['fixture@local'].enabled,false)
  assert.equal(start.config['features.shell_tool'],false);assert.equal(start.config['features.hooks'],false)
  assert.equal(start.sandbox,'read-only');extra=true
  await assert.rejects(()=>startCanvasThread(rpc,params),/未能隔离/)
})

test('Agent 配置持久化，检测不启动推理；路径拒绝 shell 和相对地址',async t=>{
  let detections=0
  const f=await fixture(t,{agentDetector:async config=>{detections++;return {engine:config.engine,protocol:true,auth:'required'}}})
  const r=await f.request('POST','/api/agents/detect',{engine:'codex'})
  assert.equal(r.data.auth,'required');assert.equal(detections,1);assert.equal(f.store.data.jobs.length,0)
  assert.equal(new Store(f.dir).data.settings.agent.enabled,true)
  assert.throws(()=>resolveAgent('codex','codex --anything'),/绝对路径/)
  const script=path.join(f.dir,'fake.ps1');fs.writeFileSync(script,'exit 0')
  assert.throws(()=>resolveAgent('codex',script),/未找到/)
})

test('Agent 工具隔离：无授权不能读画布，方案不自动执行，结束后令牌失效',async t=>{
  let mcpUsed
  const f=await fixture(t,{agentRunner:async({job,mcp,save})=>{
    mcpUsed=mcp
    assert.equal((await tool(mcp,'list_models',{},'invalid')).status,403)
    assert.equal((await tool(mcp,'read_canvas')).status,400)
    const models=await tool(mcp,'list_models')
    assert.equal(models.status,200);assert.equal(JSON.stringify(models).includes('test-only-secret'),false)
    assert.equal((await tool(mcp,'propose_generation',{...proposal,model:'missing'})).status,400)
    assert.equal((await tool(mcp,'propose_generation',{...proposal,references:['foreign']})).status,400)
    assert.equal((await tool(mcp,'propose_generation',proposal)).data.status,'awaiting_user_confirmation')
    job.outputText='方案待确认';save()
  }})
  const submit=await f.request('POST','/api/agents/jobs',{projectId:f.project.id,prompt:'做一张图'})
  const job=await f.wait(submit.data.id)
  assert.equal(job.status,'succeeded',job.error);assert.equal(job.agentProposals.length,1)
  assert.equal(f.store.data.jobs.length,1);assert.equal(f.store.data.assets.length,0);assert.equal(f.project.nodes.length,0)
  assert.equal((await tool(mcpUsed,'list_models')).status,403)
  assert.equal(JSON.stringify(new Store(f.dir).data).includes(mcpUsed.env.CANVAS_BRIDGE_TOKEN),false)
})

test('Agent 按项目和对话保留成功上下文，显式分享才提供画布',async t=>{
  const histories=[]
  const f=await fixture(t,{agentRunner:async({job,mcp})=>{
    histories.push(job.history)
    if(job.prompt==='有画布')assert.equal((await tool(mcp,'read_canvas')).data.nodes[0].text,'尚未保存的文字')
    job.outputText='已答复'
  }})
  for(const [prompt,conversation] of [['第一轮','one'],['第二轮','one'],['有画布','two']]){
    const r=await f.request('POST','/api/agents/jobs',{projectId:f.project.id,prompt,conversation,shareCanvas:prompt==='有画布',canvas:{nodes:[{text:'尚未保存的文字'}],edges:[]}})
    assert.equal((await f.wait(r.data.id)).status,'succeeded')
  }
  assert.equal(histories[0].length,0);assert.equal(histories[1].length,2);assert.equal(histories[2].length,0)
})

test('停止 Agent 取消运行并撤销工具连接；并发回合被拒绝',async t=>{
  let bridge,aborted=false
  const f=await fixture(t,{agentRunner:async({signal,mcp})=>{bridge=mcp;await new Promise((_,reject)=>{signal.addEventListener('abort',()=>{aborted=true;reject(Error('已停止'))},{once:true})})}})
  const body={projectId:f.project.id,prompt:'等待'}
  const r=await f.request('POST','/api/agents/jobs',body)
  assert.equal((await f.request('POST','/api/agents/jobs',body)).status,409)
  await f.request('POST',`/api/jobs/${r.data.id}/cancel`,{})
  assert.equal((await f.wait(r.data.id)).status,'cancelled');assert.equal(aborted,true)
  assert.equal((await tool(bridge,'list_models')).status,403)
})

test('MCP 子进程完成标准握手、工具发现和回调',async t=>{
  const mock=http.createServer(async(req,res)=>{let body='';for await(const part of req)body+=part;assert.equal(req.headers.authorization,'Bearer fixture-token');res.setHeader('Content-Type','application/json');res.end(JSON.stringify({name:JSON.parse(body).name}))})
  await new Promise(r=>mock.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>mock.close(r)))
  const child=spawn(process.execPath,[path.resolve('server/agent-mcp.mjs')],{windowsHide:true,env:{...process.env,CANVAS_BRIDGE_URL:`http://127.0.0.1:${mock.address().port}/`,CANVAS_BRIDGE_TOKEN:'fixture-token'}})
  t.after(()=>child.kill());const pending=new Map();let buffer='',id=0
  child.stdout.setEncoding('utf8');child.stdout.on('data',data=>{buffer+=data;let at;while((at=buffer.indexOf('\n'))>=0){const msg=JSON.parse(buffer.slice(0,at));buffer=buffer.slice(at+1);pending.get(msg.id)?.(msg)}})
  const rpc=(method,params={})=>new Promise((resolve,reject)=>{const n=++id,timer=setTimeout(()=>reject(Error('MCP 超时')),5000);pending.set(n,m=>{clearTimeout(timer);resolve(m)});child.stdin.write(JSON.stringify({jsonrpc:'2.0',id:n,method,params})+'\n')})
  assert.equal((await rpc('initialize',{protocolVersion:'2025-03-26'})).result.serverInfo.name,'canvas')
  assert.equal((await rpc('tools/list')).result.tools.length,5)
  const response=await rpc('tools/call',{name:'list_models',arguments:{}})
  assert.equal(JSON.parse(response.result.content[0].text).name,'list_models')
  child.stdin.end()
})

test('VoiceStudio 检测过滤未安装模型，音色持久化，WAV 生成回流',async t=>{
  const calls=[]
  const wav=Buffer.alloc(48);wav.write('RIFF');wav.writeUInt32LE(40,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(24000,24);wav.writeUInt32LE(48000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(4,40)
  const mock=http.createServer(async(req,res)=>{
    let raw='';for await(const part of req)raw+=part;calls.push({url:req.url,body:raw?JSON.parse(raw):null})
    if(req.url==='/v1/audio/speech'){res.writeHead(200,{'Content-Type':'audio/wav'});res.end(wav);return}
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(({'/health':{status:'ok',device:'test',version:'0.5.7'},'/models':{models:[{installed:true,engines:['voice-installed']},{installed:false,engines:['missing']}]},'/v1/models':{data:[{id:'voice-installed',voicestudio:{kind:'tts'}},{id:'missing',voicestudio:{kind:'tts'}},{id:'alias',voicestudio:{kind:'tts',alias_for_active_engine:true}}]},'/v1/audio/voices':{voices:[{voice_id:'alloy',name:'默认',type:'openai_alias'}]}})[req.url]))
  })
  await new Promise(r=>mock.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>mock.close(r)))
  const f=await fixture(t),baseUrl=`http://127.0.0.1:${mock.address().port}`
  const d=await f.request('POST','/api/voice/detect',{baseUrl:baseUrl+'/v1'})
  assert.deepEqual(d.data.models,['voice-installed']);assert.equal(d.data.voices[0].id,'alloy');assert.equal(calls.length,4)
  const provider={id:'voice',name:'本地声音',protocol:'voicestudio',baseUrl,models:d.data.models,voices:d.data.voices,enabled:true}
  await f.request('PUT','/api/settings',{...f.settings,providers:[provider]})
  assert.equal(new Store(f.dir).data.settings.providers[0].voices[0].type,'openai_alias')
  const submit=prompt=>f.request('POST','/api/jobs',{projectId:f.project.id,kind:'audio',providerId:'voice',model:'voice-installed',prompt,voice:'alloy'})
  const r=await submit('你好，创作间。'),job=await f.wait(r.data.id)
  assert.equal(job.status,'succeeded',job.error);assert.equal(f.store.data.assets[0].mime,'audio/wav')
  assert.deepEqual(calls.at(-1).body,{model:'voice-installed',input:'你好，创作间。',voice:'alloy',response_format:'wav'})
  assert.deepEqual(Buffer.from(await(await fetch(f.url+f.store.data.assets[0].url)).arrayBuffer()),wav)
  const tooLong=await submit('声'.repeat(4097));assert.equal((await f.wait(tooLong.data.id)).status,'failed');assert.equal(calls.length,5)
  assert.throws(()=>voiceUrl('https://example.com'),/本机/)
  assert.throws(()=>voiceUrl(baseUrl+'/other'),/本机/)
})
