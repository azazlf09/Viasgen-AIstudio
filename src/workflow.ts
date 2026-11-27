import type { Project, StudioNode } from './types'
export function workflowOrder(p:Project):StudioNode[] {
  const byId=new Map(p.nodes.map(n=>[n.id,n])), visiting=new Set<string>(),done=new Set<string>(),result:StudioNode[]=[]
  function visit(id:string) {
    if(done.has(id))return
    if(visiting.has(id))throw Error('画布存在循环连线，请先修正')
    const node=byId.get(id);if(!node)throw Error('画布连线引用了不存在的节点')
    visiting.add(id)
    for(const e of p.edges.filter(e=>e.target===id)) visit(e.source)
    visiting.delete(id);done.add(id)
    if(node.type==='generator')result.push(node)
  }
  for(const n of p.nodes)visit(n.id)
  return result
}
