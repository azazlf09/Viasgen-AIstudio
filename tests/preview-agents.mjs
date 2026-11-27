// 隔离的界面验收服务器：Agent 回复是明确标注的替身；语音连接使用用户本机服务。
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {startServer} from '../server/app.mjs'
const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'canvas-agent-ui-'))
const f=await startServer({port:4327,dataDir,agentRunner:async({job,mcp,save,signal})=>{
  job.outputText='界面验收替身：正在读取可用模型…';save()
  await new Promise(r=>setTimeout(r,600));signal.throwIfAborted()
  const invoke=async(name,args={})=>{const r=await fetch(mcp.env.CANVAS_BRIDGE_URL,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+mcp.env.CANVAS_BRIDGE_TOKEN},body:JSON.stringify({name,args})});if(!r.ok)throw Error(await r.text());return r.json()}
  const models=await invoke('list_models'),voice=models.find(m=>m.kind==='audio')
  if(!voice)throw Error('请在测试界面添加本地语音服务')
  await invoke('propose_generation',{title:'本地配音验证',kind:'audio',prompt:'这是创作间的本地语音连接测试。',providerId:voice.id,model:voice.models[0],voice:'alloy'})
  job.outputText='界面验收替身：已准备配音方案。放入画布并检查参数后，可使用本机 VoiceStudio 生成。'
}})
f.store.data.projects[0].name='Agent 与音频 · 隔离验收'
f.store.save()
console.log(JSON.stringify({url:f.url,dataDir}))
