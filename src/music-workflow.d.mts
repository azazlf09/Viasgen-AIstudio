import type {Provider,ComfyConfig} from './types'
export const musicNames:Record<string,string>
export function musicEngine(provider?:Provider):'ace-step15'|'minimax-music3'|'yue2'
export function detectMusicWorkflow(workflow:ComfyConfig['workflow']):{music:NonNullable<ComfyConfig['music']>;bindings:ComfyConfig['bindings']}|undefined
