# Viasgen-AI Studio（原创作间）

2026-11-27 用户恢复 Qwen-Image-2.1 接入，另要求调研的是 **H3 视频**加速（Pika Flex、pi-H3）、RelayVSR、低显存与一采二采，不能混作 H3-Image。Qwen 独立模板在 src/qwen-workflow.mjs，动态 0～10 参考在 server/qwen-references.mjs；图 1 居中裁切到输出尺寸，其余参考保持比例，宽高按 32 对齐。描述原样传入，LoRA 默认空，CPU KV cache；安装清单固定官方三份 INT8/VAE 文件及 SHA。Qwen Research License 仅非商业研究／评估，商用需另获许可。视频本轮仅调研，不自动安装实验插件或替换生产环境。见 docs/Qwen-Image-2.1接入.md 与 docs/H3视频加速与高清方案调研.md。

2026-11-27 用户授权上传私有仓库 `azazlf09/Viasgen-AIstudio`，显示名 `Viasgen-AI Studio`，不搬动项目或 data。Electron userData 固定保留旧 local-canvas-studio，避免改名丢失教程状态。源码公开发布仍需用户另行明确授权。

2026-11-27 首次安装：`Setup.cmd` / `scripts/setup.ps1` 安装独立 Node 24 和前端依赖；`Launch.vbs` 缺依赖时转入安装。`InstallSettings.tsx` / `server/installer.mjs` / `install-recipes.mjs` / `install-download.mjs` 提供只读检测、安装计划、独立后台、四组模型清单、校验断点、取消重试、下载源；记录在 data/installation.json。VoiceStudio 模型沿用其官方后台管理 API。安装和运行分开，不自动覆写正式 providers 或旧环境；受管环境 marker 完成后才能启动。具体源范围与边界见 docs/首次安装与下载源.md。

安装实测：全新源码包 Node/npm/Electron + 构建通过；FFmpeg 镜像断点下载与哈希通过；两个新装 CPU 后台在 18189/13900 健康检查通过，rgthree 与 H3 节点可用，VoiceStudio 镜像实际路径为 /api/settings/hf-mirror。受管 CPU Comfy 要带 --cpu，Python 后台必须 UTF-8 输出避免 rgthree 表情导致 GBK 崩溃。Comfy 安装仅过滤官方示例媒体和离线文档依赖，保留推理与网页依赖；不编辑上游 requirements。隔离环境 G:/Viasgen-Installer-Verification 不提交，也不是正式启用配置。CUDA 新装和全模型下载未全量实测。

## 用途
Windows 本地 AI 创作桌面工具：同一项目在无限画布与瀑布流之间切换，复用本地素材、提示词和生成记录。当前阶段先完成前端交互、模型 API 设置和即梦 CLI 接口；ComfyUI / Qwen-Image-2.1 接入延后（用户 2026-10-27 明确调整）。

2026-11-25 用户恢复 ComfyUI 接入，明确选择「当前工作流-加载优化-保留扩写」。H3 服务使用本机 8189，Qwen-Image-2.1 仍未接入。专用适配在 `server/comfy.mjs` / `src/ComfySettings.tsx`，说明见 `docs/ComfyUI接入.md`。只接受 API JSON；映射字段必须连接到输出，普通参考图数量需与固定映射一致。停止本地接收不调用全局 interrupt。私有工作流和测试素材仅存 data。

2026-11-26 H3 自动多参：`server/h3-references.mjs`，配置 `comfy.h3References` 指定 H3 条件与 TextGenerateV2 扩写节点；0～4 张按序动态添加 LoadImage，同时连入两个节点。无图不修改原扩写，有图使用创作间自编多图编辑扩写指令，第一张默认主要编辑对象。与固定图片映射互斥，拒绝节点已有图片输入。保留 LoRA、自定义宽高和实际任务图；不宣称独立参考权重或遮罩已支持。

2026-11-26 用户关闭桌面后已备份并正式启用 `comfy-h3-expansion` 多参：条件节点 5、扩写节点 15，imageEdit=true；2 个项目、37 个素材、37 条任务及其余设置逐项比较未变。正式启用记录在 `data/h3-reference-verification/正式启用记录.json`。57 项测试、双参考真实生成与浏览器交互已通过；四图、大尺寸与多参叠加 LoRA 尚未实测。

2026-11-25 LoRA：`ComfyOptions.tsx` 仅在 ComfyUI 本地参数内展开；`comfy-loras.mjs` 共享校验及 rgthree 动态输入适配。配置 `loraNodeId` 指向参与输出的 Power Lora Loader；任务 `comfyLoras` 保存文件、开关、模型/可选 CLIP 强度，undefined 沿用模板、[] 不加载。服务端提交时固定快照；切换 API 不携带 LoRA。正式 H3 使用当前优化版加第 38 号加载器的 API 副本，保留 8096 tokens；默认关闭新增 LoRA。原推荐版子图已有 LoRA，但扩写上限为 2048，不自动切换。W4A8 + 尘星 0.65 实测 208 patches、512 方图及同种子关闭对照通过。环境已迁移到 G:/ComfyUI-Images，使用 run_h3.bat；旧 A 盘 ComfyUI 源目录已失效。

2026-10-27 用户追加：完善动态连线，接入可自配 API 的 LLM 创作功能；先面向公司与社团流通，后续再开源。

## 架构
- 2026-11-26 教程：`Tutorial.tsx` / `tutorial.css` 六章，首次加载项目自动弹出；关闭、跳过、完成或去设置后通过当前应用用户的 localStorage `studio-tutorial-seen` 记忆，不写正式工作区。侧栏底部入口，画布/收起侧栏时顶部问号；可手动重看，不因普通更新再次弹出。`tests/tutorial-ui.mjs` 验证新用户隔离、重开不弹、焦点循环、Esc、章节、复制、设置跳转和 1000×700 视口；教程不自动生成或修改参数。测试截图在 artifacts/tutorial。
- 2026-11-26 音乐参数复核：浏览器真实提交两模型各 10/20 秒与同种子换描述，共六次；YuE2 实际 10/20/20 秒，MiniMax 9.996/19.992/19.992 秒；A/B 解码 PCM 不同。用户 180 秒→14～27 秒由原生 MiniMax 提前结束造成，max_duration 已正确传入，不能承诺强制定长。新增可选 music.useTheory（默认 false），避免两新模型追加默认 120 BPM 与用户提示词冲突；ACE 不受影响。`MusicRunInfo.tsx` 显示实际输入与上限，server/flac-duration.mjs 读取新结果采样时长；旧任务从 comfyRuns 展示输入。72 测试及 UI 回归通过，隔离实测 data/music-parameter-check，正式数据未改。
- 2026-11-26 音频编辑第一批：`server/audio-tools.mjs` / `AudioEditor.tsx` 提供波形选区、原音频试听、裁剪/淡入淡出/增益和三格式保存，不覆盖原文件；FFmpeg/ffprobe 必需，最长 10 分钟。更多菜单含 A/B、原模型另一版及种子对照、备注、ACE 参考改编和局部重做。后两者基于原生 ReferenceTimbreAudio 与 VAEEncodeAudio；局部为截取后重生成拼回，不冒充原生遮罩、保旋律翻唱或续写。`MusicAssistant.tsx` 复用文本 API，原创歌词/编曲模板，填入不自动生音乐；导演文本请求不再继承音乐参数。69 项测试与实际浏览器通过；真实 ACE 两次 30 秒结果，局部 5～15 秒以外 PCM 一致，源文件哈希不变；隔离数据在 `data/audio-tools/`，正式配置未修改。YuE2 转谱翻唱、MiniMax 状态续写、分轨未开放。
- 2026-11-26 新增 YuE2 / MiniMax Music 3 原生 ComfyUI 音乐：`src/music-workflow.mjs` 自动识别，`server/music-workflow.mjs` 分模型映射；旧 music 无 engine 仍按 ACE-Step。YuE2 同步 ABC 与音乐节点的描述/歌词/种子，关闭规划改为空 ABC；两者实际生成秒数连接空音频，UI 称最长时长。YuE2 当前仅歌曲；MiniMax 纯音乐仅提示词模式，未专项试听。官方 INT8 共 4 文件校验通过；5070 12 GB 两段 30 秒请求已成功回存（YuE2 30 秒/48k，MiniMax 29.71 秒/44.1k），65 测试与浏览器验证通过。正式新增两服务和独立试听项目，原 2 项目/59 素材/58 任务及设置逐项不变。普通工作流在 h3 用户目录；详见 `docs/本地音乐接入.md`。不可将原版公开评测直接当作本机量化效果，也不声称 YuE2 公司商用许可已获得。
- 2026-11-26 本地音乐：原生 ACE-Step 1.5 Turbo AIO 通过现有 ComfyUI 8189 接入，provider `comfy-ace-step15`；`comfy.kind=audio` / `comfy.music` 标明条件与空音频节点，默认无 kind 仍为图片。`Draft.music` 独立保存纯音乐、歌词、10～180 秒、BPM、语言、调式、拍号和音乐规划，切到语音或图片清理参数。`server/ace-music.mjs` 同步两个时长和种子；FLAC 输出兼容 audio/x-flac。61 项测试、两段 30 秒真实音频回流与浏览器播放、普通 ComfyUI 画布实际运行通过。正式配置已备份，只新增音乐服务，既有 2 项目/57 素材/56 任务不变。未验证长音频、翻唱、分轨、音乐 LoRA；详见 `docs/本地音乐接入.md`。私有工作流及实测音频仍仅存 data 与本机 ComfyUI。
- 2026-11-26 后台启停：`server/engines.mjs` / `EngineSettings.tsx`，设置独立写入 `data/engines.json`，默认不随应用启动。仅固定 VoiceStudio 3900 与 ComfyUI H3 8189 启动模板；不执行任意命令。Windows 进程 PID、创建时间和程序路径匹配后才恢复管理，外部进程只复用；有本应用生成任务或 ComfyUI 队列任务时拒绝关闭。VoiceStudio 离线复用已有模型。退出应用保留后台。当前 ComfyUI 外部实例未中断，冷启动未实测；语音真实启停、自动启动与独立服务恢复管理已验证。
- 2026-11-26 瀑布流：`CreationFeed.tsx` / `feed-navigation.css`，进入项目和模式时定位最新，ResizeObserver 跟随媒体布局；离开底部后不自动拉回。14px 滚动条与 34px 上下跳转按钮；顶部只显示向下、底部只显示向上、中间显示两个。55 项自动测试与实际浏览器验证通过。
- `src/`：React + TypeScript 界面，画布使用 React Flow。
- `server/`：本地文件持久化、模型 API 配置与测试、CLI 检测。
- `electron/`：Electron 主进程与 preload，桌面窗口通过受控 IPC 请求本地服务。
- `data/`：用户项目、素材和设置，不提交版本库。
- `tests/`：隔离数据目录的后端与界面集成检查。

## 命令
- `npm run dev`：本地网页开发。
- `npm run build`：类型检查与生产构建。
- `npm start`：启动桌面工具。
- `npm test`：本地服务与配置隔离测试。

## 约定
- 中文界面、深色克制布局，实际在浏览器/桌面验证 UI。
- 前端对标以用户指定的 LibTV 画布和即梦 generate 页为准，具体证据见 docs/前端对标记录.md；不可再用产品首页推测工作台。
- 画布采用中性灰全屏背景、浮动工具栏、节点下方参数编辑；瀑布流按创作任务分批呈现提示词、参数和结果。避免宣传横幅与素材图库替代创作主界面。
- 生成节点各自持有 data.params，瀑布流草稿单独存于 project.draft；两种模式共用素材和任务，不共用当前编辑参数。
- REA 静态分析产物与原站截图仅存 research/，不随产品发布；静态候选关系不等于已验证的运行时行为。
- 修改前读完整文件；不将模拟生成结果作为真实模型输出。
- 后续工作流导入使用 ComfyUI API JSON；参数映射可检查、可修改。
- 项目与素材默认保存在本工程 data 下；原始素材不被覆盖。
- 当前阶段不自动调用付费生成；API 连接测试只读取模型列表，CLI 检测只执行版本命令。
- API Key 通过桌面端系统加密存储；浏览器预览只允许会话级凭据，不以明文落盘。
- 不自动更新或删除用户现有 ComfyUI、模型、依赖与项目。
- 连线必须实际传递输入；新节点与连接一次撤销，禁止循环、重复和自连。LLM 仅传递最新成功结果，失败或未完成时明确提示。
- 源码分发用 `npm run package:source` 的白名单；不混入用户数据、Key、本机快捷方式、原站脚本及研究截图。不得把“计划开源”当成已授权公开发布。
- 用户确认此前窗口是手动关闭；验证优先使用隔离浏览器环境，不自动重开桌面窗口。
- 2026-10-27 第四轮：导演/技能/故事板/主体在 `src/CreativePanel.tsx` 等模块；媒体与即梦适配在 `server/media.mjs`、`server/dreamina.mjs`。功能状态以 `docs/功能对照与接入.md` 为准。
- 技能导入只接受指令和输出格式，不执行代码；通用 HTTP 适配器只做声明式变量替换。即梦 CLI 使用 execFile 参数数组，先预览再确认，不拼 shell 命令。
- 2026-10-28 用户明确要求技能也用 REA 拆解。技能对齐依据见 docs/Skill逆向核对.md；现有 10 个原创模板不是已提取的原站技能，不能以模板可调用 API 代替原站技能包与执行链的验证。
- 工作流当前由界面顺序调度，失败停止，不自动恢复或重试；不要声称已实现多人协作、智能剪辑、全部原站功能或真实付费服务验收。
- 2026-10-28 技能包：`src/skill-package.mjs` 为前后端共用校验与格式，声明见同名 d.mts；`SkillLibrary.tsx` 管理文件、草稿、版本，`skill-flow.ts` 展开步骤。步骤使用现有 API 节点，不能执行导入脚本。历史节点保留指令与版本快照；测试新增 `tests/skills.test.mjs` 与浏览器 `tests/skills-ui.mjs`。来源与格式限制见 docs/技能包与工作流.md。
- 2026-10-28 瀑布流创作栏独立在 `FeedComposer.tsx`、`feed-options.ts`、`feed-composer.css`；细拆与实测见 `docs/即梦创作栏细拆.md`。原站模型菜单与比例面板来自本轮公开创作页观察，登录工作台仍依赖此前截图，不得把它说成最新完整一比一验证。API/CLI 能力决定可用参数；不展示虚假智能比例或全能参考。各模式暂存草稿目前仅在同一组件挂载中保留。
- 2026-10-29 本地 Agent：`server/agent-runtime.mjs` 适配 Codex app-server / Claude headless，`agents.mjs` 管理回合，`agent-mcp.mjs` / `agent-tools.mjs` 提供五个画布工具。只读检测不发送推理；会话仅开放创作 MCP，方案需用户放入画布后再生成。不要自动恢复任意 shell、外部 MCP 或导入技能脚本。详情见 `docs/Agent接入方案.md`。
- VoiceStudio 专用适配在 `server/voice.mjs`，默认本机 3900；检测已安装 TTS 模型与音色，生成 WAV 回存。`AgentSettings` / `VoiceSettings` 为设置入口，`AgentDirector` 为对话与方案入口，`VoiceOptions` 两模式共用。40 项测试、浏览器交互与真实本地语音播放已验证；真实 Agent 模型回合未做付费验收。
- 2026-11-25 大图预览由 `ImageViewer.tsx` 独立覆盖窗口，画布双击、瀑布流点图进入，支持缩放、拖动和 Esc；浏览器禁止屏幕全屏时保留窗口预览。语音 `speechDuration` 与视频 `duration` 分离，仅 VoiceStudio OmniVoice 系列显示目标时长，1～120 秒；自动模式不传 duration。实际 WAV 时长另存 `audioDurationSeconds`。54 项测试通过，浏览器实测及真实 OmniVoice 6 秒→6.20 秒、3 秒→3.20 秒通过；目标不是精确裁剪承诺。详见 `docs/Agent接入方案.md`。

## 2026-11-27 工作台 0.2

用户已授权实现视频接入，取代此前仅调研限制。视频使用共享 core/runtime/models 的独立 profile 和 8191 端口，不升级现有 Python/Comfy。Pika 与 pi-H3 模板分别在 src/video-workflow.mjs，动态首尾帧和时长在 server/video-workflow.mjs；RelayVSR 独立后处理在 server/video-tools.mjs。完整二采组合未验收不开放，真实测试状态见 docs/本地视频接入.md。用户报告同时运行多个后台与模型下载/合并导致卡顿，后续串行准备、测试，仅按需启动引擎，测试结束关闭自启实例。

正式 H3 生图名称改为“自动扩写”，新增 comfy-h3-raw 原始提示词；H3 多参配置的 expansionNodeId 现在可选。正式迁移备份在 data/workspace-update-backup-*；保留 3 项目、89 素材、90 任务，历史工作流名称同步改名。任务删除为软删除 deletedAt，频道隐藏但原素材和连线引用保留。runtime-log.mjs 只记录白名单任务状态，不记录提示词、密钥或上游错误原文。JobTiming 显示真实已记录起止时间，不能为旧任务编造生成耗时。CHANGELOG.md 记录产品版本；src/RuntimeSettings.tsx 为不占主界面的日志与更新入口。

视频正式配置已备份至 data/video-activation-backup-*，启用 Pika 低显存，pi-H3 两步／四步配置默认关闭。5070 实测 Pika 450.041 秒、Relay 93.864 秒、pi 四步 454.096 秒、pi 两步 382.475 秒，均成功回存；缓存条件不同，不作为严格测速。85 项后端测试、工作台浏览器交互、Edge 视频播放及五份原生 ComfyUI 工作流往返校验通过。测试结束关闭 8191，其他生成引擎保持关闭；首尾帧、768p 和长视频仍未专项实机验收。

## 2026-11-27 工作台 0.2.1

用户要求整合后台并开放视频方案，现统一到 8189；此前 8191 分离方案及 pi 默认停用已被本段取代。comfy 使用 profiles/studio，用户目录仍沿用 h3/user；prepareUnified 通过 junction 只引用指定 rgthree、视频版 KJNodes、piFlow，避免新旧 KJNodes 双载，不更新原插件。旧 video 引擎仅在运行时显示，禁止随应用自动启动；VoiceStudio 保持独立。

四套视频 provider 已启用且指向 8189：Pika 低显存／标准、pi 四步／两步。videoPostprocess=relay2 是用户主动勾选的任务参数，成功保存原片后另建高清任务；parentJobId、postprocessJobIds 保留关联，高清失败不覆盖原片成功状态，不自动恢复中断的编排。统一后台已依次实测图像、ACE 音乐、Pika 标准及自动 Relay，结束后关闭；87 后端测试通过。正式迁移 data/unified-backup-* 保留 3 项目、91 素材、93 任务。二采、全流程、Ref2VA、基础对照仍未开放，不把菜单说明当成已接入。

## 2026-11-30 安装与工作流库

用户授权整合工作流与插件。`src/builtin-workflows.mjs` 提供十套干净模板；`server/workflow-library.mjs` / `WorkflowLibrary.tsx` 检测后只加入设置草稿，不直接写 providers、不覆盖同 ID。实验二采、Ref2VA、基础对照只检测/导出；Relay 仍走既有后处理。`install-plugins.mjs` / `plugin-catalog.json` 固定四个插件版本与 SHA，保留已有目录，仅补缺失包并锁住已安装 Python 版本；安装时要求后台离线。统一 whitelist 新增 latent upscaler，新用户默认 8189。新增 latent3d/ref2va 模型包。

在新装 CPU 隔离环境完成三插件安装与实际节点加载，十套内置模板模型/映射检查通过；现有 CUDA 环境实际跑通新 H3 原始和自动扩写模板。测试后台已关闭，未改正式 data、模型或 Python 环境。详情见 docs/内置工作流与插件安装.md；不得将此写成全新 Windows/CUDA 全模型已验收。

## 2026-11-30 路径与首次检测修复

用户已明确授权将 `azazlf09/Viasgen-AIstudio` 改为公开仓库，取代上文私有发布限制；仍禁止提交用户数据、凭据、原站研究文件及模型。未指定开源许可证。

`DirectoryInput.tsx` 复用桌面文件夹选择 IPC；安装根目录、ComfyUI 模型目录、语音模型目录可独立设置，后台引擎页可选择已有安装。`install-paths.mjs` 统一绝对本机路径校验与旧配置回退；`engines.json` 的 modelRoot 同时供安装器和启动参数使用，运行中拒绝更换。保存路径不创建引擎子目录，避免新安装被非空目录保护拒绝；安装缓存、Python、插件临时目录跟随后台根目录。VoiceStudio 使用按模型路径区分的 OMNIVOICE_ENV_FILE，避免上游旧全局配置覆盖选择；下载前核对其实际模型目录。

首次检测由 `data/installation.json` 的 onboardingSeen/completed 与浏览器教程状态共同判断，新工作区不会被旧缓存跳过；关闭教程记忆到工作区。现有用户仍可手动重看。93 项后端测试和浏览器/Electron UI 通过；Electron 目录对话框使用受控返回值，真实 preload/IPC 已覆盖。隔离 CPU 后台验证 ComfyUI 新目录枚举及 VoiceStudio effective 路径，未改正式配置或停止用户的 8189 后台。详见 docs/首次安装与下载源.md。
