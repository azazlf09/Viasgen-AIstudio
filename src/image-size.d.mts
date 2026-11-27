import type {Draft,Provider} from './types'
export function supportsCustomSize(draft:Pick<Draft,'kind'>,provider?:Provider):boolean
export function sizeStep(provider?:Provider):number
export function customSizeError(draft:Draft,provider?:Provider):string
export function presetDimensions(draft:Draft,provider?:Provider):{width:number;height:number}
export function imageSizeLabel(draft:Draft):string
