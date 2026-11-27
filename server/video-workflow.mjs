import {videoDimensions,videoFrames} from '../src/video-workflow.mjs'
export function normalizeVideo(value,graph,reachable,bindings){
 if(!value)return undefined
 const conditioningNodeId=String(value.conditioningNodeId||''),createNodeId=String(value.createNodeId||'')
 if(!['pika-h3','pi-h3'].includes(value.engine)||graph[conditioningNodeId]?.class_type!=='MiniMaxH3ImageToVideo'||graph[createNodeId]?.class_type!=='CreateVideo'||![conditioningNodeId,createNodeId].every(id=>reachable.has(id)))throw Error('视频模板需要已连接的 H3 条件和 CreateVideo 节点')
 if(['prompt','width','height'].some(k=>bindings[k]?.nodeId!==conditioningNodeId||bindings[k]?.input!==k))throw Error('视频提示词与尺寸映射必须指向 H3 条件节点')
 if(graph[conditioningNodeId].inputs.first_frame||graph[conditioningNodeId].inputs.last_frame||bindings.images.length)throw Error('动态首尾帧模板不能预置参考图')
 if(value.engine==='pi-h3'&&![2,4].includes(value.steps))throw Error('pi-H3 步数无效')
 return {engine:value.engine,...(value.engine==='pi-h3'?{steps:value.steps}:{}),conditioningNodeId,createNodeId}
}
export function validateVideo(config,job,inputs){
 if(!config.video)return
 if(!Number.isInteger(job.duration)||job.duration<5||job.duration>15)throw Error('本地 H3 视频时长需为 5～15 秒整数')
 if(!['480p','768p'].includes(job.resolution))throw Error('本地 H3 视频支持 480p 或 768p')
 if(job.sizeMode==='custom')throw Error('视频暂使用比例与分辨率预设')
 if(inputs.length>2||inputs.some(a=>!a.mime?.startsWith('image/')))throw Error('首尾帧最多两张图片')
 if(!['1:1','16:9','9:16','4:3','3:4','3:2','2:3'].includes(job.ratio))throw Error('视频比例无效')
}
export function applyVideo(graph,config,job,uploaded){
 if(!config.video)return
 const {conditioningNodeId,createNodeId}=config.video,c=graph[conditioningNodeId].inputs,[width,height]=videoDimensions(job.ratio,job.resolution)
 Object.assign(c,{prompt:job.prompt,width,height,length:videoFrames(job.duration)})
 graph[createNodeId].inputs.fps=24
 uploaded.forEach((filename,i)=>{let id='studio_frame_'+i;while(graph[id])id+='_';graph[id]={class_type:'LoadImage',inputs:{image:filename}};c[i===0?'first_frame':'last_frame']=[id,0]})
 job.videoRun={engine:config.video.engine,requestedSeconds:job.duration,frames:c.length,fps:24,seconds:c.length/24,width,height,steps:config.video.steps||6}
}
