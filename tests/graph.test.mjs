import test from 'node:test'
import assert from 'node:assert/strict'
import { appendNode, canConnect, resolveTask } from '../src/graph.ts'

const draft = { kind:'text', prompt:'继续润色', references:[], providerId:'local', model:'demo', ratio:'1:1', count:1 }
const node = (id,type='generator',kind='text') => ({ id,type,position:{x:0,y:0},data:{title:id,kind,text:'原始构思',params:draft} })
test('连线拒绝环路、重复、自连和无效目标；重连允许替换自身', () => {
  const p = { nodes:[node('a'),node('b'),node('c'),node('t','text')],edges:[{id:'ab',source:'a',target:'b'},{id:'bc',source:'b',target:'c'}] }
  assert.equal(canConnect(p,'c','a'),false)
  assert.equal(canConnect(p,'a','b'),false)
  assert.equal(canConnect(p,'a','a'),false)
  assert.equal(canConnect(p,'a','t'),false)
  assert.equal(canConnect(p,'missing','a'),false)
  assert.equal(canConnect(p,'a','b','ab'),true)
  assert.equal(canConnect(p,'t','a'),true)
})
test('新建并连接产生单次快照，撤销不会留下孤立线', () => {
  const p = { nodes:[node('a','text')],edges:[] }
  const next = appendNode(p,node('b'),{source:'a'})
  assert.equal(next.nodes.length,2)
  assert.equal(next.edges[0].source,'a'); assert.equal(next.edges[0].target,'b')
  assert.equal(p.nodes.length,1); assert.equal(p.edges.length,0)
})
test('任务合并手写文本及最新成功 LLM 结果；不隐式回退旧结果', () => {
  const p = { id:'p',draft,nodes:[node('a','text'),node('b'),node('c')],edges:[{source:'a',target:'c'},{source:'b',target:'c'}] }
  const jobs = [{id:'new',projectId:'p',nodeId:'b',status:'succeeded',outputText:'模型改写结果',outputIds:[]}]
  assert.equal(resolveTask(p,[],'c',jobs).prompt,'原始构思\n\n模型改写结果\n\n继续润色')
  jobs.unshift({...jobs[0],id:'running',status:'running',outputText:'部分内容'})
  const result = resolveTask(p,[],'c',jobs)
  assert.equal(result.inputIssues.length,1)
  assert.equal(result.prompt.includes('模型改写结果'),false)
  assert.equal(result.prompt.includes('部分内容'),false)
})
