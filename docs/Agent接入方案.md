# 本地 Agent 与音频接入 · 2026-10-29

已实现 Codex app-server、Claude Code headless CLI 适配、自动检测、画布 MCP 工具与 VoiceStudio 本地语音。检测不会发送推理请求。

## 使用

1. 打开“设置与连接 → 本地 Agent”，点击“扫描本机 Agent”。界面分别显示安装版本、协议是否可连接、认证状态。
2. 选择 Codex 或 Claude Code，勾选启用，保存设置。模型留空沿用该 Agent 本机默认配置，也可手填模型 ID。
3. 在“创作助手 → 导演 → 本地 Agent”描述需求。可选创作技能；勾选分享画布后才提供节点文本、关系和素材 ID 清单，不发送图片文件。
4. Agent 可读取模型能力、已启用自定义技能和本轮画布，提出图片、视频或声音方案。点击“放入画布，检查后生成”创建生成节点，再点击生成。即梦 CLI 仍需要预览并确认提交。
5. 使用音频前打开 VoiceStudio；进入“本地音频”，检测本机地址、添加到创作间、保存。画布选择“声音”，瀑布流选择“语音生成”，选择模型和音色，输入朗读文本。

程序不在默认位置时填写绝对路径。支持原生 Codex / Claude 可执行文件、可识别的官方 npm 入口；不执行任意 shell 脚本。安装或升级后可重新扫描。

## 运行方式

Agent 负责规划和工具循环，复用现成运行时；生成任务继续使用已有 API/CLI 执行链。Agent 模型与媒体生成模型分别配置。进程在本机不代表推理离线，消息会发到用户所选 Agent 的模型服务。

- Codex：app-server stdio，创建临时只读会话；禁用继承的 MCP、插件、shell、hooks、记忆和联网搜索，注册本应用 canvas MCP。启动后核对工具清单，出现无关工具则停止，不发推理请求。这些限制只用于创作会话，不改用户全局配置。
- Claude：官方 headless CLI，stream-json；保留本机已有认证，禁用内置工具、外部 MCP、hooks 和 slash commands，只开放 canvas MCP。
- 会话上下文：应用保存对话记录，每次带入同一项目和对话最近 10 轮成功文本。当前不是原生 Agent 会话恢复；中断后手动重试，不自动重提。
- MCP 工具：read_canvas、list_models、list_skills、read_skill、propose_generation。技能只提供文本指令，不执行导入脚本；内置角色通过当前选中的创作指令提供，自定义技能可通过工具检索。
- 每轮最多 12 个待确认方案，不直接运行 CLI、提交媒体生成或编辑项目文件。方案先进入界面，再由用户放入画布；画布修改沿用原有撤销和保存机制。
- 工具桥使用本轮临时令牌，完成或停止后失效，不写入项目文件。模型列表不包含密钥。

## VoiceStudio

本机服务默认 http://127.0.0.1:3900。专用适配器查询 /health、/models、/v1/models、/v1/audio/voices，过滤未安装的 TTS 引擎。生成使用 /v1/audio/speech，输出 WAV，单次朗读最多 4096 字符。音频与其他素材一样支持画布播放、瀑布流记录、下载和复用。

本机验证版本 0.5.7，GPU 为 RTX 5070，5 个已安装模型中当前可用 TTS 引擎是 omnivoice 和 omnivoice-subprocess。安装目录、环境和模型仍位于 G 盘，不重装、不迁移。重新检测可更新引擎与音色清单；默认别名不代表云端同名声音。

### 2026-11-25：语音目标时长与大图预览

瀑布流选择“语音生成 → 更多参数 → 语音时长”，可选自动生成或指定 1～120 秒的目标时长，支持小数。画布声音节点使用同一控件。目标值独立保存为 `speechDuration`，传入 VoiceStudio `/v1/audio/speech` 的 `duration`；视频时长不参与语音请求。切换不支持的服务或模型会清除该参数，旧任务默认自动时长。

仅为本机源码确认接收 duration 的 OmniVoice、OmniVoice subprocess、OmniVoice GGUF 展示该选项；本轮真实生成为 OmniVoice，其他两种仅核对参数链，不代表逐引擎实测。通用语音 API 保留按文本自然生成。目标时长由模型控制，不裁剪、不补静音、不保证精确到指定秒数；任务卡片额外显示 WAV 文件解析出的实际时长。

本轮在隔离项目中生成同一句话，目标 6 秒输出 6.20 秒、目标 3 秒输出 3.20 秒。浏览器验证自动模式、刷新恢复和切换普通 API 后隐藏时长输入。首次加载遇到 Hugging Face 联网失败，本轮测试进程使用已有缓存离线启动后通过，未改用户持久环境或安装模型。测试数据保存在 `data/preview-voice-verification`。

画布图片节点和素材节点双击进入覆盖窗口的大图；瀑布流点图直接进入，素材详情也有“全屏看图”。支持滚轮/按钮缩放、拖动、原始尺寸、适应窗口、下载原图、Esc 退出。“切换屏幕全屏”取决于宿主许可；本轮内置浏览器禁止该权限，已验证提示和窗口预览回退，未声称屏幕全屏在该浏览器通过。

54 项自动测试、类型检查和生产构建通过；大图双击、两种节点、详情入口、瀑布流、滚轮缩放、拖动和 Esc 均在实际浏览器验证。重启创作间加载新构建；语音生成仍需先打开 VoiceStudio。

## 验证与限制

- 40 项自动测试通过，TypeScript 和生产构建通过。
- 真实本机 Codex 0.162.0-alpha.17.2、Claude Code 2.1.131 的版本、协议、认证状态检测通过。
- 真实 Codex 创建会话与 canvas MCP 发现成功，只暴露五个画布工具；未发送真实模型推理。Claude 实际模型回合与额度也尚未验收。
- 浏览器实测扫描、保存、启用、方案卡片放入画布、音色选择和两模式结果共用。Agent 回复来自明确标注的隔离替身，不代表真实 LLM 输出。
- 真实 VoiceStudio 用默认音色生成测试句，WAV 时长约 2.99 秒；浏览器播放状态正常，结果回存隔离项目。
- 仍无自动批量生成、任意 CLI 执行、自动连线编辑、语音克隆训练或时间线混音。ComfyUI 按原约定延后。

## 分发

公司与社团成员自行安装/登录 Agent，在设置中扫描连接。作者个人程序路径、账号、模型缓存与项目数据不随源码包分发。VoiceStudio 作为独立本地服务安装；本项目不打包其模型或授权文件。

## 依据

- [Codex app-server](https://learn.chatgpt.com/docs/app-server)
- [Codex 配置参考](https://learn.chatgpt.com/docs/config-file/config-reference)
- [Claude Code headless 官方文档](https://code.claude.com/docs/en/headless)
- VoiceStudio 0.5.7 本机源码与实际接口响应；[项目中文文档](https://github.com/debpalash/VoiceStudio/blob/main/docs/readme/README_CN.md)。
