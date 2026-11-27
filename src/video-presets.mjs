import {pikaVideoWorkflow,piVideoWorkflow} from './video-workflow.mjs'
export function videoPresets(baseUrl='http://127.0.0.1:8189'){
 return [
  ['pika','Pika 六步 · 节省显存',pikaVideoWorkflow(true)],
  ['pika-standard','Pika 六步 · 标准',pikaVideoWorkflow()],
  ['pi4','pi-H3 四步 · 实验',piVideoWorkflow(4)],
  ['pi2','pi-H3 两步 · 实验',piVideoWorkflow(2)],
 ].map(([key,name,comfy])=>({id:'comfy-h3-video-'+key,name:'MiniMax H3 视频 · '+name,models:['MiniMax H3 视频 · '+name],protocol:'comfyui',baseUrl,enabled:true,imageEdit:true,comfy}))
}
