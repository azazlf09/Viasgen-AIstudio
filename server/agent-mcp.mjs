import readline from 'node:readline'
import { canvasTools } from './agent-tools.mjs'

const bridge = process.env.CANVAS_BRIDGE_URL, token = process.env.CANVAS_BRIDGE_TOKEN
const send = value => process.stdout.write(JSON.stringify(value) + '\n')
const lines = readline.createInterface({ input: process.stdin, crlfDelay: Infinity })
lines.on('line', async line => {
  let request
  try {
    if (line.length > 200000) return
    request = JSON.parse(line)
    if (request.id === undefined) return
    let result
    if (request.method === 'initialize') result = { protocolVersion: request.params?.protocolVersion || '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'canvas', version: '0.1.0' } }
    else if (request.method === 'ping') result = {}
    else if (request.method === 'tools/list') result = { tools: canvasTools }
    else if (request.method === 'tools/call') {
      if (!bridge || !token) throw Error('缺少创作间连接信息')
      const url = new URL(bridge)
      if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1') throw Error('仅允许连接本机创作间')
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ name: request.params?.name, args: request.params?.arguments || {} }), signal: AbortSignal.timeout(20000), redirect: 'error' })
      const data = await res.json()
      result = { content: [{ type: 'text', text: JSON.stringify(data) }], isError: !res.ok }
    } else { send({ jsonrpc: '2.0', id: request.id, error: { code: -32601, message: 'Method not found' } }); return }
    send({ jsonrpc: '2.0', id: request.id, result })
  } catch (error) {
    if (request?.id !== undefined) send({ jsonrpc: '2.0', id: request.id, result: { content: [{ type: 'text', text: error.message }], isError: true } })
  }
})
