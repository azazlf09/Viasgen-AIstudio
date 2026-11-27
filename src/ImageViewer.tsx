import {useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {X,Plus,Minus,Maximize,Download} from 'lucide-react'
import type {Asset} from './types'
import './image-viewer.css'

export default function ImageViewer({asset,close,onDetails}:{asset:Asset;close:()=>void;onDetails:()=>void}) {
  const root=useRef<HTMLDivElement>(null),stage=useRef<HTMLDivElement>(null),drag=useRef<{x:number;y:number;left:number;top:number}|null>(null)
  const [size,setSize]=useState({width:0,height:0}),[view,setView]=useState({width:window.innerWidth,height:window.innerHeight-100})
  const [scale,setScale]=useState<number|null>(null),[offset,setOffset]=useState({x:0,y:0}),[error,setError]=useState('')
  const fit=size.width?Math.min(1,(view.width-40)/size.width,(view.height-40)/size.height):1
  const zoom=scale??fit
  function reset(){setScale(null);setOffset({x:0,y:0})}
  function zoomBy(factor:number){setScale(Math.max(.02,Math.min(16,zoom*factor)))}
  useEffect(()=>{
    const previous=document.activeElement as HTMLElement|null,element=root.current
    root.current?.focus()
    const observer=new ResizeObserver(entries=>{const r=entries[0].contentRect;setView({width:r.width,height:r.height})})
    if(stage.current)observer.observe(stage.current)
    const key=(e:KeyboardEvent)=>{e.stopImmediatePropagation();if(e.key==='Escape'){e.preventDefault();close()}else if(e.key==='Tab'){const buttons=root.current?.querySelectorAll<HTMLElement>('button,a[href]');if(buttons?.length){const index=Array.from(buttons).indexOf(document.activeElement as HTMLElement);buttons[(index+(e.shiftKey?-1:1)+buttons.length)%buttons.length].focus();e.preventDefault()}}}
    window.addEventListener('keydown',key,true)
    return()=>{observer.disconnect();window.removeEventListener('keydown',key,true);if(element&&document.fullscreenElement===element)void document.exitFullscreen().catch(()=>{});previous?.focus()}
  },[])
  return createPortal(<div ref={root} tabIndex={-1} className="image-viewer" role="dialog" aria-modal="true" aria-label="全屏大图">
    <header><span title={asset.name}>{asset.name}</span><small>{size.width?`${size.width} × ${size.height}`:'加载中…'}</small><button aria-label="缩小图片" onClick={()=>zoomBy(1/1.25)}><Minus size={18}/></button><output aria-label="图片缩放比例">{Math.round(zoom*100)}%</output><button aria-label="放大图片" onClick={()=>zoomBy(1.25)}><Plus size={18}/></button><button onClick={reset}>适应窗口</button><button onClick={()=>{setScale(1);setOffset({x:0,y:0})}}>原始尺寸</button><button aria-label="切换屏幕全屏" title="切换屏幕全屏" onClick={async()=>{try{if(document.fullscreenElement===root.current)await document.exitFullscreen();else await root.current?.requestFullscreen()}catch{setError('当前环境不允许屏幕全屏，仍可使用窗口大图预览')}}}><Maximize size={18}/></button><button onClick={onDetails}>素材详情</button><a aria-label="下载原图" href={asset.url} download={asset.name}><Download size={18}/></a><button aria-label="关闭大图" onClick={close}><X size={21}/></button></header>
    <div ref={stage} className="image-viewer-stage" onWheel={e=>{e.stopPropagation();zoomBy(e.deltaY<0?1.12:1/1.12)}} onPointerDown={e=>{if(e.button!==0)return;e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX,y:e.clientY,left:offset.x,top:offset.y}}} onPointerMove={e=>{if(drag.current)setOffset({x:drag.current.left+e.clientX-drag.current.x,y:drag.current.top+e.clientY-drag.current.y})}} onPointerUp={()=>{drag.current=null}} onPointerCancel={()=>{drag.current=null}} onDoubleClick={()=>{if(scale===1)reset();else{setScale(1);setOffset({x:0,y:0})}}}>
      <img src={asset.url} alt={asset.name} draggable={false} onLoad={e=>setSize({width:e.currentTarget.naturalWidth,height:e.currentTarget.naturalHeight})} onError={()=>setError('图片加载失败，请检查素材文件是否仍然存在')} style={{width:size.width||undefined,height:size.height||undefined,transform:`translate(-50%,-50%) translate(${offset.x}px,${offset.y}px) scale(${zoom})`,visibility:size.width?'visible':'hidden'}}/>
    </div><footer>{error||'滚轮缩放 · 拖动查看 · 双击切换原始尺寸 · Esc 退出'}</footer>
  </div>,document.body)
}
