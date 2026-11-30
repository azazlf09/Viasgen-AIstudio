import {chromium,expect} from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import assert from 'node:assert/strict'
import {startServer} from '../server/app.mjs'
import {builtinWorkflows} from '../src/builtin-workflows.mjs'
const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'viasgen-library-ui-')),root=path.join(dataDir,'comfy')
fs.mkdirSync(path.join(root,'core'),{recursive:true});fs.writeFileSync(path.join(root,'core/main.py'),'')
fs.mkdirSync(path.join(root,'runtime/current/Scripts'),{recursive:true});fs.writeFileSync(path.join(root,'runtime/current/Scripts/python.exe'),'')
fs.writeFileSync(path.join(dataDir,'engines.json'),JSON.stringify({comfy:{root,autoStart:false}}))
const app=await startServer({port:0,dataDir}),errors=[],schema={}
const template=builtinWorkflows().find(i=>i.id==='comfy-h3-raw')
for(const n of Object.values(template.provider.comfy.workflow)){schema[n.class_type]={input:{required:{}},output_node:n.class_type==='SaveImage'};for(const [key,value] of Object.entries(n.inputs))if(/_name$/.test(key))schema[n.class_type].input.required[key]=[[value]]}
let missing=false,submitted=0
const comfy=http.createServer((req,res)=>{res.setHeader('Content-Type','application/json');if(req.url==='/prompt')submitted++;res.end(JSON.stringify(req.url==='/system_stats'?{system:{},devices:[{name:'UI fixture'}]}:missing?{}:schema))})
await new Promise(r=>comfy.listen(0,'127.0.0.1',r))
const browser=await chromium.launch({headless:true,...(process.env.STUDIO_TEST_BROWSER?{executablePath:process.env.STUDIO_TEST_BROWSER}:{})}),page=await browser.newPage({viewport:{width:1440,height:1000}})
page.on('pageerror',e=>errors.push(e.message));fs.mkdirSync('artifacts/workflow-library',{recursive:true})
try{
 await page.goto(app.url);await page.getByRole('button',{name:'检测与安装可选依赖'}).click()
 await expect(page.getByText(/应用运行环境 Node/)).toBeVisible({timeout:20000})
 await expect(page.getByRole('heading',{name:/工作流插件/})).toBeVisible()
 await expect(page.locator('.install-cards article').filter({hasText:'KJNodes · H3 低显存'})).toHaveCount(1)
 await page.locator('.install-cards article').filter({hasText:'KJNodes · H3 低显存'}).getByRole('button',{name:'安装插件'}).click()
 const plan=page.getByRole('region',{name:'安装确认'});await expect(plan).toContainText(path.join(root,'custom_nodes/ComfyUI-KJNodes'));await expect(plan).toContainText('只补缺失依赖')
 assert.equal((await(await fetch(app.url+'/api/install')).json()).jobs.length,0);await plan.getByRole('button',{name:'取消',exact:true}).click()
 await page.getByRole('button',{name:'打开内置工作流库'}).click();await page.getByLabel('ComfyUI 地址').fill(`http://127.0.0.1:${comfy.address().port}`)
 const library=page.getByRole('region',{name:'内置工作流库'}),raw=library.locator('article').filter({hasText:'MiniMax-H3 · 原始提示词'})
 await expect(raw).toBeVisible();missing=true;await raw.getByRole('button',{name:'检测并添加'}).click();await expect(library.getByRole('alert')).toContainText('缺少节点');assert.equal(app.store.data.settings.providers.length,0)
 missing=false;await raw.getByRole('button',{name:'检测并添加'}).click();await expect(library.getByRole('status')).toContainText('待保存配置');assert.equal(app.store.data.settings.providers.length,0)
 await raw.getByRole('button',{name:'已添加 · 重新检测'}).click();await expect(library.getByRole('status')).toContainText('没有覆盖或重复添加')
 const [download]=await Promise.all([page.waitForEvent('download'),raw.getByRole('link',{name:'导出 API JSON'}).click()]);const downloaded=await download.path();assert.deepEqual(JSON.parse(fs.readFileSync(downloaded)),template.provider.comfy.workflow)
 await page.getByLabel('工作流分类').selectOption('实验');await expect(library.locator('article')).toHaveCount(5);await expect(library.getByRole('button',{name:'检测并添加'})).toHaveCount(0)
 await page.screenshot({path:'artifacts/workflow-library/experiments.png'})
 await page.getByLabel('工作流分类').selectOption('音乐');await expect(library.locator('article')).toHaveCount(3)
 await page.setViewportSize({width:1000,height:700});await page.screenshot({path:'artifacts/workflow-library/small-window.png'})
 const box=await page.locator('.settings-dialog').boundingBox();assert.ok(box.x>=0&&box.x+box.width<=1001)
 await page.getByRole('button',{name:'保存设置',exact:true}).click();await expect(page.getByRole('button',{name:'关闭设置'})).toHaveCount(0)
 assert.equal(app.store.data.settings.providers.length,1);assert.equal(app.store.data.settings.providers[0].id,template.id);assert.equal(app.store.data.jobs.length,0);assert.equal(submitted,0)
 await page.reload();assert.equal((await(await fetch(app.url+'/api/state')).json()).settings.providers.length,1)
 assert.deepEqual(errors,[]);console.log('WORKFLOW_LIBRARY_UI_PASSED: missing dependencies, draft/save, no overwrite, API export, experimental grouping, 1000x700')
}catch(e){await page.screenshot({path:'artifacts/workflow-library/failure.png'});throw e}
finally{await browser.close();await new Promise(r=>comfy.close(r));await new Promise(r=>app.server.close(r))}
