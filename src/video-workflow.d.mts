import type {ComfyConfig} from './types'
export function pikaVideoWorkflow(lowVram?:boolean):ComfyConfig
export function videoDimensions(ratio?:string,resolution?:string):number[]
export function videoFrames(seconds:number):number

export function piVideoWorkflow(steps?:number):ComfyConfig
export function detectVideoWorkflow(graph:ComfyConfig['workflow']):{video:NonNullable<ComfyConfig['video']>;bindings:ComfyConfig['bindings']}|undefined
