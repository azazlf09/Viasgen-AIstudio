import type {ComfyConfig,ComfyLora,Provider} from './types'
export const powerLoraClass:string
export function workflowLoras(config?:ComfyConfig):ComfyLora[]
export function loraError(loras:unknown,provider?:Provider,kind?:string):string
export function applyLoras(graph:ComfyConfig['workflow'],config:ComfyConfig,loras?:ComfyLora[]):void
