# 作品实拍图目录 / Artwork photos

本目录内置 **8 张真实麦秆画 / 麦草画实拍**（甘肃武山、灵台，河南濮阳，山东泊里，非遗展陈现场），
署名与来源见 `credits.json`。图片仅做等比缩放（长边 ≤1400px、JPEG q85），**未裁切**，
因此卡片按原始画幅展示、不做 3:2 裁切。

## 当前收录

| id | 文件 | 作品 | 来源 | 状态 |
| --- | --- | --- | --- | --- |
| `wushan` | `wushan.jpg` | 武山麦秆画 · 甘肃天水 | 天水在线《武山风物》 | 演示用图 · 版权归原作者 |
| `lingtai` | `lingtai.jpg` | 灵台麦秆画 · 甘肃平凉 | 灵台县文旅局 | 演示用图 · 版权归原作者 |
| `peacock` | `peacock.jpg` | 孔雀纹麦秆画 · 河南濮阳 | 7788 收藏网 | 演示用图 · 版权归原作者 |
| `qingming` | `qingming.jpg` | 《清明上河图》麦秆画 · 局部 | 搜狐《麦秆贴传承人》 | 演示用图 · 版权归原作者 |
| `baili` | `baili.jpg` | 泊里麦草画 · 山东青岛 | 山东省民间文艺家协会 | 演示用图 · 版权归原作者 |
| `scroll` | `scroll.jpg` | 麦秆画长卷 · 鉴赏图录 | 哔哩哔哩《麦秆画鉴赏》 | 演示用图 · 版权归原作者 |
| `harvest` | `harvest.jpg` | 麦秆为材 · 田野艺术 | 南方周末 | 演示用图 · 版权归原作者 |
| `exhibition` | `exhibition.jpg` | 麦秆画非遗展陈 · 现场 | 解放日报 | 演示用图 · 版权归原作者 |

> **授权状态**：以上为媒体报道 / 文旅与收藏网站上的作品实拍，**版权归原作者与发布方**，
> 本项目仅作产品形态演示，未取得商业使用授权。正式上线前请取得授权，或替换为自有 / 已授权照片。

## 替换成自己的照片

文件名（不含扩展名）必须等于作品 id，扩展名支持 `.jpg .jpeg .png .webp .avif .gif`，大小写不敏感。
放好即生效 —— **不用改代码，不用重启服务**（目录每次请求重新扫描）。

| 作品 id | 文件名 | 建议内容 |
| --- | --- | --- |
| `wushan` | `wushan.jpg` | 山水 / 花鸟 |
| `lingtai` | `lingtai.jpg` | 山水 / 人物 |
| `peacock` | `peacock.jpg` | 孔雀 / 花鸟 |
| `qingming` | `qingming.jpg` | 长卷 / 古画复刻 |
| `baili` | `baili.jpg` | 麦草画 / 风景 |
| `scroll` | `scroll.jpg` | 长卷 / 组合 |
| `harvest` | `harvest.jpg` | 大尺幅 / 展陈 |
| `exhibition` | `exhibition.jpg` | 展陈 / 工坊 |

建议长边 ≥ 1200px、单张 ≤ 400KB。若某件作品没有照片，页面会回退到 `src/art.js` 生成的麦秆纹理示意图，
并标注「示意图 · 待替换实拍图」——不会把示意图伪装成实拍。

## 可用题材构图（缺照片时回退）

`src/art.js` 支持 `chrysanthemum-bird`、`river-bridge`、`apsara`、`opera-mask`、`panda-bamboo`、
`horse`、`huangshan`、`geometric`、`logo` 九种题材，供 AI 顾问与缺失照片的作品复用。

## 授权信息

同目录 `credits.json`，页面会在图下渲染可点击的署名行：

```json
{
  "wushan": {
    "author": "天水在线《武山风物 · 武山麦秆画》",
    "source": "http://www.tianshui.com.cn/news/ws/2024080517475595238.htm",
    "license": "演示用图 · 版权归原作者"
  }
}
```

## 也可以外链

在 `src/data/works.json` 里把 `image` 写成完整 URL（`https://…`）即可引用远程图片。
远程图片受防盗链影响，正式运营建议下载到自己的对象存储。

## 版权提醒

搜索引擎里的麦秆画作品图大多属于工艺师、工作室或平台，**未经许可下载并公开传播有侵权风险**。
请使用自有照片、已获授权图片，或明确自由许可（CC / 公有领域）的图片，并在 `credits.json` 留下出处。