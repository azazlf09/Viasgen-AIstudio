import type {Draft,Provider} from './types'
import {customSizeError,presetDimensions,sizeStep,supportsCustomSize} from './image-size.mjs'
import './image-size.css'

export default function ImageSizeOptions({draft,provider,change}:{draft:Draft;provider?:Provider;change:(value:Partial<Draft>)=>void}) {
  if (!supportsCustomSize(draft,provider)) return null
  const custom=draft.sizeMode==='custom',error=customSizeError(draft,provider),step=sizeStep(provider)
  return <div className="image-size-options">
    <label>分辨率模式<select aria-label="分辨率模式" value={custom?'custom':'preset'} onChange={e=>{const size=presetDimensions(draft,provider);change({sizeMode:e.target.value as 'custom'|'preset',width:draft.width||size.width,height:draft.height||size.height})}}><option value="preset">预设比例</option><option value="custom">自定义宽高</option></select></label>
    {custom&&<><div className="image-size-fields"><label>宽度（px）<input aria-label="自定义宽度" type="number" min={32} max={16384} step={1} value={draft.width??''} onChange={e=>change({width:e.target.value===''?undefined:Number(e.target.value)})}/></label><span>×</span><label>高度（px）<input aria-label="自定义高度" type="number" min={32} max={16384} step={1} value={draft.height??''} onChange={e=>change({height:e.target.value===''?undefined:Number(e.target.value)})}/></label></div>
      <div className="image-size-actions"><button type="button" onClick={()=>change({width:draft.height,height:draft.width})}>交换宽高</button>{step>1&&<button type="button" disabled={!draft.width||!draft.height} onClick={()=>change({width:Math.max(step,Math.min(16384,Math.round(draft.width!/step)*step)),height:Math.max(step,Math.min(16384,Math.round(draft.height!/step)*step))})}>一键对齐</button>}<small>{draft.width&&draft.height?`${(draft.width*draft.height/1000000).toFixed(2)} MP`:''}</small></div>
      <small>按填写的尺寸传入工作流{step>1?`，宽高需为 ${step} 的倍数`:''}；最大约 32 MP。</small>{error&&<p role="alert" className="image-size-error">{error}</p>}</>}
  </div>
}
