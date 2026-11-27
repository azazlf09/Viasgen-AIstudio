export async function generateText({ job, url, key, signal, save, inputs = [] }) {
  const content = inputs.length ? [{type:'text',text:job.prompt}, ...inputs.map(a => ({type:'image_url',image_url:{url:`data:${a.mime};base64,${a.buffer.toString('base64')}`}}))] : job.prompt
  const messages = [...(job.systemPrompt ? [{ role: 'system', content: job.systemPrompt }] : []), ...(job.history || []), { role: 'user', content }]
  const response = await fetch(url + '/chat/completions', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: 'Bearer ' + key } : {}) },
    body: JSON.stringify({ model: job.model, messages, temperature: job.temperature, max_tokens: job.maxTokens, stream: job.stream }), signal, redirect: 'error'
  })
  if (!response.ok) throw new Error(`文本接口返回 HTTP ${response.status}；请检查模型 ID、权限和参数。`)
  job.outputText = ''
  let savedAt = 0
  function accept(data, streaming) {
    if (data.error) throw new Error('文本服务返回错误，请检查服务商任务记录')
    const choice = data.choices?.[0]
    const content = streaming ? choice?.delta?.content : choice?.message?.content
    if (typeof content === 'string') job.outputText += content
    if (job.outputText.length > 500000) throw new Error('文本结果超过 50 万字符，已停止接收')
    if (choice?.finish_reason) job.finishReason = choice.finish_reason
    if (Date.now() - savedAt > 500) { save(); savedAt = Date.now() }
  }
  if (response.headers.get('content-type')?.includes('text/event-stream')) {
    const reader = response.body.getReader(), decoder = new TextDecoder()
    let buffer = '', dataLines = [], done = false, finished = false
    function line(value) {
      if (value.endsWith('\r')) value = value.slice(0, -1)
      if (value.startsWith('data:')) dataLines.push(value.slice(5).trimStart())
      else if (!value && dataLines.length) {
        const payload = dataLines.join('\n'); dataLines = []
        if (payload === '[DONE]') { done = true; return }
        try { accept(JSON.parse(payload), true) } catch (error) {
          if (error instanceof SyntaxError) throw new Error('文本服务返回了无法解析的流式片段')
          throw error
        }
      }
    }
    try {
      while (!done) {
        const part = await reader.read()
        buffer += part.done ? decoder.decode() : decoder.decode(part.value, { stream: true })
        if (buffer.length > 1000000) throw new Error('文本服务返回的单个片段过大')
        let end
        while ((end = buffer.indexOf('\n')) !== -1 && !done) { line(buffer.slice(0, end)); buffer = buffer.slice(end + 1) }
        if (part.done) { if (buffer) line(buffer); line(''); finished = true; break }
      }
      if (!done && !job.finishReason) throw new Error('文本流意外中断，保留已收到的内容；请手动决定是否重新生成')
    } finally { if (!finished) await reader.cancel().catch(() => {}); reader.releaseLock() }
  } else accept(await response.json(), false)
  if (!job.outputText.trim()) throw new Error('接口未返回文本内容；请检查模型是否支持 Chat Completions')
}
