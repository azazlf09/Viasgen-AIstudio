import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import http from 'node:http'
import {startServer} from '../server/app.mjs'
import {wavDuration} from '../server/wav-duration.mjs'
import {selectModel,switchKind} from '../src/feed-options.ts'

function wav(seconds){const b=Buffer.alloc(44+24000*2*seconds);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(24000,24);b.writeUInt32LE(48000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(b.length-44,40);return b}
test('语音目标秒数精确传递且回存实际时长，自动模式不误用视频时长',async t=>{
 const calls=[]
 const mock=http.createServer(async(req,res)=>{let raw='';for await(const b of req)raw+=b;const body=JSON.parse(raw);calls.push(body);res.writeHead(200,{'Content-Type':'audio/wav'});res.end(wav(body.duration??3))})
 await new Promise(r=>mock.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>mock.close(r)))
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'canvas-voice-duration-')),f=await startServer({port:0,dataDir:dir});t.after(()=>new Promise(r=>f.server.close(r)))
 const req=async(body)=>{const r=await fetch(f.url+'/api/jobs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:r.status,body:await r.json()}}
 const provider={id:'local',protocol:'voicestudio',baseUrl:`http://127.0.0.1:${mock.address().port}`,enabled:true,models:['omnivoice']}
 f.store.data.settings.providers=[provider];f.store.save()
 const draft={projectId:f.store.data.projects[0].id,kind:'audio',providerId:'local',model:'omnivoice',voice:'alloy',prompt:'测试语音',duration:5}
 for(const seconds of [undefined,6.5]){
  const r=await req({...draft,speechDuration:seconds});assert.equal(r.status,200)
  for(let n=0;n<200&&f.jobsRunning.has(r.body.id);n++)await new Promise(r=>setTimeout(r,10))
  const job=f.store.data.jobs.find(j=>j.id===r.body.id);assert.equal(job.status,'succeeded',job.error)
  assert.equal(job.audioDurationSeconds,seconds??3);assert.equal(calls.at(-1).duration,seconds)
  assert.equal(JSON.parse(fs.readFileSync(f.store.file)).jobs[0].speechDuration,seconds)
 }
 for(const seconds of [0,-1,121,'6',null])assert.equal((await req({...draft,speechDuration:seconds})).status,400)
 assert.equal(calls.length,2)
 provider.protocol='openai-speech';assert.equal((await req({...draft,speechDuration:6})).status,400)
 provider.protocol='voicestudio';provider.models=['other'];assert.equal((await req({...draft,model:'other',speechDuration:6})).status,400)
})
test('WAV 测量支持附加 chunk 并拒绝截断文件',()=>{
 const original=wav(2),extra=Buffer.concat([original.subarray(0,12),Buffer.from('JUNK\x02\x00\x00\x00ab','binary'),original.subarray(12)])
 extra.writeUInt32LE(extra.length-8,4);assert.equal(wavDuration(extra),2)
 assert.equal(wavDuration(original.subarray(0,original.length-2)),undefined)
 assert.equal(wavDuration(Buffer.from('not wav')),undefined)
})
test('语音时长随语音草稿恢复，切换 API 和视频不会泄漏',()=>{
 const providers=[{id:'v',protocol:'voicestudio',enabled:true,models:['omnivoice']},{id:'api',protocol:'openai-speech',enabled:true,models:['tts']},{id:'video',protocol:'http-task',enabled:true,models:['video'],adapter:{kind:'video'}}],settings={providers,tools:[]}
 const draft={kind:'audio',providerId:'v',model:'omnivoice',prompt:'你好',speechDuration:6,ratio:'1:1',references:[],count:1}
 assert.equal(selectModel(draft,'api','tts',settings).speechDuration,undefined)
 const video=switchKind(draft,'video',settings);assert.equal(video.speechDuration,undefined)
 assert.equal(switchKind(video,'audio',settings,draft).speechDuration,6)
})
