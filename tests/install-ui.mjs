import {chromium,expect} from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import {startServer} from '../server/app.mjs'
const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'viasgen-ui-')),r=await startServer({port:0,dataDir}),errors=[]
const browser=await chromium.launch({headless:true,...(process.env.STUDIO_TEST_BROWSER?{executablePath:process.env.STUDIO_TEST_BROWSER}:{})})
const page=await browser.newPage({viewport:{width:1440,height:1000}})
page.on('pageerror',e=>errors.push(e.message));fs.mkdirSync('artifacts/installer',{recursive:true})
try{
 await page.goto(r.url);await expect(page).toHaveTitle('Viasgen-AI Studio · 本地 AI 工作台')
 await page.getByRole('button',{name:'检测与安装可选依赖'}).click()
 await expect(page.getByRole('heading',{name:'依赖与安装',exact:true})).toBeVisible()
 await expect(page.getByText(/应用运行环境 Node/)).toBeVisible({timeout:20000})
 await page.getByLabel('新引擎安装位置').fill(path.join(dataDir,'engines'))
 await page.getByLabel('下载源',{exact:true}).selectOption('china')
 await page.getByRole('button',{name:'保存下载偏好'}).click();await expect(page.getByText('安装偏好已保存')).toBeVisible()
 await page.screenshot({path:'artifacts/installer/center.png'})
 const ff=page.locator('.install-cards article').filter({hasText:'FFmpeg · 音频编辑'})
 await ff.getByRole('button').click();const plan=page.getByRole('region',{name:'安装确认'})
 await expect(plan).toBeVisible();await expect(plan).toContainText(path.join(dataDir,'engines','ffmpeg'))
 assert.equal((await(await fetch(r.url+'/api/install')).json()).jobs.length,0)
 await page.screenshot({path:'artifacts/installer/plan.png'})
 await plan.getByRole('button',{name:'取消',exact:true}).click();await expect(plan).toHaveCount(0)
 await page.setViewportSize({width:1000,height:700});await page.screenshot({path:'artifacts/installer/small-window.png'})
 const box=await page.locator('.settings-dialog').boundingBox();assert.ok(box.x>=0&&box.x+box.width<=1001)
 await page.getByRole('button',{name:'后台引擎',exact:true}).click();await expect(page.getByLabel('允许在线下载语音模型（下次启动生效）')).toHaveCount(1)
 await page.getByRole('button',{name:'依赖与安装',exact:true}).click()
 await page.getByRole('button',{name:'只用 API，去配置'}).click();await expect(page.getByRole('heading',{name:'模型 API',exact:true})).toBeVisible()
 await page.getByRole('button',{name:'关闭设置'}).click();await page.reload();await expect(page.getByRole('dialog',{name:'Viasgen-AI Studio使用教程'})).toHaveCount(0)
 const state=await(await fetch(r.url+'/api/state')).json();assert.equal(state.jobs.length,0);assert.equal(state.settings.providers.length,0);assert.deepEqual(errors,[])
 console.log('安装中心 UI 通过：首次入口、检测、源切换保存、安装计划/取消、API-only、1000×700、改名；没有下载模型或修改正式配置。')
}catch(e){await page.screenshot({path:'artifacts/installer/failure.png'});throw e}
finally{await browser.close();await new Promise(resolve=>r.server.close(resolve))}
