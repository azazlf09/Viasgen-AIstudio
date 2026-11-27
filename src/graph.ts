import type { Project, Asset, Draft, Job, Kind, StudioNode } from './types'

export function nodeDraft(p: Project, nodeId?: string): Draft {
  const node = p.nodes.find(n => n.id === nodeId && n.type === 'generator')
  return node?.data.params || { ...p.draft, kind: node?.data.kind || p.draft.kind }
}

export function canConnect(p: Pick<Project, 'nodes' | 'edges'>, source: string, target: string, excluding?: string): boolean {
  const edges = p.edges.filter(e => e.id !== excluding)
  if (source === target || !p.nodes.some(n => n.id === source) || p.nodes.find(n => n.id === target)?.type !== 'generator' || edges.some(e => e.source === source && e.target === target)) return false
  const visited = new Set<string>()
  function reaches(id: string): boolean {
    if (id === source) return true
    if (visited.has(id)) return false
    visited.add(id)
    return edges.some(e => e.source === id && reaches(e.target))
  }
  return !reaches(target)
}

export function resolveTask(p: Project, assets: Asset[], nodeId?: string, jobs: Job[] = []) {
  const draft = nodeId ? nodeDraft(p, nodeId) : p.draft
  const inputIssues: string[] = [], texts: string[] = [], refs = [...draft.references]
  for (const edge of p.edges.filter(e => e.target === nodeId)) {
    const n = p.nodes.find(n => n.id === edge.source)
    if (!n) continue
    if (n.type === 'text') { if (n.data.text) texts.push(n.data.text); continue }
    if (n.type === 'asset') { if (n.data.assetId) refs.push(n.data.assetId); continue }
    const job = jobs.find(j => j.projectId === p.id && j.nodeId === n.id)
    if (!job || job.status !== 'succeeded') { inputIssues.push(`${n.data.kind === 'text' ? 'LLM' : '生成'}上游尚未完成，请先运行上游`); continue }
    if (n.data.kind === 'text') {
      if (job.outputText) texts.push(job.outputText)
      else inputIssues.push('上游没有文本结果')
    } else refs.push(...job.outputIds.filter(id => assets.some(a => a.id === id && a.projectId === p.id)))
  }
  return { ...draft, prompt: [...texts, draft.prompt].filter(Boolean).join('\n\n'), references: [...new Set(refs)], inputIssues: [...new Set(inputIssues)] }
}

export function appendNode(p: Project, node: StudioNode, link?: { source?: string; target?: string }): Pick<Project, 'nodes' | 'edges'> {
  const nodes = [...p.nodes, node], edges = [...p.edges]
  const source = link?.source || node.id, target = link?.target || node.id
  if (link && canConnect({ nodes, edges }, source, target)) edges.push({ id: crypto.randomUUID(), source, target, type: 'studio' })
  return { nodes, edges }
}
