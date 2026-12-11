// 把 node_modules/three 里的运行时文件复制到 mirror/vendor，供本地镜像与构建使用。
// （mirror/vendor/jsm 有 22MB，不入库；克隆后跑一次 npm run setup 即可）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const three = path.join(root, 'node_modules', 'three');
const vendor = path.join(root, 'mirror', 'vendor');

if (!fs.existsSync(three)) {
  console.error('找不到 node_modules/three，先执行 npm install');
  process.exit(1);
}

fs.mkdirSync(vendor, { recursive: true });

const build = path.join(three, 'build', 'three.module.js');
if (!fs.existsSync(build)) {
  console.error('找不到 three/build/three.module.js');
  process.exit(1);
}
fs.copyFileSync(build, path.join(vendor, 'three.module.js'));
console.log('✓ mirror/vendor/three.module.js');

const jsmSrc = path.join(three, 'examples', 'jsm');
const jsmDst = path.join(vendor, 'jsm');
if (fs.existsSync(jsmSrc)) {
  fs.cpSync(jsmSrc, jsmDst, { recursive: true });
  console.log('✓ mirror/vendor/jsm');
}

console.log('done — npm run play 起本地镜像，npm run build 出保护包');
