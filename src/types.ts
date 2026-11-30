import type { Node, Edge, Viewport } from '@xyflow/react'
export type Kind = 'image' | 'video' | 'text' | 'audio'
export type StudioNode = Node<{ title: string; text?: string; assetId?: string; kind?: Kind; params?: Draft }, 'text' | 'generator' | 'asset'>
export type ComfyLora = {name:string;enabled:boolean;strength:number;clipStrength?:number}
export type MusicParams = {useTheory?:boolean;instrumental:boolean;lyrics:string;duration:number;bpm:number;language:string;keyscale:string;timesignature:string;generateAudioCodes:boolean}
export type Draft = { videoPostprocess?:'relay2'; music?:MusicParams; speechDuration?:number; comfyLoras?:ComfyLora[]; prompt: string; providerId: string; model: string; ratio: string; sizeMode?:'preset'|'custom'; width?:number; height?:number; count: number; kind: Kind; references: string[]; systemPrompt?: string; temperature?: number; maxTokens?: number; stream?: boolean; skillId?:string; skillVersion?:number; skillStep?:string; skillRunId?:string; outputFormat?:'text'|'storyboard'; duration?:number; resolution?:string; voice?:string; maskAssetId?:string; operation?:string; history?:{role:'user'|'assistant';content:string}[]; purpose?:string }
export type Shot = { id:string; title:string; description:string; camera:string; duration:number; dialogue:string; prompt:string; assetId?:string }
export type SkillFile = {path:string;content:string}
export type SkillStep = {id:string;name:string;kind:Kind;file:string;resources:string[];outputFormat:'text'|'storyboard'}
export type SkillContent = {name:string;description:string;category:string;instructions:string;outputFormat:'text'|'storyboard';vision?:boolean;files?:SkillFile[];steps?:SkillStep[]}
export type Skill = SkillContent & {id:string;enabled?:boolean;version?:number;origin?:string;draft?:SkillContent;revisions?:{version:number;savedAt:number;content:SkillContent}[]}
export type HttpAdapter = { kind:'image'|'video'|'audio'; submitPath:string; body:Record<string,unknown>; pollPath?:string; idPath?:string; statusPath?:string; successValues?:string[]; failureValues?:string[]; resultPath:string; resultMime:string; pollSeconds?:number }
export type Project = { id: string; name: string; createdAt: number; updatedAt: number; mode: 'feed' | 'canvas'; nodes: StudioNode[]; edges: Edge[]; viewport: Viewport; draft: Draft; shots?:Shot[]; directorThread?:string; subjects?:{id:string;name:string;description:string;references:string[]}[] }
export type Asset = { id: string; projectId: string; nodeId?: string; name: string; url: string; mime: string; prompt: string; model?: string; createdAt: number; favorite: boolean; source: string; width?: number; height?: number }
export type AgentConfig = { enabled:boolean; engine:'codex'|'claude'; executable:string; model:string }
export type AgentDetection = {engine:'codex'|'claude';executable:string;installed:boolean;protocol:boolean;auth:string;version:string;models:string[];model:string;message:string}
export type AgentProposal = {id:string;title:string;draft:Draft;nodeId?:string}
export type Job = Draft & { parentJobId?:string;postprocessJobIds?:string[];postprocessError?:string; startedAt?:number;finishedAt?:number;deletedAt?:number;videoRun?:{engine:string;requestedSeconds:number;frames:number;fps:number;seconds:number;width:number;height:number;steps:number}; musicRun?:{engine:string;prompt:string;lyrics:string;maxDuration:number;outputs?:{assetId:string;seconds:number}[]}; id: string; projectId: string; nodeId?: string; status: 'draft' | 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled'; createdAt: number; error?: string; outputIds: string[]; outputText?: string; finishReason?: string; audioDurationSeconds?:number; remoteId?:string; remoteStatus?:string;agentEngine?:'codex'|'claude';agentActivity?:string;agentProposals?:AgentProposal[] }
export type ComfyBinding = {nodeId:string;input:string}
export type ComfyConfig = {kind?:'image'|'audio'|'video';video?:{engine:'pika-h3'|'pi-h3';steps?:number;conditioningNodeId:string;createNodeId:string};music?:{engine?:'ace-step15'|'minimax-music3'|'yue2';conditioningNodeId:string;latentNodeId:string;abcNodeId?:string};qwenReferences?:{conditioningNodeId:string;latentNodeId:string;samplerNodeId:string};h3References?:{conditioningNodeId:string;expansionNodeId?:string};loraNodeId?:string;workflow:Record<string,{class_type:string;inputs:Record<string,unknown>;_meta?:{title?:string}}>;bindings:{prompt?:ComfyBinding;width?:ComfyBinding;height?:ComfyBinding;seed?:ComfyBinding;images:ComfyBinding[]};outputNodes:string[];pixels:number}
export type Provider = { id: string; name: string; protocol: 'openai-image' | 'openai-chat' | 'openai-speech' | 'voicestudio' | 'comfyui' | 'http-task' | 'custom'; baseUrl: string; models: string[]; enabled: boolean; hasKey?: boolean; apiKey?: string; clearKey?: boolean; vision?:boolean; imageEdit?:boolean; adapter?:HttpAdapter;comfy?:ComfyConfig;voices?:{id:string;name:string;type?:string}[] }
export type Tool = { id: string; name: string; executable: string; enabled: boolean }
export type Settings = { providers: Provider[]; tools: Tool[]; comfyUrl: string; secretStorage?: string; skills?:Skill[];agent?:AgentConfig }
export type Snapshot = { projects: Project[]; assets: Asset[]; jobs: Job[]; settings: Settings; dataDir: string }
declare global { interface Window { api?: { request: (method: string, route: string, body?: unknown) => Promise<any>; chooseDirectory?:(current?:string)=>Promise<string|null>; desktop: boolean } } }

export async function request<T = any>(method: string, route: string, body?: unknown): Promise<T> {
  if (window.api) return window.api.request(method, route, body)
  const response = await fetch(route, { method, headers: { 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || '请求失败')
  return result
}
