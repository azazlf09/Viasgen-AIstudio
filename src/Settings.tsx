import RuntimeSettings from './RuntimeSettings'
import EngineSettings from './EngineSettings'
import InstallSettings from './InstallSettings'
import AdapterEditor, { defaultAdapter } from './AdapterEditor'
import AgentSettings from './AgentSettings'
import VoiceSettings from './VoiceSettings'
import ComfySettings from './ComfySettings'
import { useState } from 'react'
import { X, Plus, Server, Terminal, HardDrive, ChevronRight, Check, Loader2, Trash2, ExternalLink, Plug, KeyRound } from 'lucide-react'
import { useStudio } from './store'
import { request, type Settings as SettingsData, type Provider, type Tool } from './types'

export default function Settings() {
  const saved = useStudio(s => s.settings)
  const dataDir = useStudio(s => s.dataDir)
  const [settings, setSettings] = useState<SettingsData>(() => structuredClone(saved))
  const [tab, setTab] = useState(()=>{const first=sessionStorage.getItem('studio-open-installer');sessionStorage.removeItem('studio-open-installer');return first?'install':'models'})
  const [selected, setSelected] = useState(saved.providers[0]?.id || '')
  const [busy, setBusy] = useState('')
  const [feedback, setFeedback] = useState<{ text: string; ok: boolean } | null>(null)
  const [toolInfo, setToolInfo] = useState<Record<string, string>>({})
  const provider = settings.providers.find(p => p.id === selected)
  const close = () => useStudio.setState({ settingsOpen: false })
  function updateProvider(changes: Partial<Provider>) { setSettings(s => ({ ...s, providers: s.providers.map(p => p.id === selected ? { ...p, ...changes } : p) })); setFeedback(null) }
  function addProvider(protocol: Provider['protocol'] = 'openai-image') {
    const p: Provider = { id: crypto.randomUUID(), name: protocol === 'openai-image' ? '图像生成服务' : protocol === 'openai-chat' ? '文本模型服务' : '自定义模型服务', protocol, ...(protocol === 'http-task'?{adapter:structuredClone(defaultAdapter)}:{}), baseUrl: '', models: [], enabled: true }
    setSettings(s => ({ ...s, providers: [...s.providers, p] })); setSelected(p.id); setFeedback(null)
  }
  async function testProvider() {
    if (!provider) return
    setBusy('test'); setFeedback(null)
    try { const r = await request('POST', '/api/providers/test', provider); setFeedback({ text: r.message, ok: r.ok !== false }); if (!provider.models.length && r.models.length) updateProvider({ models: r.models }); setFeedback({ text: r.message, ok: r.ok !== false }) }
    catch (e) { setFeedback({ text: (e as Error).message, ok: false }) }
    finally { setBusy('') }
  }
  async function save() {
    if(document.querySelector<HTMLInputElement>('.adapter-validity')?.value) {setFeedback({text:'请求模板 JSON 无效，请修正后保存',ok:false});return}
    setBusy('save'); setFeedback(null)
    try { const next = await request<SettingsData>('PUT', '/api/settings', settings); useStudio.setState({ settings: next }); useStudio.getState().notify('设置已保存'); close() }
    catch (e) { setFeedback({ text: (e as Error).message, ok: false }) }
    finally { setBusy('') }
  }
  function updateTool(id: string, change: Partial<Tool>) { setSettings(s => ({ ...s, tools: s.tools.map(t => t.id === id ? { ...t, ...change } : t) })) }
  async function detect(t: Tool) {
    setBusy(t.id)
    try { const result = await request('POST', '/api/tools/detect', t); updateTool(t.id, { executable: result.executable }); setToolInfo(s => ({ ...s, [t.id]: result.version })) }
    catch (e) { setToolInfo(s => ({ ...s, [t.id]: (e as Error).message })) }
    finally { setBusy('') }
  }
  return <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) close() }}>
    <section className="settings-dialog" role="dialog" aria-modal="true" aria-label="工作台设置">
      <aside className="settings-nav"><div className="settings-heading"><span className="brand-mark small">◈</span><b>工作台设置</b></div><span className="eyebrow">连接你的创作工具</span>
        {[['install', HardDrive, '依赖与安装'], ['engines', Server, '后台引擎'], ['models', Server, '模型 API'], ['agent', Terminal, '本地 Agent'], ['voice', Plug, '本地音频'], ['tools', Terminal, 'CLI 与工具'], ['comfy', Plug, '本地工作流'], ['storage', HardDrive, '项目与存储'], ['runtime', Terminal, '日志与更新']].map(([key, Icon, label]) => { const I = Icon as typeof Server; return <button key={String(key)} disabled={!!busy} className={tab === key ? 'active' : ''} onClick={() => { setTab(String(key)); setFeedback(null) }}><I size={17}/>{String(label)}<ChevronRight size={14}/></button> })}
        <div className="settings-nav-note"><span className="status-dot"/>本地工作台<br/><small>项目和素材保存在这台电脑</small></div>
      </aside>
      <div className="settings-content"><header><div><h2>{tab === 'runtime' ? '日志与更新' : tab === 'install' ? '依赖与安装' : tab === 'engines' ? '后台引擎' : tab === 'agent' ? '本地 Agent' : tab === 'voice' ? '本地音频' : tab === 'models' ? '模型 API' : tab === 'tools' ? 'CLI 与工具' : tab === 'comfy' ? '本地工作流' : '项目与存储'}</h2><p>{tab === 'runtime' ? '查看任务运行记录、导出诊断日志和版本说明。' : tab === 'install' ? '检测现有环境，按需要安装后台和模型。' : tab === 'engines' ? '按需开启本地图片、视频、音乐与语音服务。' : tab === 'agent' ? '检测并连接本机的 Codex 或 Claude Code。' : tab === 'voice' ? '连接 VoiceStudio，复用本地语音模型。' : tab === 'models' ? '接入你自己的模型，在两种创作模式中共用。' : tab === 'tools' ? '连接本机工具，让创作入口保持统一。' : tab === 'comfy' ? '连接 ComfyUI，复用本地图片、视频与音乐工作流。' : '创作过程随项目保存，素材原文件独立存放。'}</p></div><button className="icon-button" aria-label="关闭设置" onClick={close}><X size={20}/></button></header>
      <div className="settings-body">
      {tab === 'runtime' && <RuntimeSettings/>}
      {tab === 'install' && <InstallSettings navigate={setTab}/>}
      {tab === 'engines' && <EngineSettings/>}
      {tab === 'agent' && <AgentSettings value={settings.agent} change={agent=>setSettings(s=>({...s,agent}))} onBusy={value=>setBusy(value?'agent':'')}/>}
      {tab === 'voice' && <VoiceSettings providers={settings.providers} change={providers=>setSettings(s=>({...s,providers}))} onBusy={value=>setBusy(value?'voice':'')}/>}
      {tab === 'models' && <>
        <div className="provider-list">{settings.providers.map(p => <button key={p.id} className={'provider-tab ' + (selected === p.id ? 'selected' : '')} onClick={() => { setSelected(p.id); setFeedback(null) }}><span className={'status-dot ' + (p.enabled ? '' : 'muted')}/>{p.name || '未命名服务'}</button>)}<button className="provider-tab add" onClick={() => addProvider()}><Plus size={16}/>添加服务</button></div>
        {!provider ? <div className="provider-empty"><div className="empty-symbol"><Server size={27}/></div><h3>模型，由你选择</h3><p>填入服务地址、API Key 与模型 ID。<br/>可以同时保存多个服务，按创作需求切换。</p><div className="provider-presets"><button onClick={() => addProvider('openai-image')}><span>图像模型</span><small>OpenAI 兼容图片接口</small><Plus size={16}/></button><button onClick={() => addProvider('openai-chat')}><span>文本模型</span><small>Chat Completions · 流式文本</small><Plus size={16}/></button><button onClick={() => addProvider('http-task')}><span>视频 / 自定义</span><small>配置提交、轮询与结果映射</small><Plus size={16}/></button></div></div> : <div className="provider-form" key={provider.id}>
          <div className="form-row"><label>服务名称<input aria-label="服务名称" value={provider.name} onChange={e => updateProvider({ name: e.target.value })} placeholder="例如：我的图像 API"/></label><label>接口协议<select aria-label="接口协议" value={provider.protocol} onChange={e => updateProvider({ protocol: e.target.value as Provider['protocol'], ...(e.target.value === 'http-task' ? {adapter:provider.adapter||structuredClone(defaultAdapter)}:{}) })}><option value="openai-image">OpenAI 兼容 · 图片生成</option><option value="openai-chat">OpenAI 兼容 · 文本生成</option><option value="openai-speech">OpenAI 兼容 · 语音合成</option><option value="voicestudio">VoiceStudio · 本地语音</option><option value="comfyui">ComfyUI · 本地工作流</option><option value="http-task">HTTP 任务 · 图片 / 视频 / 音频</option><option value="custom">其他协议（仅登记）</option></select></label></div>
          <label>API 服务地址<input aria-label="API 服务地址" value={provider.baseUrl} onChange={e => updateProvider({ baseUrl: e.target.value })} placeholder="https://你的服务地址/v1" spellCheck={false}/><small>{provider.protocol==='comfyui'?'填写本机根地址；工作流与映射在“本地工作流”页设置。':provider.protocol==='voicestudio'?'填写本机服务根地址；可在“本地音频”检测模型与音色。':'填写包含版本前缀的 Base URL；连接测试读取 /models，不产生生成费用。'}</small></label>
          {!['voicestudio','comfyui'].includes(provider.protocol)&&<label>API Key <span className="label-extra"><KeyRound size={12}/>{settings.secretStorage || '仅本次会话'}</span><input aria-label="API Key" type="password" autoComplete="off" value={provider.apiKey || ''} onChange={e => updateProvider({ apiKey: e.target.value, clearKey: false })} placeholder={provider.hasKey && !provider.clearKey ? '已设置，留空保留原密钥' : '输入 API Key（本机无鉴权服务可留空）'}/>{provider.hasKey && <button className="text-button" onClick={() => updateProvider({ apiKey: '', clearKey: true, hasKey: false })}>清除已保存的密钥</button>}</label>}
          <label>可用模型 ID<textarea aria-label="可用模型 ID" rows={4} value={provider.models.join('\n')} onChange={e => updateProvider({ models: e.target.value.split('\n') })} placeholder={'每行一个，例如：\ngpt-image-1\n你的服务商模型 ID'}/><small>{provider.protocol==='comfyui'?'这里的名称用于选择工作流，节点内模型保持 API JSON 原值。':'使用服务商实际支持的模型 ID；通过连接测试可读取模型列表。'}</small></label>
          {provider.protocol === 'openai-chat' && <div className="notice">通过 /chat/completions 生成文本，支持角色指令、温度、输出上限和流式接收。可以连接 LLM 与图片节点，传递生成的提示词。</div>}
          {provider.protocol === 'openai-chat' && <label className="check-label"><input type="checkbox" checked={!!provider.vision} onChange={e=>updateProvider({vision:e.target.checked})}/>此服务支持图片理解（image_url）</label>}
          {provider.protocol === 'openai-image' && <label className="check-label"><input type="checkbox" checked={!!provider.imageEdit} onChange={e=>updateProvider({imageEdit:e.target.checked})}/>此服务支持 /images/edits 参考图与 PNG 遮罩</label>}
          {provider.protocol === 'voicestudio' && <div className="notice">本地 WAV 配音服务。可在“本地音频”页重新检测并更新模型与音色。</div>}{provider.protocol === 'openai-speech' && <div className="notice">通过 /audio/speech 合成 MP3，音色 ID 在创作栏填写。只接收文本，参考素材不发送。</div>}
          {provider.protocol === 'http-task' && <AdapterEditor key={provider.id} value={provider.adapter||defaultAdapter} change={adapter=>updateProvider({adapter})}/>}
          {provider.protocol === 'custom' && <div className="notice">此类型目前支持配置和连接测试，执行适配将在后续接入。画布与瀑布流可先保存待执行任务。</div>}
          <div className="provider-actions"><label className="check-label"><input type="checkbox" checked={provider.enabled} onChange={e => updateProvider({ enabled: e.target.checked })}/>启用此服务</label><button className="button" disabled={!!busy || !provider.baseUrl} onClick={testProvider}>{busy === 'test' ? <Loader2 className="spin" size={15}/> : <Plug size={15}/>}测试连接</button><button className="icon-button danger" aria-label="移除当前服务" onClick={() => { setSettings(s => ({ ...s, providers: s.providers.filter(p => p.id !== selected) })); setSelected('') }}><Trash2 size={17}/></button></div>
        </div>}
      </>}
      {tab === 'tools' && <div className="tools-list">{settings.tools.map(t => <article className="tool-card" key={t.id}><div className="tool-title"><span className="tool-logo"><Terminal size={23}/></span><div><h3>{t.name}</h3><p>{t.id === 'dreamina' ? '检测本机 Dreamina CLI，复用工具自身的登录环境' : '通过可执行文件路径登记本机工具'}</p></div><label className="check-label"><input type="checkbox" aria-label={'启用' + t.name} checked={t.enabled} onChange={e => updateTool(t.id, { enabled: e.target.checked })}/>启用</label></div><label>可执行文件路径<input aria-label={t.name + '路径'} value={t.executable} onChange={e => updateTool(t.id, { executable: e.target.value })} placeholder={t.id === 'dreamina' ? '自动检测 ~/bin/dreamina.exe 或手动填写路径' : 'C:\\tools\\工具.exe'}/></label><div className="tool-buttons"><button className="button" disabled={!!busy} onClick={() => detect(t)}>{busy === t.id ? <Loader2 size={15} className="spin"/> : <Check size={15}/>}检测安装</button>{t.id === 'dreamina' && <a className="button ghost" href="https://jimeng.jianying.com/ai-tool/install" target="_blank" rel="noreferrer">安装与授权入口<ExternalLink size={14}/></a>}</div>{toolInfo[t.id] && <pre className="tool-result">{toolInfo[t.id]}</pre>}<p className="fine-print">{t.id === 'dreamina' ? '支持文生图、参考图编辑、文生视频与首尾帧视频。先预览命令，再由你确认提交；自动查询并下载结果。使用 CLI 自身的授权环境。' : '当前登记路径并检测版本；后续为此工具添加专用执行适配器。'}</p></article>)}<button className="button ghost" onClick={() => setSettings(s => ({ ...s, tools: [...s.tools, { id: crypto.randomUUID(), name: '自定义 CLI ' + s.tools.length, executable: '', enabled: true }] }))}><Plus size={16}/>添加其他 CLI 工具</button></div>}
      {tab === 'comfy' && <ComfySettings providers={settings.providers} baseUrl={settings.comfyUrl} change={(providers,comfyUrl)=>setSettings(s=>({...s,providers,comfyUrl}))} onBusy={value=>setBusy(value?'comfy':'')}/>}
      {tab === 'storage' && <div className="storage-panel"><HardDrive size={32}/><h3>你的创作，留在本地</h3><label>当前数据目录<input readOnly value={dataDir}/></label><p>项目保存在 studio.json，图片与视频独立存放在 assets 文件夹。备份时复制整个数据目录即可。</p><div className="notice">{settings.secretStorage === '系统加密' ? '桌面端 API Key 使用 Windows 系统加密保存，不写入项目文件。' : '浏览器预览中的 API Key 仅在当前服务进程内保存，重启后需要重新填写。桌面版支持系统加密保存。'}</div><div className="storage-stat"><span>{useStudio.getState().projects.length}<small>本地项目</small></span><span>{useStudio.getState().assets.length}<small>素材文件</small></span><span>自动<small>项目保存</small></span></div></div>}
      </div>{feedback && <div role="status" className={'settings-feedback ' + (feedback.ok ? 'success' : 'error')}>{feedback.text}</div>}
      <footer>{['install','engines','runtime'].includes(tab)?<><span>{tab==='runtime'?'日志操作立即生效':'安装与后台操作独立保存'}</span><button className="button" onClick={close}>完成</button></>:<><span>更改在保存后生效</span><button className="button ghost" onClick={close}>取消</button><button className="button primary" onClick={save} disabled={!!busy}>{busy === 'save' && <Loader2 size={15} className="spin"/>}保存设置</button></>}</footer></div>
    </section>
  </div>
}
