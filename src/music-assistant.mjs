export const musicAssistantInstruction='你是音乐创作助手。根据用户想法、目标时长和当前歌词，写原创歌词与可直接用于音乐生成的编曲描述。保留明确要求；短片段不要写整首长歌词。歌词使用 [Verse]、[Chorus] 等分段标签，纯音乐时 lyrics 为空。prompt 描述曲风、乐器、演唱、情绪及结构，不混入歌词。只输出 JSON 对象 {"prompt":"音乐描述","lyrics":"歌词"}，不要 Markdown 围栏。不要声称已生成或试听音频。'
export function parseMusicSuggestion(text) {
  let v;try{v=JSON.parse(text.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''))}catch{throw Error('返回内容不是完整 JSON，请重试或手动复制文本')}
  const prompt=v?.prompt??v?.['音乐描述'],lyrics=v?.lyrics??v?.['歌词']??''
  if(typeof prompt!=='string'||!prompt.trim()||prompt.length>20000||typeof lyrics!=='string'||lyrics.length>10000)throw Error('音乐描述或歌词格式无效，请检查模型输出')
  return {prompt:prompt.trim(),lyrics}
}
