import test from 'node:test'
import assert from 'node:assert/strict'
import {customSizeError,imageSizeLabel} from '../src/image-size.mjs'
import {modelChoices,ratioChoices,selectModel,switchKind,referenceLimit,acceptsReference,closestRatio} from '../src/feed-options.ts'
const settings={providers:[{id:'image',name:'图片 API',protocol:'openai-image',enabled:true,models:['image-a','image-b'],imageEdit:true},{id:'text',name:'文本 API',protocol:'openai-chat',enabled:true,models:['text-a'],vision:false},{id:'disabled',protocol:'openai-chat',enabled:false,models:['hidden']}],tools:[{id:'dreamina',enabled:true}]}
const image={prompt:'雨后街道',kind:'image',providerId:'tool:dreamina',model:'5.0',ratio:'16:9',count:4,references:['a'],maskAssetId:'mask',systemPrompt:'仅限图片',skillId:'image-skill'}
test('模式切换保存图片草稿，文本不继承图片遮罩或参考，恢复时保留用户参数',()=>{
  const text=switchKind(image,'text',settings)
  const merged={...image,...text}
  assert.equal(merged.providerId,'text');assert.deepEqual(merged.references,[]);assert.equal(merged.maskAssetId,undefined);assert.equal(merged.systemPrompt,'');assert.equal(merged.skillId,undefined)
  assert.deepEqual(switchKind(text,'image',settings,image).references,['a'])
  assert.equal(switchKind(text,'image',settings,image).ratio,'16:9')
})
test('切换模型校正不支持的比例，保留输入内容供用户处理能力差异',()=>{
  const next=selectModel(image,'image','image-a',settings)
  assert.equal(next.ratio,'1:1');assert.equal(next.prompt,image.prompt);assert.deepEqual(next.references,['a'])
  assert.deepEqual(ratioChoices(next,settings.providers[0]),['1:1','3:2','2:3'])
  assert.equal(closestRatio(1600,900,ratioChoices(next,settings.providers[0])),'3:2')
})
test('视频 CLI 不沿用图片数量与非法比例，限制时长和清晰度，参考只能为两张图片',()=>{
  const v=selectModel({...image,kind:'video',ratio:'2:3',duration:90,resolution:'1080p'},'tool:dreamina','seedance2.0fast',settings)
  assert.equal(v.count,1);assert.equal(v.ratio,'1:1');assert.equal(v.duration,15);assert.equal(v.resolution,'720p');assert.equal(referenceLimit(v),2)
  assert.equal(acceptsReference(v,{mime:'video/mp4'}),false);assert.equal(acceptsReference(v,{mime:'image/png'}),true)
})
test('模型列表按能力筛选，不展示停用服务；不支持视觉或语音参考时禁止添加',()=>{
  assert.deepEqual(modelChoices(settings,'text').map(x=>x.model),['text-a'])
  assert.equal(referenceLimit({...image,kind:'text'},settings.providers[1]),0)
  assert.equal(referenceLimit({...image,kind:'audio'}),0)
  assert.equal(modelChoices({...settings,tools:[]},'video').length,0)
})
test('ComfyUI 按工作流映射开放比例和参考，不冒充云端图片接口',()=>{
  const p={id:'local-h3',name:'本地 H3',protocol:'comfyui',enabled:true,models:['H3'],comfy:{bindings:{images:[]}}}
  assert.equal(modelChoices({providers:[p],tools:[]},'image')[0].model,'H3')
  assert.deepEqual(ratioChoices(image,p),['1:1']);assert.equal(referenceLimit(image,p),0)
  p.comfy.bindings.width={nodeId:'5',input:'width'};p.comfy.bindings.images=[{nodeId:'4',input:'image'}]
  assert.ok(ratioChoices(image,p).includes('4:3'));assert.equal(referenceLimit(image,p),1)
  assert.equal(acceptsReference(image,{mime:'video/mp4'},p),false)
})
test('H3 自定义尺寸按 32 像素校验，切换模型和模式不泄漏自定义参数',()=>{
  const p={id:'h3',name:'H3',protocol:'comfyui',enabled:true,models:['H3'],comfy:{workflow:{'5':{class_type:'MiniMaxH3ImageConditioning'}},bindings:{width:{nodeId:'5',input:'width'},height:{nodeId:'5',input:'height'}}}}
  const custom={...image,providerId:'h3',model:'H3',sizeMode:'custom',width:4736,height:3552}
  const s={...settings,providers:[...settings.providers,p]}
  assert.equal(customSizeError(custom,p),'');assert.equal(imageSizeLabel(custom),'4736 × 3552')
  assert.match(customSizeError({...custom,width:1920,height:1080},p),/32 的倍数/)
  assert.equal(selectModel(custom,'image','image-a',s).sizeMode,'preset')
  assert.equal(switchKind(custom,'text',s).width,undefined)
  assert.equal(switchKind({...image,kind:'text'},'image',s,custom).height,3552)
  assert.equal(switchKind({...image,kind:'text'},'image',s,custom).sizeMode,'custom')
})
test('LoRA 只随同一本地模型草稿恢复，不泄漏到 API 或其他工作流',()=>{
  const p={id:'h3',name:'H3',protocol:'comfyui',enabled:true,models:['H3'],comfy:{bindings:{images:[]}}}
  const s={...settings,providers:[...settings.providers,p,{...p,id:'h3-other'}]}
  const local={...image,providerId:'h3',model:'H3',comfyLoras:[{name:'a.safetensors',enabled:true,strength:.65}]}
  assert.equal(selectModel(local,'image','image-a',s).comfyLoras,undefined)
  assert.equal(selectModel(local,'h3-other','H3',s).comfyLoras,undefined)
  const text=switchKind(local,'text',s)
  assert.equal(text.comfyLoras,undefined)
  assert.deepEqual(switchKind(text,'image',s,local).comfyLoras,local.comfyLoras)
})
