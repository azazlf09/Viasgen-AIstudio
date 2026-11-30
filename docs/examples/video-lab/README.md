# 视频实验 API 工作流

对应 [2026-11-30 实测报告](../../视频剩余方案实测-2026-11-30.md)。这些是经过本机执行的 ComfyUI API JSON，不是已经启用的工作台 provider，也不是一键安装包。它们包含公开模型文件名和本轮自编测试提示词，不包含用户素材、密钥或生成结果。

| 文件 | 用途 |
|---|---|
| pika-baseline-api.json | Pika FL2VA 六步单次对照 |
| pika-two-low-api.json | Pika 四步起稿、latent 2×、两步细化，开启 KJ Low VRAM |
| relay-api.json | 对已有视频做独立 Relay 2× 高清 |
| hybrid-two-api.json | Dasiwa Hybrid + TaoMate，8＋4 二采精简适配 |
| base20-api.json | FL2VA 基础模型 20 步对照 |
| ref-two-api.json | Ref2VA 两张图片参考 |
| ref-none-api.json | 相同 Ref2VA 提示词、种子，但移除图片的实验对照 |

## 使用

1. 使用支持这些节点的 ComfyUI 导入 API JSON，按节点文件名准备自己的模型；不要直接把 JSON 当成包含 `bindings` 的工作台服务配置。
2. 低显存路线需要 `ComfyUI-KJNodes` 的 `MiniMaxLowVRAMAttention`。本轮版本为 `1762f9af14bb97e9e6441ac5d030c47553d446d3`。
3. 二采还需要 `Comfyui_Minimax_h3_latent_Upscaler` 的 `MinimaxH3LatentUpscaler3D` 和 `minimax_h3_latent_upscaler_3d_fp16.safetensors`。安装中心现可按需安装固定插件及 latent 3D 模型；已有插件不覆盖。固定归档的 3D 节点源码与实测副本一致（忽略换行差异）。
4. `ref-two` 必须使用 **Ref2VA 基础模型和对应 Ref2VA Pika 适配器**。给两个 LoadImage 节点上传图片；同目录的两份 SVG 是本轮程序绘制的参考设计，先导出 PNG，再分别选择为 `ref-blue-cup.png`、`ref-red-robot.png`，或直接改成自己的图片。顺序与提示词中的 Picture 1 / Picture 2 对应。
5. `relay` 的 LoadVideo 默认选择 `two-pass-source.mp4`，请替换为自己的输入视频。完整组合是先运行 `pika-two-low`，再把结果上传给 `relay`；原片保留。
6. 输出前缀为 `Lab/…`，默认静物种子 321、124 帧。确认参数及队列后自行生成。

七份图的节点与输入均经过真实 ComfyUI 页面导入、导出往返校验。只验证了报告中的短片参数；未测试长视频、更多参考、参考音视频及所有显卡。工作台内置库现提供这些路线的依赖检测和 API 导出（Pika 单次对应视频标准模板）；实验图不会自动注册为创作栏服务。详见 [安装说明](../../内置工作流与插件安装.md)。
