// Minimal stdio MCP client used to drive the @playwright/mcp server over the real JSON-RPC
// protocol: initialize -> tools/list -> tools/call. Each step (tool, args, result) is
// appended to a JSONL transcript so the process can be reviewed later.
import { spawn } from 'node:child_process';
import { appendFileSync, writeFileSync } from 'node:fs';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000';
const TRANSCRIPT = new URL('./mcp-transcript.jsonl', import.meta.url);
writeFileSync(TRANSCRIPT, '');

const isWin = process.platform === 'win32';
const child = spawn(isWin ? 'cmd' : 'npx', isWin ? ['/c', 'npx', '-y', '@playwright/mcp@latest'] : ['-y', '@playwright/mcp@latest'], {
  stdio: ['pipe', 'pipe', 'pipe'],
});

let buffer = '';
const pending = new Map();
let nextId = 1;

child.stderr.on('data', (d) => process.stderr.write(`[mcp stderr] ${d}`));
child.stdout.on('data', (d) => {
  buffer += d.toString();
  let idx;
  while ((idx = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (!line) continue;
    let msg;
    try { msg = JSON.parse(line); } catch { continue; }
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  }
});

function rpc(method, params) {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => reject(new Error(`MCP timeout: ${method}`)), 30000);
    pending.set(id, (msg) => { clearTimeout(timer); resolve(msg); });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
}

async function callTool(name, args = {}) {
  const t0 = Date.now();
  const res = await rpc('tools/call', { name, arguments: args });
  const ms = Date.now() - t0;
  const text = (res.result?.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
  const record = { tool: name, args, ms, text: text.slice(0, 600) };
  appendFileSync(TRANSCRIPT, JSON.stringify(record) + '\n');
  console.log(`· ${name} (${ms}ms)`);
  return record;
}

const init = await rpc('initialize', {
  protocolVersion: '2024-11-05',
  capabilities: {},
  clientInfo: { name: 'mcp-sim-runner', version: '1.0.0' },
});
await rpc('notifications/initialized', {});
const tools = (await rpc('tools/list', {})).result.tools.map((t) => t.name);
appendFileSync(TRANSCRIPT, JSON.stringify({ event: 'init', tools, baseUrl: BASE }) + '\n');
console.log(`[mcp] connected, ${tools.length} tools`);

// ---- helper to read a DOM value via browser_evaluate ----
function parseResult(text) {
  if (text == null) return null;
  const m = text.match(/### Result\s*([\s\S]*?)(?:\n### Ran Playwright code|$)/);
  let raw = (m ? m[1] : text).trim();
  // Result is JSON-encoded by the MCP server: strip surrounding quotes and decode escapes.
  if (raw.startsWith('"') && raw.endsWith('"')) {
    try { raw = JSON.parse(raw); } catch { /* keep raw */ }
  }
  return raw;
}

async function evalExpr(expression) {
  const r = await callTool('browser_evaluate', { function: expression });
  let parsed = parseResult(r.text);
  if (typeof parsed === 'string') {
    if (/^-?\d+(\.\d+)?$/.test(parsed)) parsed = Number(parsed);
    else if (parsed === 'true') parsed = true;
    else if (parsed === 'false') parsed = false;
  }
  return parsed;
}

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

// Flow 1: language switch ZH -> JA
await callTool('browser_navigate', { url: `${BASE}/zh-CN` });
let h1 = await evalExpr('() => document.querySelector("h1").textContent');
let lang = await evalExpr('() => document.documentElement.getAttribute("lang")');
check('ZH home h1 mentions 麦秆', h1.includes('麦秆'));
await callTool('browser_click', { target: '.lang-switch summary', element: '语言菜单展开按钮' });
const menuCount = await evalExpr('() => document.querySelectorAll(".lang-switch a[hreflang]").length');
check('language menu lists 6 locales', menuCount === 6);
await callTool('browser_click', { target: ".lang-switch a[hreflang='ja']", element: '日语选项' });
const urlJa = await evalExpr('() => location.href');
const langJa = await evalExpr('() => document.documentElement.getAttribute("lang")');
const h1Ja = await evalExpr('() => document.querySelector("h1").textContent');
check('switched to JA url/lang/heading', /\/ja$/.test(urlJa) && langJa === 'ja' && h1Ja.includes('麦わら'));

// Flow 2: quote -> order page
await callTool('browser_navigate', { url: `${BASE}/zh-CN/custom` });
await callTool('browser_fill_form', { fields: [
  { name: '宽度', type: 'textbox', target: '#width', value: '60' },
  { name: '高度', type: 'textbox', target: '#height', value: '90' },
]});
await callTool('browser_select_option', { target: '#theme', values: ['floral'] });
await callTool('browser_select_option', { target: '#grade', values: ['AA'] });
await callTool('browser_select_option', { target: '#framing', values: ['wood'] });
await callTool('browser_select_option', { target: '#country', values: ['DE'] });
const liveVisible = await evalExpr('() => !document.querySelector("#live-quote").hidden');
const liveText = await evalExpr('() => document.querySelector("#live-quote").textContent');
check('live quote preview visible', liveVisible && liveText.includes('合计'));
await callTool('browser_click', { target: '.quote-form button[type="submit"]', element: '提交询价' });
const orderUrl = await evalExpr('() => location.href');
check('lands on order page with WSA id', /\/zh-CN\/order\/WSA-\d{4}-\d{4}$/.test(orderUrl));
const table = await evalExpr('() => document.querySelector(".quote-table").textContent');
check('order table shows total and freight', table.includes('合计') && table.includes('国际运费'));
const orderId = (await evalExpr(`() => document.querySelector(".quote-head h2").textContent`)).trim();
await callTool('browser_click', { target: `a[href="/zh-CN/track?no=${orderId}"]`, element: '跟踪链接' });
const shipText = await evalExpr(`() => document.querySelector(".shipment").textContent`);
check('order number appears on tracking page', shipText.includes(orderId));

// Flow 3: tracking 8842
await callTool('browser_navigate', { url: `${BASE}/en/track?no=WSA-2026-8842` });
const shipment = await evalExpr(`() => document.querySelector(".shipment").textContent`);
const customs = await evalExpr(`() => [...document.querySelectorAll(".panel .kv")].map(k => k.textContent).join(" ")`);
check('shipment shows transit status and HS code', shipment.includes('In international transit') && customs.includes('4602.19'));
const timelineCount = await evalExpr('() => document.querySelectorAll(".timeline li").length');
check('timeline has 8 nodes', timelineCount === 8);
const summary = await evalExpr('() => document.querySelector(".summary-grid").textContent');
const spark = await evalExpr('() => document.querySelectorAll("svg.sparkline").length');
check('summary shows carrier and humidity sparkline', summary.includes('SF International') && spark > 0);

// Flow 4: AI advisor
await callTool('browser_navigate', { url: `${BASE}/zh-CN` });
await callTool('browser_click', { target: '#ai-launcher', element: 'AI 顾问按钮' });
const panelOpen = await evalExpr('() => !document.querySelector("#ai-panel").hidden');
check('AI panel opens', panelOpen);
await callTool('browser_fill_form', { fields: [{ name: '咨询输入', type: 'textbox', target: '#ai-input', value: '画一张 60×90 的菊花小鸟，送德国客户' }] });
await callTool('browser_click', { target: '#ai-form button[type="submit"]', element: '发送咨询' });
// Poll until the transient "正在铺麦秆…" message is replaced by the real reply.
for (let i = 0; i < 20; i += 1) {
  const settled = await evalExpr(`() => { const b=[...document.querySelectorAll('.ai-msg-bot')]; const l=b[b.length-1]; return !!l && !l.textContent.includes('正在铺麦秆'); }`);
  if (settled === true) break;
  await new Promise((r) => setTimeout(r, 300));
}
const botText = await evalExpr(`() => { const b=document.querySelectorAll('.ai-msg-bot'); return b[b.length-1].textContent; }`);
check('bot replies with size', botText.includes('60×90'));
const imgSrc = await evalExpr(`() => { const b=document.querySelectorAll('.ai-msg-bot'); const i=b[b.length-1].querySelector('.ai-art img'); return i?i.getAttribute('src'):null; }`);
check('bot returns a real archive photo', /\/images\/works\/.+\.jpg$/.test(imgSrc || ''));
const quoteText = await evalExpr(`() => { const b=document.querySelectorAll('.ai-msg-bot'); return b[b.length-1].querySelector('.ai-quote')?.textContent||''; }`);
check('bot returns a quote card', !!quoteText && quoteText.includes('参考报价'));
await callTool('browser_click', { target: 'body', element: '面板外部空白处' });
const panelHidden = await evalExpr('() => document.querySelector("#ai-panel").hidden');
check('panel closes on outside click', panelHidden === true);
await callTool('browser_click', { target: '#ai-launcher', element: '重新打开 AI 顾问' });
const reopen = await evalExpr('() => !document.querySelector("#ai-panel").hidden');
check('panel reopens', reopen);

// Flow 5: gallery
await callTool('browser_navigate', { url: `${BASE}/ko/works` });
const cardCount = await evalExpr('() => document.querySelectorAll(".work-card").length');
const imgCount = await evalExpr('() => document.querySelectorAll(".work-card img").length');
check('gallery has 8 cards and 8 images', cardCount === 8 && imgCount === 8);
const badgeCount = await evalExpr('() => document.querySelectorAll(".art-flag").length');
check('no placeholder badge', badgeCount === 0);
const decoded = await evalExpr('() => [...document.querySelectorAll(".work-card img")].every(i => i.complete && i.naturalWidth > 0)');
check('all images fully decoded', decoded === true);
const creditCount = await evalExpr('() => document.querySelectorAll(".work-credit a").length');
check('every card carries a credit link', creditCount === 8);

await callTool('browser_close');
child.kill();

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} MCP flows passed against ${BASE}`);
process.exit(failed.length ? 1 : 0);
