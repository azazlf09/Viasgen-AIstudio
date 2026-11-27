import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {Store} from '../server/store.mjs'
import {startServer} from '../server/app.mjs'
const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-composer-preview-')),store=new Store(dataDir),p=store.data.projects[0]
p.name='创作栏交互验证';p.draft.prompt='雨后街道，暖色路灯倒映在地面，电影感构图';p.draft.providerId='fixture-image';p.draft.model='image-preview';p.draft.ratio='3:2'
store.data.settings.providers=[{id:'fixture-image',name:'界面测试 · 图片 API',protocol:'openai-image',enabled:true,models:['image-preview','image-detail'],baseUrl:'http://127.0.0.1:1/v1',imageEdit:true},{id:'fixture-text',name:'界面测试 · 文本 API',protocol:'openai-chat',enabled:true,models:['text-preview'],baseUrl:'http://127.0.0.1:1/v1',vision:true}]
for(let i=1;i<=2;i++){const id='fixture-'+i,name=`参考构图 ${i}.png`;fs.copyFileSync(new URL('./fixtures/local-study.png',import.meta.url),path.join(dataDir,'assets',id+'.png'));store.data.assets.push({id,projectId:p.id,name,url:'/media/'+id+'.png',filename:id+'.png',mime:'image/png',width:1600,height:900,prompt:'界面测试素材',createdAt:Date.now(),favorite:false,source:'upload'})}
p.subjects=[{id:'fixture-subject',name:'场景参考',description:'雨后街道',references:['fixture-1']}];store.save()
const app=await startServer({port:4327,dataDir});console.log(JSON.stringify({url:app.url,dataDir}))
