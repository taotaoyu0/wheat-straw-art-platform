# 接入这份 API（Next.js + TanStack Query 的参考写法）

`nextjs/` 下的四个文件是可直接拷走的参考实现，字段名逐个对着**实际返回**测出来的（本地实例，tree =
`3555914`）。它们替代了常见的复制版，下面第四节列了那些版本会踩的空。

## 一、先决定同源还是跨域（这一步不定，后面全白做）

后端**默认不发任何 CORS 头**，`OPTIONS` 预检会得到 403。两条路：

**A. 走 Next.js 代理（推荐）**：不跨域，不需要动后端，也不暴露 API 地址。

```ts
// next.config.ts
export default {
  async rewrites() {
    return [{ source: '/wsa-api/:path*', destination: 'https://wheat-straw-art-platform.vercel.app/api/:path*' }];
  },
};
```
把 `api.ts` 里的 `BASE_URL` 改成 `'/wsa-api'` 即可，其余代码不用动。

**B. 真的跨域**：在后端设环境变量开白名单（Vercel：Project → Settings → Environment Variables，改完要
重新部署才生效）：

```
API_CORS_ORIGINS=https://your-app.vercel.app
```

开了之后后端会：预检回 `204` + `Allow-Methods` / `Allow-Headers`（含 `X-CSRF-Token`）/ `Max-Age`；真实响应
带 `Allow-Origin` + `Vary: Origin`（CDN 缓存 `/api/**`，少了 Vary 会串源）+ `Expose-Headers: Retry-After`。
**永远不发 `Allow-Credentials`**，所以 `credentials: 'include'` 在这套 API 上没有意义，跨域也借不走登录态。

## 二、QueryClient 必须按请求建

模块顶层 `const qc = new QueryClient()` 在 App Router 下会让缓存在不同用户的请求之间共享：

```tsx
// app/providers.tsx
'use client';
import { useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

export function Providers({ children }: { children: ReactNode }) {
  // useState's initializer runs once per client, but on the server this creates a fresh client per request
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: wsaQueryDefaults } }));
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
```
（`wsaQueryDefaults` 从 `nextjs/queries.ts` 导入——它禁掉了对 4xx 的重试，原因见第四节。）

## 三、payload 里的字符串是**字典键**，不是文案

这是最容易看漏的一条：接口回的是 `status: 'in_transit'`、`timeline[].key: 'export_customs'`、
`placeKey: 'linehaul'`、`alerts: ['humidity_high']`，以及失败时的 `error: 'logistics.errors.invalidFormat'`。
渲染前必须翻译，否则页面上出现的就是这些英文蛇形串。要拷的键树在后端仓库 `src/locales/<code>.json`：

| payload 位置 | 字典前缀 |
| --- | --- |
| `shipment.status` | `logistics.statuses.*`（7 个枚举值） |
| `shipment.timeline[].key` | `logistics.milestones.*`（8 个） |
| `shipment.timeline[].placeKey` | `logistics.place.*`（`origin` / `linehaul` / `destination`） |
| `shipment.condition.alerts[]` | `logistics.alerts.*` |
| `country.names` | 不用翻——响应里已带六语，`displayName` 就是你 `?lang=` 那一个 |
| 任何 `error` / `errors[].messageKey` | `logistics.errors.*`、`custom.errors.*`、`common.*` |

## 四、常见复制版会踩的空（都实测过）

| 写法 | 实际后果 |
| --- | --- |
| `if (!res.ok) throw new Error('HTTP ' + status)` | 后端**故意**返回的本地化键被丢掉，页面只剩硬编码"查询失败"；422/413/400/429 全糊成一样 |
| `TrackResp {no, status, timeline}` | 真实是 `{ok, shipment:{trackingNo, status, timeline, …}}`，`data.status` 是 `undefined` |
| timeline 项 `{time, status, remark}` | 真实是 `{key, placeKey, at, plannedAt, done, current}`，三个字段都不存在 → 列表空白 |
| `CountryItem[]` | 真实是 `{origin, count, countries, fx}` 对象，`.map` 直接 TypeError；项里也没有 `name` / `tax` |
| 批量返回 `TrackResp[]` | 真实是 `{ok, requested, returned, results:[{input, ok, shipment, error}]}`，且单条失败**不** reject |
| GET 也带 `Content-Type: application/json` | GET 变成非简单请求，白白多一次 OPTIONS 预检 |
| 默认重试 + `refetchOnWindowFocus` | 询价/查件的 422 会计入**每端点 20 次 / 5 分钟**的滑窗，重试会把用户自己刷进 429 |
| `mutationFn: async (nos, lang = 'zh-CN') => …` | TanStack 的 mutationFn 只收一个变量，`lang` 永远是默认值 |
| 硬编码 `…-recf.vercel.app` | 带后缀的通常是某次部署的专属 URL，会过期；项目域名是 `wheat-straw-art-platform.vercel.app` |

## 五、接口口径速查

* 编号格式 `WSA-YYYY-NNNN`，不符 → `422 logistics.errors.invalidFormat`；格式对但未登记 → 合成演示数据，
  `shipment.sample = true`（**200，不是 404**）。
* `POST /api/v1/track` 单次最多 20 个编号，逐个失败落在 `results[]` 里。
* 语言一律走 `?lang=` / body 的 `lang`，取值 `zh-CN|en|fr|es|ja|ko`。
* `GET /api/v1/countries` 与 `/api/health` 不参与限流；`quote` / `orders` / `track` / `assistant/chat`
  各自独立窗口。
* 询价的 `lines.*` 与 `weight` 全是人民币与千克的数值，前端自己格式化；`fx` 是换算表。
