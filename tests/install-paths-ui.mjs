import {_electron,expect} from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
const root=process.cwd(),dir=fs.mkdtempSync(path.join(os.tmpdir(),'viasgen-desktop-paths-'))
const volume=fs.existsSync('G:/Viasgen-Installer-Verification')?'G:/Viasgen-Installer-Verification':os.tmpdir()
const selected=fs.mkdtempSync(path.join(volume,'desktop-paths-')),engines=path.join(selected,'新后台'),models=path.join(selected,'模型库'),voice=path.join(selected,'语音库')
// 隔离应用数据和固定后台端口探测，保留真正的 Electron preload / IPC / React 界面。
const offline=`const net=require('node:net'),{EventEmitter}=require('node:events'),connect=net.connect;net.connect=function(options,...rest){if(![8189,8191,3900].includes(options?.port))return connect.call(this,options,...rest);const s=new EventEmitter();s.setTimeout=()=>s;s.destroy=()=>{};queueMicrotask(()=>s.emit('error',Error('isolated backend')));return s};\n`
const main=fs.readFileSync('electron/main.cjs','utf8').replace("path.join(app.getPath('appData'),'local-canvas-studio')",JSON.stringify(path.join(dir,'browser'))).replace("path.join(__dirname, '..')",JSON.stringify(root)).replace("path.join(root, 'data')",JSON.stringify(path.join(dir,'data'))).replace('port: 4317','port: 0').replace('new BrowserWindow({ width:','new BrowserWindow({ show:false, width:')
fs.writeFileSync(path.join(dir,'main.cjs'),offline+main);fs.copyFileSync('electron/preload.cjs',path.join(dir,'preload.cjs'))
fs.mkdirSync('artifacts/install-paths',{recursive:true})
const app=await _electron.launch({executablePath:path.join(root,'node_modules/electron/dist/electron.exe'),args:[path.join(dir,'main.cjs')]})
const page=await app.firstWindow(),errors=[];page.on('pageerror',e=>errors.push(e.message))
async function screenshot(name){const png=await app.evaluate(async({BrowserWindow})=>(await BrowserWindow.getAllWindows()[0].webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG().toString('base64'));fs.writeFileSync('artifacts/install-paths/'+name+'.png',Buffer.from(png,'base64'))}
try{
 await page.evaluate(()=>localStorage.setItem('studio-tutorial-seen','1'));await page.reload()
 await expect(page.getByRole('heading',{name:'首次使用与环境检测'})).toBeVisible()
 await expect(page.getByText(/应用运行环境就绪/)).toBeVisible({timeout:30000})
 await screenshot('first-run')
 await page.getByRole('button',{name:'检测与安装可选依赖'}).click()
 await expect(page.getByRole('button',{name:'浏览新引擎安装位置'})).toBeEnabled({timeout:30000})
 const before=await page.getByLabel('新引擎安装位置',{exact:true}).inputValue()
 await app.evaluate(({dialog})=>{dialog.showOpenDialog=async()=>({canceled:true,filePaths:[]})})
 await page.getByRole('button',{name:'浏览新引擎安装位置'}).click()
 await expect(page.getByLabel('新引擎安装位置',{exact:true})).toHaveValue(before)
 for(const [label,value] of [['新引擎安装位置',engines],['ComfyUI 模型目录',models],['语音模型目录',voice]]){
  await app.evaluate(({dialog},chosen)=>{dialog.showOpenDialog=async(_window,options)=>{if(!options.properties.includes('openDirectory'))throw Error('missing folder mode');return {canceled:false,filePaths:[chosen]}}},value)
  await page.getByRole('button',{name:'浏览'+label,exact:true}).click();await expect(page.getByLabel(label,{exact:true})).toHaveValue(value)
 }
 await page.getByRole('button',{name:'保存下载偏好'}).click();await expect(page.getByText('安装偏好已保存')).toBeVisible({timeout:30000})
 await screenshot('locations')
 for(const [name,id] of [['ComfyUI · 图片 / 音乐 / 视频','comfy'],['VoiceStudio · 语音','voice']]){
  await page.locator('.install-cards article').filter({hasText:name}).getByRole('button').click()
  const plan=page.getByRole('region',{name:'安装确认'});await expect(plan).toContainText(path.join(engines,id));await plan.getByRole('button',{name:'取消',exact:true}).click()
 }
 const state=await page.evaluate(()=>window.api.request('GET','/api/install'));assert.equal(state.modelRoot,models);assert.equal(state.voiceModelRoot,voice);assert.equal(state.jobs.length,0)
 await page.getByRole('button',{name:'关闭设置'}).click();await page.reload();await expect(page.getByRole('dialog',{name:'Viasgen-AI Studio使用教程'})).toHaveCount(0)
 assert.equal(fs.existsSync(engines),false);assert.deepEqual(errors,[])
 console.log('Electron UI 通过：旧教程缓存的新工作区仍自动检测、原生 IPC 文件夹选择/取消、G 盘三目录保存、ComfyUI/VoiceStudio 安装目标、重开记忆。目录对话框返回值为自动化替身；未下载或改正式配置。')
}catch(e){console.error(e);throw e}finally{await app.close()}
