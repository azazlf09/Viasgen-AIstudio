import type {Job} from './types'
export default function MusicRunInfo({job}:{job:Job}){
  const runs=(job as Job&{comfyRuns?:{workflow:Record<string,{class_type:string;inputs:Record<string,unknown>}>}[]}).comfyRuns
  const node=Object.values(runs?.[0]?.workflow||{}).find(n=>['YuE2GenerateMusic','MiniMaxMusic3TextEncode'].includes(n.class_type))
  const run=job.musicRun||(node?{prompt:String(node.inputs.style??node.inputs.caption??''),lyrics:String(node.inputs.lyrics??''),maxDuration:Number(node.inputs.max_duration),outputs:undefined}:undefined)
  if(!run)return null
  return <details className="music-run-info"><summary>音乐输入与时长</summary><p>提交上限 {run.maxDuration} 秒；模型可提前结束。{run.outputs?.map((o,i)=><span key={o.assetId}> 结果 {i+1}：{o.seconds.toFixed(2)} 秒。</span>)}</p><b>已提交的音乐描述</b><pre>{run.prompt}</pre><b>已提交的歌词 / 模式标记</b><pre>{run.lyrics}</pre><small>这些内容来自本次执行参数；传参成功不代表模型一定按描述完成。</small></details>
}
