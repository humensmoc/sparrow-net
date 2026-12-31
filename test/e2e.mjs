// 用无头 Chromium 加载插件的临时副本，接口指向本机模拟服务，不消耗 Apify 额度。
// CHROMIUM 可指定浏览器路径；正式版 Chrome 已不支持用命令行加载插件，需要 Chromium。
import http from 'node:http';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir, homedir } from 'node:os';

const root = new URL('..', import.meta.url);
const path = (p) => decodeURIComponent(new URL(p, root).pathname).replace(/^\/(\w:)/, '$1');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChromium() {
  if (process.env.CHROMIUM) return process.env.CHROMIUM;
  const base = join(homedir(), 'AppData/Local/ms-playwright');
  for (const d of existsSync(base) ? readdirSync(base).filter((x) => /^chromium-\d+$/.test(x)).reverse() : []) {
    const exe = join(base, d, 'chrome-win/chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error('没有找到 Chromium，请用 CHROMIUM 指定路径');
}

const record = {
  domain: 'spawn.co', snapshotDate: '2026-11-01T00:00:00+00:00', totalVisits: 579590, visitChangePercent: 87.85,
  monthlyVisits: [{ month: '2026-09-01', visits: 88000 }, { month: '2026-10-01', visits: 308500 }, { month: '2026-11-01', visits: 579590 }],
  globalRank: 70843, countryRank: 30596, primaryCountryCode: 'US', bounceRate: 0.3826, pagesPerVisit: 4.88, timeOnSiteSeconds: 397,
  trafficChannels: { direct: 0.4785, organicSearch: 0.2655, organicSocial: 0.1921, referrals: 0.039, mail: 0.0148 },
  topCountries: [{ countryCode: 'US', share: 0.41 }, { countryCode: 'IN', share: 0.08 }, { countryCode: 'GB', share: 0.05 }]
};
const manualRecord = {
  domain: 'manual.co', snapshotDate: '2026-11-01T00:00:00+00:00', totalVisits: 1240000, visitChangePercent: -4.2,
  monthlyVisits: [{ month: '2026-10-01', visits: 1295000 }, { month: '2026-11-01', visits: 1240000 }],
  globalRank: 18420, countryRank: 6120, primaryCountryCode: 'CN', bounceRate: 0.312, pagesPerVisit: 6.1, timeOnSiteSeconds: 482,
  trafficChannels: { organicSearch: 0.58, direct: 0.31, referrals: 0.07, generativeAi: 0.04 },
  topCountries: [{ countryCode: 'CN', share: 0.62 }, { countryCode: 'US', share: 0.18 }, { countryCode: 'JP', share: 0.06 }]
};
const topUs = [
  { list: 'top', rank: 1, domain: 'google.com', rank_change: 0, category: { name: 'Search Engines' }, bounce_rate: 0.274, pages_per_visit: 8.6, avg_visit_duration_seconds: 612, snapshot_date: '2026-11-01' },
  { list: 'top', rank: 2, domain: 'youtube.com', rank_change: 1, category: { name: 'Streaming & Online TV' }, bounce_rate: 0.213, pages_per_visit: 11.4, avg_visit_duration_seconds: 1205, snapshot_date: '2026-11-01' },
  { list: 'top', rank: 3, domain: 'spawn.co', rank_change: 4, category: { name: 'Developer Tools' }, bounce_rate: 0.383, pages_per_visit: 4.9, avg_visit_duration_seconds: 397, snapshot_date: '2026-11-01' }
];

const topCn = {
  success: true,
  result: {
    top_0: [
      { rank: 1, domain: 'baidu.com', categories: [{ name: 'Search Engines' }] },
      { rank: 2, domain: 'manual.co', categories: [{ name: 'Technology' }] }
    ]
  },
  meta: { lastUpdated: '2026-12-30T00:00:00Z' }
};

const calls = [];
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const json = (status, body) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  if (url.pathname === '/domain') {
    const domain = url.searchParams.get('domain');
    calls.push('apify:' + domain);
    if (req.headers.authorization !== 'Bearer good') return json(401, { error: { type: 'user-or-token-not-found', message: 'bad' } });
    if (domain === 'spawn.co') return setTimeout(() => json(200, { ok: true, count: 1, results: [record] }), 200);
    if (domain === 'manual.co') return setTimeout(() => json(200, { ok: true, count: 1, results: [manualRecord] }), 150);
    if (domain === 'down.co') return json(502, { ok: false, error: { code: 'UPSTREAM_ERROR', message: 'Lookup failed' } });
    return json(404, { ok: false, error: { code: 'NO_DATA', message: 'none' } });
  }
  if (url.pathname.includes('/run-sync-get-dataset-items')) {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const payload = JSON.parse(raw || '{}');
      const scope = payload.countries?.[0] ?? 'worldwide';
      calls.push('top:' + scope);
      if (req.headers.authorization !== 'Bearer good') return json(401, { error: { type: 'user-or-token-not-found', message: 'bad' } });
      return setTimeout(() => json(200, topUs), 120);
    });
    return;
  }
  if (url.pathname === '/ranking/top') {
    const loc = url.searchParams.get('location');
    calls.push('cf:' + loc);
    if (req.headers.authorization !== 'Bearer cf-good') return json(401, { success: false, errors: [{ message: 'Invalid token' }] });
    return json(200, topCn);
  }
  if (url.pathname.startsWith('/api/ranks/')) {
    const domain = url.pathname.split('/').pop();
    calls.push('tranco:' + domain);
    return json(200, { ranks: domain === 'nothing.co' ? [] : [{ date: '2026-12-29', rank: 101384 }] });
  }
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end('<title>page</title>ok');
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const work = mkdtempSync(join(tmpdir(), 'stb-'));
const ext = join(work, 'ext');
for (const p of ['manifest.json', 'src', 'icons']) cpSync(path(p), join(ext, p), { recursive: true });
const mock = `http://127.0.0.1:${port}`;
const cfg = join(ext, 'src/config.js');
writeFileSync(cfg, readFileSync(cfg, 'utf8').replace(/(APIFY_BASE|APIFY_API_BASE|CF_RADAR_BASE|TRANCO_BASE) = '[^']+'/g, `$1 = '${mock}'`));
const manifest = JSON.parse(readFileSync(join(ext, 'manifest.json'), 'utf8'));
manifest.host_permissions = ['http://127.0.0.1/*'];
writeFileSync(join(ext, 'manifest.json'), JSON.stringify(manifest));

const debugPort = 20000 + Math.floor(Math.random() * 20000);
const chrome = spawn(findChromium(), [
  '--headless=new', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${join(work, 'profile')}`, '--no-first-run',
  `--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--host-resolver-rules=MAP *.co 127.0.0.1',
  '--force-device-scale-factor=2', 'about:blank'
], { stdio: 'ignore' });

const problems = [];
const debug = `http://127.0.0.1:${debugPort}/json`;
async function until(fn, what, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await Promise.resolve().then(fn).catch(() => null);
    if (v) return v;
    if (Date.now() > end) throw new Error('等待超时：' + what);
    await sleep(100);
  }
}
async function attach(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const waiting = new Map();
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description);
    waiting.get(m.id)?.(m);
  };
  const send = (method, params = {}) => new Promise((r, j) => {
    waiting.set(++id, (m) => (m.error ? j(new Error(m.error.message)) : r(m.result)));
    ws.send(JSON.stringify({ id, method, params }));
  });
  await send('Runtime.enable');
  const run = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description);
    return r.result.value;
  };
  return { send, run };
}
const open = async (url) => attach(await (await fetch(`${debug}/new?${url}`, { method: 'PUT' })).json());

try {
  const target = await until(async () => (await (await fetch(debug)).json()).find((t) => t.type === 'service_worker'), '后台脚本');
  const sw = await attach(target);
  const id = new URL(target.url).host;
  const badge = (d) => sw.run(`(async()=>{const t=(await chrome.tabs.query({})).find(t=>t.url.includes('//${d}'));return t&&chrome.action.getBadgeText({tabId:t.id})})()`);
  const site = (d) => open(`http://${d}:${port}/`);
  const popup = async (d, name, scheme = 'light') => {
    const p = await open('about:blank');
    await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
    await p.send('Emulation.setDeviceMetricsOverride', { width: 300, height: 600, deviceScaleFactor: 2, mobile: false });
    await p.send('Page.navigate', { url: `chrome-extension://${id}/src/popup.html?url=http://${d}/` });
    await until(() => p.run(`document.getElementById('usage')?.textContent`), '弹窗');
    p.shot = async (n) => {
      await sleep(150);
      const height = await p.run('document.body.offsetHeight');
      const { data } = await p.send('Page.captureScreenshot', { clip: { x: 0, y: 0, width: 300, height, scale: 1 }, captureBeyondViewport: true });
      mkdirSync(path('test/shots'), { recursive: true });
      writeFileSync(path(`test/shots/${n}.png`), Buffer.from(data, 'base64'));
    };
    if (name) await p.shot(name);
    return p;
  };
  const dashboard = async (hash, scheme = 'light') => {
    const p = await open('about:blank');
    await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
    await p.send('Emulation.setDeviceMetricsOverride', { width: 1080, height: 680, deviceScaleFactor: 2, mobile: false });
    await p.send('Page.navigate', { url: `chrome-extension://${id}/src/dashboard.html${hash ? '#' + hash : ''}` });
    await until(() => p.run(`document.getElementById('view-title')?.textContent`), '仪表盘');
    p.shot = async (n) => {
      await sleep(150);
      const { data } = await p.send('Page.captureScreenshot', { clip: { x: 0, y: 0, width: 1080, height: 680, scale: 1 } });
      mkdirSync(path('test/shots'), { recursive: true });
      writeFileSync(path(`test/shots/${n}.png`), Buffer.from(data, 'base64'));
    };
    return p;
  };
  const check = (label) => console.log('ok', label);

  await site('spawn.co');
  await until(async () => (await badge('spawn.co')) === '>99K', '没有密钥时显示排名');
  assert.deepEqual(calls, ['tranco:spawn.co']);
  check('没有密钥：只查 Tranco');

  const first = await popup('spawn.co', '1-no-token');
  assert.equal(await first.run(`document.getElementById('settings').hidden`), false);
  const save = (p, token) => p.run(`document.getElementById('token').value='${token}';document.getElementById('settings').requestSubmit()`);
  await save(first, 'wrong');
  await until(() => first.run(`document.getElementById('main').textContent.includes('密钥无效')`), '密钥错误提示');
  check('密钥填错：立即提示');
  await first.run(`document.getElementById('gear').click()`);
  await save(first, 'good');
  await until(() => first.run(`document.getElementById('main').textContent.includes('580K')`), '弹窗显示访问量');
  assert.equal(await badge('spawn.co'), '580K');
  await first.shot('2-traffic');
  check('密钥正确：图标和弹窗显示 580K');
  assert.equal(await first.run(`(async()=>JSON.stringify(await chrome.runtime.sendMessage({type:'state',domain:'spawn.co'})).includes('good'))()`), false);
  await popup('spawn.co', '3-traffic-dark', 'dark');

  let before = calls.length;
  await site('www.spawn.co');
  await sleep(2200);
  assert.equal(await badge('www.spawn.co'), '580K');
  assert.equal(calls.length, before);
  check('再次打开：用缓存，不重复请求');

  await site('nothing.co');
  await until(async () => (await badge('nothing.co')) === '–', '无数据');
  await site('down.co');
  await until(async () => (await badge('down.co')) === '>99K', '接口故障退回排名');
  await popup('down.co', '4-error');
  check('无数据与接口故障');

  before = calls.length;
  const quick = await site('quick.co');
  await sleep(300);
  await quick.send('Page.navigate', { url: 'about:blank' });
  await sleep(2000);
  assert.equal(calls.length, before);
  check('一闪而过的页面不查询');

  // 通过弹窗底栏外置开关关闭自动查询
  await first.run(`document.getElementById('auto').click()`);
  await until(async () => (await sw.run(`chrome.storage.local.get('settings').then(r=>r.settings.auto)`)) === false, '外置开关关闭自动查询');
  before = calls.length;
  await site('manual.co');
  await sleep(2200);
  assert.equal(calls.length, before);
  check('外置开关关闭自动查询后，进网页不自动请求');

  // 关闭自动查询时，直接点开弹窗即自动触发查询（无“查询”按钮）
  const manualPop = await popup('manual.co');
  await until(() => manualPop.run(`document.getElementById('main').textContent.includes('1.2M')`), '点开弹窗即自动查询');
  assert.equal(await badge('manual.co'), '1.2M');
  check('关闭自动查询时，打开弹窗直接触发查询并更新图标');

  // 测试月上限拦截
  await sw.run(`chrome.storage.local.get('settings').then(({settings})=>chrome.storage.local.set({settings:{...settings,auto:true,monthlyCap:2}}))`);
  before = calls.filter((c) => c.startsWith('apify')).length;
  await site('capped.co');
  await until(async () => (await badge('capped.co')) === '>99K', '到上限退回排名');
  assert.equal(calls.filter((c) => c.startsWith('apify')).length, before);
  check('到上限后不再请求 Apify');

  // 仪表盘：本地多维榜（概览、访问方式、国家占比）
  const dashLocal = await dashboard('view=local', 'dark');
  await until(() => dashLocal.run(`document.body.textContent.includes('manual.co') && document.body.textContent.includes('spawn.co')`), '本地仪表盘加载');
  await dashLocal.shot('5-dashboard-local');
  await dashLocal.run(`document.querySelectorAll('.nav-item').forEach(b=>{if(b.textContent.includes('访问方式'))b.click()})`);
  await until(() => dashLocal.run(`document.getElementById('view-title').textContent === '访问方式排行'`), '切换访问方式');
  check('仪表盘本地多维榜与维度切换');

  // 仪表盘：全网美国 Top 榜拉取 + 缓存复用 + 联动本地月访
  const dashTop = await dashboard('view=top&scope=united-states', 'dark');
  await until(() => dashTop.run(`document.getElementById('content').textContent.includes('拉取美国 Top 50')`), '全网榜初始态');
  await dashTop.run(`document.querySelector('#content .btn.primary').click()`);
  await until(() => dashTop.run(`document.getElementById('content').textContent.includes('google.com') && document.getElementById('content').textContent.includes('580K')`), '全网榜拉取并关联本地月访');
  await dashTop.shot('6-dashboard-top');
  assert.equal(calls.filter((c) => c === 'top:US').length, 1);
  check('全网美国 Top 榜按需拉取、缓存与本地数据联动');

  // 仪表盘：中国 Top 50 走 Cloudflare Radar（先未配密钥提示，配密钥后拉通并关联本地月访）
  const dashCn = await dashboard('view=top&scope=china', 'dark');
  await until(() => dashCn.run(`document.getElementById('content').textContent.includes('Cloudflare 密钥')`), '中国榜未填密钥提示');
  await sw.run(`chrome.storage.local.get('settings').then(({settings})=>chrome.storage.local.set({settings:{...settings,cfToken:'cf-good'}}))`);
  await until(() => dashCn.run(`document.getElementById('content').textContent.includes('拉取中国 Top 50')`), '中国榜可拉取');
  await dashCn.run(`document.querySelector('#content .btn.primary').click()`);
  await until(() => dashCn.run(`document.getElementById('content').textContent.includes('baidu.com') && document.getElementById('content').textContent.includes('1.2M')`), '中国榜拉取并关联本地月访');
  assert.equal(calls.filter((c) => c === 'cf:CN').length, 1);
  check('中国 Top 50 走 Cloudflare Radar 拉取并与本地月访联动');

  assert.deepEqual(problems, []);
  console.log('全部通过');
} catch (e) {
  console.error(e, calls, problems);
  process.exitCode = 1;
} finally {
  chrome.kill();
  server.close();
  server.closeAllConnections();
  await sleep(500);
  try { rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  process.exit();
}
