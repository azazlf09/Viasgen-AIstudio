import { startServer } from './app.mjs'
const { url } = await startServer({ port: Number(process.env.STUDIO_PORT || 4317), dataDir: process.env.STUDIO_DATA_DIR })
console.log(`Viasgen-AI Studio已启动：${url}`)
