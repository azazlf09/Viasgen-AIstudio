import test from 'node:test'
import assert from 'node:assert/strict'
import {normalizeComfy,validateComfyJob} from '../server/comfy.mjs'
import {applyH3References} from '../server/h3-references.mjs'
const config={workflow:{p:{class_type:'PrimitiveStringMultiline',inputs:{value:'user'}},e:{class_type:'TextGenerateV2',inputs:{prompt:['p',0],max_length:8096}},c:{class_type:'MiniMaxH3ImageConditioning',inputs:{prompt:['e',0],width:512,height:512}},o:{class_type:'SaveImage',inputs:{images:['c',0]}}},bindings:{prompt:{nodeId:'p',input:'value'},images:[]},outputNodes:['o'],h3References:{conditioningNodeId:'c',expansionNodeId:'e'}}
test('H3 多图顺序进入扩写与生成两条链，零图保持原模板，节点名不覆盖已有节点',()=>{
 const c=normalizeComfy(config),g=structuredClone(c.workflow),original=structuredClone(g)
 applyH3References(g,c,[],'x');assert.deepEqual(g,original)
 g.studio_ref_1={class_type:'Text',inputs:{value:'keep'}}
 applyH3References(g,c,['first.png','second.png'],'保留人物，换服装')
 assert.equal(g.studio_ref_1.inputs.value,'keep')
 for(let i=1;i<=2;i++){const link=g.c.inputs[`images.image_${i}`];assert.deepEqual(link,g.e.inputs[`images.image${i}`]);assert.equal(g[link[0]].inputs.image,i===1?'first.png':'second.png')}
 assert.match(g.e.inputs.prompt,/保留人物，换服装/);assert.equal(g.e.inputs.max_length,8096);assert.deepEqual(c.workflow,original)
 validateComfyJob(c,{kind:'image',ratio:'1:1'},[{mime:'image/png'},{mime:'image/jpeg'}])
 assert.throws(()=>validateComfyJob(c,{kind:'image'},Array(5).fill({mime:'image/png'})),/0～4/)
 assert.throws(()=>validateComfyJob(c,{kind:'image'},[{mime:'audio/wav'}]),/0～4/)
})
test('H3 多参拒绝错节点、孤立节点与已有图片输入，避免隐式旧图混用',()=>{
 assert.throws(()=>normalizeComfy({...config,h3References:{conditioningNodeId:'e',expansionNodeId:'c'}}),/入口/)
 const c=structuredClone(config);c.workflow.c.inputs['images.image_1']=['p',0]
 assert.throws(()=>normalizeComfy(c),/预设图片/)
})
