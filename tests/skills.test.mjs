import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import {normalizeSkill,compileInstruction,applyDraft,fromFiles,importSkills,exportSkills} from '../src/skill-package.mjs'
import {buildSkillFlow,builtInFlows} from '../src/skill-flow.ts'
import {resolveTask} from '../src/graph.ts'
import {startServer} from '../server/app.mjs'
import {Store,newProject} from '../server/store.mjs'

const sample=()=>normalizeSkill({id:'test-skill',name:'测试技能',instructions:'旧指令',outputFormat:'text',files:[{path:'SKILL.md',content:'主指令'},{path:'refs/style.md',content:'角色穿蓝色雨衣'}],steps:[{id:'draft',name:'整理提示词',kind:'text',file:'SKILL.md',resources:['refs/style.md'],outputFormat:'text'},{id:'image',name:'绘制画面',kind:'image',file:'SKILL.md',resources:[],outputFormat:'text'}]})
test('技能包逐步组合选中文件；未选中的辅助文件不会发送',()=>{
  const k=sample();assert.match(k.instructions,/蓝色雨衣/)
  assert.equal(compileInstruction(k,k.steps[1]),'主指令')
  assert.equal(normalizeSkill({id:'old',name:'旧技能',instructions:'继续可用'}).version,1)
})
test('拒绝路径穿越、大小写重复、超长指令和不存在的步骤引用',()=>{
  const k=sample()
  for(const path of ['../secret.md','/root.md','C:/secret.md','refs\\secret.md','bad.js','refs/./x.md'])assert.throws(()=>normalizeSkill({...k,files:[...k.files,{path,content:'x'}]}),/相对路径/)
  assert.throws(()=>normalizeSkill({...k,files:[...k.files,{path:'skill.md',content:'重复'}]}),/重复/)
  assert.throws(()=>normalizeSkill({...k,steps:[{...k.steps[0],file:'missing.md'}]}),/不存在/)
  assert.throws(()=>normalizeSkill({...k,files:[{path:'SKILL.md',content:'a'.repeat(20001)}],steps:[]}),/2 万/)
  assert.throws(()=>normalizeSkill({...k,steps:[k.steps[1],k.steps[0]]}),/最后一步/)
})
test('草稿不改变当前指令；应用生成版本，旧节点快照不随更新改变',()=>{
  const k=sample(),draft={...k,files:k.files.map(f=>({...f,content:'草稿修改'}))}
  const staged=normalizeSkill({...k,draft}),flow=buildSkillFlow(staged,newProject(),'用户输入',{})
  assert.match(staged.instructions,/主指令/);assert.match(staged.draft.instructions,/草稿修改/)
  const applied=applyDraft(staged,draft)
  assert.equal(applied.version,2);assert.equal(applied.draft,undefined);assert.equal(applied.revisions[0].version,1)
  assert.match(flow.nodes[1].data.params.systemPrompt,/主指令/)
  assert.equal(flow.nodes[1].data.params.skillVersion,1)
  const legacy={name:'旧模板',description:'',category:'自定义',instructions:'历史指令',outputFormat:'text'}
  const restored=normalizeSkill(applyDraft(applied,legacy))
  assert.equal(restored.files,undefined);assert.equal(restored.steps,undefined);assert.equal(restored.instructions,'历史指令')
})
test('包导出再导入保留文件与步骤，重建身份并默认停用，剔除可执行字段',()=>{
  const k=sample(),text=exportSkills([{...k,apiKey:'never-export',command:'never-run'}]),[copy]=importSkills(text)
  assert.equal(text.includes('never-'),false);assert.notEqual(copy.id,k.id);assert.equal(copy.enabled,false)
  assert.deepEqual(copy.files,k.files);assert.deepEqual(copy.steps,k.steps)
  assert.equal(importSkills('{"name":"旧格式","instructions":"指令","execute":"ignored"}')[0].execute,undefined)
  const md=fromFiles([{path:'SKILL.md',content:'---\nname: 示例\ndescription: 用途\n---\n正文'}]);assert.equal(md.name,'示例');assert.equal(md.enabled,false)
})
test('技能链追加原子图结构，步骤身份与模型分配固定',()=>{
  const p=newProject(),k=sample(),result=buildSkillFlow(k,p,'输入内容',{draft:{providerId:'llm',model:'m1'},image:{providerId:'image',model:'m2'}})
  assert.equal(p.nodes.length,0);assert.equal(result.nodes.length,3);assert.equal(result.edges.length,2)
  assert.equal(result.nodes[2].data.params.model,'m2');assert.equal(result.nodes[1].data.params.skillRunId,result.runId)
  assert.throws(()=>buildSkillFlow({...k,enabled:false},p,'输入',{}),/启用/)
  assert.equal(builtInFlows[0].steps.length,3)
})
test('服务端保存包与草稿，非法更新不污染设置，重启保留版本',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'skill-store-')),f=await startServer({port:0,dataDir:dir});t.after(()=>new Promise(r=>f.server.close(r)))
  const put=async body=>{const res=await fetch(f.url+'/api/settings',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:res.status,data:await res.json()}}
  const k=sample();assert.equal((await put({providers:[],tools:[],skills:[{...k,draft:{...k,name:'未应用草稿'}}]})).status,200)
  assert.equal((await put({providers:[],tools:[],skills:[{...k,files:[{path:'../x.md',content:'x'}]}]})).status,400)
  assert.equal(f.store.data.settings.skills[0].name,k.name)
  await put({providers:[],tools:[]});assert.equal(new Store(dir).data.settings.skills[0].draft.name,'未应用草稿')
})
test('多步调用按实际连线传递 LLM 结果至图片 API，并保存技能执行身份',async t=>{
  const calls=[],pixel=fs.readFileSync(new URL('./fixtures/local-study.png',import.meta.url)).toString('base64')
  const mock=http.createServer(async(req,res)=>{let body='';for await(const chunk of req)body+=chunk;calls.push({url:req.url,body:JSON.parse(body)});res.setHeader('Content-Type','application/json');res.end(JSON.stringify(req.url.includes('chat')?{choices:[{message:{content:'本地模拟：蓝色雨衣人物走在雨后街道'},finish_reason:'stop'}]}:{data:[{b64_json:pixel}]}))})
  await new Promise(r=>mock.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>mock.close(r)))
  const f=await startServer({port:0,dataDir:fs.mkdtempSync(path.join(os.tmpdir(),'skill-chain-'))});t.after(()=>new Promise(r=>f.server.close(r)))
  const request=async(route,body,method='POST')=>{const r=await fetch(f.url+route,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});assert.equal(r.status,200);return r.json()}
  await request('/api/settings',{providers:[['llm','openai-chat'],['image','openai-image']].map(([id,protocol])=>({id,protocol,name:id,baseUrl:`http://127.0.0.1:${mock.address().port}/v1`,models:['fixture'],enabled:true})),tools:[]},'PUT')
  const project=f.store.data.projects[0],k=sample(),result=buildSkillFlow(k,project,'雨后散步',{draft:{providerId:'llm',model:'fixture'},image:{providerId:'image',model:'fixture'}})
  Object.assign(project,{nodes:result.nodes,edges:result.edges})
  for(const node of result.nodes.filter(n=>n.type==='generator')){
    const task=resolveTask(project,f.store.data.assets,node.id,f.store.data.jobs);assert.deepEqual(task.inputIssues,[])
    const j=await request('/api/jobs',{...task,projectId:project.id,nodeId:node.id})
    for(let i=0;i<200&&['running','queued'].includes(f.store.data.jobs.find(x=>x.id===j.id).status);i++)await new Promise(r=>setTimeout(r,10))
    const done=f.store.data.jobs.find(x=>x.id===j.id);assert.equal(done.status,'succeeded',done.error);assert.equal(done.skillVersion,1);assert.equal(done.skillRunId,result.runId)
  }
  assert.equal(calls.length,2);assert.match(calls[0].body.messages[0].content,/蓝色雨衣/);assert.match(calls[1].body.prompt,/本地模拟：蓝色雨衣/)
  assert.equal(f.store.data.jobs[0].outputIds.length,1)
})
