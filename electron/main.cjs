const { app, BrowserWindow, ipcMain, safeStorage, shell, dialog } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')
let server, window
// 保留改名前的浏览器缓存与首次使用偏好。
app.setPath('userData',path.join(app.getPath('appData'),'local-canvas-studio'))
app.setName('Viasgen-AI Studio')
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { window?.show(); window?.focus() })
  app.whenReady().then(async () => {
    const root = path.join(__dirname, '..')
    const dataDir = path.join(root, 'data')
    fs.mkdirSync(dataDir, { recursive: true })
    const keyFile = path.join(dataDir, 'credentials.encrypted.json')
    const keys = fs.existsSync(keyFile) ? JSON.parse(fs.readFileSync(keyFile, 'utf8')) : {}
    const writeKeys = () => fs.writeFileSync(keyFile, JSON.stringify(keys))
    const secretStore = safeStorage.isEncryptionAvailable() ? {
      get(id) { try { return keys[id] ? safeStorage.decryptString(Buffer.from(keys[id], 'base64')) : '' } catch { return '' } },
      set(id, value) { keys[id] = safeStorage.encryptString(value).toString('base64'); writeKeys() },
      remove(id) { delete keys[id]; writeKeys() }
    } : undefined
    const { startServer } = await import(pathToFileURL(path.join(root, 'server/app.mjs')).href)
    const running = await startServer({ dataDir, port: 4317, secretStore }); server = running.server
    ipcMain.handle('studio:request', async (event, method, route, body) => {
      if (event.sender !== window.webContents || !/^\/api\//.test(route) || !['GET','POST','PATCH','PUT'].includes(method)) throw new Error('请求不受支持')
      const response = await fetch(running.url + route, { method, headers: { 'Content-Type': 'application/json' }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) })
      const result = await response.json(); if (!response.ok) throw new Error(result.error); return result
    })
    window = new BrowserWindow({ width: 1440, height: 960, minWidth: 1000, minHeight: 700, backgroundColor: '#101113', title: 'Viasgen-AI Studio', icon: path.join(root, 'artifacts/studio.ico'), autoHideMenuBar: true, webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true } })
    ipcMain.handle('studio:choose-directory',async(event,current)=>{
      if(event.sender!==window.webContents||event.senderFrame!==window.webContents.mainFrame)throw new Error('请求不受支持')
      const result=await dialog.showOpenDialog(window,{title:'选择后台或模型存放目录',properties:['openDirectory','createDirectory'],...(typeof current==='string'&&path.isAbsolute(current)?{defaultPath:current}:{})})
      return result.canceled?null:result.filePaths[0]||null
    })
    const allowed = new Set(['https://jimeng.jianying.com/ai-tool/install', 'https://developers.openai.com/codex/cli/', 'https://code.claude.com/docs/en/setup', 'https://www.liblib.tv/', 'https://jimeng.jianying.com/ai-tool/home'])
    window.webContents.setWindowOpenHandler(({ url }) => { if (allowed.has(url)) shell.openExternal(url); return { action: 'deny' } })
    window.webContents.on('will-navigate', (event, url) => { if (new URL(url).origin !== running.url) event.preventDefault() })
    window.on('close',event=>{if(running.installer.isBusy()){event.preventDefault();void dialog.showMessageBox(window,{type:'info',title:'安装仍在进行',message:'请先在“依赖与安装”取消任务或等待完成，再关闭应用。下载断点会保留。',buttons:['返回应用']})}})
    await window.loadURL(running.url)
  }).catch(error => { dialog.showErrorBox('Viasgen-AI Studio启动失败', error.code === 'EADDRINUSE' ? '本地端口 4317 已被占用。请先关闭开发服务，再打开Viasgen-AI Studio，避免同时修改同一份项目。' : error.message); app.quit() })
  app.on('window-all-closed', () => { server?.close(); app.quit() })
}
