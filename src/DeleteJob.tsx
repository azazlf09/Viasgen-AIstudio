import {useState} from 'react'
import {Trash2} from 'lucide-react'
import {request,type Job} from './types'
import {useStudio} from './store'
export default function DeleteJob({job}:{job:Job}){
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),s=useStudio()
 return <><button className="text-button" aria-label="删除任务" disabled={['running','queued'].includes(job.status)} onClick={()=>setOpen(true)}><Trash2 size={14}/>删除任务</button>{open&&<div className="modal-backdrop" onClick={e=>e.stopPropagation()}><section className="small-dialog" role="dialog" aria-label="确认删除任务"><h3>从频道删除这条任务？</h3><p>任务和结果将从频道及任务列表移除。素材文件仍保留在项目素材中，其他任务引用与画布不受影响。</p><footer><button className="button" disabled={busy} onClick={()=>setOpen(false)}>取消</button><button className="button primary" disabled={busy} onClick={async()=>{setBusy(true);try{await request('DELETE','/api/jobs/'+job.id,{confirm:true});await s.refresh();setOpen(false);s.notify('任务已从频道移除')}catch(e){s.notify((e as Error).message)}finally{setBusy(false)}}}>确认删除</button></footer></section></div>}</>
}
