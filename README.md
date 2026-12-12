# 祈愿纸 · Paper Space

一张复印纸，对折 103 次，从书桌走到宇宙的尽头。

<img src="docs/preview.png" width="300" alt="折到第 26 次，厚度 6.71 km，抵达富士山">

**[在线试玩 →](https://csdjk.github.io/LcL-PaperSpace-site/)**

## 玩法

捏住纸的一角，拖到另一个角，松手就是一道折痕。折痕始终是两点的垂直平分线——对得越准，重叠越大，纸越厚。

| 判定 | 含义 |
|---|---|
| 分毫不差 | 折损 ≤ 0.4% |
| 不错 | 折损 ≤ 1% |
| 结束 | 剩余面积跌破 80% |

每折一次厚度翻倍。0.1 mm 的纸折 26 次是 6.7 km，高过富士山；折 103 次就是宇宙的尽头。

沿途会经过书桌、房间、屋顶、城市、云层、平流层、月球、土星，最后回到一张纸箱里的另一个地球。

## 本地运行

```bash
npm install
npm run setup
npm run play        # http://127.0.0.1:8891/
```

支持日本語 / English / 한국어 / 中文，跟随浏览器语言，也可在设置里手动切换。

## 版权

原作：[paguon.com/casualgame/paper-space](https://paguon.com/casualgame/paper-space/)

游戏内容与美术版权归原作者所有，本仓库仅作技术研究与学习。
