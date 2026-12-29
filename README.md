# Muse AI Studio

**AI 视频工厂与多字幕云库批量生产工作台**

专为宗教讲道、情感语录与短视频规模化批量制作打造的跨平台桌面端工作台（Windows / macOS / Linux），支持连接多个外部字幕资源库、1:1 实时预览、AI 配音合成与 FFmpeg 高速批量渲染导出。

---

## 核心功能

### 1. 多字幕资源库合并与 1:1 实时预览
- **多库并发接入与持久化**：支持粘贴任意兼容资源库链接（不内置素材），可同时连接多个资源库并自动合并分类数量与素材列表，重启软件自动保留。
- **单库开关与一键置顶**：支持对每个已连接资源库独立开启/关闭或移除；点击库名即可将该库素材置顶显示，无需翻找。
- **原站 1:1 实时预览与调节**：精准还原动态字幕、滚动字幕、动画元素、粒子特效与动态边框效果；通过预览框下方「调节字幕」支持字体上传、大小、位置、行距、字距、描边、高亮、底框与动效样式调节。

### 2. 制作框工作台与自由图层编辑
- **独立图层交互**：9:16 实时预览框支持「视频 / 字幕 / 元素 / 水印」独立切换选中与拖拽缩放，互不干扰。
- **横屏智能取景**：导入横屏视频时自动弹出 9:16 取景框，支持左右拖动选区与缩放。
- **多元素叠加与自定义路径**：单版支持叠加最多 20 个动画元素，支持入场动画、速度/延迟调节以及按住 `Shift` 拖拽绘制自定义运动路径。
- **视频调色与水印**：支持亮度、对比度、饱和度、阴影、锐化等实时调色，以及文字/图片水印独立配置。

### 3. 文案、音频与 ElevenLabs AI 配音
- **文案音频一体化**：支持三栏联动管理短文案、长文案与文案音频，支持星标置顶常用文案与单个/批量删除；支持 `.xlsx` / `.xls` / `.csv` / `.txt` / `.docx` / `.json` 批量导入。
- **ElevenLabs AI 音色朗读**：粘贴 ElevenLabs API Key 即可使用个人音色与共享音色库全网搜索，一键生成配音并自动导入音频库；同时保留本地免费 TTS 与波形剪辑、降噪、淡入淡出。

### 4. 视频链接读取与 FFmpeg 批量导出
- **链接直读**：支持粘贴 Pexels 视频页面链接或 Google Drive 公开链接自动拉取并套用视频。
- **多方式导出**：支持单版单独导出、勾选多版自选导出、透明通道 WebM 导出以及 7 层智能匹配批量队列 ZIP 导出。

### 5. 桌面端自动更新
- 内置 `electron-updater`，打开软件自动检测 GitHub Releases 新版本并静默下载更新，重启即可完成升级。

---

## 下载与安装

前往 [GitHub Releases](https://github.com/NewEra-NewHumans/Muse-AI-Studio-/releases) 下载对应系统安装包：
- **Windows**：`Muse.AI.Studio.Setup.<版本>.exe`（安装版）/ `Muse.AI.Studio-<版本>-win.zip`（免安装版）
- **macOS**：`Muse.AI.Studio-<版本>-arm64.dmg`（M 系列芯片）/ `Muse.AI.Studio-<版本>.dmg`（Intel 芯片）及对应 `.zip` 免安装版
- **Linux**：`.AppImage` / `.tar.gz`

---

## 本地开发与打包

```bash
npm install
npm run server               # 启动本地后端服务 (http://127.0.0.1:3100)
npm run dev                  # 启动前端开发界面 (http://127.0.0.1:5173)
npm run typecheck            # TypeScript 类型检查
npm run build                # 构建前端生产包
npm run electron:build:win   # 打包 Windows 安装版与免安装版
npm run electron:build:mac   # 在 macOS 上打包 .dmg 与 .zip
npm run electron:build:linux # 在 Linux 上打包 AppImage 与 tar.gz
```
