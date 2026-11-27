import { useState } from 'react'
import { Bot, Check, Loader2, Search } from 'lucide-react'
import { request, type AgentConfig, type AgentDetection } from './types'
import './agent.css'

export const defaultAgent:AgentConfig={enabled:false,engine:'codex',executable:'',model:''}
export default function AgentSettings({value=defaultAgent,change,onBusy}:{value?:AgentConfig;change:(v:AgentConfig)=>void;onBusy:(busy:boolean)=>void}) {
  const [reports,setReports]=useState<Partial<Record<'codex'|'claude',AgentDetection>>>({}),[errors,setErrors]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false)
  const report=reports[value.engine]
  function update(patch:Partial<AgentConfig>){change({...value,...patch})}
  async function detect(all=false){
    setBusy(true);onBusy(true);setErrors({})
    const engines:AgentConfig['engine'][]=all?['codex','claude']:[value.engine]
    try {
      const results=await Promise.allSettled(engines.map(engine=>request<AgentDetection>('POST','/api/agents/detect',{engine,executable:all?'':value.executable})))
      results.forEach((r,i)=>{const engine=engines[i];if(r.status==='fulfilled'){setReports(old=>({...old,[engine]:r.value}));if(engine===value.engine)update({executable:r.value.executable})}else{setReports(old=>({...old,[engine]:undefined}));setErrors(old=>({...old,[engine]:r.reason.message}))}})
    } finally {setBusy(false);onBusy(false)}
  }
  return <div className="agent-settings"><div className="agent-intro"><Bot size={28}/><div><h3>连接你自己的 Agent</h3><p>复用本机登录与模型配置，用对话组织画布创作。</p></div><button className="button" disabled={busy} onClick={()=>detect(true)}>{busy?<Loader2 size={15} className="spin"/>:<Search size={15}/>}扫描本机 Agent</button></div>
    <div className="agent-engine-grid">{(['codex','claude'] as const).map(engine=><button className={'agent-engine '+(value.engine===engine?'selected':'')} key={engine} aria-pressed={value.engine===engine} disabled={busy} onClick={()=>change({...defaultAgent,enabled:value.enabled,engine,executable:reports[engine]?.executable||''})}><b>{engine==='codex'?'Codex':'Claude Code'}</b><small>{reports[engine]?.version||'点击扫描或填写安装路径'}</small>{reports[engine]&&<span>{reports[engine]!.protocol?'协议可连接':'版本待更新'} · {reports[engine]!.auth==='required'?'需要登录':reports[engine]!.auth==='configured'?'已配置认证':reports[engine]!.auth==='external'?'自定义服务配置':'认证待核验'}</span>}{errors[engine]&&<span className="agent-error">{errors[engine]}</span>}</button>)}</div>
    <label>程序路径<input aria-label="Agent 程序路径" disabled={busy} value={value.executable} placeholder="留空自动查找，支持原生程序和官方 npm 入口" onChange={e=>{update({executable:e.target.value});setReports({})}}/></label>
    <div className="tool-buttons"><button className="button" disabled={busy} onClick={()=>detect()}>{busy?<Loader2 size={15} className="spin"/>:<Check size={15}/>}检测当前 Agent</button><code>{value.engine==='codex'?'codex login':'claude auth login'}</code></div>
    {report&&<div className="agent-checks" role="status"><span>程序已安装 · {report.version}</span><span>{report.protocol?'连接协议正常':'连接协议不可用'}</span><p>{report.message}</p></div>}
    <label>Agent 模型<input aria-label="Agent 模型" disabled={busy} list="agent-models" value={value.model} placeholder={report?.model?`留空使用本地默认：${report.model}`:'留空沿用 Agent 本地默认模型'} onChange={e=>update({model:e.target.value})}/><datalist id="agent-models">{report?.models.map(model=><option value={model} key={model}/>)}</datalist><small>负责理解和规划；图片、视频、语音模型仍在“模型 API”中配置。</small></label>
    <label className="check-label"><input type="checkbox" aria-label="启用本地 Agent" disabled={busy} checked={value.enabled} onChange={e=>update({enabled:e.target.checked})}/>在导演中启用此 Agent</label>
    <p className="fine-print">检测只查询版本、协议和认证状态，不调用推理。登录或 API 配置请在原 Agent 中完成。对话使用该运行时的账户，方案经你确认后才进入媒体生成。</p>
    <details><summary>安装与排查</summary><p>找不到程序时，安装后重新扫描，或填写实际程序路径。程序更新导致旧路径失效时，再扫描一次即可。</p><a href="https://developers.openai.com/codex/cli/" target="_blank" rel="noreferrer">Codex 安装文档</a><br/><a href="https://code.claude.com/docs/en/setup" target="_blank" rel="noreferrer">Claude Code 安装文档</a><p>检测通过不代表模型额度充足；实际对话失败会保留错误信息，不自动重复提交。</p></details>
  </div>
}
