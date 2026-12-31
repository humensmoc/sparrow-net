import { CHANNELS, domainFromUrl, compact, signed, formatDuration, scopeForCountryCode } from './core.js';

const $ = (id) => document.getElementById(id);
const REASONS = {
  no_token: '还没有填 Apify 密钥',
  bad_token: 'Apify 密钥无效',
  no_credit: 'Apify 额度已用完',
  cap: '已到每月查询上限',
  no_data: 'Similarweb 没有收录访问量',
  error: '这次没查到'
};
const regions = new Intl.DisplayNames(['zh-CN'], { type: 'region' });

let domain = null;
let state = null;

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

const percent = (v) => (v * 100).toFixed(1) + '%';
const whole = (n) => n.toLocaleString('en-US');

function openDashboard(params = {}) {
  const qs = new URLSearchParams(params).toString();
  const url = chrome.runtime.getURL('src/dashboard.html') + (qs ? '#' + qs : '');
  chrome.tabs.create({ url });
}

function shareList(rows) {
  const max = Math.max(...rows.map((r) => r.share));
  return el(
    'section',
    { className: 'share' },
    ...rows.map((r) => {
      const bar = el('i');
      bar.style.width = Math.max(2, (r.share / max) * 100) + '%';
      const row = el(
        'div',
        { className: 'link', title: '在数据面板中查看排行', onclick: () => openDashboard(r.target) },
        el('span', { textContent: r.name }),
        bar,
        el('b', { textContent: percent(r.share) })
      );
      return row;
    })
  );
}

function trafficView(t) {
  const big = el('div', { className: 'big', title: whole(Math.round(t.visits)) }, compact(t.visits));
  if (t.changePercent !== null) {
    big.append(el('small', { className: t.changePercent < 0 ? 'down' : 'up', textContent: signed(t.changePercent) }));
  }
  if (t.month) big.append(el('small', { textContent: t.month }));
  const out = [big];

  if (t.months.length > 1) {
    const max = Math.max(...t.months.map((m) => m.visits), 1);
    out.push(
      el(
        'div',
        { className: 'months' },
        ...t.months.map((m) => {
          const bar = el('i');
          bar.style.height = (m.visits / max) * 40 + 'px';
          return el('div', {}, compact(m.visits), bar, Number(m.month.slice(5)) + '月');
        })
      )
    );
  }

  const countryScope = scopeForCountryCode(t.country);
  const countryTarget = countryScope
    ? { view: 'top', scope: countryScope }
    : t.country
      ? { view: 'countries', country: t.country }
      : null;

  const facts = [
    ['全球排名', t.globalRank && whole(t.globalRank), { view: 'top', scope: 'worldwide' }],
    [t.country ? regionName(t.country) + '排名' : '国家排名', t.countryRank && whole(t.countryRank), countryTarget],
    ['停留', t.seconds !== null && formatDuration(t.seconds), { view: 'local', sort: 'seconds' }],
    ['每次页数', t.pagesPerVisit !== null && t.pagesPerVisit.toFixed(1), { view: 'local', sort: 'visits' }],
    ['跳出率', t.bounceRate !== null && percent(t.bounceRate), { view: 'local', sort: 'bounceRate' }]
  ].filter(([, v]) => v);

  if (facts.length) {
    out.push(
      el(
        'dl',
        {},
        ...facts.map(([k, v, target]) =>
          el(
            'div',
            target ? { className: 'link', title: '在数据面板中查看排行', onclick: () => openDashboard(target) } : {},
            el('dt', { textContent: k }),
            el('dd', { textContent: v })
          )
        )
      )
    );
  }

  if (t.channels.length) {
    out.push(
      shareList(
        t.channels.slice(0, 5).map(([k, v]) => ({
          name: CHANNELS[k] ?? k,
          share: v,
          target: { view: 'channels', channel: k }
        }))
      )
    );
  }
  if (t.countries.length) {
    out.push(
      shareList(
        t.countries.map(([k, v]) => ({
          name: regionName(k),
          share: v,
          target: { view: 'countries', country: k }
        }))
      )
    );
  }
  return out;
}

function reasonNote(entry) {
  if (!entry.reason) return [];
  const text = REASONS[entry.reason] ?? entry.reason;
  const detail = entry.message && (entry.reason === 'error' || entry.reason === 'no_credit') ? `：${entry.message}` : '';
  return [el('p', { className: 'note', textContent: text + detail })];
}

function view() {
  if (!domain) return [el('p', { className: 'note', textContent: '这个页面没有可查的网站' })];
  if (state.loading) return [el('p', { className: 'note', textContent: '查询中…' })];
  const entry = state.entry;
  if (!entry) return [el('p', { className: 'note', textContent: state.settings.hasToken ? '查询中…' : REASONS.no_token })];
  if (entry.traffic) return [...trafficView(entry.traffic), ...reasonNote(entry)];
  const rank = entry.rank
    ? [el('div', { className: 'big' }, '#' + whole(entry.rank), el('small', { textContent: 'Tranco 排名' }))]
    : [];
  return [...rank, ...reasonNote(entry)];
}

function render() {
  $('domain').textContent = domain ?? '';
  $('refresh').disabled = !domain || state.loading;
  $('auto').checked = Boolean(state.settings.auto);
  $('main').replaceChildren(...view());
  $('usage').textContent = `本月已查 ${state.usage.count} / ${state.settings.monthlyCap}`;
}

function showSettings(open) {
  $('settings').hidden = !open;
  $('main').hidden = open && Boolean(state.entry?.traffic);
  $('gear').setAttribute('aria-expanded', String(open));
  if (!open) return;
  $('token').value = '';
  $('token').placeholder = state.settings.hasToken ? '已保存' : 'apify_api_…';
  $('cf-token').value = '';
  $('cf-token').placeholder = state.settings.hasCfToken ? '已保存' : '需 Radar:Read 权限';
  $('cap').value = state.settings.monthlyCap;
}

async function send(message) {
  const result = await chrome.runtime.sendMessage({ ...message, domain });
  if (result?.failed) throw new Error(result.failed);
  state = result;
}

async function runLookup() {
  state.loading = true;
  render();
  await send({ type: 'lookup' });
  render();
}

$('dashboard').onclick = () => openDashboard({ view: 'local' });
$('refresh').onclick = runLookup;
$('gear').onclick = () => showSettings($('settings').hidden);
$('auto').onchange = async () => {
  await send({ type: 'save', patch: { auto: $('auto').checked } });
  render();
};
$('settings').onsubmit = async (event) => {
  event.preventDefault();
  await send({
    type: 'save',
    patch: { token: $('token').value, cfToken: $('cf-token').value, monthlyCap: Number($('cap').value) }
  });
  showSettings(false);
  // 保存后马上查一次当前网站，密钥填错能立刻看到。
  if (domain && !state.entry && state.settings.hasToken) await runLookup();
  else render();
};

// 弹窗开着时，后台查完会更新缓存，跟着刷新。
chrome.storage.onChanged.addListener(async (changes) => {
  if (domain && changes['site:' + domain]?.newValue) {
    await send({ type: 'state' });
    state.loading = false;
    render();
  }
});

const preset = new URLSearchParams(location.search).get('url');
const [tab] = preset ? [{ url: preset }] : await chrome.tabs.query({ active: true, currentWindow: true });
domain = domainFromUrl(tab?.url);
$('version').textContent = 'v' + chrome.runtime.getManifest().version;
await send({ type: 'state' });
render();
if (!state.settings.hasToken) {
  showSettings(true);
} else if (domain && !state.entry && !state.loading) {
  // 关闭自动查询时，点击插件图标本身即代表查询意愿，直接发起查询。
  await runLookup();
}
