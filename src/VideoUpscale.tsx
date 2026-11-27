import {useState} from 'react'
import {request,type Asset} from './types'
import {useStudio} from './store'
export default function VideoUpscale({asset}:{asset:Asset}){
 const s=useStudio(),providers=s.settings.providers.filter(p=>p.enabled&&p.protocol==='comfyui'&&p.comfy?.kind==='video'),[open,setOpen]=useState(false),[provider,setProvider]=useState(providers[0]?.id||''),[busy,setBusy]=useState(false)
 return <><button onClick={()=>setOpen(true)}>高清放大</button>{open&&<div className="modal-backdrop"><section className="small-dialog" role="dialog" aria-label="视频高清放大"><h3>生成 2× 高清版本</h3><p>使用 RelayVSR，宽高各放大两倍。保留原视频，新版本单独保存；需要额外模型与处理时间。</p><label>视频后台<select aria-label="高清处理后台" value={provider} onChange={e=>setProvider(e.target.value)}>{providers.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>{!providers.length&&<p>请先添加本地视频工作流。</p>}<footer><button className="button" disabled={busy} onClick={()=>setOpen(false)}>取消</button><button className="button primary" disabled={busy||!provider} onClick={async()=>{setBusy(true);try{await request('POST','/api/video/'+asset.id+'/upscale',{projectId:asset.projectId,providerId:provider,confirm:true});await s.refresh();setOpen(false);s.notify('高清任务已提交，原片保留')}catch(e){s.notify((e as Error).message)}finally{setBusy(false)}}}>开始高清处理</button></footer></section></div>}</>
}
