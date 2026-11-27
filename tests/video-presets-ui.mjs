import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import {chromium,expect} from '@playwright/test'
import {startServer} from '../server/app.mjs'
import {videoPresets} from '../src/video-presets.mjs'
const r=await startServer({port:0,dataDir:fs.mkdtempSync(path.join(os.tmpdir(),'viasgen-video-ui-'))}),presets=videoPresets(),project=r.store.data.projects[0]
r.store.data.settings.providers=presets;r.store.data.settings.tools=[]
project.draft={...project.draft,kind:'video',providerId:presets[0].id,model:presets[0].models[0],ratio:'16:9',resolution:'480p',duration:5};r.store.save()
const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_TEST_BROWSER||'C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1161/chrome-win/chrome.exe'}),page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[]
page.on('pageerror',e=>errors.push(e.message));await page.addInitScript(()=>localStorage.setItem('studio-tutorial-seen','1'));fs.mkdirSync('artifacts/unified-ui',{recursive:true})
try{
 await page.goto(r.url);await page.getByRole('button',{name:'模型',exact:true}).click()
 for(const preset of presets)await expect(page.getByRole('dialog',{name:'选择模型'}).getByRole('button').filter({hasText:preset.models[0]})).toHaveCount(1)
 await page.screenshot({path:'artifacts/unified-ui/models.png'})
 await page.getByRole('dialog',{name:'选择模型'}).getByRole('button').filter({hasText:presets[3].models[0]}).click()
 await page.getByRole('button',{name:'视频参数'}).click();await expect(page.getByText(/pi-H3 2 步/)).toBeVisible()
 await page.getByText('高级选项',{exact:true}).click();await page.getByLabel('生成后自动高清').check();await expect(page.getByText(/高清 1664×960/)).toBeVisible()
 await page.screenshot({path:'artifacts/unified-ui/options.png'});await page.getByRole('button',{name:'关闭参数面板'}).click()
 await expect.poll(()=>project.draft.videoPostprocess).toBe('relay2');await page.reload()
 await page.getByRole('button',{name:'视频参数'}).click();await page.getByText('高级选项',{exact:true}).click();await expect(page.getByLabel('生成后自动高清')).toBeChecked();await page.getByRole('button',{name:'关闭参数面板'}).click()
 await page.getByRole('button',{name:'创作类型',exact:true}).click();await page.getByRole('dialog',{name:'选择创作类型'}).getByRole('button',{name:/图片生成/}).click();await expect.poll(()=>project.draft.videoPostprocess).toBeUndefined()
 await page.getByRole('button',{name:'模型设置',exact:true}).click();await page.getByRole('button',{name:'后台引擎',exact:true}).click();await expect(page.getByRole('heading',{name:'ComfyUI · 图片、音乐与视频'})).toBeVisible();await expect(page.getByRole('heading',{name:'旧视频后台 · 迁移后可关闭'})).toHaveCount(0)
 await page.screenshot({path:'artifacts/unified-ui/engines.png'})
 await page.getByRole('button',{name:'本地工作流',exact:true}).click();await page.getByText('视频方案与进阶组合',{exact:true}).click();await expect(page.getByText(/暂未就绪：基础 H3 对照/)).toBeVisible();await expect(page.getByRole('button',{name:'检测并添加四套视频方案'})).toBeVisible()
 await page.setViewportSize({width:1000,height:700});await page.screenshot({path:'artifacts/unified-ui/compact.png'});assert.deepEqual(errors,[])
 console.log('UI 通过：四套视频菜单、自动高清持久化、切模式清理、统一后台入口与未就绪说明')
}finally{await browser.close();await new Promise(resolve=>r.server.close(resolve))}
