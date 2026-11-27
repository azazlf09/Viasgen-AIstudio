import {chromium,expect} from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import {startServer} from '../server/app.mjs'
const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'viasgen-qwen-ui-')),r=await startServer({port:0,dataDir}),errors=[]
const browser=await chromium.launch({headless:true,...(process.env.STUDIO_TEST_BROWSER?{executablePath:process.env.STUDIO_TEST_BROWSER}:{})})
const page=await browser.newPage({viewport:{width:1440,height:1000}})
page.on('pageerror',e=>errors.push(e.message));fs.mkdirSync('artifacts/qwen21',{recursive:true})
try{
 await page.goto(r.url);await page.getByRole('button',{name:'检测与安装可选依赖'}).click()
 await expect(page.getByText('Qwen-Image-2.1 · INT8',{exact:true})).toBeVisible()
 await page.getByRole('button',{name:'本地工作流',exact:true}).click()
 await page.getByRole('button',{name:'载入 Qwen-Image-2.1 模板'}).click()
 await expect(page.getByLabel('工作流名称')).toHaveValue('Qwen-Image-2.1 · 本地')
 await expect(page.getByText(/Qwen 2.1：无图文生图/)).toBeVisible()
 await page.getByLabel('ComfyUI 地址').fill('http://127.0.0.1:8189')
 await page.getByRole('button',{name:'添加到Viasgen-AI Studio'}).click()
 await page.screenshot({path:'artifacts/qwen21/settings.png'})
 await page.getByRole('button',{name:'保存设置',exact:true}).click()
 const s=await(await fetch(r.url+'/api/state')).json(),p=s.settings.providers[0]
 assert.equal(p.imageEdit,true);assert.equal(p.comfy.qwenReferences.conditioningNodeId,'4');assert.equal(p.comfy.workflow['7'].inputs.steps,25)
 await page.getByRole('button',{name:'模型',exact:true}).click()
 await page.getByRole('dialog',{name:'选择模型'}).getByRole('button',{name:/Qwen-Image-2.1/}).click()
 await page.locator('.feed-composer').getByRole('button',{name:'上传参考',exact:true}).click()
 await expect(page.getByText('项目素材 · 已选 0 / 10')).toBeVisible()
 await page.getByRole('button',{name:'关闭参数面板'}).click()
 await page.getByRole('button',{name:'画面比例与清晰度'}).click()
 await page.getByLabel('分辨率模式').selectOption('custom')
 await page.getByLabel('自定义宽度').fill('1000');await page.getByLabel('自定义高度').fill('777')
 await page.getByRole('button',{name:'一键对齐'}).click()
 await expect(page.getByLabel('自定义宽度')).toHaveValue('992');await expect(page.getByLabel('自定义高度')).toHaveValue('768')
 await page.getByRole('button',{name:'关闭参数面板'}).click()
 await page.getByRole('button',{name:'本地参数',exact:true}).click()
 await expect(page.getByText(/Qwen 2.1 · 0～10/)).toBeVisible()
 await page.screenshot({path:'artifacts/qwen21/saved.png'})
 await page.reload();assert.deepEqual(errors,[])
 console.log('Qwen UI 通过：安装项、模板、中文多参说明、参数映射、设置持久化；未使用正式数据。')
}finally{await browser.close();await new Promise(resolve=>r.server.close(resolve))}
