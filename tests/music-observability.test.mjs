import test from 'node:test'
import assert from 'node:assert/strict'
import {flacDuration} from '../server/flac-duration.mjs'
import {voiceDurationLabel} from '../src/voice-duration.mjs'
test('FLAC 时长从 STREAMINFO 采样数读取，不把请求时长当成结果时长',()=>{
 const buffer=Buffer.alloc(42);buffer.write('fLaC');buffer[4]=128;buffer.writeUIntBE(34,5,3)
 buffer.writeBigUInt64BE((48000n<<44n)|(1n<<41n)|(15n<<36n)|773503n,18)
 assert.equal(flacDuration(buffer),773503/48000)
 assert.equal(flacDuration(Buffer.from('fLaCfixture')),undefined)
 const unsupported=Buffer.from(buffer);unsupported[4]=129;assert.equal(flacDuration(unsupported),undefined)
 const unknown=Buffer.from(buffer);unknown.writeBigUInt64BE(48000n<<44n,18);assert.equal(flacDuration(unknown),undefined)
})
test('音乐记录区分请求上限与真实时长，不显示未启用的默认 BPM',()=>{
 const job={music:{instrumental:true,duration:180,bpm:120},musicRun:{outputs:[{seconds:16.114649}]}}
 assert.match(voiceDurationLabel(job),/上限 180 秒 · 实际 16.11 秒/);assert.doesNotMatch(voiceDurationLabel(job),/120 BPM/)
 assert.match(voiceDurationLabel({...job,music:{...job.music,useTheory:true}}),/120 BPM/)
 assert.match(voiceDurationLabel({music:job.music,comfyRuns:[{workflow:{4:{class_type:'MiniMaxMusic3TextEncode'}}}]}),/上限 180/)
})
