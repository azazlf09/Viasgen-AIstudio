import fs from 'node:fs'
import path from 'node:path'

export function registerRuntimeLog({app,store,dataDir}) {
  const dir=path.join(dataDir,'logs');fs.mkdirSync(dir,{recursive:true})
  const file=path.join(dir,'runtime.jsonl'),limit=1024*1024
  const files=()=>[3,2,1,0].map(n=>n?file+'.'+n:file).filter(f=>fs.existsSync(f))
  function record(level,event,fields={}) {
    // 仅写白名单字段，不记录提示词、请求正文、密钥或上游错误原文。
    const row={time:Date.now(),level,event,...Object.fromEntries(['jobId','kind','status','durationMs','method','statusCode'].filter(k=>fields[k]!==undefined).map(k=>[k,fields[k]]))}
    if(fs.existsSync(file)&&fs.statSync(file).size>limit){if(fs.existsSync(file+'.3'))fs.unlinkSync(file+'.3');for(let n=2;n>=0;n--){const from=n?file+'.'+n:file;if(fs.existsSync(from))fs.renameSync(from,file+'.'+(n+1))}}
    fs.appendFileSync(file,JSON.stringify(row)+'\n')
  }
  const seen=new Map(store.data.jobs.map(j=>[j.id,j.status]))
  store.onSave=()=>{for(const j of store.data.jobs){if(seen.get(j.id)!==j.status){record(j.status==='failed'?'error':'info','任务状态',{jobId:j.id,kind:j.kind,status:j.status,durationMs:j.startedAt&&j.finishedAt?j.finishedAt-j.startedAt:undefined});seen.set(j.id,j.status)}}}
  const read=()=>files().flatMap(f=>fs.readFileSync(f,'utf8').trim().split('\n').filter(Boolean).flatMap(line=>{try{return [JSON.parse(line)]}catch{return []}}))
  app.get('/api/logs', (req,res)=>{const level=req.query.level,jobId=req.query.jobId;const rows=read().filter(r=>(!level||r.level===level)&&(!jobId||r.jobId===jobId));res.json({rows:rows.slice(-500).reverse(),bytes:files().reduce((n,f)=>n+fs.statSync(f).size,0),limit:4*limit})})
  app.get('/api/logs/export',(_req,res)=>res.json({exportedAt:Date.now(),rows:read()}))
  app.delete('/api/logs',(req,res)=>{if(req.body.confirm!==true)return res.status(400).json({error:'请确认清空运行日志'});for(const f of files())fs.unlinkSync(f);record('info','日志已清空');res.json({ok:true})})
  record('info','工作台启动')
  return {record}
}
