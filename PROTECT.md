# 保护构建报告 — paper-space

> 产物：`protect/dist/`（`index.html` + `loader.js` + **`payload.bin` 密文** + 3 个静态文件，共 1.28MB）
> 命令：`node protect/build.mjs standard [--site=域名 --allow=域名,...]`
> **加密封装见第 8 节**（AES-256-GCM + 密钥四段拆分 + 块置换）。第 1~7 节是混淆层，仍然保留，两者叠加。

---

## 1. 构建管线

```
mirror/app.js + 19 个 ES 模块 + three@0.160
        │
        ├─ ① 去后门：const isDebug = false   （?debug / window.__paper / #dbg 整块被 minify 删掉）
        ├─ ② 插域名锁：白名单外直接 throw，和主逻辑同一条代码流（删掉就全废）
        ├─ ③ esbuild bundle：19 个模块 + three tree-shake → 单文件 812KB
        └─ ④ javascript-obfuscator：
              字符串数组 + base64 + 切碎（splitStrings）
              标识符 → 十六进制（_0x32e87e）
              对象键名转换
              selfDefending（格式化即自毁）
              [hard] 控制流平坦化 + debugProtection
```

## 2. 实测结果

| 项目 | 原版 | standard | hard |
|---|---|---|---|
| 产物 | 19 个文件 + 22MB vendor | **2.44MB 单文件** | **2.79MB 单文件** |
| 构建耗时 | — | 8.5s | 20.0s |
| **FPS（RTX 4070 Ti）** | 144 | **94.9**（-34%） | **72**（-50%） |
| 首屏 | 3.2s | 3.4s | 3.6s |
| `window.__paper` | 有 | **无** | **无** |
| `#dbg` 面板 | 有 | **无** | **无** |
| 函数名可搜 | 全部 | **0 处** | **0 处** |

性能下降来自字符串数组查表（每个字符串变成 `_0x412a(0x3396)` + base64 解码），hard 模式再加控制流平坦化。

## 3. 可读性检查（在 2.4MB 产物里 grep）

| 搜索词 | 命中 |
|---|---|
| `resolveFold` / `classifyFold` / `thicknessMeters` | **0** |
| `PITTARI` / `BOUNCE_FLAP` / `LANDMARKS` / `END_KEEP` | **0** |
| `perfect` / `fuji` / `宇宙尽头` / `分毫不差` | 各 1（在字符串数组里，明文残留） |
| `ピッタリ` / `折り鶴` / `障子` | 各 1 |

**结论：结构和命名彻底消失，但 20% 的字符串仍是明文**（`stringArrayThreshold: 0.8`）。改成 1.0 可全清，代价是体积 +15%、再掉 5~8 fps。

## 4. 这层防护到底挡住了什么

### 挡得住的

| 场景 | 效果 |
|---|---|
| 右键另存 + 直接读源码 | ✅ 完全失效（没有可读源码） |
| 把别人的实现复制到自己项目 | ✅ 复制过去也是一坨 `_0x` 调用，改名成本极高 |
| 用 AI 问「这段代码在干什么」 | ⚠️ 需要先 dump 字符串数组、还原控制流，AI 能做但要多轮 |
| 直接改 `viewerAllowed` 之类的域名检查绕过 | ⚠️ 域名锁和主逻辑耦合，删掉整段游戏就不启动（但仍可 patch 条件） |
| 找 `window.__paper` 直接跳折 / 改数值 | ✅ 后门已删 |

### 挡不住的（必须清楚）

| 场景 | 为什么挡不住 |
|---|---|
| **Hook `THREE.WebGLRenderer` / `PointerEvent` 观察行为** | 混淆只改代码形态，不改运行时行为。AI 写 20 行 hook 就能记录每一次 draw call、每个 uniform |
| **断点 + 单步** | `debugProtection` 只防 F12，防不住 CDP / 远程调试 |
| **dump 字符串数组** | 自防御只防「格式化」，不防「运行时读内存」。`_0x412a(0x3396)` 调一次就出明文 |
| **把游戏跑起来喂给 AI 截图** | 这个和代码无关，纯视觉复制 |
| **找算法** | 只要游戏能玩，判定公式就能通过输入输出反推（我这次就是靠 `__paper.fold(err)` 摸清判定阈值的） |

**一句话：混淆把「读源码」的成本从 10 分钟抬到几小时，但把「观察行为」的成本几乎没变。**

## 5. 对你自己的项目（LcL-SilkAndShade）的对照

两个项目的「值钱的东西」完全不同，保护策略不该一样：

| | paper-space | LcL-SilkAndShade |
|---|---|---|
| 核心资产 | **算法**（折叠几何、判定、数值曲线） | **美术资产**（模型、贴图、动画）+ 数值配置 |
| 代码状态 | 全部闭源 | 部分已 MIT 开源 |
| 加密代码的意义 | 大（算法就是全部） | **小**（已开源的部分加密无意义） |
| 加密资源的意义 | **零**（零外部资源，全是程序化生成） | **大**（.data 里全是可提取的资产） |
| 最优策略 | 混淆 + 去后门 + 域名锁 | 资源加密 + 精简包 + 水印 + 服务端发钥 |

所以你现在这套「AES-GCM + UnityFS 重排」方向是对的——因为你的资产在 `.data` 里，能加密。而 paper-space 这种纯代码项目只能靠混淆，天花板明显更低。

## 6. 真正还能提升的地方（按性价比排序）

| 优先级 | 做法 | 挡住什么 | 成本 |
|---|---|---|---|
| ★★★ | **精简发布包**：删掉未使用的模型/贴图/动画/编辑器数据 | 没发出去的资产 = 100% 拿不到，这是唯一「绝对」的防护 | 一次审计 |
| ★★★ | **关键数值/关卡配置移到服务端**，每次请求带签名 + 短时效 token | 客户端改不了数值，也拿不到完整配置 | 中 |
| ★★☆ | **资源水印**（模型顶点微扰 / 贴图低频指纹） | 不阻止复制，但能证明来源 | 中 |
| ★★☆ | 混淆 + 去后门 + 域名锁（本次方案） | 静态阅读、直接复制 | 低（已做） |
| ★☆☆ | 反调试 / 禁 F12 | 只挡好奇的人 | 低，但有体验副作用 |
| ☆☆☆ | 再加一层自研加密 | 攻防成本同步上升，收益递减 | 高 |

## 7. 用法

```bash
cd /i/AI-Test/paper-space

# 本地（默认站点 127.0.0.1，白名单 localhost/127.0.0.1）
node protect/build.mjs standard

# 正式部署
node protect/build.mjs standard --site=lclgame.com --allow=lclgame.com,www.lclgame.com

# 只加密不混淆（帧率最高，144 fps）
node protect/build.mjs crypt

cd protect/dist && python -m http.server 8892
# 打开 http://127.0.0.1:8892/
```

注意：**域名锁是客户端检查**，改 JS 就能绕，它只挡「直接复制 HTML 到别的域名」这一种情况。真正把载荷和域名绑在一起的是下面第 8 节的密钥派生。

---

## 8. 加密封装（AES-256-GCM）

参考 LcL-SilkAndShade 的 `protect-pages.py` + `pages-runtime.js` 做法，把整份游戏代码封装成密文包。

### 8.1 管线

```
app.js + 19 模块 + three
   ↓ esbuild 单文件打包（822KB）
   ↓ 去后门 / 域名锁（第一层）
   ↓ javascript-obfuscator（standard）
   ↓ gzip                       2444KB → 641KB
   ↓ 补齐到 64B 边界 + 块置换      10256 块
   ↓ AES-256-GCM（header 作 AAD）
payload.bin                    641KB
loader.js                       7KB   ← 运行时解密器
```

### 8.2 载荷格式（44 字节头 + 密文 + 16 字节 tag）

| 偏移 | 长度 | 内容 |
|---|---|---|
| 0 | 4 | magic `PSP1` |
| 4 | 1 | 版本 1 |
| 5 | 1 | 块大小 64 |
| 8 | 4 | gzip 原始长度（LE） |
| 12 | 4 | 置换种子（LE） |
| 16 | 12 | AES-GCM IV |
| 28 | 16 | PBKDF2 盐 |
| 44 | n | 密文 |
| 末尾 | 16 | GCM 认证 tag |

**header 整段作为 AAD**：改头部任何一个字节，认证即失败。所以「改版本号 / 改种子 / 换 IV」这类试探都会被直接拒掉。

### 8.3 密钥：四段拆分，跨两个文件

```
key = PBKDF2-SHA256( SHA256( site | tag | secret ), salt, 60000 )  → AES-256
secret = r1 ⊕ r2 ⊕ r3 ⊕ r4
```

| 片段 | 位置 |
|---|---|
| r1 / r2 / r3 | `loader.js` 里的 `PARTS` 数组（十六进制） |
| r4 | `index.html` 的 `<body data-k="...">`（base64） |

只拿 `loader.js` + `payload.bin` 少一段 → 派生出的密钥是错的 → 解密失败。缺 `data-k` 的实测结果：

```
NO_DATA_K {"canvas":false,"overlay":"E1003"}
```

`site` 也参与派生：换域名后旧载荷解不开，得重新构建。这一层比「白名单检查」硬——白名单改个字符串就能过，密钥不对是真的解不出。

### 8.4 块置换（对应你的 UnityFS 重排）

gzip 输出补齐到 64 字节整数倍后，用构建期随机种子做 Fisher-Yates 块置换：

```js
out[i] = in[perm[i]]          // perm 由 mulberry32(seed) 生成
```

即使有人拿到密钥、也拿到密文，直接用标准 gzip 解压仍然失败——必须先按 `codec.mjs` 还原块序。构建期（Node）与运行时（浏览器）共用同一份 `codec.mjs`，避免两边算法漂移。

### 8.5 运行时执行

```js
new Function(code)()      // 优先：Sources 面板里不出现脚本条目
   ↓ CSP 禁 eval 时
Blob URL + <script>       // 兜底
```

用 `new Function` 而不是注入 `<script src>`，是为了不在 DevTools 的 Sources 里留下可直接下断点的资源条目。

### 8.6 实测

| 指标 | 原版（未加密） | standard + 加密 | crypt（只加密） |
|---|---|---|---|
| 发布目录 | 19 文件 + 22MB vendor | 6 文件 / 1.28MB | 6 文件 / 0.88MB |
| 载荷体积 | 822KB 明文 JS | **641KB 密文** | **237KB 密文** |
| FPS（4070 Ti） | 144 | 92~97 | **144** |
| 首屏到可玩 | 3,196ms | 4,402ms | 3,099ms |
| PBKDF2 耗时 | — | 11ms | 11ms |
| payload 请求 | — | 2ms | 2ms |
| `window.__paper` | 有 | 无 | 无 |
| `#dbg` 面板 | 有 | 无 | 无 |

**加密本身几乎免费**：PBKDF2 11ms + AES 解密 ~5ms + gunzip ~40ms + 置换 ~10ms ≈ 70ms。
那 1.3 秒首屏差距和 50 fps 全来自**混淆**，不是加密。

### 8.7 三项验收（`protect/verify_enc.mjs`）

| 场景 | 结果 |
|---|---|
| 正常 `127.0.0.1:8894` | canvas 出图，97 fps，中文 HUD，只请求 `loader.js` + `payload.bin` |
| 换域名 `evil.test:8894`（指向同一台服务器） | **E1001**，`payload.bin` 一次都没请求 |
| 载荷改 1 字节（第 5000 字节） | **E1003**，GCM 认证失败 |
| 删掉 `data-k` | **E1003**，密钥不完整 |

### 8.8 密文可读性

```
resolveFold  0      PITTARI  0      END_KEEP  0
LANDMARKS    0      宇宙尽头  0      分毫不差   0
ピッタリ      0      富士山    0      function  0
可打印字符   38.3%
```

### 8.9 部署要求（必须）

| 项 | 要求 | 原因 |
|---|---|---|
| 协议 | **https**（或 localhost） | `crypto.subtle` 只在安全上下文可用 |
| 服务方式 | **必须走 HTTP 服务** | `file://` 下 `fetch(payload.bin)` 被 CORS 拦死 |
| `payload.bin` 的 MIME | `application/octet-stream` | 避免被 CDN / 代理当文本处理 |
| 缓存 | 建议 `Cache-Control: no-cache` 或带 hash 文件名 | 换版本后旧载荷必须失效 |
| 站点参数 | 构建时 `--site` 必须等于线上域名 | 密钥绑定，否则解不开 |

Nginx 示例：

```nginx
location = /payload.bin {
  add_header Cache-Control "no-cache";
  types { } default_type application/octet-stream;
}
```

### 8.10 这层加密挡不住什么（仍然要说）

| 手段 | 挡住 | 挡不住 |
|---|---|---|
| 下载 `.bin` 用 Unity / 反混淆工具直接读 | ✅ 密文，38% 可打印 | — |
| 复制整套页面到别的域名 | ✅ 白名单 + 密钥双重 | — |
| 改载荷 / 改头部试探 | ✅ GCM 认证 | — |
| **Hook `crypto.subtle.decrypt`** | — | ❌ 20 行脚本拿到解密后的明文 |
| **Hook `new Function` / `Function.prototype.constructor`** | — | ❌ 单点拦截，直接 dump 全部代码 |
| **CDP 断点跟栈** | — | ❌ 解密函数栈一断就到明文 |

也就是说：**加密把「静态读取」这条路彻底堵死了，但「运行时拦截」这条路依然畅通。**
真正让运行时 dump 出来的东西不好读的，是混淆，不是加密。两者叠加才有意义——这也是 `standard` 比 `crypt` 更值得用的原因。

想把运行时也堵一层，只有一条路可走：**把关键判定搬到服务端**（第 6 节 ★★★）。客户端无论怎么加壳，最终都要在自己的进程里持有明文。
