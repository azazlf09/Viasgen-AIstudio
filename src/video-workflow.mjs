export function pikaVideoWorkflow(lowVram=false){
 const config={kind:'video',video:{engine:'pika-h3',conditioningNodeId:'5',createNodeId:'13'},pixels:399360,bindings:{prompt:{nodeId:'5',input:'prompt'},width:{nodeId:'5',input:'width'},height:{nodeId:'5',input:'height'},seed:{nodeId:'8',input:'noise_seed'},images:[]},outputNodes:['14'],workflow:{
  '1':{class_type:'UNETLoader',inputs:{unet_name:'minimax_h3_fl2va_pruned_int8_convrot.safetensors',weight_dtype:'default'}},
  '2':{class_type:'CLIPLoader',inputs:{clip_name:'qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors',type:'minimax',device:'default'}},
  '3':{class_type:'VAELoader',inputs:{vae_name:'minimax_h3_video_vae_int8_convrot.safetensors'}},
  '4':{class_type:'VAELoader',inputs:{vae_name:'minimax_h3_audio_vae_fp32.safetensors'}},
  '5':{class_type:'MiniMaxH3ImageToVideo',inputs:{clip:['2',0],vae:['3',0],prompt:'',width:832,height:480,length:124}},
  '6':{class_type:'LoraLoaderModelOnly',inputs:{model:['1',0],lora_name:'pika_h3_flex_fl2va_v1_bf16.safetensors',strength_model:1}},
  '7':{class_type:'BasicGuider',inputs:{model:['6',0],conditioning:['5',0]}},
  '8':{class_type:'RandomNoise',inputs:{noise_seed:0}},
  '9':{class_type:'KSamplerSelect',inputs:{sampler_name:'lcm'}},
  '10':{class_type:'ManualSigmas',inputs:{sigmas:'1.0, 0.972973, 0.923077, 0.8, 0.571429, 0.333333, 0.0'}},
  '11':{class_type:'SamplerCustomAdvanced',inputs:{noise:['8',0],guider:['7',0],sampler:['9',0],sigmas:['10',0],latent_image:['5',1]}},
  '12':{class_type:'VAEDecode',inputs:{samples:['11',0],vae:['3',0]}},
  '15':{class_type:'VAEDecodeAudio',inputs:{samples:['11',0],vae:['4',0]}},
  '13':{class_type:'CreateVideo',inputs:{images:['12',0],audio:['15',0],fps:24}},
  '14':{class_type:'SaveVideo',inputs:{video:['13',0],filename_prefix:'Viasgen/Pika-H3',format:'mp4','format.codec':'h264'}}
 }}
 if(lowVram){config.workflow['16']={class_type:'MiniMaxLowVRAMAttention',inputs:{model:['6',0],head_chunks:4}};config.workflow['7'].inputs.model=['16',0]}
 return config
}
export function videoDimensions(ratio='16:9',resolution='480p'){
 const r=ratio.split(':').map(Number),short=resolution==='768p'?768:480,long=resolution==='768p'?1344:832
 if(ratio==='16:9')return [long,short]
 if(ratio==='9:16')return [short,long]
 if(ratio==='1:1')return [short,short]
 return r[0]>=r[1]?[Math.round(short*r[0]/r[1]/32)*32,short]:[short,Math.round(short*r[1]/r[0]/32)*32]
}
export const videoFrames=seconds=>{const n=Math.max(5,Math.round(seconds*24));return n+(5-n%17+17)%17}

export function piVideoWorkflow(steps=4){
 if(![2,4].includes(steps))throw Error('pi-H3 只支持两步或四步')
 const c=pikaVideoWorkflow(),g=c.workflow;c.video.engine='pi-h3';c.video.steps=steps
 g['6']={class_type:'Load LakonLab Adapter',inputs:{model:['1',0],adapter_name:`pi_h3_${steps}step_dwd_adapter_int8_convrot.safetensors`,adapter_strength:1}}
 g['16']={class_type:'MiniMaxH3SigmaShift',inputs:{model:['6',0],shift_video:12,shift_audio:3}}
 g['7'].inputs.model=['16',0];g['9'].inputs.sampler_name='euler'
 g['10']={class_type:'pi-Flow Scheduler',inputs:{model:['16',0],steps,min_raw_t:0,max_raw_t:steps===2?.93:.96,final_step_size_scale:.6}}
 g['12']={class_type:'DWD Decode',inputs:{samples:['11',0]}}
 g['14'].inputs.filename_prefix='Viasgen/pi-H3-'+steps
 return c
}

export function detectVideoWorkflow(graph){
 const entries=Object.entries(graph),find=type=>entries.filter(([,n])=>n.class_type===type)
 const conditions=find('MiniMaxH3ImageToVideo'),creates=find('CreateVideo'),noise=find('RandomNoise')
 if(conditions.length!==1||creates.length!==1||noise.length!==1)return
 const pi=find('Load LakonLab Adapter'),scheduler=find('pi-Flow Scheduler')
 const steps=scheduler[0]?.[1].inputs.steps
 const isPi=pi.some(([,n])=>/^pi_h3_[24]step_dwd_adapter/.test(n.inputs.adapter_name||''))&&[2,4].includes(steps)
 const isPika=find('LoraLoaderModelOnly').some(([,n])=>/pika_h3_flex_fl2va/.test(n.inputs.lora_name||''))
 if(isPi===isPika)return
 const id=conditions[0][0]
 return {video:{engine:isPi?'pi-h3':'pika-h3',...(isPi?{steps}:{}),conditioningNodeId:id,createNodeId:creates[0][0]},bindings:{prompt:{nodeId:id,input:'prompt'},width:{nodeId:id,input:'width'},height:{nodeId:id,input:'height'},seed:{nodeId:noise[0][0],input:'noise_seed'},images:[]}}
}
