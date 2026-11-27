import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import http from 'node:http'
import {createHash} from 'node:crypto'
import {downloadVerified,sourceUrl} from '../server/install-download.mjs'
import {managedDirectory,catalog} from '../server/install-recipes.mjs'
import {engineSpec} from '../server/engines.mjs'
import {startServer} from '../server/app.mjs'
const tmp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'viasgen-install-'))
const hash=b=>createHash('sha256').update(b).digest('hex')
test('下载支持断点、完整哈希校验和官方/国内源映射',async()=>{
 const data=Buffer.from('verified model data'),target=path.join(tmp(),'model.bin');fs.writeFileSync(target+'.part',data.subarray(0,5))
 const server=http.createServer((req,res)=>{assert.equal(req.headers.range,'bytes=5-');res.writeHead(206,{'Content-Range':`bytes 5-${data.length-1}/${data.length}`});res.end(data.subarray(5))});await new Promise(r=>server.listen(0,'127.0.0.1',r))
 try{await downloadVerified({url:`http://127.0.0.1:${server.address().port}`,sha256:hash(data),bytes:data.length},target);assert.deepEqual(fs.readFileSync(target),data);assert.equal(fs.existsSync(target+'.part'),false)}finally{await new Promise(r=>server.close(r))}
 assert.equal(sourceUrl('https://huggingface.co/a/b/resolve/sha/f','china'),'https://hf-mirror.com/a/b/resolve/sha/f')
 assert.equal(sourceUrl('https://github.com/a/b','china'),'https://gh-proxy.com/https://github.com/a/b')
 assert.throws(()=>sourceUrl('https://example.com','other'))
})
test('服务器忽略 Range 时从头写入，校验失败隔离，已有文件不覆盖',async()=>{
 const data=Buffer.from('fresh data'),folder=tmp(),target=path.join(folder,'model')
 fs.writeFileSync(target+'.part','old prefix')
 await downloadVerified({url:'https://fixture',sha256:hash(data),bytes:data.length},target,{fetcher:async()=>new Response(data)})
 assert.deepEqual(fs.readFileSync(target),data)
 await assert.rejects(downloadVerified({url:'https://fixture',sha256:hash('different')},target),/保留原文件/)
 assert.deepEqual(fs.readFileSync(target),data)
 await assert.rejects(downloadVerified({url:'https://fixture',sha256:hash('wrong')},path.join(folder,'bad'),{fetcher:async()=>new Response(data)}),/SHA-256/)
 assert.ok(fs.readdirSync(folder).some(n=>n.startsWith('bad.part.invalid-')))
})
test('取消下载保留临时文件，断点错位被拒绝',async()=>{
 const target=path.join(tmp(),'model'),controller=new AbortController()
 await assert.rejects(downloadVerified({url:'https://fixture',sha256:hash('abcd')},target,{signal:controller.signal,onProgress:()=>controller.abort(),fetcher:async()=>new Response('abcd')}))
 assert.equal(fs.existsSync(target),false);assert.equal(fs.readFileSync(target+'.part','utf8'),'abcd')
 await assert.rejects(downloadVerified({url:'https://fixture',sha256:hash('other')},target,{fetcher:async()=>new Response('x',{status:206,headers:{'Content-Range':'bytes 0-0/1'}})}),/断点/)
})
test('独立目录不接管旧环境；受管 Comfy 使用统一 profile，模型和用户目录仍在安装根内',()=>{
 const root=tmp();fs.mkdirSync(path.join(root,'comfy'));fs.writeFileSync(path.join(root,'comfy','main.py'),'existing')
 assert.throws(()=>managedDirectory(root,'comfy'),/不会覆盖/)
 assert.throws(()=>managedDirectory('relative','comfy'))
 const folder=path.join(tmp(),'comfy');fs.mkdirSync(folder);fs.writeFileSync(path.join(folder,'.viasgen-managed.json'),JSON.stringify({id:'comfy',complete:true,compute:'cpu'}))
 assert.ok(engineSpec('comfy',folder).args.includes(path.join(folder,'profiles/studio')))
 assert.ok(engineSpec('comfy',folder).args.includes(path.join(folder,'profiles/studio-extra-paths.yaml')))
 assert.ok(engineSpec('comfy',folder).args.includes(path.join(folder,'user')))
 assert.ok(engineSpec('comfy',folder).args.includes('--cpu'))
 assert.equal(engineSpec('comfy',folder).env.PYTHONUTF8,'1')
 assert.throws(()=>managedDirectory(path.dirname(folder),'comfy'),/已经安装完成/)
 assert.ok(engineSpec('comfy','G:/ComfyUI-Images').args.includes('--extra-model-paths-config'))
 assert.equal(engineSpec('voice',root).env.HF_HUB_OFFLINE,'1')
 assert.equal(engineSpec('voice',root,true).env.HF_HUB_OFFLINE,'0')
 for(const m of catalog.models)for(const f of m.files){assert.match(f.sha256,/^[a-f0-9]{64}$/);assert.ok(f.bytes>0);assert.ok(f.url.includes(m.revision));assert.ok(!f.path.includes('..'))}
})
test('首次检测不安装，任务中断可见，未知项与修改既有目录被拒绝',async()=>{
 const dataDir=tmp(),root=path.join(dataDir,'target')
 fs.writeFileSync(path.join(dataDir,'installation.json'),JSON.stringify({source:'official',root,jobs:[{id:'previous',state:'running'}]}))
 const r=await startServer({port:0,dataDir}),call=async(route,body)=>{const res=await fetch(r.url+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:res.status,body:await res.json()}}
 try{
  const s=await(await fetch(r.url+'/api/install')).json();assert.equal(s.firstRun,true);assert.equal(s.jobs[0].state,'interrupted')
  assert.equal(fs.existsSync(root),false)
  const options={root,source:'china',compute:'cpu'}
  assert.equal((await call('/api/install/preferences',options)).status,200)
  assert.equal((await call('/api/install/plan',{...options,kind:'engine',item:'shell'})).status,400)
  assert.equal((await call('/api/install/start',{...options,kind:'engine',item:'../../other'})).status,400)
  const plan=await call('/api/install/plan',{...options,kind:'engine',item:'ffmpeg'});assert.equal(plan.status,200);assert.equal(plan.body.target,path.join(root,'ffmpeg'));assert.ok(plan.body.free>0)
  assert.equal(fs.existsSync(root),false)
  await call('/api/install/complete',{});assert.equal((await(await fetch(r.url+'/api/install')).json()).firstRun,false)
  assert.equal(r.store.data.settings.providers.length,0);assert.equal(r.store.data.jobs.length,0)
 }finally{await new Promise(resolve=>r.server.close(resolve))}
})
