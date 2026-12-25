# Muse AI Studio

**双核心 AI 内容生产平台：Muse Infinite Canvas + AI Video Factory**

一个人通过 **Muse Infinite Canvas（无限画布）** 完成创意探索与 AI 生成，再通过 **AI Video Factory（视频工厂）** 完成规模化批量视频生产。

## 核心模块

### 1. Muse Infinite Canvas（无限画布）
- 基于 `@xyflow/react` 构建的无限画布，支持缩放、平移、框选、复制粘贴、撤销重做、分组、自动布局、小地图与版本历史恢复。
- 10 类真实可执行节点：文本/剧本、分镜、提示词、图片、视频、音频/配音、生成配置、组节点、视频合成、AI Agent。
- 右侧停靠 AI Agent（支持 Claude / Codex / OpenAI 兼容接口 / 本地智能编排），支持一句话生成工作流与 10 路并行扇出。
- 右键任意节点可一键「发送到视频工厂」，共享同一资产 ID。

### 2. AI Video Factory（视频工厂）
- 独立规模化视频生产工作台：支持 Excel (`.xlsx`/`.xls`)、CSV、TXT、DOCX、JSON 批量导入文案。
- **7 层智能匹配引擎**：编号匹配 → 文件名匹配 → 关键词匹配 → 转写匹配 → 画面主题 → 时长适配 → 人工审核锁定。
- **音频与配音系统**：音频波形可视化、裁剪/音量/淡入淡出/降噪、本地免费 TTS 与授权声音克隆档案管理。
- **远程字幕特效云库**：接入 `tl-subtitle-cloud.wheeler2026.workers.dev`，支持在线检索与本地缓存去重。
- **FFmpeg 持久化批量队列**：支持 100+ 任务排队、并发控制、暂停/恢复/重试、断点恢复与一键 ZIP 批量导出。

### 3. 统一底层系统
- **SQLite 数据库**（Node 24 内置 `node:sqlite`）：统一管理项目、资产索引、账号池、模型接口与任务队列，支持一键备份。
- **Muse 账号池**：最多支持 5 个账号，AES-256-GCM 本地加密保存凭证。

## 本地开发与桌面端打包

```bash
npm install
npm run server              # 启动后端服务 (http://127.0.0.1:3100)
npm run dev                 # 启动前端开发界面 (http://127.0.0.1:5173)
npm run typecheck           # TypeScript 类型检查
npm run build               # 构建前端生产包
npm run electron:build:win  # 打包 Windows 安装版与免安装版
npm run electron:build:mac  # 在 macOS 上打包 .dmg 与 .zip
npm run electron:build:linux # 在 Linux 上打包 AppImage 与 tar.gz
```
