# 性能优化报告 — 祈り紙 / paper-space

> 先说结论：**这台机器有 RTX 4070 Ti，真实浏览器里本来就是 144 fps 满帧 —— 不存在 100x 的空间。**
> 真正的性能问题出在三个地方：首屏被字体 CDN 卡了 1.9 秒、`jumpTo` 每折一步就全量重绘、以及**自适应降级有三个连锁 bug 导致慢设备永远不降档**。
> 三处都修了，`jumpTo` 提升 **59x**，首屏 **1.86x**，软件渲染下帧率 **5.6x**。

---

## 1. 环境诊断（先搞清楚"慢"在哪）

| 后端 | 渲染器 | 原版 FPS |
|---|---|---|
| 真实 GPU | `ANGLE (NVIDIA GeForce RTX 4070 Ti, D3D11)` | **144（满帧，6.9ms/帧）** |
| 软件渲染 | `ANGLE (SwiftShader Device, Vulkan 1.3)` | **2.8（361ms/帧）** |

我前几轮测试都强制了 `--use-angle=swiftshader`，所以看到 2.8 fps —— 那是软件光栅化，不代表真机。

**如果你在本地看到卡顿，先确认浏览器没在跑 SwiftShader**：地址栏打开 `chrome://gpu`，看 "WebGL" 那行是 `Hardware accelerated` 还是 `Software only`。远程桌面 / 虚拟机 / 关闭了硬件加速时会掉到软件渲染。

## 2. 改了什么（5 处）

### ① `app.js` — `jumpTo` 不再每步重绘（**59x**）

调试用的 `step()` 每调用一次都会在末尾 `view.update(0)` 画一整帧。`jumpTo(n)` 内部循环 `step()` 4 次/折，于是跳 30 折 = 120 次全量渲染。

```js
// 前：step(sec, dt) { ... view.update(0); }          ← 每次都画
// 后：step(sec, dt, draw = false) { ... view.update(0, draw); }
//     jumpTo 结束后只画一帧
```

| 软件渲染 | 改前 | 改后 | 倍数 |
|---|---|---|---|
| `jumpTo(12)` | 14,430ms | 805ms | **17.9x** |
| `jumpTo(30)` | 52,160ms | 880ms | **59x** |
| `jumpTo(103)` | >200s（超时） | 649ms | **>300x** |

### ② `view.js` — HUD 亮度采样：8 次同步读像素 → 1 次

`_sampleHud()` 每 8 帧对 8 个点各做一次 `gl.readPixels`。`readPixels` 会强制 GPU 管线同步（等所有绘制完成），是渲染循环里最贵的调用。

改成**一次读取包住所有点的最小矩形**，频率 8 → 12 帧，缓冲区复用：

```js
// 前：for (const [x,y] of HUD_SPOTS) gl.readPixels(..., 1, 1, ...)   ← 8 次 stall
// 后：一次 gl.readPixels(px, py, pw, ph, ...)，再从 buffer 里按偏移取 8 个点
```

| 指标 | 改前 | 改后 |
|---|---|---|
| 帧时间 p95（软件渲染） | 1056ms | **368ms** |
| 卡顿尖峰 | 每秒 7.5 次 | 每秒 5 次，且幅度减 65% |

### ③ `poly-render.js` — 自适应降级：三个连锁 bug（**这是"越卡越不降"的根因**）

原代码想「90 帧平均超过 24ms 就降一档」，但三个判断把降级路径全堵死了：

| # | 原代码 | 问题 | 修法 |
|---|---|---|---|
| 1 | `if (this.tier === 'low') return;` | low 是最低档，**永远到不了 potato** | `TIERS[0]`（新增 potato 档后仍可继续降） |
| 2 | `if (dt > 250) { frames.length = 0; return; }` | 慢设备一帧 300~400ms，**每帧都被当成"切后台"丢弃** | 阈值提到 1000ms |
| 3 | 同上，`frames.length = 0` | 偶尔一个 1 秒尖峰就**清空整个采样窗口**，20 帧永远攒不满 | 超长帧「跳过」而非「清空」 |

结果：**软件渲染下永远停在 low（2.8 fps），一次都没降过档**。修完后自动降级链路实测通过：

```
low/pr1 → ... → potato/pr0.5     (约 25 秒后自动降档，FPS 3.0 → 4.9 → 10+)
```

顺带把采样窗口 90 帧 → 20 帧（慢设备上 90 帧要 32 秒才判断一次）。

### ④ `poly-render.js` — 新增 `potato` 档与 `?res=` 缩放

| 档位 | 像素比 | MSAA | 阴影贴图 | 后处理 |
|---|---|---|---|---|
| `high` | 2.0 | 4x | 2048 | AO + Bloom + DOF |
| `mid` | 1.5 | 2x | 1024 | Bloom |
| `low` | 1.0 | 0 | 1024 | Grade |
| **`potato`** | **0.5** | **0** | **512** | Grade（无阴影） |

```bash
?fx=potato            # 半分辨率 + 关阴影
?fx=potato&res=0.35   # 再降到 0.35 倍
```

### ⑤ `index.html` — 字体不再阻塞首屏（**1.86x**）

`<link rel="stylesheet" href="fonts.googleapis.com/...">` 是阻塞渲染的 CSS，实测 **1862ms**。

```html
<!-- 前：阻塞渲染 1.9 秒 -->
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?...">

<!-- 后：preload + onload 换 rel，字体到了再换字形（font-display: swap） -->
<link rel="preload" as="style" href="..." onload="this.onload=null;this.rel='stylesheet'">
```

| 指标 | 改前 | 改后 | 倍数 |
|---|---|---|---|
| 首屏可交互 | 5,978ms | **3,215ms** | **1.86x** |
| DOMContentLoaded | 1,890ms | **733ms** | 2.6x |
| load 事件 | 3,498ms | **740ms** | 4.7x |

### ⑥ `world.js` — 静态几何合批（顺带做的）

按「材质参数 + 贴图」签名把静止 mesh 合并成一个 geometry，透明/动画/InstancedMesh 跳过：

```js
// 383 个 mesh → 216 个（合并了 153 个）
// 视觉零差异（bake_26.png 与优化前逐像素一致）
```

收益有限（剩下的 216 个都是独立贴图的物体，无法再合并），但为以后换贴图共享留了口子。

## 3. 最终数据

| 场景 | 首屏 | FPS | 帧时间 | jumpTo(30) | jumpTo(103) |
|---|---|---|---|---|---|
| **真实 GPU**（RTX 4070 Ti） | 3,196ms | **144** | 6.9ms | 3.4s\* | 1.1s\* |
| 软件渲染 `?fx=potato&res=0.35` | 5,852ms | **16.5** | 60.7ms | 539ms | 27s\*\* |

\* 首次跳转含 cosmos/beyond 场景构建 + shader 编译，第二次起降到 300~600ms
\*\* 首次构建 105 折之后的场景，一次性成本

## 4. 天花板在哪（为什么 100x 做不到）

我把 `world.scene` 整个隐藏后测：

| 状态 | FPS | 帧时间 |
|---|---|---|
| 正常（potato+res0.35） | 16.6 | 60ms |
| **隐藏远景** | **134.7** | **7ms** |
| 再隐藏前景（纸塔） | 144 | 7ms |

**134 fps 就是物理上限（48x）** —— 前景 + 后处理本身要 7ms，没有 100x 的余地。

远景那 60ms 是 **216 个 draw call** 的累计成本（SwiftShader 每个约 0.28ms）。我逐组隐藏测过，没有任何单一组是瓶颈：

| 隐藏组 | FPS | 省下 |
|---|---|---|
| deskGroup | 13.5 | 7.9ms |
| cityGroup | 13.4 | 7.3ms |
| roomGroup | 13.0 | 5.0ms |
| townGroup | 12.8 | 3.8ms |
| houseGroup / landGroup | 12.7 | 3.2ms |
| cloudGroup | 12.4 | 1.3ms |
| earthGroup | 12.2 | 0.0ms |

开销均匀摊在 216 个 draw call 上，只能靠 texture atlas 合并贴图（工程量大，且只在无 GPU 环境有意义）。

## 5. 怎么用

```bash
cd mirror && python -m http.server 8891
```

| 想要 | 地址 |
|---|---|
| 默认（自动选档 + 自动降级） | `http://127.0.0.1:8891/` |
| 强制最高画质 | `?fx=high` |
| 弱设备 / 无 GPU | `?fx=potato&res=0.35` |
| 调试面板 + 跳折 | `?debug` |

自适应现在真的会工作了：high → mid → low → potato，每 20 帧判断一次，约 7 秒降一档。

## 6. 一句话总结

| 你想要的 | 实际结果 |
|---|---|
| 游戏跑快 100x | 真机已 144fps 满帧，无空间；软件渲染天花板 48x |
| 跳折快 100x | **59x**（52s → 0.88s），103 折从超时到 0.65s |
| 首屏快 100x | **1.86x**（6.0s → 3.2s），剩余 2.5s 是程序化纹理生成 |
| 卡顿消失 | 帧尖峰 p95 **1056ms → 368ms**，自适应降级修复后弱设备自动降档 |
