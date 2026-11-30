import fs from 'node:fs'
import path from 'node:path'
export function modelDirectory(id,config){return config.modelRoot||path.join(config.root,id==='voice'?'runtime/models':'models')}
export function localDirectory(value){
 if(typeof value!=='string'||!value.trim()||!path.isAbsolute(value.trim())||value.trim().startsWith('\\\\')||/[\x00-\x1f]/.test(value))throw Object.assign(Error('请选择本机磁盘上的绝对文件夹路径'),{status:400})
 const dir=path.resolve(value.trim());let existing=dir
 while(!fs.existsSync(existing)){const parent=path.dirname(existing);if(parent===existing)throw Object.assign(Error('所选磁盘不存在或未连接'),{status:400});existing=parent}
 if(!fs.statSync(existing).isDirectory())throw Object.assign(Error('所选路径不是文件夹'),{status:400})
 fs.accessSync(existing,fs.constants.W_OK)
 return dir
}
