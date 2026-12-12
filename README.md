# LcL-PaperSpace

对 [paguon.com/casualgame/paper-space](https://paguon.com/casualgame/paper-space/)（祈り紙 / Paper Space）的完整逆向镜像，含中文支持、性能优化与 AES-256-GCM 保护构建。

原作为纯前端 ES Module + three.js r160，零混淆、零外部美术资源，19 个模块约 470KB，所有纸纹/木纹/城市/星空/音效均在运行时程序化生成。

## 目录

```
mirror/              可离线运行的完整镜像（three 走 vendor，importmap 指向本地）
  index.html         入口（含中文字体栈、语言按钮、async 字体加载）
  app.js             主循环 / HUD / 结果卡 / 调试面板
  src/               19 个游戏模块（fold / game / view / world / cranes / i18n ...）
  vendor/            three 运行时（npm run setup 生成，不入库）
protect/
  build.mjs          保护构建：打包 → 去后门 → 混淆 → 加密
  codec.mjs          64B 块置换（构建期与运行时共用）
  loader.src.js      运行时解密装载器模板
  verify_enc.mjs     三项验收（正常 / 换域名 / 载荷篡改）
  dist/              构建产物（不入库）
scripts/
  setup.mjs          从 node_modules 复制 three 到 mirror/vendor
  serve.mjs          静态服务器
  deploy.mjs         一键部署到 GitHub Pages
src/                 逆向期间保存的原始模块副本
REVERSE.md           逆向报告（算法、参数、调试后门）
PERF.md              性能优化报告（3 个真 bug 的定位过程）
PROTECT.md           保护构建报告（混淆层 + 加密层）
```

## 快速开始

```bash
npm install
npm run setup      # 复制 three 到 mirror/vendor
npm run play       # http://127.0.0.1:8891/
```

浏览器语言为中文时自动进中文，也可在设置里手动切（日本語 / EN / 한국어 / 中文）。

## 保护构建

```bash
npm run build                                        # standard：混淆 + 加密，92~97 fps
npm run build:crypt                                  # 只加密，144 fps
npm run build:hard                                   # 控制流平坦化，72 fps

# 正式部署必须把域名绑进密钥
node protect/build.mjs standard --site=lclgame.com --allow=lclgame.com,www.lclgame.com

npm run serve:dist                                   # http://127.0.0.1:8892/
npm run verify                                       # 三项验收
```

产物：`index.html` + `loader.js` + `payload.bin`（密文）+ 3 个静态文件，共 1.28MB。

### 加密方案

```
明文 → gzip → 补 64B 对齐 → 块置换 → AES-256-GCM（44B header 作 AAD）→ payload.bin
密钥 = PBKDF2-SHA256( SHA256(site|tag|secret), salt, 60000 )
secret = r1 ⊕ r2 ⊕ r3 ⊕ r4     r1~r3 在 loader.js，r4 在 <body data-k>
```

- 换域名 → 密钥不对 → 解不开（比白名单字符串检查硬）
- 改载荷任意 1 字节 → GCM 认证失败
- 缺 `data-k` → 密钥不完整

**部署硬要求**：必须 https（`crypto.subtle` 需安全上下文），必须走 HTTP 服务（`file://` 下 `fetch` 被拦）。

详见 [PROTECT.md](PROTECT.md) 第 8 节。

## 已部署

| 用途 | 地址 |
|---|---|
| **在线试玩** | https://csdjk.github.io/LcL-PaperSpace-site/ |
| 源码（私有） | https://github.com/csdjk/LcL-PaperSpace |
| Pages 仓库（公开，仅产物） | https://github.com/csdjk/LcL-PaperSpace-site |

公开仓库只有 7 个文件：`index.html` / `loader.js` / `poly.css` / `payload.bin` / 两个统计脚本 / `.nojekyll`。
**源码、19 个模块、逆向报告全部在私有仓库**。

## 重新部署

```bash
# Windows：直接双击或运行
scripts\deploy.bat

# 任意平台
GH_TOKEN=<token> node scripts/deploy.mjs
```

脚本会：建私有仓库 `LcL-PaperSpace` 放源码 → 用 `<login>.github.io` 作为 `--site` 重新构建 → 产物推到 Pages。

Free 账号的 Pages 不支持私有仓库，脚本会自动改用一个只放加密产物的公开仓库 `<repo>-site`（源码仍私有）。

**改了域名必须重新构建**：`site` 参与密钥派生，旧 `payload.bin` 在新域名下会返回 E1001。

## 说明

本项目仅用于技术研究与本地学习，游戏内容与美术版权归原作者所有。
