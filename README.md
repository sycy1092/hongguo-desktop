# 红果桌面

Windows 上的红果短剧桌面客户端：Electron + React 界面，配一个本机的 Python 内容服务。支持真人短剧、漫剧和 AI 剧。

**[下载最新版](https://github.com/sycy1092/hongguo-desktop/releases/latest)** · [更新日志](CHANGELOG.md) · [问题反馈](https://github.com/sycy1092/hongguo-desktop/issues) · [怎么发更新](docs/update-release.md)

当前版本以 [package.json](package.json) 的 `version` 为准（目前 1.11.34）。

## 功能

### 找剧

- 发现、为你推荐、排行榜、探索片库、预约五个入口；支持按真人短剧 / 漫剧 / AI 剧筛选。
- 顶部搜索框边输入边出建议，可直接打开详情；回车进完整搜索页，支持翻页。
- 详情页展示全部季概览（每季官方季号、集数、热度）和每季剧集，可直接切到某一季。

### 播放

- 播放页默认是窗口布局：左上角浮层显示剧名、集数、简介和返回，右侧竖排操作栏放收藏、复制剧名、分享、评论、弹幕和简介；按 T 或点按钮进入全屏，Esc 返回。
- **选集抽屉有三个页签：简介 / 选集 / 系列剧。**
  - 选集：集数格子。**绿点**表示这一集的 HLS 切片已按当前画质就绪，点开即播；**对勾**表示这一集在本机播过。
  - 系列剧：读官方 `plan/v` 返回的「系列剧」单元，列出该剧每一季（季号、集数、热度）和该季简介；当前季高亮，点「播放」切到该季第一集。
  - 还没上线的一季（集数为 0）会显示「未上线」和**预约**按钮。
- **画质完全跟随设置**：设置里选 auto / 1080p / 720p / 540p / 480p，起播、预取、切集都用同一档，不再自动降档。
- **预取**：开始播放后，后台会预取后面最多 5 集的片源（只下载整集源文件，不占转码位）。已转好切片的集切换是毫秒级，没转过的集切换时最多一次转码/封装。
- **解码路径**：能力探测通过且本机实测能解 HEVC 时，直接封装原片（HEVC 直通，不重新编码，单集约 1～4 秒就绪）；解不了时自动走 H.264 兼容转码（libx264 ultrafast，4 线程，1080P 一集约 30～55 秒）。
  - HEVC 解码失败会被记住，同一版本 6 小时内不再尝试；过期或升级后自动重试。
  - 设置 → 播放偏好 里有「播放方式」一行，直接显示当前是 **HEVC 直通** 还是 **兼容转码**。
- 多季自动衔接：季末提前准备下一季首集并自动播放；官方关联不明确时停止自动跨季，不猜。
- 自动连播、倍速、全屏/小窗、老板键、窗口与托盘、弹幕（开关、字号、透明度、区域、密度、本机屏蔽词）、评论。
- 断网/隐藏窗口会暂停并停止后台预取，恢复后接着放；手动暂停保持暂停。

### 账号与数据

- **登录只有红果 App 扫码**（1.11.24 起去掉了手机验证码登录）。扫码确认后自动读取并同步历史和收藏，观众号、昵称与手机端一致。
- 观看历史完整保存在本机 SQLite（`history.sqlite3`），按真实观看时间分组，可搜索、筛选、分页，不按固定条数淘汰。
- 登录后观看历史和续播进度同时写云端（`read_history/update` + `read_progress/upload`），手机端、桌面端互通；切集/退出时保存，长时间播放每 60 秒保存一次。
- 收藏、上线预约：按日期看即将开播的剧并预约，登录后可查已预约、取消和预约记录；开播提醒仍由手机红果发送。
- 缓存：源文件缓存 + HLS 切片缓存；空间上限可调（1～32 GB），可手动清空闲置缓存。本地历史、收藏和登录状态不受清理影响。

### 更新

- 设置 → 关于红果桌面 → 检查更新：从本仓库 GitHub Releases 读取 `latest.json`，比对版本后下载安装包，**校验 SHA-256** 再安装。下载会先试 GitHub 加速镜像再直连。
- 自己发版不需要服务器：打包装好后上传安装包与 `latest.json` 到 GitHub Releases 即可，步骤见 [docs/update-release.md](docs/update-release.md)。

## 安装与使用

- 系统：Windows 10/11 x64。
- 在 [GitHub Releases](https://github.com/sycy1092/hongguo-desktop/releases) 下载最新 `hongguo-*-setup.exe`，按向导安装。
- 安装包自带播放所需运行时，无需另装 Python、Java 或 FFmpeg。
- **1.11.33 及更早版本的客户端更新源还指向原作者仓库**，要手动装一次 1.11.34 及以后的版本，之后才能从本仓库的 Releases 收到更新。

## 从源码构建

环境：Windows x64、Node.js 22 或更新版本、Python 3.11 或更新版本。

```powershell
git clone https://github.com/sycy1092/hongguo-desktop.git
cd hongguo-desktop
npm ci
python tools/bootstrap-runtime.py
npm run build
npm start
```

- `tools/bootstrap-runtime.py` 按 `runtime-manifest.json` 下载 `runtime-win-x64.zip`（目前清单指向 v1.4.0 的运行时），校验 SHA-256 后解压到 `runtime/`（构建用，不入 Git）。
- 检查运行时 / 打安装包：

```powershell
python tools/bootstrap-runtime.py --check
npm run package
```

安装包输出到 `release/`。打完包生成更新清单（按安装包现算 SHA-256，并取 CHANGELOG 里本版说明）：

```powershell
node tools\make-update-feed.mjs
```

## 测试

```powershell
npm run typecheck
npm test
python -m pip install -r service/requirements.txt httpx2
python -m unittest discover -s service/tests -v
```

自动测试使用隔离文件、合成 SQLite 和接口替身，不登录真实账号、不写云端进度。GitHub Actions（`.github/workflows/ci.yml`）在 Windows 上跑这些检查，并可手动触发打包安装包（只作 Actions artifact，不自动发 Release）。

## 目录

```text
electron/            主进程、受限 preload bridge、本地存储、服务监督、更新器
src/                 React 界面、播放器、弹幕、主题
shared/              跨层 TypeScript 数据契约
service/             独立 Python 网关、内容适配与媒体服务（下载/转码/HLS）
service/vendor/      第三方协议与签名实现（SDK v5 设备注册、X-Medusa 签名）
runtime/             经清单校验的便携运行时（不入 Git）
tools/               构建、运行时准备、发布清单与 QA 脚本
docs/                架构、更新发布、系列剧接口等文档
```

## 文档

- [docs/architecture.md](docs/architecture.md) — 整体架构与数据流
- [docs/update-release.md](docs/update-release.md) — 用 GitHub Releases 发更新
- [docs/系列剧接口.md](docs/系列剧接口.md) — 官方「系列剧」季列表接口的抓包结论
- [docs/reservations.md](docs/reservations.md) — 上线预约接口
- [docs/migration.md](docs/migration.md) — 旧版数据迁移
- [CHANGELOG.md](CHANGELOG.md) — 每个版本的改动

## 说明

- 内容接口来自红果官方客户端的公开接口；协议适配、签名和界面由本项目维护。
- 第三方依赖（Python、JRE、FFmpeg、PyAV、unicorn 等）的许可证随运行时保留，见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
- 题材、评论和可选画质以实际片源与上游接口为准；离线时只能查看本机记录。
