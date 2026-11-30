import {qwen21Workflow} from './qwen-workflow.mjs'
import {videoPresets} from './video-presets.mjs'
const node=(class_type,inputs)=>({class_type,inputs})
const binding=(nodeId,input)=>({nodeId,input})

export function h3ImageWorkflow(expansion=false){
 const workflow={
  '1':node('UNETLoader',{unet_name:'minimax_h3_image_pruned_w4a8.safetensors',weight_dtype:'default'}),
  '2':node('CLIPLoader',{clip_name:'qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors',type:'minimax',device:'default'}),
  '3':node('VAELoader',{vae_name:'minimax_h3_image_vae_fp16.safetensors'}),
  '5':node('MiniMaxH3ImageConditioning',{clip:['2',0],vae:['3',0],prompt:'',width:1024,height:1024}),
  '8':node('VAEDecode',{samples:['27',0],vae:['3',0]}),
  '9':node('SaveImage',{images:['8',0],filename_prefix:'Viasgen/H3-Image'}),
  '27':node('SamplerCustomAdvanced',{noise:['28',0],guider:['29',0],sampler:['36',0],sigmas:['30',0],latent_image:['5',1]}),
  '28':node('RandomNoise',{noise_seed:0}),
  '29':node('BasicGuider',{model:['38',0],conditioning:['5',0]}),
  '30':node('BasicScheduler',{model:['38',0],scheduler:'simple',steps:6,denoise:1}),
  '36':node('KSamplerSelect',{sampler_name:'euler'}),
  '38':node('Power Lora Loader (rgthree)',{model:['1',0]})
 }
 if(expansion){
  workflow['11']=node('CLIPLoader',{clip_name:'qwen3.5_9b_w4a8_gptq.safetensors',type:'minimax',device:'default'})
  workflow['13']=node('PrimitiveStringMultiline',{value:''})
  workflow['15']=node('TextGenerateV2',{clip:['11',0],prompt:['13',0],system_prompt:'Expand the image request faithfully into a clear English visual description. Preserve requested subjects, counts, composition and quoted text. Do not add unrelated objects. Output only a JSON object with one key: expanded_caption.',max_length:8096,sampling_mode:'on','sampling_mode.temperature':1,'sampling_mode.top_k':20,'sampling_mode.top_p':0.95,'sampling_mode.min_p':0,'sampling_mode.repetition_penalty':1,'sampling_mode.presence_penalty':0,'sampling_mode.seed':0,thinking:false,use_default_template:true,mtp:'auto'})
  workflow['21']=node('JsonExtractString',{json_string:['15',0],key:'expanded_caption'})
  workflow['5'].inputs.prompt=['21',0]
 }
 return {workflow,bindings:{prompt:binding(expansion?'13':'5',expansion?'value':'prompt'),seed:binding('28','noise_seed'),width:binding('5','width'),height:binding('5','height'),images:[]},outputNodes:['9'],pixels:1048576,loraNodeId:'38',h3References:{conditioningNodeId:'5',...(expansion?{expansionNodeId:'15'}:{})}}
}

export function musicWorkflow(engine){
 const yue=engine==='yue2',ace=engine==='ace-step15'
 if(![ 'ace-step15','yue2','minimax-music3'].includes(engine))throw Error('未知音乐模板')
 const workflow={
  '1':ace||yue?node('CheckpointLoaderSimple',{ckpt_name:ace?'ace_step_1.5_turbo_aio.safetensors':'yue2_3b_int8_convrot.safetensors'}):node('UNETLoader',{unet_name:'minimax_music3_dit_int8_convrot.safetensors',weight_dtype:'default'}),
  '5':node('ConditioningZeroOut',{conditioning:['4',0]}),
  '7':node('KSampler',{model:['1',0],positive:['4',0],negative:['5',0],latent_image:['6',0],seed:0,steps:ace?8:yue?32:30,cfg:ace||yue?1:1.7,sampler_name:yue?'dpm_2':'euler',scheduler:yue?'sgm_uniform':'simple',denoise:1}),
  '8':node('VAEDecodeAudio',{samples:['7',0],vae:ace||yue?['1',2]:['3',0]}),
  '9':node('SaveAudioAdvanced',{audio:['8',0],filename_prefix:'Viasgen/'+engine,format:'flac',quality:'V0'})
 }
 if(ace){
  workflow['4']=node('TextEncodeAceStepAudio1.5',{clip:['1',1],tags:'',lyrics:'',seed:0,bpm:120,duration:30,timesignature:'4',language:'unknown',keyscale:'C major',generate_audio_codes:true,cfg_scale:2,temperature:.85,top_p:.9,top_k:0,min_p:0})
  workflow['6']=node('EmptyAceStep1.5LatentAudio',{seconds:30,batch_size:1})
  workflow['10']=node('ModelSamplingAuraFlow',{model:['1',0],shift:3});workflow['7'].inputs.model=['10',0]
 }else if(yue){
  workflow['3']=node('YuE2GenerateABC',{clip:['1',1],style:'',lyrics:'',seed:0,mode:'full',max_abc_tokens:8192,temperature:.7,top_p:.9,top_k:30,repetition_penalty:1.005,penalty_window:100})
  workflow['4']=node('YuE2GenerateMusic',{clip:['1',1],style:'',lyrics:'',abc:['3',0],seed:0,mode:'full',max_duration:30,temperature:1,top_p:.95,top_k:100,repetition_penalty:1.2,cfg_scale:1})
  workflow['6']=node('EmptyYuE2LatentAudio',{seconds:['4',1],batch_size:1})
 }else{
  workflow['2']=node('CLIPLoader',{clip_name:'minimax_music3_text_encoder_pruned_int8_convrot.safetensors',type:'minimax',device:'default'})
  workflow['3']=node('VAELoader',{vae_name:'minimax_music3_dav.safetensors'})
  workflow['4']=node('MiniMaxMusic3TextEncode',{clip:['2',0],caption:'',lyrics:'',seed:0,max_duration:30,cfg_scale:1.7,top_k:50})
  workflow['6']=node('EmptyMiniMaxMusic3LatentAudio',{seconds:['4',1],batch_size:1})
 }
 return {kind:'audio',workflow,bindings:{prompt:binding('4',ace?'tags':yue?'style':'caption'),seed:binding('7','seed'),images:[]},outputNodes:['9'],pixels:1048576,music:{engine,conditioningNodeId:'4',latentNodeId:'6',...(yue?{abcNodeId:'3'}:{})}}
}

export function builtinWorkflows(baseUrl='http://127.0.0.1:8189'){
 const entry=(id,name,group,comfy,models,plugins=[],note='')=>({id,name,group,models,plugins,note,provider:{id,name,models:[name],protocol:'comfyui',baseUrl,enabled:true,imageEdit:!!(comfy.h3References||comfy.qwenReferences||comfy.video),comfy}})
 return [
  entry('comfy-h3-raw','MiniMax-H3 · 原始提示词','图片',h3ImageWorkflow(),['h3'],['rgthree'],'多参、LoRA；描述原样传入。'),
  entry('comfy-h3-expansion','MiniMax-H3 · 自动扩写','图片',h3ImageWorkflow(true),['h3'],['rgthree'],'内置自编扩写提示词；多参、LoRA。不会替换已有扩写配置。'),
  entry('comfy-qwen-image21','Qwen-Image-2.1 · 本地','图片',qwen21Workflow(),['qwen21'],['rgthree'],'0～10 张参考；Qwen Research License 的商用限制请先核对。'),
  entry('comfy-ace-step15','ACE-Step 1.5 · 本地音乐','音乐',musicWorkflow('ace-step15'),['ace']),
  entry('comfy-yue2','YuE2 · 本地歌曲','音乐',musicWorkflow('yue2'),['yue2'],[],'当前为歌曲；模型商业使用条件请先核对。'),
  entry('comfy-minimax-music3','MiniMax Music 3 · 本地音乐','音乐',musicWorkflow('minimax-music3'),['minimax'],[],'时长为上限，模型可能提前结束。'),
  ...videoPresets(baseUrl).map(p=>entry(p.id,p.name,'视频',p.comfy,p.comfy.video.engine==='pi-h3'?['h3video','pih3']:['h3video'],p.comfy.video.engine==='pi-h3'?['piflow']:p.id.endsWith('standard')?[]:['kj'],'从 480p / 5 秒开始；高清在视频高级选项中开启。'))
 ]
}
