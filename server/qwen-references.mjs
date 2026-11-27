export function normalizeQwenReferences(value,workflow,reachable,bindings) {
  if(!value)return undefined
  const conditioningNodeId=String(value.conditioningNodeId||''),latentNodeId=String(value.latentNodeId||''),samplerNodeId=String(value.samplerNodeId||'')
  const c=workflow[conditioningNodeId],l=workflow[latentNodeId],s=workflow[samplerNodeId]
  const linked=(input,id,slot)=>Array.isArray(input)&&String(input[0])===id&&input[1]===slot
  if(c?.class_type!=='TextEncodeQwenImage21'||l?.class_type!=='EmptyLatentImage'||s?.class_type!=='KSampler'||![conditioningNodeId,latentNodeId,samplerNodeId].every(id=>reachable.has(id)))throw Error('Qwen 2.1 多参需要参与输出的专用编码、空潜空间和 KSampler 节点')
  if(!linked(s.inputs.positive,conditioningNodeId,0)||!linked(s.inputs.negative,conditioningNodeId,1)||!linked(s.inputs.latent_image,latentNodeId,0)||!Array.isArray(c.inputs.vae))throw Error('Qwen 2.1 条件、VAE 与采样连线不完整')
  if(bindings.prompt.nodeId!==conditioningNodeId||bindings.prompt.input!=='prompt'||bindings.width?.nodeId!==latentNodeId||bindings.width.input!=='width'||bindings.height?.nodeId!==latentNodeId||bindings.height.input!=='height')throw Error('Qwen 2.1 自动多参需要映射专用编码提示词与空潜空间宽高')
  if(l.inputs.batch_size!==1||Object.keys(c.inputs).some(k=>k==='images'||k.startsWith('images.')))throw Error('Qwen 2.1 多参模板不能预置参考图片，batch_size 必须为 1')
  return {conditioningNodeId,latentNodeId,samplerNodeId}
}

export function applyQwenReferences(graph,config,uploaded) {
  if(!config.qwenReferences||!uploaded.length)return
  const {conditioningNodeId,latentNodeId,samplerNodeId}=config.qwenReferences
  const {width,height}=graph[latentNodeId].inputs
  const add=(name,node)=>{let id=name;while(graph[id])id+='_';graph[id]=node;return id}
  uploaded.forEach((filename,i)=>{
    const load=add(`qwen_ref_${i+1}`,{class_type:'LoadImage',inputs:{image:filename}})
    // 第一张参考与输出尺寸相同，避免 Qwen 编辑潜空间错位；其余参考保留各自比例。
    const scaled=add(`qwen_scale_${i+1}`,i===0
      ?{class_type:'ImageScale',inputs:{image:[load,0],upscale_method:'lanczos',width,height,crop:'center'}}
      :{class_type:'ImageScaleToTotalPixels',inputs:{image:[load,0],upscale_method:'lanczos',megapixels:1,resolution_steps:32}})
    graph[conditioningNodeId].inputs[`images.image_${i+1}`]=[scaled,0]
  })
  graph[conditioningNodeId].inputs.resolution=0
  graph[samplerNodeId].inputs.latent_image=[conditioningNodeId,2]
}
