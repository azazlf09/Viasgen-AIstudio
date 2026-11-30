import {useEffect,useState} from 'react'
import {request,type Provider} from './types'
import './workflow-library.css'
type Entry={id:string;name:string;group:string;note:string;exportOnly?:boolean;requirements:{files:string[];models:{id:string;name:string}[];plugins:{id:string;name:string}[]}}
export default function WorkflowLibrary({providers,url,change,onBusy,disabled}:{providers:Provider[];url:string;change:(providers:Provider[],url:string)=>void;onBusy:(v:boolean)=>void;disabled:boolean}){
 const [items,setItems]=useState<Entry[]>([]),[group,setGroup]=useState('图片'),[message,setMessage]=useState(''),[error,setError]=useState(''),[pending,setPending]=useState('')
 useEffect(()=>{let alive=true;request<Entry[]>('GET','/api/workflow-library').then(v=>{if(alive)setItems(v)}).catch(e=>{if(alive)setError(e.message)});return()=>{alive=false}},[])
 async function check(item:Entry){
  setPending(item.id);onBusy(true);setError('');setMessage('')
  try{
   const result=await request('POST',`/api/workflow-library/${item.id}/check`,{baseUrl:url})
   if(!result.ok)throw Error(item.name+'：\n'+result.message+'\n缺少的模型和插件请到“依赖与安装”准备；已有目录但缺节点时，请检查后台版本或加载日志。')
   if(result.provider&&!providers.some(p=>p.id===item.id)){change([...providers,result.provider],url);setMessage(item.name+' 已加入待保存配置，请点击右下角“保存设置”。')}
   else setMessage(item.name+'：节点与模型文件检测通过。'+(item.exportOnly?'请导出后在 ComfyUI 中选择素材、检查参数并生成；此模板不加入模型菜单。':'已有配置保留，没有覆盖或重复添加。'))
  }catch(e){setError((e as Error).message)}finally{setPending('');onBusy(false)}
 }
 return <section className="workflow-library" aria-label="内置工作流库">
  <div className="workflow-library-title"><b>内置工作流库</b><select aria-label="工作流分类" value={group} disabled={disabled} onChange={e=>{setGroup(e.target.value);setMessage('');setError('')}}>{['图片','音乐','视频','高清','实验'].map(g=><option key={g}>{g}</option>)}</select></div>
  <p>先在“依赖与安装”准备所需组件，再启动后台。使用上方地址检测；只加入缺少的配置，已有同名 ID 不覆盖。</p>
  {items.filter(i=>i.group===group).map(item=><article key={item.id}>
   <b>{item.name}</b><p>{item.note||'描述、歌词和时长由创作栏传入。'}</p>
   <small>模型：{item.requirements.models.map(m=>m.name).join('、')||'按实验图准备专用权重'}<br/>插件：{item.requirements.plugins.map(p=>p.name).join('、')||'使用 ComfyUI 原生节点'}</small>
   <details><summary>所需模型文件</summary>{item.requirements.files.map(file=><small key={file}>{file}</small>)}</details>
   <div className="tool-buttons"><button className="button" disabled={disabled} onClick={()=>check(item)}>{pending===item.id?'正在检测…':item.exportOnly?'检测实验依赖':providers.some(p=>p.id===item.id)?'已添加 · 重新检测':'检测并添加'}</button><a className="button ghost" href={`/api/workflow-library/${item.id}/export`} download={`${item.id}-api.json`}>导出 API JSON</a></div>
  </article>)}
  {error&&<p role="alert" className="agent-error workflow-library-result">{error}</p>}{message&&<p role="status" className="workflow-library-result">{message}</p>}
  <small>检测不提交生成任务。实验图已做短片测试，但尚未适配创作栏；外部素材需在 ComfyUI 重新选择。</small>
 </section>
}
