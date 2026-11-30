import fs from 'node:fs'
import {builtinWorkflows} from '../src/builtin-workflows.mjs'
import {catalog} from './install-recipes.mjs'
import {plugins} from './install-plugins.mjs'
import {comfyUrl,normalizeComfy,inspectComfy} from './comfy.mjs'

export function workflowLibrary(baseUrl){
 const items=builtinWorkflows(baseUrl)
 const experiments=[
  ['pika-two-low','Pika 4＋2 二采 · Low VRAM',['h3video','latent3d'],['kj','upscaler'],'先生成再将结果交给 Relay；此入口只导出实验图。'],
  ['hybrid-two','Dasiwa Hybrid＋TaoMate 二采',['latent3d'],['upscaler'],'还需要 Dasiwa Hybrid 和 TaoMate LoRA；这两份权重未纳入自动下载。'],
  ['base20','H3 基础 20 步对照',['h3video'],[],'不加载加速 LoRA，适合对照测试。'],
  ['ref-two','Ref2VA · 双图参考',['ref2va'],['kj'],'需 Ref2VA 专用底模和 Pika Ref2VA LoRA；不能用 FL2VA 替代。请在 ComfyUI 上传两张图片。'],
  ['ref-none','Ref2VA · 无参考对照',['ref2va'],['kj'],'与双图实验配对；需要同一组 Ref2VA 权重。'],
  ['relay','RelayVSR · 2× 高清',['relay2'],[],'工作台已有入口：视频高级选项 / 结果更多菜单。导出后在 ComfyUI 替换输入视频。']
 ]
 for(const [key,name,models,requiredPlugins,note] of experiments){
  const workflow=JSON.parse(fs.readFileSync(new URL('../docs/examples/video-lab/'+key+'-api.json',import.meta.url),'utf8'))
  items.push({id:'lab-'+key,name,group:key==='relay'?'高清':'实验',models,plugins:requiredPlugins,note,workflow,exportOnly:true})
 }
 return items.map(item=>({...item,requirements:{files:[...new Set(Object.values(item.provider?.comfy.workflow||item.workflow).flatMap(n=>Object.entries(n.inputs).filter(([key,value])=>['ckpt_name','unet_name','clip_name','vae_name','lora_name','adapter_name','model_name'].includes(key)&&typeof value==='string').map(([,value])=>value)))],models:item.models.map(id=>({id,name:catalog.models.find(m=>m.id===id)?.name||id})),plugins:item.plugins.map(id=>({id,name:plugins.find(p=>p.id===id)?.name||id}))}}))
}
export function registerWorkflowLibrary(app){
 app.get('/api/workflow-library',(_req,res)=>res.json(workflowLibrary().map(({provider,workflow,...item})=>item)))
 app.get('/api/workflow-library/:id/export',(req,res)=>{
  const item=workflowLibrary().find(i=>i.id===req.params.id);if(!item)return res.status(404).json({error:'找不到内置工作流'})
  res.attachment(item.id+'-api.json').json(item.provider?.comfy.workflow||item.workflow)
 })
 app.post('/api/workflow-library/:id/check',async(req,res)=>{
  const baseUrl=comfyUrl(req.body.baseUrl),item=workflowLibrary(baseUrl).find(i=>i.id===req.params.id)
  if(!item)return res.status(404).json({error:'找不到内置工作流'})
  const comfy=item.provider?normalizeComfy(item.provider.comfy):null
  const result=await inspectComfy(baseUrl,comfy?.workflow||item.workflow)
  res.json({...result,exportOnly:!!item.exportOnly,provider:result.ok&&comfy?{...item.provider,comfy}:undefined})
 })
}
