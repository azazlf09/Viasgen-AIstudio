import {normalizeAceMusic,applyAceMusic} from './ace-music.mjs'
const fail=message=>{throw Object.assign(new Error(message),{status:400})}
export function normalizeMusicWorkflow(value,graph,reachable,bindings) {
  const engine=value?.engine||'ace-step15'
  if(engine==='ace-step15')return normalizeAceMusic(value,graph,reachable,bindings)
  if(!['minimax-music3','yue2'].includes(engine))fail('不支持的音乐工作流类型')
  const conditioningNodeId=String(value.conditioningNodeId||''),latentNodeId=String(value.latentNodeId||''),abcNodeId=String(value.abcNodeId||'')
  const yue=engine==='yue2',c=graph[conditioningNodeId],l=graph[latentNodeId],a=graph[abcNodeId]
  const linked=(v,id,slot)=>Array.isArray(v)&&String(v[0])===id&&v[1]===slot
  if(c?.class_type!==(yue?'YuE2GenerateMusic':'MiniMaxMusic3TextEncode')||l?.class_type!==(yue?'EmptyYuE2LatentAudio':'EmptyMiniMaxMusic3LatentAudio')||!reachable.has(conditioningNodeId)||!reachable.has(latentNodeId))fail('音乐条件与空音频节点类型不匹配或未连接到输出')
  const prompt=yue?'style':'caption'
  for(const [key,type] of Object.entries({[prompt]:'string',lyrics:'string',seed:'number',max_duration:'number'}))if(typeof c.inputs[key]!==type)fail('音乐描述、歌词、种子与最长时长必须是未连线输入')
  if(!linked(l.inputs.seconds,conditioningNodeId,1)||l.inputs.batch_size!==1)fail('空音频时长必须连接音乐条件节点的 seconds 输出，批量须为 1')
  if(bindings.prompt.nodeId!==conditioningNodeId||bindings.prompt.input!==prompt||!bindings.seed||graph[bindings.seed.nodeId]?.class_type!=='KSampler'||bindings.seed.input!=='seed')fail('音乐提示词与采样种子映射不正确')
  if(yue) {
    if(a?.class_type!=='YuE2GenerateABC'||!reachable.has(abcNodeId)||!linked(c.inputs.abc,abcNodeId,0))fail('YuE2 需要连接 ABC 音乐规划节点')
    if(typeof a.inputs.style!=='string'||typeof a.inputs.lyrics!=='string'||typeof a.inputs.seed!=='number'||a.inputs.mode!=='full'||c.inputs.mode!=='full')fail('YuE2 规划参数须为未连线输入，规划模式须为 full')
  }
  return {engine,conditioningNodeId,latentNodeId,...(yue?{abcNodeId}:{})}
}
export function applyMusicWorkflow(graph,config,job,seed) {
  if(config.kind!=='audio')return
  const engine=config.music.engine||'ace-step15'
  if(engine==='ace-step15')return applyAceMusic(graph,config,job,seed)
  const m=job.music,c=graph[config.music.conditioningNodeId].inputs
  const caption=[job.prompt,...(m.useTheory?[`${m.bpm} BPM`,m.keyscale,`${m.timesignature}/${m.timesignature==='6'?'8':'4'} time`]:[]),m.instrumental?'instrumental, no vocals':`vocal language: ${m.language}`].join(', ')
  const lyrics=m.instrumental?'[Instrumental]':m.lyrics
  Object.assign(c,{[engine==='yue2'?'style':'caption']:caption,lyrics,seed,max_duration:m.duration})
  job.musicRun={engine,prompt:caption,lyrics,maxDuration:m.duration}
  if(engine==='yue2') {
    Object.assign(graph[config.music.abcNodeId].inputs,{style:caption,lyrics,seed})
    if(!m.generateAudioCodes){c.abc='';c.cfg_scale=1.01}
  }
}
