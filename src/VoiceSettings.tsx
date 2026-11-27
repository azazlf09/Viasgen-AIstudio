import { useState } from 'react'
import { AudioLines, Loader2, Plug } from 'lucide-react'
import { request, type Provider } from './types'

type VoiceCheck={ok:boolean;baseUrl:string;version:string;device:string;models:string[];voices:NonNullable<Provider['voices']>;installedCount:number;message:string}
export default function VoiceSettings({providers,change,onBusy}:{providers:Provider[];change:(providers:Provider[])=>void;onBusy:(busy:boolean)=>void}) {
  const saved=providers.find(p=>p.protocol==='voicestudio')
  const [url,setUrl]=useState(saved?.baseUrl||'http://127.0.0.1:3900'),[result,setResult]=useState<VoiceCheck|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[added,setAdded]=useState(false)
  async function detect(){setBusy(true);onBusy(true);setResult(null);setError('');setAdded(false);try{setResult(await request('POST','/api/voice/detect',{baseUrl:url}))}catch(e){setError((e as Error).message)}finally{setBusy(false);onBusy(false)}}
  function add(){if(!result)return;const next:Provider={id:saved?.id||'local-voicestudio',name:'VoiceStudio 本地语音',protocol:'voicestudio',baseUrl:result.baseUrl,models:result.models,voices:result.voices,enabled:true};change([...providers.filter(p=>p.id!==next.id),next]);setAdded(true)}
  return <div className="agent-settings"><div className="agent-intro"><AudioLines size={28}/><div><h3>VoiceStudio 本地配音</h3><p>复用已下载的模型和音色，音频保存到当前项目。</p></div></div><label>本地服务地址<input aria-label="VoiceStudio 地址" disabled={busy} value={url} onChange={e=>{setUrl(e.target.value);setResult(null);setAdded(false)}} placeholder="http://127.0.0.1:3900"/></label><div className="tool-buttons"><button className="button" disabled={busy} onClick={detect}>{busy?<Loader2 className="spin" size={15}/>:<Plug size={15}/>}检测语音服务</button></div>{error&&<p role="alert" className="agent-error">{error}</p>}
    {result&&<div className="agent-checks" role="status"><b>VoiceStudio {result.version}</b><span>{result.device}</span><span>{result.installedCount} 个已安装模型 · {result.models.length} 个可用语音引擎</span><p>{result.message}</p>{!!result.models.length&&<><div className="agent-tags">{result.models.map(model=><span key={model}>{model}</span>)}</div><p>音色列表：{result.voices.map(v=>v.name).join('、')||'默认音色'}</p><button className="button primary" disabled={added} onClick={add}>{added?'已加入，保存设置后生效':saved?'更新本地语音配置':'添加到Viasgen-AI Studio'}</button></>}</div>}
    <div className="notice">先打开 VoiceStudio，再检测。添加后，在创作栏选择“语音生成”和 VoiceStudio 模型；音色可在参数中选择。单次朗读最多 4096 字符，输出 WAV。</div><p className="fine-print">只检测本机服务，不自动安装模型、不改变 VoiceStudio 的授权或隐私设置。默认音色别名由当前引擎解释，并不对应云端同名声音。</p>
  </div>
}
