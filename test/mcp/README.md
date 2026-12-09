# MCP 浏览器自动化测定（Playwright MCP）

面向麦秆画 Express 平台的浏览器自动化流程。选择器与 `test/e2e/*.spec.mjs` 一一对应，
通过已挂载的 **Playwright MCP**（`@playwright/mcp`，工具名 `browser_*`）逐步执行。

## 前置

1. 启动本地服务：`npm start`（默认 http://127.0.0.1:3000，端口占用自动顺延）。
2. 确认 MCP 会话里 `browser_*` 工具已挂载：`pi mcp list` 应显示 `playwright: connected`。
3. 基线：`/api/health` 返回 `status: ok`、`locales` 长度 6。

## 本次实测结果

```
20/20 MCP flows passed against http://127.0.0.1:3000
```

5 条流程、20 项断言全部通过；逐步工具调用记录见 `mcp-transcript.jsonl`（每行一个 JSON：
`tool / args / ms / text`）。

## MCP 工具对照（本项目用到的）

| 工具 | 入参要点 | 用途 |
| --- | --- | --- |
| `browser_navigate` | `{ url }` | 打开页面 |
| `browser_snapshot` | 可选 `{ target, depth }` | 取可访问性快照定位元素 |
| `browser_fill_form` | `{ fields: [{ name, type, target, value }] }` | 填表单字段 |
| `browser_select_option` | `{ target, values: [值] }` | 选下拉项 |
| `browser_click` | `{ target, element? }` | 点击按钮/链接 |
| `browser_evaluate` | `{ function }` | 在页面内读 DOM、做断言 |
| `browser_press_key` | `{ key }` | 按 Enter/Esc |

> `target` 接受 CSS 选择器或 Playwright 文本定位；`element` 是给人看的字段描述，便于授权。
> `browser_evaluate` 的返回是 `### Result\n"值"` 的文本，需去掉外层引号后再比对。

---

## 流程 1：语言切换（中 → 日）

| # | 工具调用 | 入参 | 断言/返回 |
| --- | --- | --- | --- |
| 1 | `browser_navigate` | `url: /zh-CN` | 页面标题「麦秆画跨境定制平台」 |
| 2 | `browser_evaluate` | `h1.textContent` | 返回「让一束麦秆，长成可以被世界收藏的画」，含「麦秆」 |
| 3 | `browser_evaluate` | `html[lang]` | 返回 `zh-CN` |
| 4 | `browser_click` | `.lang-switch summary` | 展开语言菜单 |
| 5 | `browser_evaluate` | `a[hreflang]` 数量 | 返回 `6` |
| 6 | `browser_click` | `.lang-switch a[hreflang='ja']` | 跳转 `/ja`，标题「麦わら画 — 越境オーダーメイド」 |
| 7 | `browser_evaluate` | `location.href / html[lang] / h1` | URL `/ja`、`lang=ja`、h1 含「麦わら」 |

## 流程 2：定制询价（实时报价 → 下单 → 订单页）

| # | 工具调用 | 入参 | 断言/返回 |
| --- | --- | --- | --- |
| 1 | `browser_navigate` | `/zh-CN/custom` | 定制询价页 |
| 2 | `browser_fill_form` | `#width=60`、`#height=90` | 填入宽高 |
| 3 | `browser_select_option` | `#theme=floral` | 题材：花卉 |
| 4 | `browser_select_option` | `#grade=AA` | 分级：AA |
| 5 | `browser_select_option` | `#framing=wood` | 装裱：木框 |
| 6 | `browser_select_option` | `#country=DE` | 目的国：德国 |
| 7 | `browser_evaluate` | `#live-quote` 可见性 + 文本 | 可见，含「合计」「合计¥8,243」 |
| 8 | `browser_click` | `.quote-form button[type="submit"]` | 下单 |
| 9 | `browser_evaluate` | `location.href` | 匹配 `/\/zh-CN\/order\/WSA-\d{4}-\d{4}$/`（本次 `WSA-2026-5781`） |
| 10 | `browser_evaluate` | `.quote-table` 文本 | 含「合计」「国际运费」 |
| 11 | `browser_evaluate` | `.quote-head h2` | 取订单号 `WSA-2026-5781` |
| 12 | `browser_click` | `a[href="/zh-CN/track?no=5781"]` | 跳转物流页 |
| 13 | `browser_evaluate` | `.shipment` 文本 | 含该订单号 |

## 流程 3：物流查询（演示单号 8842）

| # | 工具调用 | 入参 | 断言/返回 |
| --- | --- | --- | --- |
| 1 | `browser_navigate` | `/en/track?no=WSA-2026-8842` | 物流查询页 |
| 2 | `browser_evaluate` | `.shipment` 文本 | 含 `In international transit` |
| 3 | `browser_evaluate` | `.panel .kv` 文本 | 含 HS 编码 `4602.19` |
| 4 | `browser_evaluate` | `.timeline li` 数量 | 返回 `8` |
| 5 | `browser_evaluate` | `.summary-grid` 文本 | 含 `SF International` |
| 6 | `browser_evaluate` | `svg.sparkline` 数量 | 返回 `2`（湿度/温度曲线） |

## 流程 4：AI 顾问（实拍参考图 + 报价卡）

| # | 工具调用 | 入参 | 断言/返回 |
| --- | --- | --- | --- |
| 1 | `browser_navigate` | `/zh-CN` | 首页 |
| 2 | `browser_click` | `#ai-launcher` | 展开 AI 面板 |
| 3 | `browser_evaluate` | `#ai-panel` 可见性 | 可见 |
| 4 | `browser_fill_form` | `#ai-input` = `画一张 60×90 的菊花小鸟，送德国客户` | 填入咨询 |
| 5 | `browser_click` | `#ai-form button[type="submit"]` | 发送 |
| 6 | `browser_evaluate` 轮询 | 等待临时消息「正在铺麦秆…」被替换 | 返回 `true` |
| 7 | `browser_evaluate` | 最后一条 `.ai-msg-bot` | 含 `60×90` |
| 8 | `browser_evaluate` | `.ai-art img` 的 `src` | `/images/works/peacock.jpg`，匹配实拍图规则 |
| 9 | `browser_evaluate` | `.ai-quote` 文本 | 可见，含「参考报价」「¥8,810」 |
| 10 | `browser_click` | `body`（面板外部） | 关闭面板 |
| 11 | `browser_evaluate` | `#ai-panel` 隐藏状态 | 已隐藏 |
| 12 | `browser_click` | `#ai-launcher` | 重新打开 |
| 13 | `browser_evaluate` | `#ai-panel` 可见性 | 可见 |

## 流程 5：作品画廊（8 张实拍图全部解码）

| # | 工具调用 | 入参 | 断言/返回 |
| --- | --- | --- | --- |
| 1 | `browser_navigate` | `/ko/works` | 画廊页 |
| 2 | `browser_evaluate` | `.work-card` 数量 | 返回 `8` |
| 3 | `browser_evaluate` | `.work-card img` 数量 | 返回 `8` |
| 4 | `browser_evaluate` | `.art-flag` 数量 | 返回 `0`（无占位标识） |
| 5 | `browser_evaluate` | 图片解码状态 | 全部 `complete && naturalWidth > 0`，返回 `true` |
| 6 | `browser_evaluate` | `.work-credit a` 数量 | 返回 `8`（每张图带署名链接） |

---

## 运行方式

### 方式 A：走真实 MCP 协议（`mcp-run.mjs`）

脚本通过 stdio 拉起 `@playwright/mcp`，按 JSON-RPC 调用上面的 `browser_*` 工具，
并把每步写入 `mcp-transcript.jsonl`：

```powershell
npm start            # 另开终端起服务
npm run test:mcp:live
```

### 方式 B：本地直跑兜底（`run-driver.mjs`）

不经过 MCP 协议，用项目已装的 Playwright 驱动同一套流程，供无 MCP 会话时回归：

```powershell
npm run test:mcp
```

> 说明：`mcp-run.mjs` 走真实 MCP 工具链路；`run-driver.mjs` 只是本地复核兜底，
> 两者断言一致，均不替代 CI 里的 Playwright e2e。
