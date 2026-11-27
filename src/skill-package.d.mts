import type {Skill,SkillContent,SkillFile,SkillStep} from './types'
export function validateFiles(files:unknown):SkillFile[]
export function normalizeContent(raw:unknown):SkillContent
export function normalizeSkill(raw:unknown):Skill
export function compileInstruction(content:SkillContent,step?:Pick<SkillStep,'file'|'resources'>):string
export function contentOf(skill:Skill):SkillContent
export function applyDraft(skill:Skill,content:SkillContent):Skill
export function fromFiles(files:SkillFile[],name?:string):Skill
export function importSkills(text:string):Skill[]
export function exportSkills(skills:Skill[]):string
