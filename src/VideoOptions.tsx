import type {Draft,Provider} from './types'
import {videoFrames,videoDimensions} from './video-workflow.mjs'
export default function VideoOptions({draft,provider,change}:{draft:Draft;provider?:Provider;change:(d:Partial<Draft>)=>void}){
 const local=!!provider?.comfy?.video,cli=draft.providerId==='tool:dreamina'
 const [w,h]=videoDimensions(draft.ratio,draft.resolution)
 return <div className="media-options"><label>时长（秒）<input aria-label="视频时长" type="number" min={local?5:cli?4:1} max={local||cli?15:120} step={1} value={draft.duration||5} onChange={e=>change({duration:Number(e.target.value)})}/></label><label>分辨率{local?<select aria-label="视频分辨率" value={draft.resolution||'480p'} onChange={e=>change({resolution:e.target.value})}><option value="480p">480p · 预览</option><option value="768p">768p · 更高开销</option></select>:<input aria-label="视频分辨率" value={draft.resolution||'720p'} onChange={e=>change({resolution:e.target.value})}/>}</label><small>{local?`${provider?.comfy?.video?.engine==='pi-h3'?'pi-H3 '+provider.comfy.video.steps+' 步':'Pika 六步'} · ${w}×${h} · 24fps · ${videoFrames(draft.duration||5)} 帧（约 ${(videoFrames(draft.duration||5)/24).toFixed(2)} 秒）。0～2 张参考，依次为首帧、尾帧。`:'请使用接口支持的时长和分辨率。'}</small></div>
}
