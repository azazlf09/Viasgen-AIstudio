import type {Provider,MusicParams} from './types'
export const musicDefaults:MusicParams
export const musicLanguages:string[]
export const musicKeys:string[]
export function isMusic(provider?:Provider):boolean
export function musicError(value:unknown,provider?:Provider,kind?:string):string
export function normalizeMusic(value?:Partial<MusicParams>,provider?:Provider):MusicParams
