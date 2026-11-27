import {chromium,expect} from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {startServer} from '../server/app.mjs'
import {musicDefaults} from '../src/music.mjs'
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-audio-ui-')),shots='artifacts/audio-tools-ui',errors=[],calls=[]
fs.mkdirSync(shots,{recursive:true})
const mock=http.createServer(async(req,res)=>{let body='';for await(const b of req)body+=b;calls.push(JSON.parse(body));res.setHeader('Content-Type','application/json');res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({prompt:'Warm acoustic pop, piano, gentle percussion',lyrics:'[Verse]\n雨停在窗前\n灯火照亮明天'})},finish_reason:'stop'}]}))})
await new Promise(r=>mock.listen(0,'127.0.0.1',r))
const f=await startServer({port:0,dataDir:dir}),p=f.store.data.projects[0]
const request=async(method,route,body)=>{const r=await fetch(f.url+route,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});assert.equal(r.status,200,route);return r.json()}
const music={id:'ace',name:'ACE 测试',enabled:true,protocol:'comfyui',baseUrl:'http://127.0.0.1:1',models:['ACE 测试模型'],comfy:{kind:'audio',music:{conditioningNodeId:'1',latentNodeId:'2'},bindings:{seed:{nodeId:'3',input:'seed'}},workflow:{'3':{class_type:'KSampler',inputs:{seed:1}}}}}
f.store.data.settings.providers=[music,{id:'text',name:'本地文本模拟',protocol:'openai-chat',baseUrl:`http://127.0.0.1:${mock.address().port}/v1`,models:['mock'],enabled:true}]
p.draft={...p.draft,kind:'audio',providerId:'ace',model:'ACE 测试模型',prompt:'温暖的配乐',music:musicDefaults}
for(let i=0;i<2;i++){
 const file=path.join(dir,'tone'+i+'.wav');execFileSync('ffmpeg',['-v','error','-f','lavfi','-i',`sine=frequency=${440+i*220}:sample_rate=48000:duration=20`,'-ac','2',file],{windowsHide:true})
 const a=await request('POST','/api/assets',{projectId:p.id,name:'UI 测试音频 '+i,mime:'audio/wav',base64:fs.readFileSync(file).toString('base64')})
 if(!i)f.store.data.jobs.push({...p.draft,id:'seed-job',projectId:p.id,createdAt:Date.now()-1000,status:'succeeded',outputIds:[a.id],comfyRuns:[{seed:1234}]})
}
f.store.save()
const browser=await chromium.launch({headless:true,...(process.env.STUDIO_TEST_BROWSER?{executablePath:process.env.STUDIO_TEST_BROWSER}:{})})
const page=await browser.newPage({viewport:{width:1440,height:1000}})
await page.addInitScript(()=>localStorage.setItem('studio-tutorial-seen','1'))
page.on('pageerror',e=>errors.push(e.message))
try{
 await page.goto(f.url)
 await page.getByRole('button',{name:'编辑音频',exact:true}).first().click()
 const dialog=page.getByRole('dialog',{name:'音频编辑',exact:true}),audio=dialog.locator('audio').first()
 await expect(page.getByLabel('音频选区结束')).toHaveValue('20')
 await expect(page.getByRole('menuitem')).toHaveCount(0)
 const wave=await page.getByLabel('拖选音频区间').boundingBox();await page.mouse.move(wave.x+wave.width*.1,wave.y+30);await page.mouse.down();await page.mouse.move(wave.x+wave.width*.3,wave.y+30,{steps:10});await page.mouse.up()
 assert.ok(Math.abs(Number(await page.getByLabel('音频选区开始').inputValue())-2)<.1)
 assert.ok(Math.abs(Number(await page.getByLabel('音频选区结束').inputValue())-6)<.1)
 await page.getByLabel('音频选区开始').fill('1');await page.getByLabel('音频选区结束').fill('1.4')
 await page.getByRole('button',{name:'试听选区',exact:true}).click();await expect.poll(()=>audio.evaluate(a=>a.currentTime)).toBeGreaterThan(1.1);await expect.poll(()=>audio.evaluate(a=>a.paused)).toBe(true)
 await page.getByLabel('音频选区结束').fill('6');await page.getByLabel('音频淡入').fill('0.2');await page.getByLabel('音频淡出').fill('0.3');await page.getByLabel('音频音量').fill('-3')
 await page.getByRole('button',{name:'保存新版本'}).click();await expect(page.getByRole('link',{name:'下载新版本'})).toBeVisible()
 const output=page.getByLabel('编辑结果试听');await expect.poll(()=>output.evaluate(a=>a.duration)).toBe(5)
 await output.evaluate(a=>a.play());await expect.poll(()=>audio.evaluate(a=>a.paused)).toBe(true)
 await page.getByRole('button',{name:'试听选区',exact:true}).click();await expect.poll(()=>output.evaluate(a=>a.paused)).toBe(true)
 const dl=page.waitForEvent('download');await page.getByRole('link',{name:'下载新版本'}).click();assert.match((await dl).suggestedFilename(),/\.flac$/)
 await page.screenshot({path:shots+'/edit.png'})
 await page.getByRole('button',{name:'音频更多操作'}).click();await page.getByRole('menuitem',{name:'版本对比'}).click()
 await page.getByRole('button',{name:/播放 A/}).click();await expect.poll(()=>audio.evaluate(a=>a.paused)).toBe(false)
 const firstSrc=await audio.getAttribute('src');await page.getByRole('button',{name:/播放 B/}).click();await expect.poll(()=>audio.getAttribute('src')).not.toBe(firstSrc);await expect.poll(()=>audio.evaluate(a=>a.paused)).toBe(false)
 await page.getByRole('button',{name:/播放 A/}).click();await expect(audio).toHaveAttribute('src',firstSrc);await expect.poll(()=>audio.evaluate(a=>a.paused)).toBe(false)
 await page.getByRole('button',{name:'音频更多操作'}).click();await page.screenshot({path:shots+'/advanced-menu.png'})
 await page.getByRole('menuitem',{name:'局部重做 · ACE'}).click();await expect(page.getByRole('button',{name:'生成新版本'})).toBeDisabled()
 await page.getByLabel('音频改编描述').fill('温暖钢琴，轻柔打击乐');await page.getByLabel('音频选区开始').fill('2');await page.getByLabel('音频选区结束').fill('15');await expect(page.getByRole('button',{name:'生成新版本'})).toBeEnabled()
 await page.screenshot({path:shots+'/region.png'})
 await page.getByRole('button',{name:'关闭音频编辑'}).click()
 await page.getByRole('button',{name:'写歌词 / 编曲'}).click();await page.getByLabel('助手纯音乐').uncheck();await page.getByLabel('音乐创作想法').fill('雨后的小城，温暖中文歌曲')
 await page.getByRole('button',{name:'生成歌词与编曲'}).click();await expect(page.getByLabel('助手音乐描述')).toHaveValue('Warm acoustic pop, piano, gentle percussion',{timeout:10000})
 await page.screenshot({path:shots+'/lyrics.png'})
 await page.getByRole('button',{name:'填入创作栏'}).click();await expect(page.getByLabel('创作描述')).toHaveValue('Warm acoustic pop, piano, gentle percussion')
 await expect.poll(()=>f.store.data.projects[0].draft.music.lyrics).toContain('雨停在窗前');assert.equal(f.store.data.projects[0].draft.music.instrumental,false);assert.equal(calls.length,1);assert.match(calls[0].messages.at(-1).content,/创作带歌词歌曲/)
 assert.equal(f.store.data.jobs.filter(j=>j.id!=='seed-job').length,1,'只生成歌词文本，不自动生成音乐')
 await page.getByRole('button',{name:'创作助手',exact:true}).click();await page.getByLabel('导演技能').selectOption('builtin-music');await page.getByLabel('导演消息').fill('再写一个副歌');await page.getByRole('button',{name:'发送',exact:true}).click()
 await expect.poll(()=>calls.length).toBe(2);await expect.poll(()=>f.store.data.jobs.find(j=>j.purpose?.startsWith('director:'))?.status).toBe('succeeded');await page.getByRole('button',{name:'关闭创作助手'}).click()
 await page.getByRole('button',{name:'编辑音频',exact:true}).first().click();await page.getByRole('button',{name:'音频更多操作'}).click();await page.getByRole('menuitem',{name:'送入画布'}).click()
 await page.getByRole('button',{name:'画布',exact:true}).click();await page.locator('.node-media').first().dblclick({position:{x:10,y:10}});await expect(dialog).toBeVisible();await page.getByRole('button',{name:'关闭音频编辑'}).click()
 await page.getByRole('button',{name:'瀑布流',exact:true}).click();await page.screenshot({path:shots+'/feed.png'})
 assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,checks:['wave-drag','range-preview','trim-fades-export','solo-playback','ab-compare','advanced-menu','region-limits','lyrics-apply','director-music','canvas-editor'],screenshots:shots,data:dir},null,2))
}catch(e){await page.screenshot({path:shots+'/failure.png'});throw e}
finally{await browser.close();await new Promise(r=>f.server.close(r));await new Promise(r=>mock.close(r))}
