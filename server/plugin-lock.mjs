import fs from 'node:fs'
import path from 'node:path'
const filename=root=>path.join(root,'.viasgen-plugin-install.json')
export function pluginInstallBusy(root){
 const file=filename(root);if(!fs.existsSync(file))return false
 try{const lock=JSON.parse(fs.readFileSync(file,'utf8'));if(!Number.isInteger(lock.pid))return true;return [lock.pid,lock.childPid].filter(Number.isInteger).some(pid=>{try{process.kill(pid,0);return true}catch(e){return e.code!=='ESRCH'}})}catch{return true}
}
export function lockPluginInstall(root){
 const file=filename(root)
 if(pluginInstallBusy(root))throw Error('此环境已有插件安装任务，请等待完成')
 if(fs.existsSync(file))fs.renameSync(file,file+'.interrupted-'+Date.now())
 const record={pid:process.pid,createdAt:Date.now(),childPid:null}
 fs.writeFileSync(file,JSON.stringify(record),{flag:'wx'})
 const release=()=>fs.unlinkSync(file)
 release.onChild=pid=>{record.childPid=pid;fs.writeFileSync(file,JSON.stringify(record))}
 return release
}
