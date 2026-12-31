import {
  CHANNELS,
  TOP_SCOPES,
  compact,
  signed,
  formatDuration,
  queryLocalSites
} from './core.js';

const $ = (id) => document.getElementById(id);
const regions = new Intl.DisplayNames(['zh-CN'], { type: 'region' });
const PREFERRED_COUNTRIES = ['US', 'CN', 'JP', 'GB', 'DE', 'IN'];
const LOCAL_SORTS = [
  { id: 'visits', label: '月访问量' },
  { id: 'globalRank', label: '全球排名' },
  { id: 'changePercent', label: '环比变化' },
  { id: 'seconds', label: '停留时长' },
  { id: 'bounceRate', label: '跳出率（低到高）' }
];
const REASONS = {
  no_token: '请先在插件弹窗设置中填写 Apify 密钥',
  no_cf_token: '请先在插件弹窗设置中填写 Cloudflare 密钥（需 Radar:Read 权限）',
  bad_token: 'Apify 密钥无效',
  bad_cf_token: 'Cloudflare 密钥无效或缺少 Radar:Read 权限',
  no_credit: 'Apify 额度已用完',
  no_data: '榜单暂时没有返回数据',
  error: '榜单拉取失败'
};

let state = { sites: [], topLists: {}, loadingTopScopes: [], usage: { count: 0 }, settings: { hasToken: false, monthlyCap: 2500 } };
let route = { view: 'local', scope: 'worldwide', sort: 'visits', channel: 'direct', country: 'US' };
let searchQuery = '';
let lastTopError = null;

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function regionName(code) {
  try {
    return regions.of(code);
  } catch {
    return code;
  }
}

const percent = (v) => (typeof v === 'number' ? (v * 100).toFixed(1) + '%' : '–');
const whole = (n) => (typeof n === 'number' ? n.toLocaleString('en-US') : '–');

function formatDate(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function parseHash() {
  const params = new URLSearchParams(location.hash.replace(/^#/, ''));
  const view = params.get('view');
  const scope = params.get('scope');
  const sort = params.get('sort');
  const channel = params.get('channel');
  const country = params.get('country');
  route = {
    view: ['top', 'local', 'channels', 'countries'].includes(view) ? view : 'local',
    scope: TOP_SCOPES.some((s) => s.id === scope) ? scope : 'worldwide',
    sort: LOCAL_SORTS.some((s) => s.id === sort) ? sort : 'visits',
    channel: channel || 'direct',
    country: (country || 'US').toUpperCase()
  };
}

function setRoute(patch) {
  route = { ...route, ...patch };
  lastTopError = null;
  const params = new URLSearchParams({ view: route.view });
  if (route.view === 'top') params.set('scope', route.scope);
  if (route.view === 'local') params.set('sort', route.sort);
  if (route.view === 'channels') params.set('channel', route.channel);
  if (route.view === 'countries') params.set('country', route.country);
  history.replaceState(null, '', '#' + params.toString());
  render();
}

function availableChannels() {
  const counts = new Map();
  for (const s of state.sites) {
    for (const [k, v] of s.traffic.channels) {
      if (v > 0) counts.set(k, (counts.get(k) ?? 0) + 1);
    }
  }
  const ordered = Object.keys(CHANNELS).filter((k) => counts.has(k));
  for (const k of counts.keys()) {
    if (!ordered.includes(k)) ordered.push(k);
  }
  return ordered.length ? ordered : ['direct', 'organicSearch', 'organicSocial', 'referrals', 'paidSearch'];
}

function availableCountries() {
  const counts = new Map();
  for (const s of state.sites) {
    if (s.traffic.country) counts.set(s.traffic.country, (counts.get(s.traffic.country) ?? 0) + 1);
    for (const [k, v] of s.traffic.countries) {
      if (v > 0) counts.set(k, (counts.get(k) ?? 0) + 1);
    }
  }
  const rest = [...counts.keys()]
    .filter((c) => !PREFERRED_COUNTRIES.includes(c))
    .sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0));
  const preferredPresent = PREFERRED_COUNTRIES.filter((c) => counts.has(c) || c === route.country);
  const out = [...new Set([...preferredPresent, ...rest])];
  return out.length ? out : ['US', 'CN', 'JP', 'GB', 'DE'];
}

function renderNav() {
  const nav = $('nav');
  const nodes = [el('div', { className: 'nav-group', textContent: '全网排行榜' })];
  for (const s of TOP_SCOPES) {
    const cached = state.topLists[s.id];
    const active = route.view === 'top' && route.scope === s.id;
    const badge = cached ? String(cached.items.length) : '';
    nodes.push(
      el(
        'button',
        { className: 'nav-item' + (active ? ' active' : ''), onclick: () => setRoute({ view: 'top', scope: s.id }) },
        el('span', { textContent: s.label }),
        badge ? el('span', { className: 'badge', textContent: badge }) : ''
      )
    );
  }

  nodes.push(el('div', { className: 'nav-group', textContent: '本地已查' }));
  const localItems = [
    { view: 'local', label: '全部网站', badge: String(state.sites.length) },
    { view: 'channels', label: '访问方式', badge: '' },
    { view: 'countries', label: '国家占比', badge: '' }
  ];
  for (const item of localItems) {
    const active = route.view === item.view;
    nodes.push(
      el(
        'button',
        { className: 'nav-item' + (active ? ' active' : ''), onclick: () => setRoute({ view: item.view }) },
        el('span', { textContent: item.label }),
        item.badge ? el('span', { className: 'badge', textContent: item.badge }) : ''
      )
    );
  }
  nav.replaceChildren(...nodes);
}

function domainLink(domain) {
  return el('a', { className: 'domain', href: 'https://' + domain, target: '_blank', rel: 'noreferrer', textContent: domain });
}

function changeCell(v) {
  if (typeof v !== 'number') return el('td', { className: 'num dim', textContent: '–' });
  const cls = v > 0 ? 'up' : v < 0 ? 'down' : 'dim';
  return el('td', { className: 'num ' + cls, textContent: signed(v) });
}

function rankChangeCell(v) {
  if (typeof v !== 'number') return el('td', { className: 'num dim', textContent: '–' });
  if (v === 0) return el('td', { className: 'num dim', textContent: '0' });
  const cls = v > 0 ? 'up' : 'down';
  return el('td', { className: 'num ' + cls, textContent: (v > 0 ? '+' : '') + v });
}

function barCell(share, max) {
  const fill = el('div', { className: 'bar-fill' });
  fill.style.width = Math.max(2, (share / Math.max(max, 0.01)) * 100) + '%';
  return el(
    'td',
    {},
    el('div', { className: 'bar-cell' }, el('div', { className: 'bar-track' }, fill), el('span', { className: 'bar-val', textContent: percent(share) }))
  );
}

async function fetchTop(scope, force = false) {
  lastTopError = null;
  if (!state.loadingTopScopes.includes(scope)) state.loadingTopScopes = [...state.loadingTopScopes, scope];
  render();
  const res = await chrome.runtime.sendMessage({ type: 'fetchTopList', scope, force });
  if (res?.failed) {
    lastTopError = res.failed;
  } else {
    state = res;
    if (res.error) {
      const base = REASONS[res.error.reason] ?? res.error.reason;
      lastTopError = res.error.message && res.error.reason === 'error' ? `${base}：${res.error.message}` : base;
    }
  }
  state.loadingTopScopes = state.loadingTopScopes.filter((s) => s !== scope);
  render();
}

function renderTopView() {
  const scopeInfo = TOP_SCOPES.find((s) => s.id === route.scope) ?? TOP_SCOPES[0];
  const isCf = scopeInfo.source === 'cloudflare';
  const hasKey = isCf ? state.settings.hasCfToken : state.settings.hasToken;
  const cached = state.topLists[scopeInfo.id];
  const loading = state.loadingTopScopes.includes(scopeInfo.id);
  const localMap = new Map(state.sites.map((s) => [s.domain, s]));

  $('view-title').textContent = scopeInfo.label;
  $('pills').hidden = true;
  const refreshBtn = $('refresh-top');
  refreshBtn.hidden = false;
  refreshBtn.disabled = loading || !hasKey;
  refreshBtn.textContent = loading ? '拉取中…' : cached ? '更新榜单' : '拉取榜单';
  refreshBtn.className = cached ? 'btn' : 'btn primary';
  refreshBtn.onclick = () => fetchTop(scopeInfo.id, Boolean(cached));

  const sourceLabel = isCf ? 'Cloudflare Radar' : 'Similarweb';
  $('meta').textContent = cached
    ? `${sourceLabel} · ${cached.snapshotMonth ? cached.snapshotMonth + ' · ' : ''}更新于 ${formatDate(cached.fetchedAt)}`
    : sourceLabel;

  if (!cached) {
    const box = el('div', { className: 'empty' });
    if (loading) {
      box.append(el('span', { textContent: isCf ? '正在拉取 Cloudflare Radar 榜单…' : '正在拉取全网榜单，通常需要 15–40 秒…' }));
    } else {
      box.append(
        el('span', {
          textContent: hasKey
            ? '尚未拉取该地区全网榜单，拉取后本地缓存 30 天。'
            : isCf
              ? REASONS.no_cf_token
              : REASONS.no_token
        })
      );
      if (lastTopError) box.append(el('span', { className: 'err', textContent: lastTopError }));
      if (hasKey) {
        box.append(el('button', { className: 'btn primary', textContent: `拉取${scopeInfo.label}`, onclick: () => fetchTop(scopeInfo.id, false) }));
      }
    }
    $('content').replaceChildren(box);
    return;
  }

  const q = searchQuery.trim().toLowerCase();
  const rows = cached.items.filter((r) => !q || r.domain.includes(q));
  const out = [];
  if (lastTopError) out.push(el('p', { className: 'err', textContent: lastTopError }));

  const table = isCf
    ? el(
        'table',
        {},
        el(
          'thead',
          {},
          el(
            'tr',
            {},
            el('th', { className: 'rank', textContent: '排名' }),
            el('th', { textContent: '域名' }),
            el('th', { textContent: '分类' }),
            el('th', { className: 'num', textContent: '本地月访' })
          )
        ),
        el(
          'tbody',
          {},
          ...rows.map((r) => {
            const local = localMap.get(r.domain);
            return el(
              'tr',
              {},
              el('td', { className: 'rank', textContent: '#' + r.rank }),
              el('td', {}, domainLink(r.domain)),
              el('td', { className: 'dim', textContent: r.category ?? '–' }),
              el('td', { className: 'num', textContent: local ? compact(local.traffic.visits) : '–' })
            );
          })
        )
      )
    : el(
        'table',
        {},
        el(
          'thead',
          {},
          el(
            'tr',
            {},
            el('th', { className: 'rank', textContent: '排名' }),
            el('th', { className: 'num', textContent: '变化' }),
            el('th', { textContent: '域名' }),
            el('th', { textContent: '分类' }),
            el('th', { className: 'num', textContent: '停留' }),
            el('th', { className: 'num', textContent: '每次页数' }),
            el('th', { className: 'num', textContent: '跳出率' }),
            el('th', { className: 'num', textContent: '本地月访' })
          )
        ),
        el(
          'tbody',
          {},
          ...rows.map((r) => {
            const local = localMap.get(r.domain);
            return el(
              'tr',
              {},
              el('td', { className: 'rank', textContent: '#' + r.rank }),
              rankChangeCell(r.rankChange),
              el('td', {}, domainLink(r.domain)),
              el('td', { className: 'dim', textContent: r.category ?? '–' }),
              el('td', { className: 'num', textContent: formatDuration(r.seconds) }),
              el('td', { className: 'num', textContent: typeof r.pagesPerVisit === 'number' ? r.pagesPerVisit.toFixed(1) : '–' }),
              el('td', { className: 'num', textContent: percent(r.bounceRate) }),
              el('td', { className: 'num', textContent: local ? compact(local.traffic.visits) : '–' })
            );
          })
        )
      );
  out.push(table);
  $('content').replaceChildren(...out);
}

function renderPills(items, current, onPick) {
  const box = $('pills');
  box.hidden = false;
  box.replaceChildren(
    ...items.map((item) =>
      el('button', {
        className: 'pill' + (item.id === current ? ' active' : ''),
        textContent: item.label,
        onclick: () => onPick(item.id)
      })
    )
  );
}

function renderLocalOverview() {
  $('view-title').textContent = '本地已查网站';
  $('refresh-top').hidden = true;
  renderPills(LOCAL_SORTS, route.sort, (sort) => setRoute({ sort }));

  const rows = queryLocalSites(state.sites, { query: searchQuery, sort: route.sort });
  $('meta').textContent = `共 ${rows.length} 个网站`;

  if (!rows.length) {
    $('content').replaceChildren(el('div', { className: 'empty' }, el('span', { textContent: state.sites.length ? '没有匹配的域名' : '还没有查过网站' })));
    return;
  }

  const table = el(
    'table',
    {},
    el(
      'thead',
      {},
      el(
        'tr',
        {},
        el('th', { className: 'rank', textContent: '#' }),
        el('th', { textContent: '域名' }),
        el('th', { className: 'num', textContent: '月访问量' }),
        el('th', { className: 'num', textContent: '环比' }),
        el('th', { className: 'num', textContent: '全球排名' }),
        el('th', { className: 'num', textContent: '主市场排名' }),
        el('th', { className: 'num', textContent: '停留' }),
        el('th', { className: 'num', textContent: '跳出率' }),
        el('th', { textContent: '首要来源' })
      )
    ),
    el(
      'tbody',
      {},
      ...rows.map((s, idx) => {
        const t = s.traffic;
        const topChannel = t.channels[0] ? `${CHANNELS[t.channels[0][0]] ?? t.channels[0][0]} ${percent(t.channels[0][1])}` : '–';
        const countryRank = t.countryRank ? `${t.country ? regionName(t.country) + ' ' : ''}#${whole(t.countryRank)}` : '–';
        return el(
          'tr',
          {},
          el('td', { className: 'rank', textContent: String(idx + 1) }),
          el('td', {}, domainLink(s.domain)),
          el('td', { className: 'num', title: whole(Math.round(t.visits)), textContent: compact(t.visits) }),
          changeCell(t.changePercent),
          el('td', { className: 'num', textContent: t.globalRank ? '#' + whole(t.globalRank) : '–' }),
          el('td', { className: 'num dim', textContent: countryRank }),
          el('td', { className: 'num', textContent: formatDuration(t.seconds) }),
          el('td', { className: 'num', textContent: percent(t.bounceRate) }),
          el('td', { className: 'dim', textContent: topChannel })
        );
      })
    )
  );
  $('content').replaceChildren(table);
}

function renderChannelsView() {
  const channels = availableChannels();
  if (!channels.includes(route.channel)) route.channel = channels[0];
  $('view-title').textContent = '访问方式排行';
  $('refresh-top').hidden = true;
  renderPills(
    channels.map((id) => ({ id, label: CHANNELS[id] ?? id })),
    route.channel,
    (channel) => setRoute({ channel })
  );

  const rows = queryLocalSites(state.sites, { query: searchQuery, channel: route.channel });
  $('meta').textContent = `共 ${rows.length} 个网站`;

  if (!rows.length) {
    $('content').replaceChildren(el('div', { className: 'empty' }, el('span', { textContent: '没有包含该访问方式数据的网站' })));
    return;
  }

  const shares = rows.map((s) => s.traffic.channels.find(([k]) => k === route.channel)?.[1] ?? 0);
  const max = Math.max(...shares, 0.01);

  const table = el(
    'table',
    {},
    el(
      'thead',
      {},
      el(
        'tr',
        {},
        el('th', { className: 'rank', textContent: '#' }),
        el('th', { textContent: '域名' }),
        el('th', { textContent: `${CHANNELS[route.channel] ?? route.channel}占比` }),
        el('th', { className: 'num', textContent: '月访问量' }),
        el('th', { className: 'num', textContent: '全球排名' })
      )
    ),
    el(
      'tbody',
      {},
      ...rows.map((s, idx) =>
        el(
          'tr',
          {},
          el('td', { className: 'rank', textContent: String(idx + 1) }),
          el('td', {}, domainLink(s.domain)),
          barCell(shares[idx], max),
          el('td', { className: 'num', textContent: compact(s.traffic.visits) }),
          el('td', { className: 'num', textContent: s.traffic.globalRank ? '#' + whole(s.traffic.globalRank) : '–' })
        )
      )
    )
  );
  $('content').replaceChildren(table);
}

function renderCountriesView() {
  const countries = availableCountries();
  if (!countries.includes(route.country)) route.country = countries[0];
  $('view-title').textContent = '国家占比排行';
  $('refresh-top').hidden = true;
  renderPills(
    countries.map((id) => ({ id, label: regionName(id) })),
    route.country,
    (country) => setRoute({ country })
  );

  const rows = queryLocalSites(state.sites, { query: searchQuery, country: route.country });
  $('meta').textContent = `共 ${rows.length} 个网站`;

  if (!rows.length) {
    $('content').replaceChildren(el('div', { className: 'empty' }, el('span', { textContent: `本地已查网站里暂无${regionName(route.country)}占比记录` })));
    return;
  }

  const shares = rows.map((s) => s.traffic.countries.find(([k]) => k === route.country)?.[1] ?? 0);
  const max = Math.max(...shares, 0.01);

  const table = el(
    'table',
    {},
    el(
      'thead',
      {},
      el(
        'tr',
        {},
        el('th', { className: 'rank', textContent: '#' }),
        el('th', { textContent: '域名' }),
        el('th', { textContent: `${regionName(route.country)}占比` }),
        el('th', { className: 'num', textContent: '当地排名' }),
        el('th', { className: 'num', textContent: '月访问量' }),
        el('th', { className: 'num', textContent: '全球排名' })
      )
    ),
    el(
      'tbody',
      {},
      ...rows.map((s, idx) => {
        const t = s.traffic;
        const localRank = t.country === route.country && t.countryRank ? '#' + whole(t.countryRank) : '–';
        return el(
          'tr',
          {},
          el('td', { className: 'rank', textContent: String(idx + 1) }),
          el('td', {}, domainLink(s.domain)),
          barCell(shares[idx], max),
          el('td', { className: 'num dim', textContent: localRank }),
          el('td', { className: 'num', textContent: compact(t.visits) }),
          el('td', { className: 'num', textContent: t.globalRank ? '#' + whole(t.globalRank) : '–' })
        );
      })
    )
  );
  $('content').replaceChildren(table);
}

function render() {
  $('usage').textContent = `本月已查 ${state.usage.count} / ${state.settings.monthlyCap}`;
  renderNav();
  if (route.view === 'top') renderTopView();
  else if (route.view === 'channels') renderChannelsView();
  else if (route.view === 'countries') renderCountriesView();
  else renderLocalOverview();
}

async function loadState() {
  const res = await chrome.runtime.sendMessage({ type: 'dashboard' });
  if (res && !res.failed) state = res;
  render();
}

$('search').oninput = (e) => {
  searchQuery = e.target.value;
  render();
};
window.addEventListener('hashchange', () => {
  parseHash();
  render();
});
chrome.storage.onChanged.addListener(() => {
  loadState();
});

$('version').textContent = 'v' + chrome.runtime.getManifest().version;
parseHash();
await loadState();
