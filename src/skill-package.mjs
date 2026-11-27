const error = message => Object.assign(new Error(message), {status:400})
const str = (v,max,label,required=false) => {
  if(typeof v !== 'string' || v.length>max || required&&!v.trim()) throw error(`${label}格式无效或超过 ${max} 字`)
  return v
}
export function validateFiles(files) {
  if(!Array.isArray(files)||!files.length||files.length>32) throw error('技能包需要 1～32 个文本文件')
  const seen=new Set();let size=0
  const result=files.map(f=>{
    const path=str(f?.path,180,'文件路径',true),content=str(f?.content,50000,'文件内容')
    if(!/^[^\\:\x00-\x1f]+\.(md|txt|json)$/i.test(path)||path.startsWith('/')||path.split('/').some(p=>!p||p==='.'||p==='..'||p.endsWith('.')||p.endsWith(' '))) throw error('文件必须使用相对路径，且为 md / txt / json 文本')
    const key=path.toLowerCase();if(seen.has(key))throw error('文件路径重复：'+path);seen.add(key);size+=content.length
    return {path,content}
  })
  if(size>100000)throw error('技能包文本总量不能超过 10 万字')
  if(!result.some(f=>f.path==='SKILL.md'&&f.content.trim()))throw error('需要非空的根目录 SKILL.md')
  return result
}
export function normalizeContent(raw) {
  const c={name:str(raw?.name,100,'名称',true),description:str(raw.description??'',1000,'简介'),category:str(raw.category??'自定义',100,'分类'),instructions:str(raw.instructions??'',20000,'指令'),outputFormat:raw.outputFormat==='storyboard'?'storyboard':'text',vision:raw.vision===true}
  if(raw.files!==undefined)c.files=validateFiles(raw.files)
  if(!c.files&&!c.instructions.trim())throw error('技能指令不能为空')
  if(raw.steps!==undefined){
    if(!Array.isArray(raw.steps)||raw.steps.length>12)throw error('技能步骤最多 12 个')
    const seen=new Set()
    c.steps=raw.steps.map((s,i)=>{
      const id=str(s?.id,80,'步骤标识',true),name=str(s.name,100,'步骤名称',true)
      if(seen.has(id))throw error('步骤标识重复');seen.add(id)
      if(!['text','image','video','audio'].includes(s.kind))throw error('步骤类型无效')
      if(i<raw.steps.length-1&&s.kind!=='text')throw error('当前链路仅支持文本中间步骤，媒体生成请放在最后一步')
      const file=str(s.file,180,'步骤文件',true),resources=s.resources??[]
      if(!Array.isArray(resources)||resources.length>16||resources.some(r=>typeof r!=='string'))throw error('步骤参考文件无效')
      for(const p of [file,...resources])if(!c.files?.some(f=>f.path===p))throw error('步骤引用不存在的文件：'+p)
      return {id,name,kind:s.kind,file,resources:[...new Set(resources)],outputFormat:s.outputFormat==='storyboard'?'storyboard':'text'}
    })
  }
  if(c.files){
    const steps=c.steps?.length?c.steps:[{file:'SKILL.md',resources:[]}]
    for(const step of steps)compileInstruction(c,step)
    c.instructions=compileInstruction(c,steps[0])
  }
  return c
}
export function normalizeSkill(raw) {
  const c=normalizeContent(raw),version=Number.isInteger(raw.version)&&raw.version>0?raw.version:1
  const skill={...c,id:str(raw.id,80,'技能 ID',true),version,enabled:raw.enabled!==false,origin:str(raw.origin??'本地自定义',200,'来源')}
  if(raw.draft)skill.draft=normalizeContent(raw.draft)
  if(raw.revisions!==undefined){
    if(!Array.isArray(raw.revisions)||raw.revisions.length>10)throw error('最多保留 10 个历史版本')
    skill.revisions=raw.revisions.map(r=>{
      if(!Number.isInteger(r.version)||r.version<1||!Number.isFinite(r.savedAt))throw error('历史版本无效')
      return {version:r.version,savedAt:r.savedAt,content:normalizeContent(r.content)}
    })
  }
  return skill
}
export function compileInstruction(content,step) {
  if(!content.files)return content.instructions
  const paths=[...new Set([step?.file||'SKILL.md',...(step?.resources||[])])]
  const text=paths.map(p=>{const f=content.files.find(f=>f.path===p);if(!f)throw error('缺少文件：'+p);return paths.length===1?f.content:`文件：${p}\n${f.content}`}).join('\n\n')
  if(text.length>20000)throw error('单步指令与参考文件合计不能超过 2 万字')
  return text
}
export function contentOf(skill){return normalizeContent(skill)}
export function applyDraft(skill,content) {
  const current=normalizeSkill(skill),next=normalizeContent(content)
  return {...current,...next,files:next.files,steps:next.steps,draft:undefined,version:current.version+1,revisions:[...(current.revisions||[]),{version:current.version,savedAt:Date.now(),content:contentOf(current)}].slice(-10)}
}
export function fromFiles(files,name='导入技能') {
  files=validateFiles(files)
  const markdown=files.find(f=>f.path==='SKILL.md').content
  const front=markdown.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1]||''
  const field=key=>front.match(new RegExp('^'+key+':\\s*(.+)$','m'))?.[1]?.trim().replace(/^["']|["']$/g,'')
  return normalizeSkill({id:crypto.randomUUID(),name:field('name')||name,description:field('description')||'',category:'导入',instructions:'',files,origin:'用户导入 · 未核验来源',enabled:false})
}
export function importSkills(text) {
  const raw=JSON.parse(text),rows=raw?.format==='localcanvas.skill/v1'?raw.skills:Array.isArray(raw)?raw:[raw]
  if(!Array.isArray(rows)||!rows.length||rows.length>100)throw error('一次导入 1～100 个技能')
  return rows.map(r=>normalizeSkill({...r,id:crypto.randomUUID(),enabled:false,origin:'用户导入 · 未核验来源',draft:undefined,revisions:[]}))
}
export function exportSkills(skills){return JSON.stringify({format:'localcanvas.skill/v1',skills:skills.map(s=>({...normalizeSkill(s),draft:undefined,revisions:[]}))},null,2)}
