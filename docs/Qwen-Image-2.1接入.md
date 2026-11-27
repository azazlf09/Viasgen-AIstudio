# Qwen-Image-2.1 本地接入

2026-11-27 新增独立模型入口，不替换原有 H3-Image、语音或音乐工作流。

## 使用

在“设置与连接 → 依赖与安装”按需下载 Qwen-Image-2.1 INT8 三个权重，再到“本地工作流”点击“载入 Qwen-Image-2.1 模板”，检测、添加并保存。这里不会自动下载扩写模型；创作描述原样传入 Qwen 编码节点。普通文生图采用官方示例的 25 步、CFG 1、Euler/simple。

无参考图时文生图；添加 1～10 张图片自动进入参考编辑。图片按选择顺序传入，描述中可明确“图 1 的主体，图 2 的服装”。图 1 会居中裁切到所选输出尺寸，其他参考保留比例并缩放到约 1 MP。保留原构图时请选择图 1 相同的比例。自定义宽高须为 32 的倍数；512×512、768×512、1024×1024 可作为起点。

LoRA 在本地参数的折叠区设置。只加载适用于 Qwen-Image-2.1 的 LoRA，H3 图片或视频 LoRA 不通用；加速 LoRA 还必须匹配对应采样方案，本模板不自动推断。模板保留 CPU KV cache，优先给 12GB 显卡留出生成空间。

## 文件与接口

- `src/qwen-workflow.mjs`：可复用 API 模板。
- `server/qwen-references.mjs`：动态接入参考、潜空间和尺寸对齐。
- `server/install-catalog.json`：固定 Comfy-Org 修订 `aacf31a6d48e707f352ecba714cee0680da3479b`，包含每个文件的长度与 SHA-256。
- 模型清单：`qwen_image_2.1_int8_convrot`、`qwen3vl_8b_int8_convrot`、`qwen_image_2.1_vae_bf16`，合计约 16.1 GiB。
- 当前 ComfyUI 0.45.0 已提供所需 Qwen 原生节点；LoRA 使用已安装的 rgthree 加载器。不需要更新现有 Python 或 Comfy 核心。

官方来源：[Comfy 模型卡与示例](https://huggingface.co/Comfy-Org/Qwen-Image-2.1)、[文生图模板](https://github.com/Comfy-Org/workflow_templates/blob/main/templates/image_qwen_image_2_1_t2i.json)、[编辑模板](https://github.com/Comfy-Org/workflow_templates/blob/main/templates/image_qwen_image_2_1_image_edit.json)。

模型采用 Qwen Research License，授权范围为非商业研究／评估；公司生产使用需另外取得商业许可。应用源码不附带模型权重或原站素材。[模型许可](https://huggingface.co/Qwen/Qwen-Image-2.1/blob/main/LICENSE)

## 验证边界

80 项后端测试通过；新增测试覆盖错误连线、尺寸校验、0／10 张参考、LoRA 参数、上传顺序和结果接收。真实浏览器测试验证模板入口、安装项、说明、设置保存及自定义尺寸对齐。

### 本机实测与正式启用

RTX 5070 12GB、现有 ComfyUI 8189，三项均由真实浏览器提交，生成结果已回存并检查尺寸和实际工作流输入：

| 用例 | 输出 | 从提交到回存 |
| --- | --- | --- |
| 文生图 | 512×512 | 9.13 秒 |
| 双参考编辑 | 512×512 | 21.21 秒 |
| 默认尺寸文生图 | 1024×1024 | 23.23 秒 |

以上是本次运行耗时，不是冷启动或所有题材的性能保证。已目视检查杯子改色与构图保留；双参考测试证明两张图片及提示词实际进入生成图，不代表第二张参考的所有视觉特征都被准确采纳。十参考、真实 Qwen LoRA 画质和更大分辨率尚未实测。

三份模型均下载到 `G:/ComfyUI-Images/models` 并完成 SHA-256 校验。用户关闭桌面后，正式配置新增 `comfy-qwen-image21`；原有 3 个项目、78 个素材、79 条任务及其余设置逐项比较未变。备份为 `data/studio.before-qwen21-1795770789538.json`，启用记录和 API 工作流在 `data/qwen21/`。这些本机数据不提交仓库。

重新打开应用后，在图片模型菜单选择“Qwen-Image-2.1 · 本地”即可使用；本机无需再次下载或手工添加模板。
