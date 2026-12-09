// Production smoke test — runs against the deployed URL on a schedule, so a bad deploy is noticed
// even when nobody pushes. Node 20+ (global fetch), no dependencies.
const base = (process.env.BASE_URL || 'https://wheat-straw-art-platform.vercel.app').replace(/\/$/, '');

const checks = [
  { path: '/zh-CN', expect: [200], contains: '让一束麦秆' },
  { path: '/ja', expect: [200], contains: '麦わら画' },
  { path: '/ko/works', expect: [200], contains: '밀짚화' },
  { path: '/css/style.css', expect: [200], type: 'text/css' },
  { path: '/js/assistant.js', expect: [200], type: 'javascript' },
  { path: '/images/works/peacock.jpg', expect: [200], type: 'image/jpeg' },
  // The archive photos are unlicensed demo material: they must stay served for visitors but be kept
  // out of search indexes. Vercel answers public/** from its CDN, so this is the only check that can
  // prove the robots rule is actually live on the deployment rather than just present in the tree.
  { path: '/robots.txt', expect: [200], type: 'text/plain', contains: 'Disallow: /images/works/' },
  { path: '/en/track?no=WSA-2026-8842', expect: [200], contains: 'In international transit' },
  { path: '/api/health', expect: [200], json: (body) => body.status === 'ok' && body.locales.length === 6 },
];

(async () => {
  let failures = 0;
  for (const check of checks) {
    const res = await fetch(base + check.path, { redirect: 'follow' });
    const text = await res.text();
    const problems = [];
    if (!check.expect.includes(res.status)) problems.push(`status ${res.status}`);
    if (check.contains && !text.includes(check.contains)) problems.push(`missing "${check.contains}"`);
    if (check.type && !(res.headers.get('content-type') || '').includes(check.type)) problems.push('wrong content-type');
    if (check.json && !check.json(JSON.parse(text))) problems.push('unexpected JSON');
    if (problems.length) {
      failures += 1;
      console.error(`FAIL ${check.path}: ${problems.join(', ')}`);
    } else {
      console.log(`ok   ${check.path}`);
    }
  }

  // AI advisor round-trip (POST, same contract the widget uses).
  const chat = await fetch(`${base}/api/v1/assistant/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: '画一张 60×90 的菊花小鸟', lang: 'zh-CN' }),
  });
  const body = await chat.json();
  if (chat.status === 200 && body.ok && body.artwork && body.artwork.mode === 'photo') {
    console.log('ok   POST /api/v1/assistant/chat');
  } else {
    failures += 1;
    console.error('FAIL POST /api/v1/assistant/chat', chat.status, JSON.stringify(body).slice(0, 200));
  }

  if (failures) {
    console.error(`\n${failures} check(s) failed against ${base}`);
    process.exit(1);
  }
  console.log(`\nall checks passed against ${base}`);
})();