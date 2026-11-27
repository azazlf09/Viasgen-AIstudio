export function qwen21Workflow() {
  return {
    workflow: {
      '1':{class_type:'UNETLoader',inputs:{unet_name:'qwen_image_2.1_int8_convrot.safetensors',weight_dtype:'default'}},
      '2':{class_type:'CLIPLoader',inputs:{clip_name:'qwen3vl_8b_int8_convrot.safetensors',type:'qwen_image',device:'default'}},
      '3':{class_type:'VAELoader',inputs:{vae_name:'qwen_image_2.1_vae_bf16.safetensors'}},
      '4':{class_type:'TextEncodeQwenImage21',inputs:{clip:['2',0],vae:['3',0],prompt:'',negative_prompt:'',resolution:1024}},
      '5':{class_type:'EmptyLatentImage',inputs:{width:1024,height:1024,batch_size:1}},
      '6':{class_type:'QwenImage21Cache',inputs:{model:['9',0],device:'cpu',dtype:'default'}},
      '7':{class_type:'KSampler',inputs:{model:['6',0],positive:['4',0],negative:['4',1],latent_image:['5',0],seed:0,steps:25,cfg:1,sampler_name:'euler',scheduler:'simple',denoise:1}},
      '8':{class_type:'VAEDecode',inputs:{samples:['7',0],vae:['3',0]}},
      '9':{class_type:'Power Lora Loader (rgthree)',inputs:{model:['1',0]}},
      '10':{class_type:'SaveImage',inputs:{images:['8',0],filename_prefix:'Viasgen_Qwen21'}}
    },
    bindings:{prompt:{nodeId:'4',input:'prompt'},seed:{nodeId:'7',input:'seed'},width:{nodeId:'5',input:'width'},height:{nodeId:'5',input:'height'},images:[]},
    outputNodes:['10'],pixels:1048576,loraNodeId:'9',
    qwenReferences:{conditioningNodeId:'4',latentNodeId:'5',samplerNodeId:'7'}
  }
}
