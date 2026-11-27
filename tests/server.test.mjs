import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { startServer } from '../server/app.mjs'
import { Store } from '../server/store.mjs'

const pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWQAAAABJRU5ErkJggg=='
async function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'local-canvas-test-'))
  const app = await startServer({ port: 0, dataDir: dir })
  t.after(() => new Promise(resolve => app.server.close(resolve)))
  const request = async (method, route, body) => {
    const res = await fetch(app.url + route, { method, headers: { 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) })
    return { status: res.status, data: await res.json() }
  }
  return { ...app, dir, request, project: app.store.data.projects[0] }
}

test('双模式共用项目、素材与提示词，重启后保留', async t => {
  const f = await fixture(t)
  const a = await f.request('POST', '/api/assets', { projectId: f.project.id, name: '参考.png', mime: 'image/png', base64: pixel })
  assert.equal(a.status, 200)
  const node = { id: 'asset-node', type: 'asset', position: { x: 100, y: 80 }, data: { assetId: a.data.id } }
  await f.request('PATCH', '/api/projects/' + f.project.id, { mode: 'canvas', nodes: [node], draft: { ...f.project.draft, prompt: '雨后街角' } })
  await f.request('PATCH', '/api/projects/' + f.project.id, { mode: 'feed' })
  const reloaded = new Store(f.dir)
  assert.equal(reloaded.data.projects[0].nodes[0].data.assetId, a.data.id)
  assert.equal(reloaded.data.projects[0].draft.prompt, '雨后街角')
  assert.equal((await fetch(f.url + a.data.url)).status, 200)
  assert.equal(reloaded.data.assets.length, 1)
})

test('无效画布更新不会污染已保存项目', async t => {
  const f = await fixture(t)
  const result = await f.request('PATCH', '/api/projects/' + f.project.id, { nodes: null, name: '不应写入' })
  assert.equal(result.status, 400)
  assert.deepEqual(f.store.data.projects[0].nodes, [])
  assert.notEqual(f.store.data.projects[0].name, '不应写入')
})

test('浏览器密钥不写入项目文件或状态响应，重启后清空', async t => {
  const f = await fixture(t)
  const r = await f.request('PUT', '/api/settings', { providers: [{ id: 'image', name: '测试', protocol: 'openai-image', baseUrl: 'https://example.com/v1', models: [' demo ', '', 'demo'], apiKey: 'test-only-secret', enabled: true }], tools: [] })
  assert.equal(r.data.providers[0].hasKey, true)
  assert.deepEqual(r.data.providers[0].models, ['demo'])
  assert.equal(JSON.stringify(r.data).includes('test-only-secret'), false)
  assert.equal(fs.readFileSync(path.join(f.dir, 'studio.json'), 'utf8').includes('test-only-secret'), false)
  const restarted = await startServer({ port: 0, dataDir: f.dir })
  t.after(() => new Promise(resolve => restarted.server.close(resolve)))
  const state = await (await fetch(restarted.url + '/api/state')).json()
  assert.equal(state.settings.providers[0].hasKey, false)
})

test('未接入服务可保存任务，执行请求明确失败', async t => {
  const f = await fixture(t)
  const body = { projectId: f.project.id, prompt: '测试任务', kind: 'video', ratio: '16:9', count: 1 }
  assert.equal((await f.request('POST', '/api/jobs', body)).status, 400)
  const draft = await f.request('POST', '/api/jobs', { ...body, draft: true })
  assert.equal(draft.data.status, 'draft')
  assert.equal(f.jobsRunning.size, 0)
})

test('模型列表与生图使用本地模拟服务验证完整回存，不调用真实付费接口', async t => {
  const f = await fixture(t), calls = []
  const mock = http.createServer(async (req, res) => {
    let body = ''; for await (const chunk of req) body += chunk
    calls.push({ method: req.method, url: req.url, body: body ? JSON.parse(body) : null })
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify(req.url === '/v1/models' ? { data: [{ id: 'local-fixture-image' }] } : { data: [{ b64_json: pixel }] }))
  })
  await new Promise(resolve => mock.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => mock.close(resolve)))
  const provider = { id: 'local', name: '测试', protocol: 'openai-image', baseUrl: `http://127.0.0.1:${mock.address().port}/v1`, models: ['local-fixture-image'], enabled: true }
  const check = await f.request('POST', '/api/providers/test', provider)
  assert.deepEqual(check.data.models, provider.models)
  assert.deepEqual(calls.map(c => c.method), ['GET'])
  await f.request('PUT', '/api/settings', { providers: [provider], tools: [] })
  const body = { projectId: f.project.id, prompt: '本地测试色块', providerId: 'local', model: provider.models[0], ratio: '3:2', count: 1, kind: 'image' }
  assert.equal((await f.request('POST', '/api/jobs', { ...body, references: ['ref'] })).status, 400)
  assert.equal((await f.request('POST', '/api/jobs', { ...body, ratio: '16:9' })).status, 400)
  const submitted = await f.request('POST', '/api/jobs', body)
  for (let i = 0; i < 100 && !['succeeded', 'failed'].includes(f.store.data.jobs[0].status); i++) await new Promise(resolve => setTimeout(resolve, 20))
  const job = f.store.data.jobs.find(j => j.id === submitted.data.id)
  assert.equal(job.status, 'succeeded')
  assert.equal(job.outputIds.length, 1)
  assert.equal(f.store.data.assets[0].jobId, job.id)
  assert.equal(calls[1].body.size, '1536x1024')
  assert.equal(calls.length, 2)
})

test('远端网页与非 JSON 写入不能调用本地工具接口', async t => {
  const f = await fixture(t)
  const cross = await fetch(f.url + '/api/tools/detect', { method: 'POST', headers: { Origin: 'https://example.com', 'Content-Type': 'application/json' }, body: '{}' })
  assert.equal(cross.status, 403)
  const form = await fetch(f.url + '/api/projects', { method: 'POST', body: 'name=bad' })
  assert.equal(form.status, 415)
})

test('中断的生成任务不会在重启后自动重复提交', async t => {
  const f = await fixture(t)
  f.store.data.jobs.push({ id: 'interrupted', status: 'running' }); f.store.save()
  const reopened = new Store(f.dir)
  assert.equal(reopened.data.jobs[0].status, 'failed')
  assert.match(reopened.data.jobs[0].error, /避免重复扣费/)
})

async function chatFixture(t, handler) {
  const f = await fixture(t), calls = []
  const mock = http.createServer(async (req,res) => {
    let body = ''; for await (const chunk of req) body += chunk
    calls.push({url:req.url,body:JSON.parse(body),auth:req.headers.authorization})
    await handler(req,res,calls.at(-1).body)
  })
  await new Promise(resolve=>mock.listen(0,'127.0.0.1',resolve))
  t.after(()=>new Promise(resolve=>mock.close(resolve)))
  await f.request('PUT','/api/settings',{providers:[{id:'llm',name:'本地模拟',protocol:'openai-chat',baseUrl:`http://127.0.0.1:${mock.address().port}/v1`,models:['fixture-text'],enabled:true}],tools:[]})
  const submit = (options={}) => f.request('POST','/api/jobs',{projectId:f.project.id,providerId:'llm',model:'fixture-text',kind:'text',prompt:'编写分镜',systemPrompt:'中文输出',temperature:.3,maxTokens:600,...options})
  const wait = async id => { for (let i=0;i<200;i++) { const j=f.store.data.jobs.find(j=>j.id===id); if (!['queued','running'].includes(j.status)) return j; await new Promise(r=>setTimeout(r,10)) } throw Error('任务未结束') }
  return {...f,calls,submit,wait}
}
test('LLM 流式中文跨字节分片、参数与完成结果持久化', async t => {
  const f = await chatFixture(t,async(_req,res)=>{
    res.writeHead(200,{'Content-Type':'text/event-stream'})
    const body=Buffer.from('data: '+JSON.stringify({choices:[{delta:{content:'月光下的森林。'}}]})+'\r\n\r\ndata: '+JSON.stringify({choices:[{delta:{},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n')
    for(let i=0;i<body.length;i+=2) { res.write(body.subarray(i,i+2)); await new Promise(r=>setTimeout(r,1)) }
    res.end()
  })
  const submitted=await f.submit(), job=await f.wait(submitted.data.id)
  assert.equal(job.status,'succeeded'); assert.equal(job.outputText,'月光下的森林。')
  assert.equal(f.calls[0].url,'/v1/chat/completions')
  assert.equal(f.calls[0].body.messages[0].content,'中文输出')
  assert.equal(f.calls[0].body.temperature,.3); assert.equal(f.calls[0].body.max_tokens,600)
  assert.equal(new Store(f.dir).data.jobs[0].outputText,job.outputText)
})
test('LLM 兼容 JSON 返回，空结果失败且不伪造成功', async t => {
  const f=await chatFixture(t,async(_req,res,body)=>{ res.setHeader('Content-Type','application/json'); res.end(JSON.stringify({choices:[{message:{content:body.messages.at(-1).content==='空结果'?'':'完整文本'},finish_reason:'stop'}]})) })
  const a=await f.submit({stream:false}), b=await f.submit({prompt:'空结果'})
  assert.equal((await f.wait(a.data.id)).status,'succeeded')
  assert.equal((await f.wait(b.data.id)).status,'failed')
  assert.equal(f.calls[0].body.stream,false)
})
test('LLM 断流保留片段但标失败；取消中止接收，不重复提交', async t => {
  const f=await chatFixture(t,async(_req,res,body)=>{
    res.writeHead(200,{'Content-Type':'text/event-stream'})
    res.write('data: '+JSON.stringify({choices:[{delta:{content:'部分结果'}}]})+'\n\n')
    if(body.messages.at(-1).content==='断流') res.end()
    else { const timer=setTimeout(()=>res.end(),1500); res.on('close',()=>clearTimeout(timer)) }
  })
  const a=await f.submit({prompt:'断流'}), failed=await f.wait(a.data.id)
  assert.equal(failed.status,'failed'); assert.equal(failed.outputText,'部分结果')
  const b=await f.submit({nodeId:'running-node'})
  assert.equal((await f.submit({nodeId:'running-node'})).status,400)
  const cancelled=await f.request('POST',`/api/jobs/${b.data.id}/cancel`,{})
  assert.equal(cancelled.data.status,'cancelled')
  await new Promise(r=>setTimeout(r,40))
  assert.equal(f.jobsRunning.size,0)
  assert.equal(f.store.data.jobs.find(j=>j.id===b.data.id).status,'cancelled')
})
