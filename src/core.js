// 不依赖浏览器接口的纯逻辑，可以直接用 node 测试。

const TWO_PART_SUFFIXES = new Set(
  `com.cn net.cn org.cn gov.cn edu.cn ac.cn com.hk org.hk edu.hk gov.hk com.tw org.tw edu.tw gov.tw com.mo
  co.jp ne.jp or.jp ac.jp go.jp co.kr or.kr go.kr ac.kr co.uk org.uk ac.uk gov.uk me.uk com.au net.au org.au
  edu.au gov.au co.nz org.nz com.sg edu.sg gov.sg com.my com.vn com.ph co.id or.id go.id co.th or.th ac.th
  co.in net.in org.in gov.in ac.in com.br org.br net.br gov.br com.mx com.ar com.co com.pe com.tr org.tr
  com.ua com.pl com.ru co.za org.za co.il org.il com.sa com.eg com.pk com.bd com.ng co.ke
  github.io gitlab.io pages.dev workers.dev vercel.app netlify.app herokuapp.com web.app firebaseapp.com
  onrender.com fly.dev railway.app surge.sh itch.io blogspot.com wordpress.com tumblr.com substack.com
  notion.site framer.app webflow.io myshopify.com hf.space streamlit.app replit.app lovable.app apify.actor`
    .split(/\s+/)
);

const LOCAL_SUFFIX = /\.(local|localhost|lan|internal|intranet|corp|home|test|invalid|example|arpa|onion)$/;

export const CHANNELS = {
  direct: '直接访问',
  organicSearch: '自然搜索',
  paidSearch: '付费搜索',
  organicSocial: '社交',
  paidSocial: '付费社交',
  referrals: '外链',
  mail: '邮件',
  displayAds: '展示广告',
  affiliate: '联盟',
  generativeAi: 'AI 助手'
};

export const TOP_SCOPES = [
  { id: 'worldwide', code: 'WORLD', label: '全球 Top 50', source: 'apify' },
  { id: 'united-states', code: 'US', label: '美国 Top 50', source: 'apify' },
  { id: 'china', code: 'CN', label: '中国 Top 50', source: 'cloudflare' },
  { id: 'japan', code: 'JP', label: '日本 Top 50', source: 'apify' },
  { id: 'united-kingdom', code: 'GB', label: '英国 Top 50', source: 'apify' },
  { id: 'germany', code: 'DE', label: '德国 Top 50', source: 'apify' }
];

export function scopeForCountryCode(code) {
  if (!code) return null;
  const upper = String(code).toUpperCase();
  return TOP_SCOPES.find((s) => s.code === upper)?.id ?? null;
}

/** 从网址取出要查询的主域名；内网、本机和非网页地址返回 null。 */
export function domainFromUrl(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  if (!host.includes('.') || host.startsWith('[')) return null;
  if (/^\d+(\.\d+){3}$/.test(host) || LOCAL_SUFFIX.test(host)) return null;
  const parts = host.split('.');
  const lastTwo = parts.slice(-2).join('.');
  if (TWO_PART_SUFFIXES.has(lastTwo)) return parts.length > 2 ? parts.slice(-3).join('.') : host;
  return lastTwo;
}

/** 最多 4 个字符：579K、1.2M、83B。 */
export function compact(n) {
  if (!Number.isFinite(n) || n < 0) return '';
  if (n < 999.5) return String(Math.round(n));
  for (const [size, unit] of [[1e3, 'K'], [1e6, 'M'], [1e9, 'B'], [1e12, 'T']]) {
    const v = n / size;
    if (v < 9.95) return v.toFixed(1).replace(/\.0$/, '') + unit;
    if (v < 999.5) return Math.round(v) + unit;
  }
  return '>1P';
}

/** 图标只放得下约 4 个字符，10 万名以后只写区间，准确名次放在悬停提示里。 */
export function rankBadge(rank) {
  if (rank < 1000) return '#' + rank;
  if (rank < 99_500) return '#' + Math.round(rank / 1000) + 'K';
  return rank < 1e6 ? '>99K' : '>1M';
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** 解析小数或带 % 字符串为 0–1 比例。 */
export function parseShare(v) {
  const round = (x) => Math.round(x * 1e6) / 1e6;
  if (typeof v === 'number' && Number.isFinite(v)) return round(v > 1 ? v / 100 : v);
  if (typeof v === 'string') {
    const s = v.trim();
    if (!s) return null;
    const isPct = s.endsWith('%');
    const n = Number(s.replace(/%$/, ''));
    if (!Number.isFinite(n)) return null;
    return round(isPct || n > 1 ? n / 100 : n);
  }
  return null;
}

/** 解析秒数或 HH:MM:SS / MM:SS 字符串为秒。 */
export function parseDurationSeconds(v) {
  if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return v;
  if (typeof v === 'string') {
    const parts = v.trim().split(':').map(Number);
    if (parts.length >= 2 && parts.length <= 3 && parts.every((n) => Number.isFinite(n) && n >= 0)) {
      return parts.reduce((acc, n) => acc * 60 + n, 0);
    }
  }
  return null;
}

export function formatDuration(seconds) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return '–';
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** 只保留界面要用的字段，减小缓存。没有访问量时返回 null。 */
export function trimRecord(r) {
  if (!r || typeof r !== 'object') return null;
  const months = (Array.isArray(r.monthlyVisits) ? r.monthlyVisits : [])
    .filter((m) => m && typeof m.month === 'string' && num(m.visits) !== null)
    .map((m) => ({ month: m.month.slice(0, 7), visits: m.visits }));
  const visits = num(r.totalVisits) ?? months.at(-1)?.visits ?? null;
  if (visits === null) return null;
  const channels = Object.entries(r.trafficChannels ?? {})
    .filter(([, share]) => num(share) !== null && share > 0)
    .sort((a, b) => b[1] - a[1]);
  return {
    visits,
    months,
    changePercent: num(r.visitChangePercent),
    month: typeof r.snapshotDate === 'string' ? r.snapshotDate.slice(0, 7) : months.at(-1)?.month ?? null,
    globalRank: num(r.globalRank),
    countryRank: num(r.countryRank),
    country: typeof r.primaryCountryCode === 'string' ? r.primaryCountryCode : null,
    bounceRate: num(r.bounceRate),
    pagesPerVisit: num(r.pagesPerVisit),
    seconds: num(r.timeOnSiteSeconds),
    channels,
    countries: (Array.isArray(r.topCountries) ? r.topCountries : [])
      .filter((c) => c && typeof c.countryCode === 'string' && num(c.share) !== null)
      .slice(0, 5)
      .map((c) => [c.countryCode, c.share])
  };
}

/** 规范化 Apify 榜单 Actor 返回条目，按 rank 升序去重。 */
export function normalizeTopList(items) {
  if (!Array.isArray(items)) return [];
  const seen = new Set();
  const rows = [];
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    if (raw.list && raw.list !== 'top') continue;
    const domain = String(raw.domain ?? raw.website ?? '').trim().toLowerCase().replace(/^www\./, '');
    const rank = Number(raw.rank ?? raw.position);
    if (!domain || !Number.isInteger(rank) || rank <= 0 || seen.has(domain)) continue;
    seen.add(domain);
    const changeRaw = raw.rank_change ?? raw.rankChange ?? raw.change;
    const rankChange =
      typeof changeRaw === 'number' && Number.isFinite(changeRaw)
        ? changeRaw
        : typeof changeRaw === 'string' && /^-?\d+$/.test(changeRaw.trim())
          ? Number(changeRaw.trim())
          : null;
    const catRaw = raw.siteCategory ?? raw.category;
    const category =
      typeof catRaw === 'object' && catRaw
        ? String(catRaw.name ?? catRaw.id ?? '').trim() || null
        : String(catRaw ?? '').trim() || null;
    const snapshotRaw = raw.snapshot_date ?? raw.snapshotMonth ?? raw.snapshotDate;
    rows.push({
      rank,
      domain,
      rankChange,
      category,
      bounceRate: parseShare(raw.bounce_rate ?? raw.bounceRate),
      pagesPerVisit: num(Number(raw.pages_per_visit ?? raw.pagesPerVisit)),
      seconds: parseDurationSeconds(raw.avg_visit_duration_seconds ?? raw.avgVisitDurationSeconds ?? raw.avgVisitDuration),
      snapshotMonth: typeof snapshotRaw === 'string' ? snapshotRaw.slice(0, 7) : null
    });
  }
  return rows.sort((a, b) => a.rank - b.rank);
}

/** 规范化 Cloudflare Radar /ranking/top 返回结果。 */
export function normalizeCloudflareTopList(body) {
  const list = body?.result?.top_0;
  if (!Array.isArray(list)) return [];
  const updated = body?.result?.meta?.lastUpdated ?? body?.meta?.lastUpdated ?? null;
  const snapshotMonth = typeof updated === 'string' ? updated.slice(0, 7) : null;
  const seen = new Set();
  const rows = [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const domain = String(raw.domain ?? '').trim().toLowerCase().replace(/^www\./, '');
    const rank = Number(raw.rank);
    if (!domain || !Number.isInteger(rank) || rank <= 0 || seen.has(domain)) continue;
    seen.add(domain);
    const cats = Array.isArray(raw.categories) ? raw.categories.map((c) => c?.name).filter(Boolean) : [];
    rows.push({
      rank,
      domain,
      rankChange: null,
      category: cats.length ? cats.join(' / ') : null,
      bounceRate: null,
      pagesPerVisit: null,
      seconds: null,
      snapshotMonth
    });
  }
  return rows.sort((a, b) => a.rank - b.rank);
}

/** 把接口的失败响应归成几类；message 保留原文供排查。 */
export function classifyFailure(status, body) {
  const err = body?.error ?? {};
  const code = err.code ?? err.type ?? '';
  const message = typeof err.message === 'string' ? err.message.slice(0, 200) : `HTTP ${status}`;
  if (code === 'NO_DATA' || String(code).startsWith('INVALID_DOMAIN')) return { reason: 'no_data', message };
  if (status === 401) return { reason: 'bad_token', message };
  if (status === 402) return { reason: 'no_credit', message };
  return { reason: 'error', message };
}

export function monthKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function badgeFor(entry) {
  if (!entry) return { text: '', kind: 'none', title: '门可罗雀' };
  const { domain, traffic, rank } = entry;
  if (traffic) {
    const change = traffic.changePercent === null ? '' : `，环比 ${signed(traffic.changePercent)}`;
    return {
      text: compact(traffic.visits),
      kind: 'visits',
      title: `${domain}\n月访问量 ${Math.round(traffic.visits).toLocaleString('en-US')}${change}`
    };
  }
  if (rank) {
    return { text: rankBadge(rank), kind: 'rank', title: `${domain}\nTranco 排名 ${rank.toLocaleString('en-US')}` };
  }
  return { text: '–', kind: 'rank', title: `${domain}\n没有数据` };
}

export function signed(percent) {
  const v = Math.abs(percent) >= 100 ? Math.round(percent) : Number(percent.toFixed(1));
  return (v > 0 ? '+' : '') + v + '%';
}

/** 给本地仪表盘按搜索词与维度筛选排序。 */
export function queryLocalSites(entries, { query = '', sort = 'visits', channel = '', country = '' } = {}) {
  const q = query.trim().toLowerCase();
  const list = entries.filter((e) => {
    if (!e?.traffic) return false;
    if (q && !e.domain.toLowerCase().includes(q)) return false;
    if (channel) return e.traffic.channels.some(([k, v]) => k === channel && v > 0);
    if (country) {
      return e.traffic.country === country || e.traffic.countries.some(([k, v]) => k === country && v > 0);
    }
    return true;
  });

  const channelShare = (e, k) => e.traffic.channels.find(([name]) => name === k)?.[1] ?? -1;
  const countryShare = (e, k) => e.traffic.countries.find(([name]) => name === k)?.[1] ?? -1;

  return list.sort((a, b) => {
    if (channel) {
      const diff = channelShare(b, channel) - channelShare(a, channel);
      if (diff !== 0) return diff;
    }
    if (country) {
      const diff = countryShare(b, country) - countryShare(a, country);
      if (diff !== 0) return diff;
    }
    if (sort === 'globalRank') {
      const ra = a.traffic.globalRank ?? Number.POSITIVE_INFINITY;
      const rb = b.traffic.globalRank ?? Number.POSITIVE_INFINITY;
      if (ra !== rb) return ra - rb;
    } else if (sort === 'changePercent') {
      const ca = a.traffic.changePercent ?? Number.NEGATIVE_INFINITY;
      const cb = b.traffic.changePercent ?? Number.NEGATIVE_INFINITY;
      if (ca !== cb) return cb - ca;
    } else if (sort === 'seconds') {
      const sa = a.traffic.seconds ?? -1;
      const sb = b.traffic.seconds ?? -1;
      if (sa !== sb) return sb - sa;
    } else if (sort === 'bounceRate') {
      const ba = a.traffic.bounceRate ?? Number.POSITIVE_INFINITY;
      const bb = b.traffic.bounceRate ?? Number.POSITIVE_INFINITY;
      if (ba !== bb) return ba - bb;
    }
    return (b.traffic.visits ?? 0) - (a.traffic.visits ?? 0);
  });
}
