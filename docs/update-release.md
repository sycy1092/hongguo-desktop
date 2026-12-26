# 用 GitHub Releases 发更新（不需要服务器）

客户端已经自带更新器：`设置 → 关于红果桌面 → 检查更新 → 下载新版 → 安装`。
它固定读这个地址（`electron/updater.ts`）：

```
https://github.com/sycy1092/hongguo-desktop/releases/latest/download/latest.json
```

所以 **只要你有这个公开仓库，就有更新服务器**，不需要自建任何服务。

## 一次发版的完整步骤

1. 改版本号：`package.json` 的 `version`，并在 `CHANGELOG.md` 顶部写 `## 新版本号 · 日期` 段落（会成为更新说明）。
2. 打包：

   ```powershell
   cd D:\Projects\hg-fork
   npm run package
   ```

   产出 `release\hongguo-<版本>-setup.exe`（约 270 MB）。

3. 生成更新清单（按安装包现算 SHA-256，并套用 CHANGELOG 的本版说明）：

   ```powershell
   node tools\make-update-feed.mjs
   ```

   产出 `release\latest.json`，内容形如：

   ```json
   {
     "version": "1.11.34",
     "notes": "- ……",
     "platforms": {
       "windows-x86_64": {
         "version": "1.11.34",
         "url": "https://github.com/sycy1092/hongguo-desktop/releases/download/v1.11.34/hongguo-1.11.34-setup.exe",
         "sha256": "<64 位 sha256>"
       }
     }
   }
   ```

4. 把代码推到 GitHub（`git push origin main`）。
5. 打开 <https://github.com/sycy1092/hongguo-desktop/releases/new>：
   - **Tag**：`v1.11.34`（必须是 `v` + 版本号，和 package.json 一致）；
   - **Title**：随便写，例如 `红果桌面 1.11.34`；
   - **上传附件**：`release\hongguo-1.11.34-setup.exe` 和 `release\latest.json`（两个都要，名字不能改）；
   - 不要勾 *Set as a pre-release*，也不要留成 *Save draft*；
   - 点 **Publish release**。

6. 验证：在旧版客户端的「设置 → 检查更新」里应该能看到新版本；下载、校验 SHA-256 后运行安装包。

## 为什么是这两个文件

- `releases/latest/download/latest.json`：GitHub 的「最新正式 Release」跳转地址，客户端读 `platforms["windows-x86_64"]` 的 `version / url / sha256`。
- 安装包文件名必须正好是 `hongguo-<version>-setup.exe`，且 URL 必须是
  `https://github.com/sycy1092/hongguo-desktop/releases/download/v<version>/hongguo-<version>-setup.exe`
  （客户端会对这两个值做等值校验，防篡改）。
- 客户端下载始终校验 SHA-256 与 `latest.json` 一致才执行；下载时先试 github 加速镜像再直连。

## 注意

- 仓库必须 **public**（私有仓库匿名下载会 404）。
- `shared/meta.ts` 的 `REPOSITORY` 和 `tools/make-update-feed.mjs` 里的仓库地址必须一致；改仓库名/转给别人时两处一起改，重新打包。
- Release 一旦发布就是「最新版」，用户检查更新时看到的就是它；要撤回就把该 Release 设回 draft 或删除。
- 更新目前是手动的（用户点「检查更新」），不会后台静默安装。
