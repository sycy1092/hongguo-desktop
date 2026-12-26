import metadata from '../package.json';
export const APP_VERSION=metadata.version;
// 客户端「检查更新」只认这个仓库的 Releases（读 releases/latest/download/latest.json）。
export const REPOSITORY='https://github.com/sycy1092/hongguo-desktop';
