export const powerLoraClass = 'Power Lora Loader (rgthree)'
export function workflowLoras(config) {
  const inputs = config?.workflow?.[config.loraNodeId]?.inputs || {}
  return Object.entries(inputs).filter(([key]) => /^lora_/i.test(key)).map(([,v]) => ({name:v?.lora,enabled:v?.on,strength:v?.strength,...(v?.strengthTwo != null ? {clipStrength:v.strengthTwo} : {})}))
}
export function loraError(loras, provider, kind = 'image') {
  if (loras === undefined) return ''
  if (kind !== 'image' || provider?.protocol !== 'comfyui' || !provider.comfy?.loraNodeId) return '当前服务未配置本地 LoRA 入口'
  if (!Array.isArray(loras) || loras.length > 10) return '最多添加 10 个 LoRA'
  for (const l of loras) {
    if (!l || typeof l.name !== 'string' || !l.name.trim() || l.name.length > 500 || /(^[/\\]|^[a-z]:|(^|[/\\])\.\.([/\\]|$)|[\x00-\x1f])/i.test(l.name)) return '请选择有效的本地 LoRA 文件'
    if (typeof l.enabled !== 'boolean') return 'LoRA 开关无效'
    if (![l.strength,...(l.clipStrength === undefined ? [] : [l.clipStrength])].every(n => typeof n === 'number' && Number.isFinite(n) && n >= -10 && n <= 10)) return 'LoRA 强度须为 -10～10 的数值'
    if (l.clipStrength !== undefined && !provider.comfy.workflow[provider.comfy.loraNodeId]?.inputs.clip) return '此 LoRA 入口未连接 CLIP，不能设置文本编码器强度'
  }
  if (new Set(loras.map(l=>l.name.replaceAll('\\','/'))).size !== loras.length) return '同一 LoRA 请勿重复添加'
  return ''
}
export function applyLoras(graph, config, loras) {
  if (loras === undefined || !config.loraNodeId) return
  const inputs = graph[config.loraNodeId].inputs
  for (const key of Object.keys(inputs)) if (/^lora_/i.test(key)) delete inputs[key]
  loras.forEach((l,i) => {inputs[`lora_${i+1}`] = {on:l.enabled,lora:l.name,strength:l.strength,strengthTwo:l.clipStrength ?? null}})
}
