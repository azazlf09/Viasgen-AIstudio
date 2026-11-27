import type { Draft } from './types'

const presets = {
  '创作助手': '你是中文创作助手。结合输入内容完成用户要求，输出可直接使用的创作结果。信息不足时明确指出，不编造事实。',
  '提示词润色': '你是视觉创作提示词编辑。保留输入的主体与意图，补充构图、光线、材质、镜头与氛围。只输出完整可用的中文提示词，不要前言或解释。',
  '分镜编写': '你是影视分镜编剧。根据输入故事拆成连续镜头，用 Markdown 表格输出：镜号、景别、画面、运动、时长、声音。保持角色与场景一致，时长符合叙事节奏。'
}
export default function LLMOptions({ draft, change }: { draft:Draft; change:(p:Partial<Draft>)=>void }) {
  return <details className="llm-options"><summary>角色与输出设置 <span>{draft.maxTokens || 2048} tokens · {draft.stream === false ? '整段返回' : '流式输出'}</span></summary><div className="llm-presets">{Object.entries(presets).map(([name, prompt]) => <button type="button" key={name} onClick={() => change({systemPrompt:prompt})}>{name}</button>)}</div><label>角色指令<textarea aria-label="角色指令" value={draft.systemPrompt || ''} placeholder="定义模型的职责、风格和输出格式" onChange={e=>change({systemPrompt:e.target.value})}/></label><div className="llm-limits"><label>温度<input aria-label="温度" type="number" min="0" max="2" step="0.1" value={draft.temperature ?? .7} onChange={e=>change({temperature:Number(e.target.value)})}/></label><label>输出上限<input aria-label="输出上限" type="number" min="64" max="32768" value={draft.maxTokens ?? 2048} onChange={e=>change({maxTokens:Number(e.target.value)})}/></label><label className="check-label"><input type="checkbox" checked={draft.stream !== false} onChange={e=>change({stream:e.target.checked})}/>流式输出</label></div></details>
}
