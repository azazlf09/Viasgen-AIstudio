import type {Job} from './types'
export default function JobTiming({job}:{job:Job}) {
 const end=job.finishedAt??(['running','queued'].includes(job.status)?Date.now():undefined)
 const start=job.startedAt??(job.finishedAt?job.createdAt:undefined)
 const seconds=end&&start?Math.max(0,(end-start)/1000):undefined
 const text=seconds===undefined?(job.status==='draft'?'尚未执行':'未记录'):seconds<60?seconds.toFixed(1)+' 秒':`${Math.floor(seconds/60)} 分 ${(seconds%60).toFixed(1)} 秒`
 return <><small className="job-timing">{job.startedAt?'生成耗时（含后台排队及回存）':'提交到结束'}：{text}{job.status==='running'?' · 进行中':''}</small>{job.videoPostprocess&&<small>{job.postprocessError?'自动高清未提交：'+job.postprocessError+'；可从原片更多菜单重试。':job.postprocessJobIds?.length?'高清处理已另建任务，原片保留。':'原片完成后自动提交 2× 高清。'}</small>}{job.parentJobId&&<small>生成后的独立高清任务；失败时可从原片重试。</small>}</>
}
