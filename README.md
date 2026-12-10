# 麦秆画跨境定制平台 / Wheat Straw Art Cross-border Platform

[![CI](https://github.com/taotaoyu0/wheat-straw-art-platform/actions/workflows/ci.yml/badge.svg)](https://github.com/taotaoyu0/wheat-straw-art-platform/actions/workflows/ci.yml)

面向海外买家的麦秆画（麦秸画）跨境定制平台演示：讲清**背景**、**创新**、**价值**，并提供可交互的
**参数化定制询价**、**物流查询服务**，以及一个**会找图的 AI 定制顾问**（说一句话就返回一张同类实拍参考
概念图 + 参考报价）。全站支持 **6 种语言切换**（简体中文 / English / Français / Español / 日本語 / 한국어），
页面背景是**深色底 + 麦秆画实拍轮播**（6 张作品每 8 秒交叉淡入，叠 72% 暗幕保证可读）；作品案例使用**真实麦秆画实拍照片**
（来源逐张标注，见「作品实拍图与授权」）。

技术栈：Node.js + Express 5 + EJS 服务端渲染，无前端构建步骤，无数据库（演示数据内置）。
AI 顾问默认是**本地规则引擎**：不调用外部大模型、不联网、不保存对话。设置 `ASSISTANT_LLM_API_KEY`
之后会多走一次「模型只抽参数」的调用（见「给 AI 客服接大模型」），报价、实拍图与物流始终由本地算。

---

## 在线演示

| 入口 | 地址 |
| --- | --- |
| 网站（6 语言） | https://wheat-straw-art-platform.vercel.app |
| 画廊 / 询价 / 物流 | https://wheat-straw-art-platform.vercel.app/zh-CN/works · /zh-CN/custom · /zh-CN/track |
| 浏览器测试报告 | https://taotaoyu0.github.io/wheat-straw-art-platform/（Playwright 报告，不是网站本体） |

`.github/workflows/prod-smoke.yml` 每 6 小时以无鉴权访客身份探测线上地址的 10 项断言，跑绿即代表外部
访客能打开。`*.vercel.app` 在部分网络会被 DNS 污染并阻断连接，本机打不开不等于站点下线；要在本地跑，
见下面「快速开始」。

---

## 快速开始

```bash
npm install
npm start            # http://localhost:3000  (PORT 可覆盖，端口被占用时自动顺延)
npm test             # 44 项领域/API 测试（i18n / 报价 / 物流 / AI 顾问 / 大模型参数通道 / 账号接口 / 业务端点限流 / 错误键 / 跨域 / 实拍图 / 作品讲解 / 照片入口 / 索引防护 / HTTP）
npm run test:e2e     # 18 条浏览器流程（首次先 npx playwright install chromium）
npm run test:all     # 上面两层一起跑
```

访问 `/` 会按 `Cookie(wsa_locale)` → `Accept-Language` → `zh-CN` 的顺序决定语言并跳转。
直达任一语言：`/zh-CN`、`/en`、`/fr`、`/es`。

---

## 页面与功能

| 路由 | 内容 |
| --- | --- |
| `/:lang` | 首页：背景（工艺史 + 时间线 + 四个断点）、创新（6 项机制）、价值（4 个维度 + 4 类买家）、**AI 画室（会画画的 AI 客服）**、实拍作品档案、定制流程 8 节点、物流查询入口 |
| `/:lang/works` | 8 件**真实拍摄**的麦秆画 / 麦草画藏品（四条屏梅兰竹菊 / 《红楼梦》仕女 / 金秆虹桥展陈 / 灵台与泊里两处制作现场 / 素色《清明上河图》长卷 / 武山圆形开光四品 / 孔雀牡丹），照片按原始比例瀑布流展示，附作者、许可与原始链接；每件另有**详细讲解**三段——画面 / 工艺 / 定制参考 |
| `/:lang/custom` | 定制询价表单（题材、尺寸、分级、装裱、数量、目的国、加急）。无 JS 时走表单提交 → 生成订单页；有 JS 时实时调用 `GET /api/v1/quote` 预览合计与交期 |
| `/:lang/track` | 物流查询服务：时间线、关务合规、箱内温湿度与震动、包装件重，含接口文档与 curl 示例 |
| `/:lang/order/:no` | 报价明细（手工费 / 装裱 / 货值小计 / 折扣 / 包装 / 加急 / 运费 / 关税 / 合计）+ 交期 + 该单的轨迹摘要 |
| 顶栏入口 | AI 客服：语言切换右侧常驻按钮，点开后从导航栏下方展开对话；输入一句话 → 同类实拍参考 + 报价 + 物流回答 |
| 顶栏入口 | 买家账号：登录 / 注册两个按钮共用一个面板（邮箱 + 密码，注册多一个确认密码）。接 `/api/v1/auth/*`，**账号只存在服务器内存里**、无邮箱验证、重启即清空；面板关闭即清空密码字段，底部始终提醒勿输入真实密码 |

## AI 客服（会找图的顾问）

顶栏「AI 客服」入口（语言切换右侧）+ 首页 `#ai` 区块。它不是把问题转给人工，而是当场**给你看一张真实作品**：

1. **读句**：按语言匹配题材关键词（菊花/熊猫/八骏/黄山/飞天/脸谱/虹桥/几何/徽标）、尺寸（`60×90`、`60x90`）、
   数量、目的国、单号（`WSA-YYYY-NNNN`）与意图（询价 / 工艺 / 送礼 / 批发 / 尺寸 / 找人 / 打招呼）。
2. **找图**：从 `src/data/works.json` 的实拍档案里挑一张**同题材的真实麦秆画照片**（按 motif 匹配），
   连同作品名、作者与原文链接一起返回；首页 AI 演示卡用的也是这张实拍图，不再是矢量示意图。
   只有当某题材在档案里没有任何照片时，才回退到 `src/art.js` 的参数化 SVG（`mode: "concept"`）。
3. **算价**：直接调用 `src/services/pricing.js`，与询价页/订单页共用同一计价模型，因此**对话里的价格和
   提交后的报价不会互相矛盾**；卡片带「带参数去询价」链接，参数已预填进 `/custom`。
4. **查件**：句子中出现 `WSA-2026-8842` 这类编号时，调用物流服务返回状态与预计送达，不出图、不推销。

```
POST /api/v1/assistant/chat   {"message":"画一张 60×90 的菊花小鸟，送给德国客户","lang":"zh-CN"}
GET  /api/v1/assistant/chat?q=hello&lang=en     # 便于 curl 试玩
```

响应含 `reply`（已本地化）、`artwork`（`mode: "photo"` + `photo.src / title / credit`，可直接 `<img>`；
无照片时 `mode: "concept"` + `svg`）、`quote`（金额/工期/运输区间/目的国）、`chips`（下一轮快捷问法）、
`links`（询价 / 物流 / 作品）。输入上限 480 字符，空输入返回 `assistant.errors.empty`（400）。
用户原文**不会**被拼进 HTML：前端用 `textContent` 写入文本、用属性写入图片地址，服务端从不回显原句。

局限（演示版故意保留）：这是关键词 + 规则的意图引擎，不做多轮上下文记忆，也不理解长段落里的细微语义；
"同题材"是按 motif 匹配的近似参考，不是客户最终会收到的同一件作品。要补上语义理解，走
`assistant.advise()`——它按 README 既有口径实现："LLM 抽参数 → 调本文件里的检索、定价与渲染"，
**前端与接口一行没改**，详见下面「给 AI 客服接大模型」。

## 给 AI 客服接大模型（可选）

`src/services/advisor-llm.js` 是一个**默认停用**的旁路：`POST|GET /api/v1/assistant/chat` 现在走
`assistant.advise()`，它在关键词规则之外多做一次模型调用，**只让它抽五个参数**，然后原样交回
`chat()` 的本地管线——检索实拍图、`pricing.js` 算价、`logistics.js` 查件、`assistant.replies.*` 出文案。

| 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `ASSISTANT_LLM_API_KEY` | 空 | **不设就完全不调用外部服务**（连 socket 都不开，测试 `advisor llm: inert without a key` 钉住这一点） |
| `ASSISTANT_LLM_BASE_URL` | `https://api.openai.com/v1` | 任何 OpenAI 兼容端点：OpenAI / DeepSeek / 通义 compatible-mode / Kimi / vLLM / 本机 Ollama |
| `ASSISTANT_LLM_MODEL` | `gpt-4o-mini` | 模型名 |
| `ASSISTANT_LLM_TIMEOUT_MS` | `4000` | 必须小于函数墙钟上限，否则整条请求 500 |
| `ASSISTANT_LLM_MAX_TOKENS` | `200` | 只需要一个小 JSON |

边界（三条不可动摇，都有测试守着）：

* **数字绝不出自模型**。返回体里的 `price` / `quote` / `transitDays` / `reply` 一律丢弃，
  `quote.totalCny` 恒等于询价页同一次 `pricing.quote()` 的结果；`intent` 也不许凭空声称
  `tracking`——那需要句子里真的有 `WSA-YYYY-NNNN`。
* **失败即回退**。超时、非 2xx、返回不是 JSON，都只打一行 `[advisor] model pass skipped: …`，
  访客拿到的仍是规则引擎的答案，HTTP 200，`ok: true`。
* **单轮、不落存储、不记原句**。无 session、无 cookie、无数据库写入，日志里只有错误名，不含访客句子。

**出境范围要清楚**：启用后访客原句（经 `clampMessage` 截断到 480 字符）会发给第三方模型。句子可能
含邮箱、人名、地址，这与「不联网」的默认形态是不同的隐私口径——不需要它就删掉密钥，站点立刻回到零外呼。
密钥只能放在服务端环境变量（Vercel：Project → Settings → Environment Variables → Production，改完需
重新部署才生效）；`public/js/**` 在 Vercel 由 CDN 直发，写进前端等于公开。

本地验证（不需要真密钥，指一个假端点即可看到回退）：

```bash
# Windows
set ASSISTANT_LLM_API_KEY=sk-xxx && set ASSISTANT_LLM_BASE_URL=http://127.0.0.1:9/v1 && npm start
# 规则读错的句子：八十乘六十 / 东京 / 十套
curl -X POST http://localhost:3000/api/v1/assistant/chat -H "Content-Type: application/json" -d "{\"message\":\"帮我出个方案：敦煌那组飞天，八十乘六十，运到东京，十套\",\"lang\":\"zh-CN\"}"
```

---

## 买家账号入口（后端接口，内存态）

顶栏「登录 / 注册」接的是 `src/services/accounts.js` + `/api/v1/auth/*`。**账号只存在服务器进程的内存里**：
没有数据库、没有邮箱验证，进程重启（或 Vercel 冷启动一个新实例）就全部清空。所以面板底部的
`account.disclaimer` 仍然提醒访客**不要输入真实密码**——这句话不是因为"还没有接口"才留着，而是因为
这个接口本就不该承载真密码。

* 五个端点：`GET /api/v1/auth/csrf`、`POST /api/v1/auth/register`、`POST /api/v1/auth/login`、
  `POST /api/v1/auth/logout`、`GET /api/v1/auth/session`。邮箱统一 trim + 转小写后校验格式。
* **密码用 Node 自带 scrypt 加盐哈希**（`crypto.scrypt`，N=16384/r=8/p=1，每账号 16 字节随机盐，
  `timingSafeEqual` 比对）。选它而不是 bcrypt/argon2 是因为本项目零构建步骤、运行时依赖只有 express + ejs；
  正式上线仍应换成 argon2id 或 bcrypt，并接真库——内存哈希表不是可以长期挂着的认证存储。
  地址不存在时也会走一次同样的派生，避免用耗时区分"无此账号"与"密码错"。
* **会话**：32 字节随机 token 存服务端 Map，浏览器只拿 cookie `wsa_session`，`HttpOnly` + `SameSite=Lax` +
  `Path=/`，`Secure` 在 `x-forwarded-proto=https` 时自动加上。7 天过期。响应体永不包含 password / salt / hash。
* **CSRF**：双提交令牌。`GET /csrf` 同时下发可读 cookie `wsa_csrf` 与 JSON 里的同一个 token，写操作必须把
  token 放进 `X-CSRF-Token` 头，服务端拿它与 cookie 相等且已登记才放行。跨站表单带不了这对值。
* **限流**：按 `x-forwarded-for` 第一段（否则 socket 地址）滑窗 5 分钟，失败 8 次即 429；登录成功清零
  （与业务端点共用 `src/services/throttle.js`，两边各自一个计数器）。
  托管环境上每个函数实例各算各的，这一条挡的是随手滥用，不是定向攻击。
* **本地化**：服务端只返回错误键（`account.errors.emailTaken` / `credentials` / `rateLimited` / `csrf` /
  `server` / `email` / `password` / `match`）与出错字段名，文案全部来自 6 份字典的 `account.errors.*`，
  键树由 `npm test` 对齐。前端 `public/js/account.js` 仍先做即时校验（邮箱格式、≥8 位、两次一致），
  纯客户端就能拒掉的输入**不发请求**；服务端返回的错误按字段渲染到对应的 `role="alert"` 槽位。
* 面板支持登录 ↔ 注册互切，登录成功后切到已登录态（隐藏提交按钮、显示退出登录），`×` / `Esc` /
  点面板外关闭；**密码与确认密码在任何一次回答之后立刻清空**，关闭后焦点回到触发它的按钮。
* 无障碍：`role="dialog"` + `aria-expanded` / `aria-controls` / `aria-invalid`，错误提示 `role="alert"`，
  状态说明 `role="status"`，390px 视口下面板不溢出。`.account-panel [hidden] { display: none; }` 是必需的：
  `.btn` 自带 `display`，会盖掉浏览器对 `hidden` 属性的默认样式。
* 仍缺的东西（有意为之）：邮箱验证、找回密码、真实持久化、`Content-Security-Policy`。真要上线，
  需要带数据库 + argon2id 的账号体系替换 `src/services/accounts.js`，接口形状可以原样保留。

## 物流查询服务

* 编号格式 `WSA-YYYY-NNNN`（正则见 `GET /api/health`）。
* **5 个演示编号**覆盖不同状态：

  | 编号 | 状态 | 看点 |
  | --- | --- | --- |
  | `WSA-2026-8842` | 国际运输中 | 正常轨迹 |
  | `WSA-2026-1007` | 清关中 | 海关要求补充材质与产地说明 |
  | `WSA-2026-4200` | 异常件 | 湿度 68% 超范围 + 4.2 G 震动峰值，给出开箱验货建议 |
  | `WSA-2025-3312` | 已签收 | 完整 8 节点 |
  | `WSA-2026-0518` | 制作中 | 早期节点 |

* 未命中演示集但格式合法的编号 → 由编号哈希**确定性合成**一条轨迹（响应中 `sample: true`），
  并通过同一套报价模型估值，因此询价页与轨迹页的数值不会互相矛盾；刷新不变形。
* 时间线锚点：制作/质检/包装/报关为固定日序，干线与清关按目的国运输区间推导；
  **已完成节点永不落在未来**（超出账龄的偏移会被回压到当前时刻之前）。
* 环境阈值：温度 15–25 ℃、相对湿度 45–60%、震动告警 ≥3 G，越界即生成对应处置建议。

### 接口

```
GET  /api/health                     健康检查、支持语言、编号正则、演示编号
GET  /api/v1/track/:no?lang=en       单条轨迹
POST /api/v1/track                   批量查询 {"numbers":[...],"lang":"fr"}（≤20）
GET  /api/v1/quote?width=..&height=..&grade=AA&theme=floral&framing=wood&quantity=1&country=JP
POST /api/v1/quote                   同上，JSON 入参
POST /api/v1/orders                  创建定制订单，返回报价明细 + 新作品编号
GET  /api/v1/countries?lang=es       目的国、运输 zone、运费与税率口径
POST /api/v1/assistant/chat          AI 顾问：{"message":"画一张菊花小鸟","lang":"zh-CN"}
GET  /api/v1/assistant/chat?q=…      同上，便于 curl 试玩
GET  /api/v1/auth/csrf               取 CSRF 令牌（同时下发可读 cookie）
POST /api/v1/auth/register           {"email":"…","password":"…","confirm":"…"} → 200 + 会话 cookie
POST /api/v1/auth/login              {"email":"…","password":"…"} → 200 / 401 / 429
POST /api/v1/auth/logout             销毁会话并清 cookie
GET  /api/v1/auth/session            {"signedIn":true,"user":{"email":"…"}}
```

错误以可本地化的键返回（如 `logistics.errors.invalidFormat` → 422/400），前端与 API 共用一套文案。
兜底的错误处理器也一样只回键，并且**保留管道已经算出来的状态码**：body 超过 `express.json` 的 32kb 上限
是 `413 / common.tooLarge`，JSON 解析不了是 `400 / common.invalidRequest`，其余才是真正的 `500 /
common.serverError`。`err.message` 只写进服务端日志、不进响应体——解析错误会说出出错位置，路径和驱动名
也可能出现在里面，那些不是访客该读的东西。

**业务端点限流（`src/services/throttle.js`）**：`/api/v1/quote`、`/api/v1/orders`、`/api/v1/track`、
`/api/v1/assistant/chat` 各自一个滑窗（5 分钟 / 20 次被拒），按 `x-forwarded-for` 第一段（否则 socket
地址）分访客，**只统计被拒的请求**——任何一次成功都会把该访客在这一组的计数清零。20 这个阈值是照着实时
报价预览的行为定的：它每敲一次键盘就把没填完的尺寸发出去，小于 10 cm 即 422，所以阈值必须明显高于
「一个人填表能打出的错误次数」，否则守卫生效的第一天就锁死了自己的表单。命中阈值返回
`429 {"ok":false,"error":"common.rateLimited","retryAfterMs":…}` 并带 `Retry-After` 头；5xx 不计入访客，
那是服务端自己的错。`/api/health` 与 `/api/v1/countries` 不设限——前者是线上探针的靶子，后者是一次性读表。

`/api/v1/auth/*` 另有 CSRF 双提交令牌与 8 次/5 分钟的失败滑窗（见上一节）。**四个业务端点仍然无鉴权**：
不注册也得能询价、下单、查物流，这是这个演示站的口径，上线需补 HMAC/OAuth2、幂等键，并把合成轨迹替换为
承运商 API 与关务系统回传。还要说清一件事：这一层限流挡的是随手刷接口，不是定向攻击——Vercel 上每个函数
实例各算各的计数，而 `x-forwarded-for` 本来就能伪造。

**跨域（默认关闭）**：第三方前端在浏览器里调这套 API 得先过预检。`API_CORS_ORIGINS` 是逗号分隔的白名单
（如 `https://buyer.example`），**不设就完全不发 CORS 头**——API 保持只有同源能用，别人的网页读不走。
设了之后：`OPTIONS` 预检回 `204` 并给出 `Allow-Methods` / `Allow-Headers`（含 `X-CSRF-Token`，否则登录面板
跨域就废了）/ `Max-Age`；真实响应带 `Allow-Origin` **和 `Vary: Origin`**——Vercel 的 CDN 会缓存 `/api/**`，
少了 Vary 就会把给 A 源的答复发给 B 源；另带 `Expose-Headers: Retry-After`，不然跨域的 `fetch` 根本读不到
限流的等待时间。**任何情况下都不发 `Allow-Credentials`**：会话 cookie 是 `SameSite=Lax` 且只在同源生效，
白名单再宽也借不走访客的登录态。不在名单里的 `OPTIONS` 直接 403 回 JSON，不放它落到 404 页面——那会让
浏览器只报一句 CORS，看着像服务器坏了。参考写法见 `docs/integration/`。

## 报价模型（`src/services/pricing.js`）

```
手工费   = 画芯面积(cm²) × 分级单价(A 0.55 / AA 1.15 / AAA 2.35) × 题材系数(0.95–1.45)
货值小计 = (手工费 + 装裱) × 数量，批量折扣 2/5/10 件起 0.97 / 0.93 / 0.88
包装     = (90 + 120 × 面积m²) × 数量，加急 +18% 工时费
计费重量 = max(实际重量, 长×宽×高/6000)，运费 = 计费重量 × 目的国运价（下限 ¥180）
关税预估 = (货值 + 运费) × 目的国税率，合计 = 小计 + 折扣 + 包装 + 加急 + 运费 + 关税
工期     = 分级基准天数 × 面积^0.45 × (1 + (题材系数-1)/2) × (1 + 0.18×(数量-1)^0.6)
```

汇率为示例口径（1 USD = 7.15、1 EUR = 7.75、1 JPY = 0.048、1 KRW = 0.0053 CNY），页面与 README 均已标注。

## 多语言机制

* 字典在 `src/locales/*.json`，**文件名即语言码**；键树由测试 `locales: all dictionaries expose the same key tree` 强制对齐。
* 目前 6 种：`zh-CN` / `en` / `fr` / `es` / `ja` / `ko`。货币与日期走 `Intl`（`ja-JP`、`ko-KR` 等），
  国家名与承运服务名在 `src/data/countries.json` 里按语言存放，日文与韩文已补齐。
* 新增一种语言：以 `en.json` 的键树为模板填写目标语言（或用「英文键树 + 覆盖表」脚本生成，保证数组长度与键路径一致），
  再在 `src/i18n.js` 的 `FALLBACKS` 与 `INTL_TAG` 里登记语言码，测试会自动检查键树一致。
* 查找顺序：请求语言 → 英文 → 中文 → 原样返回键名（缺失时可见但不崩）。
* 路由为 `/:lang/...` 前缀式，中间件剥离前缀后路由表与语言无关；未识别的前缀自然落到 404。
* 语言切换链接保留当前路径与查询串（在轨迹结果页切换语言，结果仍然保持）。

## 作品实拍图与授权

`/:lang/works` 的 8 张图**都是麦秆画 / 麦草画的实拍照片**，不是插画、不是生成图、也不是欧洲
straw marquetry：来自甘肃武山、灵台，河南濮阳，山东泊里的非遗与文旅报道，以及展陈现场图集。
下载后只做等比缩放（长边 ≤1400px、JPEG q85），**没有裁切**——作品按原始画幅进入瀑布流。

| id | 作品 | 来源 | 状态 |
| --- | --- | --- | --- |
| `wushan` | 武山麦秆画 · 甘肃天水 | 天水在线《武山风物》 | 演示用图 · 版权归原作者 |
| `lingtai` | 灵台麦秆画 · 甘肃平凉 | 灵台县文旅局 | 演示用图 · 版权归原作者 |
| `peacock` | 孔雀纹麦秆画 · 河南濮阳 | 7788 收藏网 | 演示用图 · 版权归原作者 |
| `qingming` | 《清明上河图》麦秆画 · 局部 | 搜狐《麦秆贴传承人》 | 演示用图 · 版权归原作者 |
| `baili` | 泊里麦草画 · 山东青岛 | 山东省民间文艺家协会 | 演示用图 · 版权归原作者 |
| `scroll` | 麦秆画长卷 · 鉴赏图录 | 哔哩哔哩《麦秆画鉴赏》 | 演示用图 · 版权归原作者 |
| `harvest` | 麦秆为材 · 田野艺术 | 南方周末 | 演示用图 · 版权归原作者 |
| `exhibition` | 麦秆画非遗展陈 · 现场 | 解放日报 | 演示用图 · 版权归原作者 |

来源、作者与状态写在 `public/images/works/credits.json`，卡片会自动渲染成可点击的署名行。

每件作品在 `/:lang/works` 上另有**详细讲解**三段：**画面**（这张照片里到底有什么）、**工艺**（看得出
的做法：剖秆排贴 / 烫烙色阶 / 逐格剪贴 / 开脸等）、**定制参考**（照着定制时什么会动价格与工期）。
文案写在 `src/locales/*.json` 的 `works.items.<id>.detail.{subject,craft,commission}`，6 种语言逐件对齐，
由测试 `works: every case carries a three-part commentary in all six locales` 强制；讲解里出现的
系数与阈值（题材 1.45、面积^0.45、湿度 45–60%、震动 ≥3 G、5 件 0.93）都取自 `pricing.js` 与物流页
的同一套口径，不是另写的数字。首页的作品档案是四卡摘要，**不**就地展开讲解——但**照片本身就是入口**：
点它跳到作品页该件的讲解区块（`/:lang/works#<作品id>-detail`），落地后该区块以金色左边框与麦色高亮标出。

> **授权状态要说清楚**：这 8 张是媒体报道 / 文旅与收藏网站上的作品实拍，**版权归原作者与发布方**，
> 本项目仅作产品形态演示，未取得商业使用授权。正式上线前必须二选一：取得授权，或换成自有/已授权照片。
> 替换方式见下，不需要改代码。

**已经落地的暴露控制**（不需要授权决策就能做、且能自动验证的三类）：

| 控制 | 位置 | 作用范围 |
| --- | --- | --- |
| `Disallow: /images/works/` | `public/robots.txt` | **线上生效的主控**——Vercel 直接从 CDN 回 `public/**`，不进 Express |
| `X-Robots-Tag: noindex` | `server.js` 中挂在 `/images/works` 上 | 本地与自建部署（Render / Railway）；Vercel 上静态资源不经 Express，所以**不**覆盖线上 |
| `<meta name="robots" content="noimageindex">` | `views/partials/head.ejs`，全站每页 | 同一批照片也是全站轮播底图，所以每页都挡图片索引；**页面本身仍可索引**，演示仍可被搜到 |

三条都由 `npm test` 断言（照片仍对访客正常返回 200，只是不进索引），`/robots.txt` 另外写进
`test/remote-smoke.mjs`，让每 6 小时的定时冒烟去**线上**验证这条规则真的生效——本机网络打不开
`*.vercel.app`，所以这是唯一能拿到外部证据的途径。取得授权或换掉图片之后，再撤掉这三条。

> 未做的事，需要决策：`robots.txt` 与 `noindex` 只是**请求**爬虫不索引，不等于授权，也不撤回已被
> 索引的历史快照；真正消除风险只有「取得授权」或「替换图片」两条路。另外仓库至今没有 `LICENSE`
> 文件（代码本身默认「保留所有权利」），要采用哪种许可由你定。

作品卡片的图按 **真实照片优先** 解析（`src/images.js`），三种状态：

1. `public/images/works/<作品id>.jpg|png|webp|avif|gif` 存在 → 直接显示该照片（扩展名大小写不敏感）
2. `src/data/works.json` 的 `image` 写成完整 `https://…` → 外链该图
3. 两者都没有 → 显示 `src/art.js` 按题材手绘的麦秆镶嵌示意图（黑漆底 + 金秆），并标注"示意图 · 待替换实拍图"

图片目录与 `credits.json` 每次请求重新扫描，**放好文件即可生效，无需重启**。

`src/art.js` 的 9 个题材构图（`MOTIF_IDS`）同时是 AI 顾问的画笔：`chrysanthemum-bird`（菊花小鸟，AI 顾问默认题材）、
`river-bridge`（清明上河图虹桥）、`apsara`（敦煌飞天）、`opera-mask`（京剧脸谱）、`panda-bamboo`（竹林熊猫）、
`horse`（八骏）、`huangshan`（黄山云海）、`geometric`（几何拼光）、`logo`（麦穗徽标）。
作品与题材的对应关系写在 `src/data/works.json` 的 `motif` 字段，缺照片时回退的就是这套渲染。

## 页面背景：深色底 + 作品轮播

整站背景是一层**深色底 + 麦秆画实拍轮播**，内容仍然落在浅色"展签"卡片上：

| 用途 | 色值 | 说明 |
| --- | --- | --- |
| 页面底色 `--bg-deep` | `#17100a` | 深棕黑，对应麦秆画的黑漆底板；正文用 `--on-dark #f4ecdb` |
| 轮播暗幕 | `rgba(13, 8, 4, 0.72)` | 压住照片亮度，保证文字可读；移动端加深到 0.82 |
| 卡片/浮层 `--paper` | `#fffdf8` | 表单、订单、作品卡、AI 面板等交互内容仍是浅色实体 |
| 深色块 | `--deep` = `#120c07` | 物流区块、页脚、AI 客服面板标题、登录/注册面板标题、首页 AI 演示卡标题 |
| 强调色 | `--gold #c9a227` / `--brown #6b4423` | 金秆与烫烙棕 |

轮播怎么实现：

* `views/partials/head.ejs` 在 `<body>` 后输出 `.bg-carousel`，其中 6 个 `.slide` 的 `background-image`
  来自 `res.locals.backdrops`（由 `server.js` 从 `works.json` 的实拍图取前 6 张），**换图自动跟随**。
* 纯 CSS 动画：`@keyframes bg-slide` 让每张图约 8 秒淡入淡出，6 张错开 8 秒，48 秒一轮；
  底层再叠 `filter: brightness(.82)` 与 `::after` 暗幕，滚动时背景固定不动。
* 首屏没有额外接口请求，图片与作品卡复用同一批文件；`prefers-reduced-motion` 下停止动画、只留第一张。

## 目录结构

```
server.js                     路由、i18n 中间件、AI 顾问接口、端口顺延
src/i18n.js                   字典加载、语言探测、Intl 格式化
src/art.js                    麦秆镶嵌 SVG 与折线图生成器（9 个题材）
src/images.js                 作品实拍图解析（本地文件 / 外链 / SVG 回退）
src/locales/{zh-CN,en,fr,es,ja,ko}.json   含 assistant.* 文案（键树由测试对齐）
src/data/countries.json       19 个目的国：zone / 运输区间 / 运价 / 税率 / 承运商 / 里程碑
src/data/works.json           8 件麦秆画实拍
src/data/shipments.json       演示物流数据（日期按请求时刻相对推导，不会过期）
src/services/pricing.js       报价与交期模型
src/services/logistics.js     轨迹装配、合成、环境告警
src/services/orders.js        订单登记（内存，最多 200 条）
src/services/accounts.js      买家账号（内存）：scrypt 加盐哈希、会话与 CSRF 令牌、登录失败滑窗限流
src/services/throttle.js      失败滑窗限流的公共实现（只计被拒的请求，成功即清零），账号与业务端点共用
src/services/assistant.js     AI 顾问：意图/题材/尺寸/国家识别 → 实拍参考 + 报价 + 物流（chat 纯规则，advise 可选带模型参数）
src/services/advisor-llm.js   可选的大模型参数通道：OpenAI 兼容调用 + 参数白名单校验（无密钥即整段停用）
views/                        home / works / custom / track / order / notfound + partials
views/partials/assistant.ejs  顶栏 AI 客服入口 + 下拉面板（带本地化 data-* 文案）
views/partials/account.ejs    顶栏买家账号入口 + 登录/注册面板（文案同样走 data-* 本地化）
public/css/style.css          深色轮播背景 + 麦秆色系 + 顶栏对话面板样式（响应式）
public/images/works/          8 张实拍图 + credits.json（署名与许可）
public/robots.txt             把未授权的实拍图目录挡在搜索索引之外（线上主控）
public/js/app.js              渐进增强：实时报价预览、编号复制
public/js/assistant.js        AI 客服交互：发消息、实拍参考图、报价卡、快捷问法、点外关闭
public/js/account.js          买家账号面板：登录/注册/退出、即时前端校验、回显服务端本地化错误、随时清空密码
public/js/entry.js            摘要照片跳入讲解后的落点校正（懒加载会顶偏锚点位置）
test/smoke.test.mjs           node:test 领域/API 测试（44 项）
test/e2e/*.spec.mjs           Playwright 浏览器流程（18 条：语言/询价/物流/AI/画廊/照片入口/账号）
test/mcp/*.mjs                Playwright MCP 流程驱动（`npm run test:mcp`，不经 MCP 会话时的兜底）
test/remote-smoke.mjs         线上冒烟脚本（BASE_URL 可指向任意部署）
playwright.config.mjs         浏览器测试配置（自动拉起服务、失败留 trace）
docs/integration/             第三方前端（Next.js + TanStack Query）的接入参考实现与踩坑清单
lib/                          同一套客户端的另一份拷贝（api / types / track / TrackPanel，相对导入，自成一目录）
```

> `lib/` 与 `docs/integration/nextjs/` 是**同一份代码的两个拷贝**：本仓库没有 TypeScript 工具链，两者都从未
> 被编译，也不被任何运行时 import，改动其中一份不会同步另一份。真要接前端，请把其中一份整体搬进那个项目
> 并在那里跑 `tsc`，而不是让两边各自漂移。
.github/workflows/            CI（push/PR）与线上定时冒烟
```

## 自动化测试流程

三层，覆盖「逻辑 → 真浏览器 → 线上」，本地一条命令、CI 全自动：

| 层 | 工具 | 覆盖 | 命令 |
| --- | --- | --- | --- |
| 领域与 API | `node:test` | i18n 键树、报价模型、物流合成、AI 顾问、大模型参数通道、账号接口（哈希 / CSRF / 限流）、业务端点限流（429 / 成功清零 / 分组独立）、错误键（含 500 兜底）、跨域（白名单 / 预检 / Vary / 不给 credentials）、作品讲解、照片入口、索引防护、HTTP 渲染（44 项） | `npm test` |
| 浏览器流程 | Playwright | 语言切换、询价下单、物流查询、AI 对话、作品图加载与讲解可见、摘要照片点击进入讲解、买家账号面板（18 条） | `npm run test:e2e` |
| 线上冒烟 | 原生 `fetch` | 6 语言页面、静态资源、AI 接口、`/robots.txt` 索引规则是否真的在线上生效（每 6 小时 + 手动） | `BASE_URL=… npm run test:prod` |

另有 `npm run test:mcp` / `test:mcp:live`（`test/mcp/`）：用 Playwright MCP 的 `browser_*` 工具重跑语言 / 询价 / 物流 / AI / 画廊
这五条路径，属于本地排查工具，不覆盖账号面板，也不含 `npm run test:e2e` 的 trace 报告，CI 不依赖它。
`test:mcp` 需先 `npm start` 且本机装有 Chrome（`channel: 'chrome'`）；`test:mcp:live` 会临时 `npx -y @playwright/mcp@latest`，需要联网。

模拟的用户路径（每条都启动真实 Express 服务、用真实浏览器点击）：

* `/zh-CN` → 语言菜单切到 `ja`：断言 URL、`<html lang>`、日文标题与导航；
* `/zh-CN/custom` 填 60×90 并提交 → `/order/WSA-…`：断言合计、国际运费、作品编号，再点进物流页；
* `/en/track?no=WSA-2026-8842`：断言 8 个节点、HS 编码、温湿度曲线；`WSA-2026-1007` 断言清关保留；
* 顶栏 AI 客服：中文/日文提问 → 断言返回实拍图 `/images/works/*.jpg` 与报价卡，点外关闭、再打开；
* 顶栏买家账号：登录 / 注册 → 断言空提交与不匹配只在本地被拒（**不产生任何请求**）、注册成功后面板切到已登录态并显示服务端回来的 `Signed in as …`、失败时渲染服务端返回的本地化错误键、任何一次回答之后密码字段即被清空、`Esc` 与点外部关闭，并核对这一路打到的正是 `/api/v1/auth/{csrf,register,login,logout,session}`；
* `/ko/works`：滚动过整页后 8 张图全部 `naturalWidth > 0`、无占位角标（卡片带讲解后更高，靠下的图首屏仍是懒加载）；
  `/en/works` 8 张卡各显示三段讲解，首页摘要卡不就地展开；从首页点摘要照片 → 落到 `/zh-CN/works#peacock-detail`
  且讲解区块在视口内、不被顶栏遮住（`/fr` 另测一条：目标上方有懒加载图片时落点仍被校正到位）；
  390px 视口下 AI 面板不溢出。

CI（`.github/workflows/ci.yml`）：push / PR 触发两个 job——`Domain & API`（`npm ci` → `npm test`）与
`Browser flows`（`npm ci` → `npx playwright install --with-deps chromium` → `npx playwright test`），
失败时上传 `playwright-report/`、`test-results/` 与 trace，可直接用 `npx playwright show-trace` 回放。

浏览器报告会自动发布到 GitHub Pages，不需要登录也能看：

**https://taotaoyu0.github.io/wheat-straw-art-platform/**

每次 `main` 上的 CI 跑完更新；即使用例失败也会发布，点开就能看到失败截图与 trace。

线上监控（`.github/workflows/prod-smoke.yml`）：每 6 小时与手动触发，`BASE_URL` 指向 Vercel 生产域名，
页面或 AI 接口挂了就变红。

本地跑浏览器流程：

```bash
npx playwright install chromium      # 首次，约 150 MB
npm run test:e2e

# 不想下载浏览器、直接用本机 Chrome：
# macOS/Linux: PW_CHANNEL=chrome npm run test:e2e
# Windows PowerShell: $env:PW_CHANNEL='chrome'; npm run test:e2e
```

## 部署到 Vercel

Vercel 现在原生支持 Express：把整个应用打包成一个 Vercel Function，所有请求都进这个函数，由 Express 自己路由。本项目的 `server.js` 已按这个约定导出：

* `module.exports = app` —— **直接导出 Express app**（同时把 `start` / `app` / `parseQuoteInput` /
  `apiRate` / `corsAllow` 挂在函数属性上，测试与脚本仍可解构；后两个是给限流与跨域用例留的缝隙）。
* `app.listen()` 只在 `require.main === module` 时执行，被平台 import 时不会自己监听端口。
* 静态资源必须放在 `public/**`：Vercel 会走 CDN，`express.static()` 在 Vercel 上会被忽略（本地仍然有效）。

在 Vercel 控制台 Import 仓库即可，Framework Preset 会自动识别为 **Express**，不需要 Build Command / Output Directory / `vercel.json`。

Serverless 注意事项：

* 实例无状态，订单只存在内存（换实例即丢）；`public/` 在函数内只读。
* 需要长时间运行或持久化时，用 Render / Railway 这类常驻 Node 服务更合适（`npm start` 即可，无需改代码）。
* 若部署后出现 `500` 且日志提示找不到 `views/*.ejs`，说明模板没被打进函数包，可在 `vercel.json` 用 `functions.includeFiles` 显式包含 `views/**`、`src/**`。

## 演示数据声明

物流轨迹、汇率、关税与报价数值均为**示例数据**，用于说明产品形态与交互闭环；
正式运营需接入承运商 API、报关系统，并请关务与合规复核 HS 归类（此处按 4602.19 示例）、
木质包装 ISPM 15 熏蒸与进口税费口径。
