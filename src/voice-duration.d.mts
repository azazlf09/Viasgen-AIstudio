import type {Provider,Job} from './types'
export function supportsVoiceDuration(provider:Provider|undefined,model:string):boolean
export function voiceDurationError(value:unknown,provider:Provider|undefined,model:string,kind?:string):string
export function voiceDurationLabel(job:Partial<Job>):string
