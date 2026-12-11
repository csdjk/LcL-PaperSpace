// paper-space 保护构建
//   打包 → 去后门 → 混淆 → gzip → 块置换 → AES-256-GCM 加密 → payload.bin + loader.js
//
// 用法：
//   node protect/build.mjs standard
//   node protect/build.mjs hard  --site=lclgame.com --allow=lclgame.com,www.lclgame.com
//   node protect/build.mjs crypt            # 只加密不混淆（帧率最高）
//
// 参数：
//   --site=     构建站点，参与密钥派生（换域名后旧载荷解不开）
//   --allow=    允许运行的域名，逗号分隔
//   --iter=     PBKDF2 迭代数，默认 60000
import * as esbuild from 'esbuild';
import JavaScriptObfuscator from 'javascript-obfuscator';
import { permuteBlocks } from './codec.mjs';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const MODE = argv.find(a => !a.startsWith('--')) || 'standard';
const opt = (k, d) => {
  const a = argv.find(x => x.startsWith('--' + k + '='));
  return a ? a.slice(k.length + 3) : d;
};

const ROOT = path.resolve('.');
const SRC = path.join(ROOT, 'mirror');
const OUT = path.join(ROOT, 'protect', 'dist');
fs.mkdirSync(OUT, { recursive: true });

const SITE = opt('site', '127.0.0.1');
const ALLOW = opt('allow', 'localhost,127.0.0.1').split(',').map(s => s.trim()).filter(Boolean);
const ITER = parseInt(opt('iter', '60000'), 10);
const BLOCK = 64;
const TAG = crypto.randomBytes(8).toString('hex');

// ---------------------------------------------------------------- 1. 取源码 + 去后门
const entry = path.join(SRC, 'app.js');
let app = fs.readFileSync(entry, 'utf8');

// ?debug 后门（window.__paper / #dbg 面板 / jumpTo）整体失效：
// 把 isDebug 常量改成 false，minify 时 `if (false) {...}` 会被整块删掉
const before = app.length;
app = app.replace('const isDebug = wantDebug && debugHost;', 'const isDebug = false; /* removed */');
if (app.length === before) console.warn('!! 没找到 isDebug 定义，后门可能没清掉');

// 域名锁（第一层）：不通过就不启动。第二层在 loader 里，第三层在密钥里
const lock = `
const __ALLOW = ${JSON.stringify(ALLOW)};
(function () {
  var h = (location.hostname || '').toLowerCase();
  var ok = __ALLOW.some(function (a) { return h === a || (h.length > a.length && h.slice(-(a.length + 1)) === '.' + a); });
  if (!ok) { document.documentElement.innerHTML = ''; throw new Error('E1001'); }
})();
`;
fs.writeFileSync(path.join(SRC, '__entry.js'), lock + '\n' + app.replace(/^import .*$/gm, m => m), 'utf8');

// ---------------------------------------------------------------- 2. 打包（three 一起 tree-shake 进去）
const tmp = path.join(ROOT, 'protect', '.tmp');
fs.mkdirSync(tmp, { recursive: true });

// 源文件的 import 带 ?v=xxx 缓存串，且 three 走 importmap，这里手工解析
const resolvePlugin = {
  name: 'paper-resolve',
  setup(build) {
    build.onResolve({ filter: /\?v=/ }, args => {
      if (args.path.startsWith('.')) {
        const clean = args.path.split('?')[0];
        // 外部脚本（广告 / 下一个游戏）不进包，运行时按需取
        if (/paguon-next|paguon-ads|play-analytics/.test(clean)) return { path: clean, external: true };
        return { path: path.resolve(args.resolveDir, clean) };
      }
      return null;
    });
    // three 从 node_modules 解析；mirror/vendor 只服务本地镜像，不入库
    const THREE = path.join(ROOT, 'node_modules', 'three');
    build.onResolve({ filter: /^three$/ }, () => ({ path: path.join(THREE, 'build', 'three.module.js') }));
    build.onResolve({ filter: /^three\/addons\// }, args => ({
      path: path.join(THREE, 'examples', 'jsm', args.path.slice('three/addons/'.length)),
    }));
    build.onResolve({ filter: /^three\/examples\// }, args => ({
      path: path.join(THREE, 'examples', 'jsm', args.path.slice('three/examples/jsm/'.length)),
    }));
  },
};

await esbuild.build({
  entryPoints: [path.join(SRC, '__entry.js')],
  bundle: true,
  format: 'iife',
  target: ['chrome100', 'safari15', 'firefox100'],
  minify: true,
  legalComments: 'none',
  charset: 'utf8',
  outfile: path.join(tmp, 'bundle.js'),
  absWorkingDir: SRC,
  external: ['./paguon-next.js', './paguon-ads.js'],
  plugins: [resolvePlugin],
  logLevel: 'warning',
});

let bundle = fs.readFileSync(path.join(tmp, 'bundle.js'), 'utf8');
const rawSize = Buffer.byteLength(bundle);

// ---------------------------------------------------------------- 3. 混淆
let out = bundle;
let obfMs = 0;

if (MODE !== 'crypt') {
  const cfg = {
    compact: true,
    target: 'browser',
    identifierNamesGenerator: 'hexadecimal',
    renameGlobals: false,
    stringArray: true,
    stringArrayThreshold: 0.8,
    stringArrayEncoding: ['base64'],
    stringArrayRotate: true,
    stringArrayShuffle: true,
    stringArrayWrappersCount: 2,
    stringArrayWrappersChainedCalls: true,
    splitStrings: true,
    splitStringsChunkLength: 6,
    transformObjectKeys: true,
    unicodeEscapeSequence: false,
    selfDefending: true,
    disableConsoleOutput: true,
    // 控制流平坦化会拖慢每帧的热路径（fold 几何 / HUD），阈值压低
    controlFlowFlattening: MODE === 'hard',
    controlFlowFlatteningThreshold: MODE === 'hard' ? 0.35 : 0,
    deadCodeInjection: false,
    debugProtection: MODE === 'hard',
    debugProtectionInterval: MODE === 'hard' ? 2000 : 0,
  };
  const t0 = Date.now();
  out = JavaScriptObfuscator.obfuscate(bundle, cfg).getObfuscatedCode();
  obfMs = Date.now() - t0;
}

// ---------------------------------------------------------------- 4. 加密封装
// 明文 → gzip → 补齐到块边界 → 块置换 → AES-256-GCM
const plain = Buffer.from(out, 'utf8');
const gz = zlib.gzipSync(plain, { level: 9 });
const pad = (BLOCK - (gz.length % BLOCK)) % BLOCK;
const padded = Buffer.concat([gz, Buffer.alloc(pad)]);
const seed = crypto.randomBytes(4).readUInt32LE(0);
const shuffled = Buffer.from(permuteBlocks(new Uint8Array(padded), seed, BLOCK));

const salt = crypto.randomBytes(16);
const iv = crypto.randomBytes(12);
const secret = crypto.randomBytes(32); // 构建密钥，运行时由三段异或还原

const header = Buffer.alloc(44);
header.write('PSP1', 0, 'ascii'); // magic
header[4] = 1;                    // version
header[5] = BLOCK;                // 块大小
header[6] = 0;
header[7] = 0;
header.writeUInt32LE(gz.length, 8); // 原始 gzip 长度
header.writeUInt32LE(seed, 12);     // 置换种子
iv.copy(header, 16);                // 12B
salt.copy(header, 28);              // 16B

// 密钥 = PBKDF2( SHA256(site|tag|secretHex), salt )
const keyMat = crypto.createHash('sha256').update(SITE + '|' + TAG + '|' + secret.toString('hex')).digest();
const key = crypto.pbkdf2Sync(keyMat, salt, ITER, 32, 'sha256');
const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
cipher.setAAD(header); // 头部改动 → 认证失败
const body = Buffer.concat([cipher.update(shuffled), cipher.final(), cipher.getAuthTag()]);
const payload = Buffer.concat([header, body]);
fs.writeFileSync(path.join(OUT, 'payload.bin'), payload);

// 明文 bundle 绝不落盘到发布目录
const staleBundle = path.join(OUT, 'bundle.js');
if (fs.existsSync(staleBundle)) fs.rmSync(staleBundle);

// ---------------------------------------------------------------- 5. loader.js
// 密钥四段拆分：三段进 loader.js，第四段进 index.html 的 data-k
const r1 = crypto.randomBytes(32);
const r2 = crypto.randomBytes(32);
const r3 = crypto.randomBytes(32);
const r4 = Buffer.alloc(32);
for (let i = 0; i < 32; i++) r4[i] = secret[i] ^ r1[i] ^ r2[i] ^ r3[i];

const codec = fs.readFileSync(path.join(ROOT, 'protect', 'codec.mjs'), 'utf8').replace(/^export /gm, '');

let loader = fs.readFileSync(path.join(ROOT, 'protect', 'loader.src.js'), 'utf8');
const fill = (src, k, v) => src.replace('__' + k + '__', () => v);
loader = fill(loader, 'SITE', SITE);
loader = fill(loader, 'ALLOW', JSON.stringify(ALLOW));
loader = fill(loader, 'TAG', TAG);
loader = fill(loader, 'SECRET', JSON.stringify([r1.toString('hex'), r2.toString('hex'), r3.toString('hex')]));
loader = fill(loader, 'SALT', salt.toString('base64'));
loader = fill(loader, 'ITER', String(ITER));
loader = fill(loader, 'PAYLOAD', 'payload.bin?v=' + TAG);
loader = fill(loader, 'CODEC', codec);
fs.writeFileSync(path.join(OUT, 'loader.js'), loader);

// ---------------------------------------------------------------- 6. 其余静态文件 + HTML
fs.copyFileSync(path.join(SRC, 'poly.css'), path.join(OUT, 'poly.css'));
for (const f of ['paguon-ads.js', 'play-analytics.js']) {
  if (fs.existsSync(path.join(SRC, f))) fs.copyFileSync(path.join(SRC, f), path.join(OUT, f));
}

let html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
html = html.replace(/<script type="importmap">[\s\S]*?<\/script>\s*/g, '');
html = html.replace('<script type="module" src="app.js"></script>', '<script src="loader.js"></script>');
html = html.replace('<script src="bundle.js"></script>', '<script src="loader.js"></script>');
// 第四段密钥挂在 body 上（loader 读取后参与密钥派生）
html = html.replace('<body', '<body data-k="' + r4.toString('base64') + '"');
fs.writeFileSync(path.join(OUT, 'index.html'), html, 'utf8');

// ---------------------------------------------------------------- 7. 报告
const kb = n => (n / 1024).toFixed(0) + 'KB';
console.log(`
模式          ${MODE}
打包后        ${kb(rawSize)}
混淆后        ${kb(Buffer.byteLength(out))}   (混淆耗时 ${obfMs}ms)
gzip 后       ${kb(gz.length)}
payload.bin   ${kb(payload.length)}   (补齐 ${pad}B, 块 ${BLOCK}B, ${Math.ceil(padded.length / BLOCK)} 块)
站点 / 白名单  ${SITE}  /  ${ALLOW.join(', ')}
密钥           PBKDF2-SHA256 x${ITER} → AES-256-GCM, tag ${TAG}
产物          ${OUT}
`);
