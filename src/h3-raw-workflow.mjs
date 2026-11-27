export function h3RawWorkflow(config){
 const next=structuredClone(config),id=next.h3References?.conditioningNodeId
 if(!id||next.workflow[id]?.class_type!=='MiniMaxH3ImageConditioning')throw Error('请选择 H3 图像自动多参工作流')
 next.workflow[id].inputs.prompt=''
 next.bindings.prompt={nodeId:id,input:'prompt'};next.h3References={conditioningNodeId:id}
 const keep=new Set();function visit(id){if(keep.has(id))return;keep.add(id);for(const v of Object.values(next.workflow[id].inputs))if(Array.isArray(v))visit(String(v[0]))}next.outputNodes.forEach(visit)
 next.workflow=Object.fromEntries(Object.entries(next.workflow).filter(([id])=>keep.has(id)))
 return next
}
