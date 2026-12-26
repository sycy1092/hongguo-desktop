#!/usr/bin/env node
// 生成 GitHub Release 用的 latest.json —— 客户端「检查更新」读的就是它。
//
// 用法（在仓库根目录）：
//   npm run package                       # 先出 release/hongguo-<version>-setup.exe
//   node tools/make-update-feed.mjs       # 生成 release/latest.json（sha256 用安装包现算）
//
// 然后把 release 里的 hongguo-<version>-setup.exe 和 latest.json 一起上传到
// GitHub Releases，tag 必须是 v<version>，且 release 要 Publish（不能是草稿/预发布）。
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const arg = (name) => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] || '' : ''; };
// 必须和 shared/meta.ts 的 REPOSITORY 一致，否则客户端会判定更新源无效。
const repo = 'https://github.com/sycy1092/hongguo-desktop';

if (arg('--repo')) throw new Error('仓库地址写死在脚本和 shared/meta.ts 里，请直接改这两处');

const version = arg('--version') || pkg.version;
if (!/^\d+(\.\d+){1,3}$/.test(version)) throw new Error(`版本号不合法：${version}`);

const installer = path.join(root, 'release', `hongguo-${version}-setup.exe`);
if (!fs.existsSync(installer)) {
  console.error(`找不到安装包：${installer}\n先运行 npm run package（版本号是 package.json 里的 ${pkg.version}）`);
  process.exit(1);
}
const sha256 = createHash('sha256').update(fs.readFileSync(installer)).digest('hex');

let notes = arg('--notes');
if (!notes) {
  const changelog = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
  const heading = new RegExp(`^## ${version.replace(/\./g, '\\.')}\\b.*$`, 'm');
  const match = heading.exec(changelog);
  if (match) {
    const rest = changelog.slice(match.index + match[0].length);
    const next = rest.search(/^## /m);
    notes = (next >= 0 ? rest.slice(0, next) : rest).trim();
  }
}

const url = `${repo}/releases/download/v${version}/hongguo-${version}-setup.exe`;
const feed = {
  version,
  notes: notes || '',
  platforms: { 'windows-x86_64': { version, url, sha256 } },
};
const target = path.join(root, 'release', 'latest.json');
fs.writeFileSync(target, JSON.stringify(feed, null, 2) + '\n', 'utf8');
console.log(`wrote ${target}`);
console.log(JSON.stringify(feed, null, 2));
console.log('\nGitHub Release 需要：tag v' + version + '，assets = hongguo-' + version + '-setup.exe + latest.json，Publish（非草稿/非预发布）');
