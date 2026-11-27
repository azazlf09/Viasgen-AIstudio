import test from 'node:test'
import assert from 'node:assert/strict'
import {normalizeComfy,validateComfyJob} from '../server/comfy.mjs'
import {applyMusicWorkflow} from '../server/music-workflow.mjs'
import {detectMusicWorkflow} from '../src/music-workflow.mjs'
import {musicDefaults} from '../src/music.mjs'
function config(engine) {
 const yue=engine==='yue2'
 const workflow={
  '1':{class_type:yue?'YuE2GenerateMusic':'MiniMaxMusic3TextEncode',inputs:{[yue?'style':'caption']:'original',lyrics:'original',seed:0,max_duration:30,...(yue?{abc:['5',0],mode:'full'}:{})}},
  '2':{class_type:yue?'EmptyYuE2LatentAudio':'EmptyMiniMaxMusic3LatentAudio',inputs:{seconds:['1',1],batch_size:1}},
  '3':{class_type:'KSampler',inputs:{positive:['1',0],latent_image:['2',0],seed:0}},
  '4':{class_type:'SaveAudioAdvanced',inputs:{audio:['3',0]}},
  ...(yue?{'5':{class_type:'YuE2GenerateABC',inputs:{style:'original',lyrics:'original',seed:0,mode:'full'}}}:{})
 }
 return {...detectMusicWorkflow(workflow),workflow,kind:'audio',outputNodes:['4'],pixels:1048576}
}
for(const engine of ['yue2','minimax-music3']) {
 test(`${engine} 保留动态音频长度，歌词和种子传入全部阶段，模板不被修改`,()=>{
  const c=normalizeComfy(config(engine)),graph=structuredClone(c.workflow),music={...musicDefaults,instrumental:false,lyrics:'[Verse]\n原创歌词',duration:42,bpm:90,useTheory:true}
  const job={kind:'audio',music,prompt:'piano'};validateComfyJob(c,job)
  applyMusicWorkflow(graph,c,job,111)
  assert.equal(graph['1'].inputs.max_duration,42);assert.equal(graph['1'].inputs.lyrics,music.lyrics);assert.equal(graph['1'].inputs.seed,111)
  assert.deepEqual(graph['2'].inputs.seconds,['1',1]);assert.equal(c.workflow['1'].inputs.max_duration,30)
  assert.match(graph['1'].inputs[engine==='yue2'?'style':'caption'],/90 BPM/)
  if(engine==='yue2') {
   assert.equal(graph['5'].inputs.style,graph['1'].inputs.style);assert.equal(graph['5'].inputs.seed,111)
   applyMusicWorkflow(graph,c,{...job,music:{...music,generateAudioCodes:false}},123);assert.equal(graph['1'].inputs.abc,'')
   assert.deepEqual(c.workflow['1'].inputs.abc,['5',0])
   assert.throws(()=>validateComfyJob(c,{...job,music:{...music,instrumental:true}}),/带歌词歌曲/)
  } else {
   applyMusicWorkflow(graph,c,{...job,music:{...music,instrumental:true}},123)
   assert.equal(graph['1'].inputs.lyrics,'[Instrumental]');assert.match(graph['1'].inputs.caption,/no vocals/)
  }
 })
 test(`${engine} 拒绝固定音频长度和错误节点映射`,()=>{
  for(const change of [c=>c.workflow['2'].inputs.seconds=30,c=>c.workflow['1'].inputs.max_duration=['2',0],c=>c.music.engine='unknown',c=>c.bindings.prompt={nodeId:'1',input:'lyrics'}]) {
   const c=config(engine);change(c);assert.throws(()=>normalizeComfy(c))
  }
 })
}

test('自由描述不再被默认节奏参数干扰，启用后才附加',()=>{
 for(const engine of ['yue2','minimax-music3']){const c=normalizeComfy(config(engine)),graph=structuredClone(c.workflow),job={kind:'audio',prompt:'Piano, 88 BPM, E minor',music:{...musicDefaults,instrumental:false,lyrics:'hello'}};applyMusicWorkflow(graph,c,job,1);assert.match(job.musicRun.prompt,/88 BPM/);assert.doesNotMatch(job.musicRun.prompt,/120 BPM|C major|4\/4 time/);assert.equal(job.musicRun.maxDuration,30)}
})
