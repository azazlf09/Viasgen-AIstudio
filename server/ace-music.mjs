export function normalizeAceMusic(value,workflow,reachable,bindings) {
  const error=()=>{throw Object.assign(new Error('音乐工作流需要已连接到音频输出的 ACE-Step 1.5 条件与空音频节点；时长、歌词等参数必须为未连线输入'),{status:400})}
  const conditioningNodeId=String(value?.conditioningNodeId||''),latentNodeId=String(value?.latentNodeId||'')
  const c=workflow[conditioningNodeId],l=workflow[latentNodeId]
  if(c?.class_type!=='TextEncodeAceStepAudio1.5'||l?.class_type!=='EmptyAceStep1.5LatentAudio'||!reachable.has(conditioningNodeId)||!reachable.has(latentNodeId))error()
  for(const [key,type] of Object.entries({tags:'string',lyrics:'string',duration:'number',seed:'number',bpm:'number',language:'string',keyscale:'string',timesignature:'string',generate_audio_codes:'boolean'}))if(typeof c.inputs[key]!==type)error()
  if(typeof l.inputs.seconds!=='number'||l.inputs.batch_size!==1||bindings.prompt.nodeId!==conditioningNodeId||bindings.prompt.input!=='tags'||!bindings.seed)error()
  if(!['KSampler','SamplerCustom','RandomNoise'].includes(workflow[bindings.seed.nodeId].class_type)||!['seed','noise_seed'].includes(bindings.seed.input))error()
  return {conditioningNodeId,latentNodeId}
}
export function applyAceMusic(graph,config,job,seed) {
  if(config.kind!=='audio')return
  const m=job.music,c=graph[config.music.conditioningNodeId].inputs
  Object.assign(c,{tags:m.instrumental?`${job.prompt}, instrumental, no vocals`:job.prompt,lyrics:m.instrumental?'[Instrumental]':m.lyrics,seed,bpm:m.bpm,duration:m.duration,language:m.instrumental?'unknown':m.language,keyscale:m.keyscale,timesignature:m.timesignature,generate_audio_codes:m.generateAudioCodes})
  graph[config.music.latentNodeId].inputs.seconds=m.duration
}
