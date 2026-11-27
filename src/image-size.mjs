export function supportsCustomSize(draft, provider) {
  return draft.kind === 'image' && provider?.protocol === 'comfyui' && !!provider.comfy?.bindings.width && !!provider.comfy?.bindings.height
}
export function sizeStep(provider) {
  const c=provider?.comfy
  if(c?.qwenReferences)return 32
  return ['width','height'].some(k=>['MiniMaxH3ImageConditioning','PH3ImageConditioning'].includes(c?.workflow?.[c?.bindings?.[k]?.nodeId]?.class_type)) ? 32 : 1
}
export function customSizeError(draft, provider) {
  if (draft.sizeMode !== 'custom') return ''
  if (!supportsCustomSize(draft,provider)) return '当前服务不支持自定义尺寸，请切回预设或选择已映射宽高的 ComfyUI 工作流'
  if (![draft.width,draft.height].every(n=>Number.isInteger(n)&&n>=32&&n<=16384)) return '宽度和高度须为 32～16384 的整数'
  if (draft.width*draft.height>33554432) return '总像素不能超过 33554432（约 32 MP）'
  const step=sizeStep(provider)
  if (draft.width%step || draft.height%step) return `当前工作流的宽高需为 ${step} 的倍数，可点击“一键对齐”`
  return ''
}
export function presetDimensions(draft, provider) {
  const [w,h]=(draft.ratio||'1:1').split(':').map(Number), pixels=provider?.comfy?.pixels||1048576
  return {width:Math.max(64,Math.round(Math.sqrt(pixels*w/h)/64)*64),height:Math.max(64,Math.round(Math.sqrt(pixels*h/w)/64)*64)}
}
export function imageSizeLabel(draft) {
  return draft.sizeMode==='custom' ? `${draft.width || '—'} × ${draft.height || '—'}` : draft.ratio
}
