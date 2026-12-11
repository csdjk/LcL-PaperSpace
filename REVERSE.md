# 逆向报告 — 祈り紙 / paper-space (paguon.com)

> 目标：`https://paguon.com/casualgame/paper-space/`
> 结论：**纯前端 ES Module + three.js r160，零混淆、零打包、零外部美术资源，源码可直接读改。**
> 已构建可离线运行的本地镜像（`mirror/`），并打通官方调试后门。

---

## 1. 站点结构

外层 `/casualgame/paper-space/` 只是加载壳（1.4KB），真正的游戏在 `/casualgame/paper-space/play`：

| 层 | 文件 | 作用 |
|---|---|---|
| 壳 | `index.html` + `garage/garage.mjs` | SPA 容器，滚动切换同站小游戏 |
| 帧 | `garage/frame.js` | iframe 通信 / 高度上报 |
| 游戏页 | `play` (16.5KB HTML) | 全部 HUD、设置、结果层都是静态 DOM |
| 逻辑 | `app.js` + 19 个 ES 模块 | 见下表 |
| 依赖 | `three@0.160.0` via jsDelivr importmap | 唯一第三方依赖 |
| 埋点 | `play-analytics.js` | `window.PaguonAnalytics`，事件：fold 分类 / bounce / milestone / end |
| 变现 | `paguon-ads.js` | 结果页插槽 `#rAd` |

**没有 WebAssembly、没有打包器、没有字符串加密、没有 sourcemap（也不需要——源码就是源码）。**

## 2. 模块清单（共 ~470KB）

| 模块 | 大小 | 职责 |
|---|---|---|
| `app.js` | 26.6KB / 588 行 | 入口：指针输入、HUD、banner、结果页、调试面板 |
| `game.js` | 13.2KB | 状态机 + 数值：厚度、名所、残量、判定落账 |
| `fold.js` | 13.3KB | **核心几何**：凸多边形折叠/裁剪/判定（纯数学，无 three 依赖） |
| `view.js` | 49.5KB | three 场景总编排：双相机（纸 / 世界）、动画、擦窗、俯冲 |
| `paper.js` | 36.0KB | 纸堆网格生成、折痕带 `foldBands` |
| `poly-render.js` | 13.3KB | 自定义多边形渲染器（`PolyRenderer`） |
| `textures.js` / `tex.js` | 26.0 / 11.9KB | **程序化纹理**：纸纹、木纹、地面，全 canvas 生成 |
| `world.js` | 39.9KB | 近景：桌面、房间、尺子、铅笔 |
| `scenery.js` | 28.8KB | 中景：城市、河流、山（26 回富士山的航拍感） |
| `cosmos.js` | 48.2KB | 远景：30~103 回的太空段 |
| `beyond.js` | 44.2KB | 105 回之后：箱子/房间/猫/章鱼烧/障子（"另一个地球"） |
| `events.js` | 33.0KB | 节目演出表 `EVENT_FOLDS` / `EVENT_DUR` |
| `cranes.js` | 9.1KB | 折鹤实体；`CRANE_FROM = 36` |
| `audio.js` | 16.6KB | **纯 WebAudio 合成**（无音频文件）：纸张摩擦、折响、铃 |
| `i18n.js` | 17.1KB | ja/en/ko 全量文案 + 失败命名表 |
| `share.js` | 7.3KB | 结果卡 canvas 绘制 + Web Share |
| `textfx.js` | 4.3KB | 逐字弹入 / 跳动 |
| `viewport.js` | 2.1KB | 底部安全区监听 |

**关键发现：`grep` 全量源码，外部 URL 只有一条 twitter 分享链接。所有贴图与音效都是运行时程序化生成的** —— 这也是它整包只有 470KB 却能有 26 段场景的原因。

## 3. 核心算法：一次折叠到底发生了什么

坐标是 2D `[x, z]`（俯视桌面）。纸永远是**凸多边形**，因为"凸 ∩ 凸 = 凸"、"凸被直线切 = 凸"。

```
手指按下 G（纸面点）  →  拖动到 F  →  抬起
        │
        ├─ 折痕 = G 与 F 的垂直平分线        fold.js: foldLine()
        │        u = normalize(G-F)  ← 指向"会动的一侧"
        │        m = (G+F)/2
        │
        ├─ 沿折痕切成 A（不动侧）/ B（动侧）   splitByLine() → clipHalf() ×2
        │
        ├─ B 关于折痕镜像 → B'               reflectPoint()
        │
        ├─ 新纸形 = A ∩ B'（凸-凸裁剪）       intersectConvex() → Sutherland-Hodgman
        │
        ├─ 切掉的碎片：
        │     trimTop = B' − next   （上层多余，被剪）
        │     trimLow = A  − next   （下层没盖住，被剪）
        │
        └─ keep = area(next) / (area(now)/2)   ← 1.0 为完美
```

这就是真实折纸的物理：**捏住一个角拖到另一个角，折痕自然是垂直平分线**；对得越准，重叠面积越大。

### 判定分档（`fold.js: classifyFold`）

| 常量 | 值 | 含义 |
|---|---|---|
| `PITTARI.perfect` | 96 | 面积损失 ≤ 0.4% → 「ピッタリ！」 |
| `PITTARI.good` | 90 | 损失 ≤ 1% → 「いいね」 |
| skew 门槛 | `|Δ角| ≥ 2.2°` 且 `min(切上,切下) > 0.25×max` | 判「斜め」而非「长/短」 |
| level | loss < 4% `slight` / < 12% `big` / else `huge` | 决定文案与停顿时间 |

`pittariScore = 100 − loss×1000`（360px 屏上 1px 偏移 ≈ 4 分）。

### 反向弹回（防误触）

`BOUNCE_FLAP = 0.22`：拖动产生的翻片小于总面积 22% 时**不折**，弹回、不扣分。
`_releasePoint()` 还会丢弃最后 45ms 内 <0.6% 的"抬手抖动"，避免手感误判。

## 4. 数值系统

| 参数 | 值 | 位置 |
|---|---|---|
| 初始纸 | A 判（1:√2），面积归一 1.0 | `fold.js: a4Sheet()` |
| 真实面积 | 0.297×0.210 m² = A4 | `game.js: A4_AREA_M2` |
| 单层厚 | 0.1 mm | `BASE_T = 0.0001` |
| 厚度 | `0.0001 × 2^n` 米 | `thicknessMeters()` |
| 失败线 | 残量 < **80%** | `END_KEEP = 0.80` |
| 按压确认 | 0.16s | `PRESS_TIME` |
| 观察停顿 | 0.34 / 0.42 / 0.55 / 0.7 / 0.8s | `LOOK_TIME`（按等级） |
| 折鹤起点 | 第 36 折 | `CRANE_FROM = 36` |
| 周目 | 117 折 = 1 周，之后循环 | `LOOP_FOLDS = 117` |
| 调试上限 | 400 | `DEBUG_MAX_FOLDS` |

**实测校验**（本地镜像，`__paper.jumpTo(26)`）：
`0.0001 × 2^26 = 6710.8864 m = 6.71 km` → HUD 显示 `6.71 km` + 名所 `富士山`，与代码一致。

### 名所表（26 级，`game.js: LANDMARKS`）

| 折数 | 名所 | 折数 | 名所 |
|---|---|---|---|
| 0 | 复印纸 1 张 | 27 | 客机高度 |
| 3 | 卡片 | 30 | 宇宙 |
| 7 | 平装书 | 32 | 空间站 |
| 10 | 面包 | 37 | 地球直径 |
| 13 | 书桌 | 42 | 月球 |
| 14 | 人身高 | 51 | 太阳 |
| 15 | 天花板 | 54 | 土星 |
| 18 | 大楼 | 58 | 旅行者号 |
| 22 | 东京塔 | 69 | 恒星 |
| 23 | 最高建筑 | 83 | 银河 |
| 26 | 富士山 | 88 | 仙女座 |
| 103 | 宇宙尽头 | 105~116 | 箱子/房间/猫/章鱼烧/障子 |

## 5. 官方调试后门（重点）

`app.js:29-33`：

```js
const wantDebug = new URLSearchParams(location.search).has('debug');
const debugHost = h => h==='localhost' || h==='127.0.0.1' || h==='[::1]' || h.endsWith('.localhost')
  || /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(h)
  || h === 'paguon-try.pages.dev' || h.endsWith('.paguon-try.pages.dev');
const isDebug = wantDebug && debugHost;
```

线上 `paguon.com` 被 host 白名单挡住，**但本地/局域网/预览域会直接挂出 `window.__paper`**：

| API | 作用 |
|---|---|
| `__paper.game` | `FoldGame` 实例：`folds / keep / poly / history / phase` 全可读 |
| `__paper.view` | three 场景、相机、`Tdisp`（显示厚度）、`cranes` |
| `__paper.fold(err, side)` | 按"标准答案"折一次，`err` 是松开点的偏移量（0=完美，0.0075≈good，0.03≈明显歪） |
| `__paper.step(sec)` | 推进时间（后台也能跑） |
| `__paper.jumpTo(n)` | 直接跳到第 n 折（≤400），自动重开 |
| `__paper.nextEvent()` | 跳到下一个名所前 1 折，再手动折 |

另有 `#dbg` 浮动面板（DBG / 下一个名所 / +1 完美 / +1 不错 / +1 歪 / 跳转输入框 / 重开），以及 `?debug&to=26` 直接开局跳 26 折。

## 6. 本地镜像（已构建完成）

```
I:/AI-Test/paper-space/
├─ mirror/            ← 可直接运行的完整离线副本
│  ├─ index.html      ← 已改写：去掉 garage 壳、three 走本地
│  ├─ app.js + 19 模块 + poly.css + play-analytics.js + paguon-ads.js
│  └─ vendor/
│     ├─ three.module.js          (three@0.160.0)
│     └─ jsm/                     (22MB，官方 examples/jsm 全量，避免递归补依赖)
├─ src/               ← 原始模块（未改动，用于比对）
├─ app.js             ← 原始入口
├─ shot_idle.png / shot_fold5.png / shot_fold26.png   ← 实跑截图
└─ probe.mjs          ← Playwright 探针（验证折叠/判定/名所链路）
```

启动：

```bash
cd /i/AI-Test/paper-space/mirror && python -m http.server 8891
# 打开 http://127.0.0.1:8891/?debug
```

已实测通过（Chromium + SwiftShader 软件渲染）：
- 场景、纸、尺子、铅笔、HUD、手指引导全部正常
- 连折 5 次 perfect：`keep` 恒 1.0，`thickness` 0.1→0.2→0.4→0.8→1.6→3.2 mm
- 故意歪折 `err=0.03`：`keep=0.97477`，判 `over`
- 跳 26 折：塔身 + 航拍城市背景 + `6.71 km` + `富士山`

> 注意：`jumpTo(103)` 在软件渲染下会超时（内部 400 次 fold × 每步重绘）。真实 GPU 浏览器没问题；无 GPU 环境建议 `?debug&to=100` 分段跳。

## 7. 可改造点（若要做二次开发）

| 目的 | 改哪里 |
|---|---|
| 改难度 | `game.js: END_KEEP`（0.80 → 0.95 极难 / 0.5 很松）；`BOUNCE_FLAP` |
| 改判定宽容度 | `fold.js: PITTARI.perfect/good`、`pittariScore` 系数 1000 |
| 加名所 | `game.js: LANDMARKS`（必须同步 `MILESTONES` 与 `i18n.js: landmarks`） |
| 换文案 | `i18n.js`（三语并行，含 `fails`/`titles`/`styles`/`milestones`） |
| 改画面段 | `world.js`（桌面）→ `scenery.js`（城市）→ `cosmos.js`（太空）→ `beyond.js`（宇宙外）按折数切换 |
| 去广告/埋点 | `index.html` 里删 `paguon-ads.js`、`play-analytics.js`；`app.js` 用可选链，不会崩 |
| 改分享卡 | `share.js: renderResultCard()` |
| 换音色 | `audio.js`（全合成，搜 `OscillatorNode` / `noiseBuffer`） |

## 8. 设计层面的可抄之处

1. **一个物理规则撑起整个游戏**：垂直平分线折叠 + 凸多边形裁剪，20 行数学，但能生成无限种纸形。
2. **失败也有名字**：`ちょいナナメ / 台形が生まれた / 突き抜けた` —— 比"失败"两个字粘人得多。
3. **失败线是残量 80%**，不是步数上限 —— 完美折不掉血，鼓励玩家追求精度而非长度。
4. **厚度 2^n 叙事**：0.1mm 起，26 折到富士山、103 折到宇宙尽头，纯数字驱动，无需美术预算。
5. **程序化资源**：470KB 全量代码 ≈ 一张贴图的大小，加载零等待。

---

## 9. 中文化改动（本次新增）

原版只有 ja / en / ko 三语。中文支持已完整接入，改动 6 个文件：

| 文件 | 改动 |
|---|---|
| `i18n.js` | 新增 `zh` 全量字典（约 60 个 key）；`detectLang()` 增加 `zh` 分支 |
| `game.js` | `formatThickness()` 中文单位：`億km → 亿km`、`億光年 → 亿光年`（万/兆/京 与日文同形，直接复用） |
| `app.js` | 调试面板文案走字典 + `applyLang()` 里同步刷新；`drawCard()` 字体等待加 2.5s 超时 |
| `share.js` | 按语言切换字体栈（`displayOf` / `sansOf`） |
| `index.html` | 第 4 个语言按钮 `中文`；`html[lang="zh"]` 时替换 `--po-display` |
| `paguon-ads.js` | 广告位标签跟随语言（`広告 → 广告`） |

### 字典覆盖范围

- 界面：标题、厚度/次数/剩余、提示语、设置页、结果页按钮
- 判定：`分毫不差！` / `连续N次 分毫不差！` / `不错` / `贴合度 N%`
- **15 条失败命名**（原作最有辨识度的部分，全部意译保留画面感）：
  - 歪：`有点歪` / `折歪了` / `折出个梯形`
  - 多：`多出一点点` / `多出太多` / `直接戳穿了`
  - 少：`差一点点` / `够不着` / `差得远`
- 结局：`变成纸条了` / `变成纸屑了` / `宇宙的尽头！！`
- **26 条名所**（一张复印纸 → 富士山 → 宇宙尽头 → 纸箱 → 章鱼烧 → 障子门 → 另一个地球）
- **21 条里程碑**、**16 个称号**、**5 种风格**、分享文案

### 字体坑（重要）

`Mochiy Pop One` 只有日文字形。把它排在字体栈第一位时，中文不会落到后面的圆体，而是**整体退化成粗黑体**（canvas 与 DOM 都如此）。

所以中文必须**换栈**，不能只是追加 fallback：

```js
const DISPLAY_JA = '"Mochiy Pop One", "Noto Sans JP", sans-serif';
const DISPLAY_ZH = '"ZCOOL KuaiLe", "YouYuan", "Yuanti SC", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';
```

CSS 侧用属性选择器（`applyLang()` 会写 `document.documentElement.lang`）：

```css
html[lang="zh"] #app {
  --po-display: 'ZCOOL KuaiLe', 'YouYuan', 'Yuanti SC', 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', sans-serif;
}
```

优先级：站酷快乐体（Google Fonts，卡通圆润）→ 幼圆（Windows 自带）→ 苹方/雅黑。字体 CDN 不可达时自动退到系统圆体，不影响可读性。

### 顺带修的健壮性问题

`drawCard()` 原本 `await document.fonts.load(...)` 无超时。字体 CDN 慢或被挡时，结果卡永远画不出来（`#result-img` 的 `src` 一直是空）。

```js
await Promise.race([
  Promise.all([...fonts.load...]),
  new Promise(r => setTimeout(r, 2500)),
]);
```

超时后用当前可用字体照常绘制。

### 验证结果

四语言回归（Chromium，`locale=zh-CN`）：

| 项 | ja | en | ko | zh |
|---|---|---|---|---|
| 自动识别 | ✓ | ✓ | ✓ | ✓（`navigator.language` 含 zh） |
| HUD 标签 | 厚み/のこり | THICKNESS/LEFT | 두께/남음 | 厚度/剩余 |
| 判定文案 | ピッタリ！ | 2 PERFECT IN A ROW! | 3번 연속 딱 맞음! | 连续4次 分毫不差！ |
| 调试面板 | 次の名所▶ | Next landmark▶ | 다음 명소▶ | 下一处名胜▶ |
| 缺 key（undefined） | 无 | 无 | 无 | 无 |

中文实跑：`26 次 → 6.71 km → 富士山`，结束页 `变成纸屑了 / 剩余73% ｜ 跌破80%`，结果卡 1080×1080 中文全部正常（见 `zh_result_card.png`）。
