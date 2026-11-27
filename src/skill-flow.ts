import type {Skill,Project,Provider,StudioNode,SkillStep} from './types'
import {compileInstruction,normalizeSkill} from './skill-package.mjs'

export const skillSteps=(skill:Skill):SkillStep[]=>skill.steps?.length?skill.steps:[{id:'main',name:skill.name,kind:'text',file:'SKILL.md',resources:[],outputFormat:skill.outputFormat}]
export function buildSkillFlow(skill:Skill,project:Project,input:string,bindings:Record<string,{providerId:string;model:string}>) {
  skill=normalizeSkill(skill)
  if(skill.enabled===false)throw Error('请先启用技能')
  if(!input.trim())throw Error('请填写本次创作输入')
  const runId=crypto.randomUUID(),baseY=Math.max(0,...project.nodes.map(n=>n.position.y))+450
  const nodes:StudioNode[]=[{id:crypto.randomUUID(),type:'text',position:{x:80,y:baseY},data:{title:skill.name+' · 输入',text:input}}]
  const edges:Project['edges']=[]
  for(const [i,step] of skillSteps(skill).entries()){
    const instruction=compileInstruction(skill,step),binding=bindings[step.id]||{providerId:'',model:''}
    const node:StudioNode={id:crypto.randomUUID(),type:'generator',position:{x:440+i*370,y:baseY},data:{title:`${i+1}. ${step.name}`,kind:step.kind,params:{...binding,kind:step.kind,prompt:step.kind==='text'?'根据上游输入完成当前步骤。':instruction,systemPrompt:step.kind==='text'?instruction:'',ratio:'1:1',count:1,references:[],maxTokens:8192,stream:true,skillId:skill.id,skillVersion:skill.version||1,skillStep:step.name,skillRunId:runId,outputFormat:step.outputFormat}}}
    edges.push({id:crypto.randomUUID(),source:nodes.at(-1)!.id,target:node.id,type:'studio'});nodes.push(node)
  }
  return {nodes:[...project.nodes,...nodes],edges:[...project.edges,...edges],runId}
}
export function stepProviders(providers:Provider[],step:SkillStep,vision=false){
  return providers.filter(p=>p.enabled&&(!vision||step.kind!=='text'||p.vision)&&(p.protocol===({text:'openai-chat',image:'openai-image',audio:'openai-speech'} as Record<string,string>)[step.kind]||p.protocol==='http-task'&&p.adapter?.kind===step.kind))
}
export const builtInFlows:Skill[]=[normalizeSkill({id:'builtin-short-film',name:'短片分镜工作流',description:'先整理故事，再拆分镜，最后检查并输出修订后的故事板',category:'工作流',origin:'Viasgen-AI Studio原创',instructions:'',files:[
  {path:'SKILL.md',content:'根据用户输入整理可拍摄的短片大纲，明确人物、场景、核心事件和预计时长。保留事实约束；需要补写的内容单独说明。'},
  {path:'steps/storyboard.md',content:'把上游大纲拆为可拍摄的镜头，严格遵守所附输出格式。'},
  {path:'steps/review.md',content:'检查上游故事板的人物、道具、空间与时间连续性；修正明确的问题，保留原意，输出修订后的完整故事板 JSON，不输出检查报告。'},
  {path:'references/output.md',content:'只输出 JSON：{"shots":[{"title":"镜头名称","description":"可见画面","camera":"景别与运镜","duration":5,"dialogue":"对白或旁白","prompt":"独立可用的图片提示词"}]}。不得使用 Markdown 围栏；每个镜头 duration 为 1～120 的数字。'}
],steps:[{id:'outline',name:'整理大纲',kind:'text',file:'SKILL.md',resources:[],outputFormat:'text'},{id:'shots',name:'拆分镜头',kind:'text',file:'steps/storyboard.md',resources:['references/output.md'],outputFormat:'storyboard'},{id:'review',name:'检查与修订',kind:'text',file:'steps/review.md',resources:['references/output.md'],outputFormat:'storyboard'}]}),normalizeSkill({id:'builtin-image-flow',name:'构思到画面',description:'先优化画面描述，再调用图片 API；两个步骤分别配置模型',category:'工作流',origin:'Viasgen-AI Studio原创',instructions:'',files:[{path:'SKILL.md',content:'将输入整理为一段独立的图片生成提示词，明确主体、动作、环境、构图、光线、色彩、材质。只输出提示词。'},{path:'steps/image.md',content:'根据上游提示词生成画面，保留明确约束。'}],steps:[{id:'prompt',name:'整理画面描述',kind:'text',file:'SKILL.md',resources:[],outputFormat:'text'},{id:'image',name:'生成画面',kind:'image',file:'steps/image.md',resources:[],outputFormat:'text'}]})]
