export const musicNames = {'ace-step15':'ACE-Step 1.5', 'minimax-music3':'MiniMax Music 3', yue2:'YuE2'}
export function musicEngine(provider) {return provider?.comfy?.music?.engine || 'ace-step15'}
export function detectMusicWorkflow(workflow) {
  const entries=Object.entries(workflow),find=type=>entries.filter(([,n])=>n.class_type===type).map(([id])=>id)
  for(const [engine,condition,latent,prompt] of [
    ['ace-step15','TextEncodeAceStepAudio1.5','EmptyAceStep1.5LatentAudio','tags'],
    ['minimax-music3','MiniMaxMusic3TextEncode','EmptyMiniMaxMusic3LatentAudio','caption'],
    ['yue2','YuE2GenerateMusic','EmptyYuE2LatentAudio','style'],
  ]) {
    const c=find(condition),l=find(latent),abc=find('YuE2GenerateABC'),sampler=find('KSampler')
    if(c.length!==1||l.length!==1||sampler.length!==1||engine==='yue2'&&abc.length!==1)continue
    return {music:{engine,conditioningNodeId:c[0],latentNodeId:l[0],...(engine==='yue2'?{abcNodeId:abc[0]}:{})},bindings:{prompt:{nodeId:c[0],input:prompt},seed:{nodeId:sampler[0],input:'seed'},images:[]}}
  }
}
