import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import {chromium,expect} from '@playwright/test'
import {startServer} from '../server/app.mjs'
import {qwen21Workflow} from '../src/qwen-workflow.mjs'
import {pikaVideoWorkflow,piVideoWorkflow} from '../src/video-workflow.mjs'
const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'viasgen-ui-updates-')),r=await startServer({port:0,dataDir})
const p=r.store.data.projects[0],now=Date.now()
r.store.data.settings.providers=[{id:'q',name:'Qwen',models:['Qwen'],enabled:true,protocol:'comfyui',baseUrl:'http://127.0.0.1:8189',imageEdit:true,comfy:qwen21Workflow()},{id:'v',name:'Pika 六步',models:['Pika 六步'],enabled:true,protocol:'comfyui',baseUrl:'http://127.0.0.1:8191',imageEdit:true,comfy:pikaVideoWorkflow()}]
p.draft={...p.draft,providerId:'q',model:'Qwen'}
fs.copyFileSync('tests/fixtures/local-study.png',path.join(dataDir,'assets','sample.png'))
r.store.data.assets=[{id:'a',projectId:p.id,jobId:'j',name:'拖拽测试图',mime:'image/png',url:'/media/sample.png',filename:'sample.png',createdAt:now,source:'generated',favorite:false,prompt:'测试'}]
r.store.data.jobs=[{...p.draft,id:'j',projectId:p.id,prompt:'测试任务',status:'succeeded',createdAt:now-13000,startedAt:now-12000,finishedAt:now,outputIds:['a']}];r.store.save()
const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_TEST_BROWSER||'C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1161/chrome-win/chrome.exe'}),page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[]
page.on('pageerror',e=>errors.push(e.message));await page.addInitScript(()=>localStorage.setItem('studio-tutorial-seen','1'));fs.mkdirSync('artifacts/workspace-ui',{recursive:true})
try{
 await page.goto(r.url)
 await page.locator('.batch-result').dragTo(page.getByLabel('创作描述'))
 await expect(page.getByRole('button',{name:'移除参考 拖拽测试图'})).toBeVisible()
 await page.locator('.batch-result').dragTo(page.locator('.feed-controls'))
 assert.equal(r.store.data.assets.length,1)
 const transfer=await page.evaluateHandle(()=>{const d=new DataTransfer();d.items.add(new File([new Uint8Array([1,2,3])],'external.png',{type:'image/png'}));return d})
 await page.getByLabel('创作描述').dispatchEvent('drop',{dataTransfer:transfer})
 await expect(page.getByRole('button',{name:'移除参考 external.png'})).toBeVisible();assert.equal(r.store.data.assets.length,2)
 await page.getByRole('button',{name:'任务详情',exact:true}).click();await expect(page.getByText('生成耗时（含后台排队及回存）：12.0 秒')).toBeVisible()
 await page.getByRole('button',{name:'关闭任务',exact:true}).click()
 await page.locator('.creation-batch').filter({hasText:'测试任务'}).getByRole('button',{name:'删除任务',exact:true}).click()
 await expect(page.getByRole('dialog',{name:'确认删除任务'})).toBeVisible();await page.getByRole('button',{name:'取消',exact:true}).click()
 await expect(page.locator('.batch-result').first()).toBeVisible()
 await page.locator('.creation-batch').filter({hasText:'测试任务'}).getByRole('button',{name:'删除任务',exact:true}).click();await page.getByRole('button',{name:'确认删除',exact:true}).click()
 await expect(page.locator('.creation-batch').filter({hasText:'测试任务'})).toHaveCount(0)
 assert.equal(r.store.data.assets.length,2);await page.reload();await expect(page.locator('.creation-batch').filter({hasText:'测试任务'})).toHaveCount(0)
 execFileSync(process.env.FFMPEG_PATH||'ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=gray:s=128x72:r=24','-t','1','-c:v','libx264','-pix_fmt','yuv420p','-y',path.join(dataDir,'assets','ui.mp4')],{windowsHide:true})
 r.store.data.assets.push({id:'video',projectId:p.id,name:'界面测试视频',mime:'video/mp4',url:'/media/ui.mp4',filename:'ui.mp4',createdAt:Date.now(),source:'import',favorite:false,prompt:'界面测试视频'});r.store.save()
 await page.getByText('更多',{exact:true}).click();await page.getByRole('button',{name:'高清放大',exact:true}).click();await expect(page.getByRole('dialog',{name:'视频高清放大'})).toBeVisible();await expect(page.getByLabel('高清处理后台')).toHaveValue('v');await page.screenshot({path:'artifacts/workspace-ui/relay.png'});await page.getByRole('button',{name:'取消',exact:true}).click()
 await page.getByRole('button',{name:'创作类型',exact:true}).click();await page.getByRole('dialog',{name:'选择创作类型'}).getByRole('button',{name:/视频生成/}).click()
 await page.getByRole('button',{name:'视频参数'}).click();await expect(page.getByLabel('视频分辨率')).toHaveValue('480p');await page.getByLabel('视频时长').fill('10');await expect(page.getByText(/243 帧/)).toBeVisible();await page.getByRole('button',{name:'关闭参数面板'}).click()
 await page.getByRole('button',{name:'模型设置',exact:true}).click();await page.getByRole('button',{name:'日志与更新',exact:true}).click();await expect(page.getByText(/任务从频道删除/)).toBeVisible()
 await page.getByText('版本更新说明 · 0.2.0').click();await page.screenshot({path:'artifacts/workspace-ui/logs.png'})
 await page.getByRole('button',{name:'清空日志',exact:true}).click();await page.getByRole('button',{name:'确认清空',exact:true}).click();await expect(page.getByText(/日志已清空/).first()).toBeVisible()
 await page.setViewportSize({width:1000,height:700});await page.screenshot({path:'artifacts/workspace-ui/compact.png'});assert.deepEqual(errors,[])
 await page.getByRole('button',{name:'完成',exact:true}).click()
 await page.getByRole('button',{name:'模型设置',exact:true}).click();await page.getByRole('button',{name:'本地工作流',exact:true}).click();await page.getByLabel('工作流配置',{exact:true}).selectOption('');await page.getByLabel('导入 API 工作流',{exact:true}).setInputFiles({name:'pi-import.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(piVideoWorkflow(4).workflow))});await page.getByLabel('ComfyUI 地址',{exact:true}).fill('http://127.0.0.1:8191');await page.getByRole('button',{name:'添加到Viasgen-AI Studio',exact:true}).click();await expect(page.getByRole('status').filter({hasText:'已更新待保存配置'})).toBeVisible();await page.getByRole('button',{name:'保存设置',exact:true}).click();assert.equal(r.store.data.settings.providers.find(p=>p.name==='pi-import').comfy.video.steps,4)
 await page.getByRole('button',{name:'创作类型',exact:true}).click();await page.getByRole('dialog',{name:'选择创作类型'}).getByRole('button',{name:/图片生成/}).click()
 await page.setViewportSize({width:1440,height:1000});await page.getByRole('button',{name:'画布',exact:true}).click()
 await page.getByRole('button',{name:'添加节点',exact:true}).click();await page.locator('.canvas-context').getByRole('button',{name:'视频',exact:true}).click();await expect(page.getByLabel('视频分辨率')).toHaveValue('480p')
 await page.locator('.composer-tabs').getByRole('button',{name:'图片',exact:true}).click();await page.locator('.composer-tabs').getByRole('button',{name:'视频',exact:true}).click();await expect(page.getByLabel('视频分辨率')).toHaveValue('480p');await page.screenshot({path:'artifacts/workspace-ui/canvas-video.png'});assert.deepEqual(errors,[])
 console.log('UI 通过：内部拖拽不复制、外部图片拖入参考、耗时、删除确认及保留素材、视频参数、日志清理和小屏布局')
}finally{await browser.close();await new Promise(resolve=>r.server.close(resolve))}
