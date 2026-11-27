import {chromium,expect} from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import {startServer} from '../server/app.mjs'
const app=await startServer({port:0,dataDir:fs.mkdtempSync(path.join(os.tmpdir(),'studio-tutorial-'))}),errors=[]
const browser=await chromium.launch({headless:true,...(process.env.STUDIO_TEST_BROWSER?{executablePath:process.env.STUDIO_TEST_BROWSER}:{})})
const context=await browser.newContext({viewport:{width:1440,height:1000},permissions:['clipboard-read','clipboard-write']}),page=await context.newPage()
page.on('pageerror',e=>errors.push(e.message));fs.mkdirSync('artifacts/tutorial',{recursive:true})
try{
 await page.goto(app.url);const guide=page.getByRole('dialog',{name:'Viasgen-AI Studio使用教程'})
 await expect(guide).toBeVisible();await expect(page.getByRole('button',{name:'关闭使用教程'})).toBeFocused()
 await page.keyboard.press('Shift+Tab');await expect(page.getByRole('button',{name:'下一步',exact:true})).toBeFocused()
 await page.keyboard.press('Tab');await expect(page.getByRole('button',{name:'关闭使用教程'})).toBeFocused()
 await page.screenshot({path:'artifacts/tutorial/welcome.png'})
 await page.getByRole('button',{name:'暂时跳过'}).click();await expect(guide).toHaveCount(0)
 await page.reload();await expect(page.getByRole('button',{name:'使用教程',exact:true})).toBeVisible();await expect(guide).toHaveCount(0)
 await page.getByRole('button',{name:'使用教程',exact:true}).click()
 const chapters=page.getByRole('navigation',{name:'教程章节'})
 await chapters.getByRole('button',{name:/图片与视频/}).click();await page.getByRole('button',{name:'复制示例'}).click();assert.match(await page.evaluate(()=>navigator.clipboard.readText()),/橘猫/)
 await chapters.getByRole('button',{name:/配音与音乐/}).click();await page.screenshot({path:'artifacts/tutorial/audio.png'})
 await page.setViewportSize({width:1000,height:700});await chapters.getByRole('button',{name:/保存与排错/}).click();await page.getByText('音频编辑打不开？',{exact:true}).click();await expect(page.getByText(/编辑功能需要安装 FFmpeg/)).toBeVisible()
 await page.screenshot({path:'artifacts/tutorial/small-window.png'});await page.getByRole('button',{name:'开始创作',exact:true}).click();await page.reload();await expect(guide).toHaveCount(0)
 await page.getByRole('button',{name:'画布',exact:true}).click();await page.getByRole('button',{name:'使用教程',exact:true}).click();await expect(guide).toBeVisible();await page.keyboard.press('Escape');await expect(guide).toHaveCount(0);await expect(page.getByRole('button',{name:'使用教程',exact:true})).toBeFocused()
 await page.getByRole('button',{name:'使用教程',exact:true}).click();await chapters.getByRole('button',{name:/连接模型/}).click();await page.getByRole('button',{name:'打开设置与连接'}).click();await expect(guide).toHaveCount(0);await expect(page.getByRole('button',{name:'关闭设置'})).toBeVisible();await page.getByRole('button',{name:'关闭设置'}).click()
 await page.getByRole('button',{name:'瀑布流',exact:true}).click();await page.getByRole('button',{name:'收起侧栏'}).click();await page.getByRole('button',{name:'使用教程',exact:true}).click();await page.getByRole('button',{name:'关闭使用教程'}).click();await page.reload();await expect(guide).toHaveCount(0)
 const state=await (await fetch(app.url+'/api/state')).json();assert.equal(state.jobs.length,0);assert.equal(state.assets.length,0);assert.equal(state.settings.providers.length,0)
 const fresh=await browser.newContext(),newPage=await fresh.newPage();await newPage.goto(app.url);await expect(newPage.getByRole('dialog',{name:'Viasgen-AI Studio使用教程'})).toBeVisible();await newPage.getByRole('button',{name:'关闭使用教程'}).click();await newPage.reload();await expect(newPage.getByRole('dialog',{name:'Viasgen-AI Studio使用教程'})).toHaveCount(0);await fresh.close()
 assert.deepEqual(errors,[]);console.log('教程验收通过：首次弹出、跳过/完成/关闭记忆、章节、复制、设置跳转、小窗口、画布入口、键盘焦点、新用户隔离；未生成任务。')
}catch(e){await page.screenshot({path:'artifacts/tutorial/failure.png'});throw e}
finally{await browser.close();await new Promise(r=>app.server.close(r))}
