import {
  APIFY_BASE,
  APIFY_API_BASE,
  TOP_ACTOR_ID,
  CF_RADAR_BASE,
  TRANCO_BASE,
  DEFAULT_SETTINGS,
  TTL,
  DWELL_MS,
  REQUEST_TIMEOUT_MS,
  TOP_TIMEOUT_MS
} from './config.js';
import {
  TOP_SCOPES,
  domainFromUrl,
  trimRecord,
  normalizeTopList,
  normalizeCloudflareTopList,
  classifyFailure,
  monthKey,
  badgeFor
} from './core.js';

const COLORS = { visits: '#1f7a4d', rank: '#6b7280', none: '#6b7280' };
const inflight = new Map();
const inflightTop = new Map();
const timers = new Map();

const cacheKey = (domain) => 'site:' + domain;
const topKey = (scope) => 'top:' + scope;
const local = chrome.storage.local;

async function getSettings() {
  return { ...DEFAULT_SETTINGS, ...(await local.get('settings')).settings };
}

async function getUsage() {
  const { usage } = await local.get('usage');
  return usage?.month === monthKey() ? usage : { month: monthKey(), count: 0 };
}

// 多个标签页可能同时返回结果，排队写入，避免少计。
let usageQueue = Promise.resolve();
function countLookup() {
  usageQueue = usageQueue
    .then(async () => {
      const usage = await getUsage();
      await local.set({ usage: { ...usage, count: usage.count + 1 } });
    })
    .catch(() => {});
  return usageQueue;
}

async function readCache(domain) {
  const key = cacheKey(domain);
  return (await local.get(key))[key] ?? null;
}

async function readTopCache(scope) {
  const key = topKey(scope);
  return (await local.get(key))[key] ?? null;
}

const isFresh = (entry) => Boolean(entry) && entry.expiresAt > Date.now();

async function fetchJson(url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  const res = await fetch(url, { ...options, credentials: 'omit', signal: AbortSignal.timeout(timeoutMs) });
  return { status: res.status, ok: res.ok, body: await res.json().catch(() => null) };
}

async function fetchTraffic(domain, settings) {
  if (!settings.token) return { reason: 'no_token' };
  if ((await getUsage()).count >= settings.monthlyCap) return { reason: 'cap' };
  try {
    const res = await fetchJson(`${APIFY_BASE}/domain?domain=${encodeURIComponent(domain)}`, {
      headers: { Authorization: `Bearer ${settings.token}` }
    });
    if (!res.ok) return classifyFailure(res.status, res.body);
    const record = res.body?.results?.[0];
    if (record) await countLookup();
    const traffic = trimRecord(record);
    return traffic ? { traffic } : { reason: 'no_data' };
  } catch (e) {
    return { reason: 'error', message: e.name === 'TimeoutError' ? '请求超时' : '网络请求失败' };
  }
}

async function fetchRank(domain) {
  try {
    const res = await fetchJson(`${TRANCO_BASE}/api/ranks/domain/${encodeURIComponent(domain)}`);
    const rank = res.body?.ranks?.[0]?.rank;
    return Number.isInteger(rank) && rank > 0 ? rank : null;
  } catch {
    return null;
  }
}

async function runLookup(domain) {
  const previous = await readCache(domain);
  const { traffic, reason, message } = await fetchTraffic(domain, await getSettings());
  const now = Date.now();
  const entry = { domain, fetchedAt: now, traffic: null, rank: null, reason: reason ?? null, message: message ?? null };
  if (traffic) {
    entry.traffic = traffic;
    entry.expiresAt = now + TTL.traffic;
  } else {
    // 查询失败但以前查到过，就继续显示旧数据。
    if (reason !== 'no_data' && previous?.traffic) {
      entry.traffic = previous.traffic;
      entry.fetchedAt = previous.fetchedAt;
    } else {
      entry.rank = await fetchRank(domain);
    }
    entry.expiresAt = now + (reason === 'no_data' ? TTL.noData : reason === 'error' ? TTL.error : TTL.blocked);
  }
  await local.set({ [cacheKey(domain)]: entry });
  return entry;
}

function lookup(domain) {
  if (!inflight.has(domain)) {
    const job = runLookup(domain).finally(() => inflight.delete(domain));
    inflight.set(domain, job);
  }
  return inflight.get(domain);
}

async function fetchRunLogTail(runId, token) {
  try {
    const res = await fetch(`${APIFY_API_BASE}/logs/${encodeURIComponent(runId)}`, {
      headers: { Authorization: `Bearer ${token}` },
      credentials: 'omit',
      signal: AbortSignal.timeout(8_000)
    });
    if (!res.ok) return null;
    const text = await res.text();
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => /error|fail|unsupported|not found|invalid|exception/i.test(l));
    return lines.at(-1)?.slice(0, 200) ?? null;
  } catch {
    return null;
  }
}

async function runCloudflareTopLookup(scopeInfo, settings) {
  if (!settings.cfToken) return { error: { reason: 'no_cf_token', message: '请先在插件设置中填写 Cloudflare 密钥' } };
  try {
    const url = `${CF_RADAR_BASE}/ranking/top?location=${encodeURIComponent(scopeInfo.code)}&limit=50`;
    const res = await fetchJson(url, { headers: { Authorization: `Bearer ${settings.cfToken}` } });
    if (!res.ok || res.body?.success === false) {
      if (res.status === 401 || res.status === 403) {
        return { error: { reason: 'bad_cf_token', message: 'Cloudflare 密钥无效或缺少 Radar:Read 权限' } };
      }
      const msg = res.body?.errors?.[0]?.message ?? `HTTP ${res.status}`;
      return { error: { reason: 'error', message: String(msg).slice(0, 200) } };
    }
    const items = normalizeCloudflareTopList(res.body);
    if (!items.length) return { error: { reason: 'no_data', message: 'Cloudflare Radar 未返回该地区榜单' } };
    const now = Date.now();
    const record = {
      scope: scopeInfo.id,
      source: 'cloudflare',
      fetchedAt: now,
      expiresAt: now + TTL.topList,
      snapshotMonth: items[0]?.snapshotMonth ?? null,
      items
    };
    await local.set({ [topKey(scopeInfo.id)]: record });
    return { record };
  } catch (e) {
    return { error: { reason: 'error', message: e.name === 'TimeoutError' ? '榜单拉取超时' : '网络请求失败' } };
  }
}

async function runTopLookup(scope) {
  const settings = await getSettings();
  const scopeInfo = TOP_SCOPES.find((s) => s.id === scope);
  if (scopeInfo?.source === 'cloudflare') return runCloudflareTopLookup(scopeInfo, settings);
  if (!settings.token) return { error: { reason: 'no_token', message: '还没有填 Apify 密钥' } };
  const payload = { lists: ['top'], maxResults: 50 };
  if (scopeInfo && scopeInfo.code !== 'WORLD') payload.countries = [scopeInfo.code];
  try {
    const url = `${APIFY_API_BASE}/acts/${TOP_ACTOR_ID}/run-sync-get-dataset-items?timeout=60`;
    const res = await fetchJson(
      url,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${settings.token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      },
      TOP_TIMEOUT_MS
    );
    if (!res.ok) {
      const fail = classifyFailure(res.status, res.body);
      const runId = fail.message?.match(/run ID:\s*([A-Za-z0-9]+)/)?.[1];
      if (runId) {
        const detail = await fetchRunLogTail(runId, settings.token);
        if (detail) fail.message = detail;
      }
      return { error: fail };
    }
    const items = normalizeTopList(res.body);
    if (!items.length) return { error: { reason: 'no_data', message: '该地区暂无公开榜单数据' } };
    const now = Date.now();
    const record = {
      scope,
      source: 'apify',
      fetchedAt: now,
      expiresAt: now + TTL.topList,
      snapshotMonth: items[0]?.snapshotMonth ?? null,
      items
    };
    await local.set({ [topKey(scope)]: record });
    return { record };
  } catch (e) {
    return { error: { reason: 'error', message: e.name === 'TimeoutError' ? '榜单拉取超时' : '网络请求失败' } };
  }
}

function fetchTop(scope) {
  if (!inflightTop.has(scope)) {
    const job = runTopLookup(scope).finally(() => inflightTop.delete(scope));
    inflightTop.set(scope, job);
  }
  return inflightTop.get(scope);
}

async function paint(tabId, badge) {
  try {
    await chrome.action.setBadgeBackgroundColor({ tabId, color: COLORS[badge.kind] });
    await chrome.action.setBadgeTextColor({ tabId, color: '#ffffff' });
    await chrome.action.setBadgeText({ tabId, text: badge.text });
    await chrome.action.setTitle({ tabId, title: badge.title });
  } catch {
    // 标签页已经关闭
  }
}

async function paintDomain(domain, entry) {
  for (const tab of await chrome.tabs.query({})) {
    if (domainFromUrl(tab.url) === domain) await paint(tab.id, badgeFor(entry));
  }
}

async function lookupAndPaint(domain) {
  await paintDomain(domain, null);
  for (const tab of await chrome.tabs.query({ active: true })) {
    if (domainFromUrl(tab.url) === domain) await paint(tab.id, { text: '…', kind: 'none', title: domain });
  }
  const entry = await lookup(domain);
  await paintDomain(domain, entry);
  return entry;
}

async function refreshTab(tabId) {
  clearTimeout(timers.get(tabId));
  timers.delete(tabId);
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab) return;
  const domain = domainFromUrl(tab.url);
  if (!domain) return paint(tabId, badgeFor(null));

  const cached = await readCache(domain);
  if (cached) await paint(tabId, badgeFor(cached));
  if (isFresh(cached) || !tab.active || tab.incognito || !(await getSettings()).auto) return;

  clearTimeout(timers.get(tabId));
  timers.set(
    tabId,
    setTimeout(async () => {
      timers.delete(tabId);
      const now = await chrome.tabs.get(tabId).catch(() => null);
      if (now?.active && domainFromUrl(now.url) === domain) await lookupAndPaint(domain);
    }, DWELL_MS)
  );
}

chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.url || change.status) refreshTab(tabId);
});
chrome.tabs.onActivated.addListener(({ tabId }) => refreshTab(tabId));
chrome.tabs.onRemoved.addListener((tabId) => {
  clearTimeout(timers.get(tabId));
  timers.delete(tabId);
});

async function refreshActiveTabs() {
  for (const tab of await chrome.tabs.query({ active: true })) refreshTab(tab.id);
}

async function removeEntries(shouldRemove) {
  const all = await local.get(null);
  const keys = Object.keys(all).filter((k) => k.startsWith('site:') && shouldRemove(all[k]));
  if (keys.length) await local.remove(keys);
}

async function start() {
  // 清理过期 30 天以上且没有有效流量数据的旧记录；查到过流量的站点长期保留供仪表盘查看。
  await removeEntries((e) => !e.traffic && e.expiresAt < Date.now() - TTL.traffic);
  await refreshActiveTabs();
}
chrome.runtime.onInstalled.addListener(start);
chrome.runtime.onStartup.addListener(start);

async function saveSettings(patch) {
  const settings = await getSettings();
  if (typeof patch.token === 'string' && patch.token.trim()) settings.token = patch.token.trim();
  if (typeof patch.cfToken === 'string' && patch.cfToken.trim()) settings.cfToken = patch.cfToken.trim();
  if (typeof patch.auto === 'boolean') settings.auto = patch.auto;
  if (Number.isInteger(patch.monthlyCap) && patch.monthlyCap >= 0) settings.monthlyCap = patch.monthlyCap;
  await local.set({ settings });
  // 因为密钥、额度或网络问题没查到的网站，改设置后允许重新查。
  await removeEntries((e) => !e.traffic && e.reason !== 'no_data');
  await refreshActiveTabs();
}

async function readDashboardState() {
  const all = await local.get(null);
  const sites = [];
  const topLists = {};
  for (const [k, v] of Object.entries(all)) {
    if (k.startsWith('site:') && v?.traffic) sites.push(v);
    else if (k.startsWith('top:') && v?.scope) topLists[v.scope] = v;
  }
  sites.sort((a, b) => (b.traffic?.visits ?? 0) - (a.traffic?.visits ?? 0));
  const { token, cfToken, auto, monthlyCap } = await getSettings();
  return {
    sites,
    topLists,
    loadingTopScopes: [...inflightTop.keys()],
    usage: await getUsage(),
    settings: { hasToken: Boolean(token), hasCfToken: Boolean(cfToken), auto, monthlyCap }
  };
}

const handlers = {
  async state({ domain }) {
    const { token, cfToken, auto, monthlyCap } = await getSettings();
    return {
      entry: domain ? await readCache(domain) : null,
      loading: inflight.has(domain),
      usage: await getUsage(),
      settings: { hasToken: Boolean(token), hasCfToken: Boolean(cfToken), auto, monthlyCap }
    };
  },
  async lookup({ domain }) {
    await lookupAndPaint(domain);
    return handlers.state({ domain });
  },
  async save({ patch, domain }) {
    await saveSettings(patch);
    return handlers.state({ domain });
  },
  async dashboard() {
    return readDashboardState();
  },
  async fetchTopList({ scope, force = false }) {
    if (!TOP_SCOPES.some((s) => s.id === scope)) return { failed: '不支持的榜单范围' };
    const cached = await readTopCache(scope);
    if (!force && isFresh(cached)) return { ...(await readDashboardState()), error: null };
    const { error } = await fetchTop(scope);
    return { ...(await readDashboardState()), error: error ?? null };
  }
};

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !Object.hasOwn(handlers, msg?.type)) return;
  handlers[msg.type](msg).then(reply, (e) => reply({ failed: String(e?.message ?? e) }));
  return true;
});
