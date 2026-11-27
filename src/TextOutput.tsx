import { parseShots } from './creative'
import { Copy, Square, FileText, Download } from 'lucide-react'
import { request, type Job } from './types'
import { useStudio } from './store'

export default function TextOutput({ job, compact = false }: { job: Job; compact?: boolean }) {
  const s = useStudio()
  const running = ['running', 'queued'].includes(job.status)
  const output = job.outputText || ''
  return <section className={'text-output nodrag nopan nowheel ' + (compact ? 'compact' : '')} onClick={e => e.stopPropagation()}>
    <div className="text-output-body" aria-label="LLM 输出">{output || (running ? '正在等待模型回应…' : '还没有文本结果')}{running && <span className="text-cursor"/>}</div>
    {job.finishReason === 'length' && <small className="output-warning">已达到输出长度上限，可提高上限后重新生成。</small>}
    {job.error && <small className="output-warning">{job.error}</small>}
    {job.status === 'cancelled' && <small>已停止接收，保留部分内容；服务商可能仍会计费。</small>}
    <footer><button title="复制文本结果" aria-label="复制文本结果" disabled={!output} onClick={async () => { try { await navigator.clipboard.writeText(output); s.notify('文本结果已复制') } catch { s.notify('请选中结果后复制') } }}><Copy size={13}/></button>
      <button title="转为可编辑文本节点" aria-label="转为可编辑文本节点" disabled={!output || running} onClick={() => s.addNode('text', undefined, undefined, { text: output })}><FileText size={13}/></button>
      {!compact && <button title="下载文本" aria-label="下载文本" disabled={!output} onClick={() => { const url = URL.createObjectURL(new Blob([output], { type:'text/plain;charset=utf-8' })); const a = document.createElement('a'); a.href = url; a.download = '创作文本.txt'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000) }}><Download size={13}/></button>}
      {running && <button onClick={async () => { try { await request('POST', `/api/jobs/${job.id}/cancel`, {}); await s.refresh() } catch(e) { s.notify((e as Error).message) } }}><Square size={12}/>停止</button>}
      {job.outputFormat === 'storyboard' && <button disabled={job.status !== 'succeeded'} onClick={()=>{try{const p=s.projects.find(p=>p.id===s.currentId)!;const rows=parseShots(output);if((p.shots?.length||0)+rows.length>200)throw Error('故事板最多 200 个镜头');s.patch({shots:[...(p.shots||[]),...rows]});s.notify(`已追加 ${rows.length} 个镜头，可在创作助手的故事板中编辑`)}catch(e){s.notify((e as Error).message)}}}>加入故事板</button>}<span>{output.length} 字</span></footer>
  </section>
}
