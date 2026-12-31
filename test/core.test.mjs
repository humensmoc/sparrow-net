import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  domainFromUrl,
  compact,
  rankBadge,
  trimRecord,
  normalizeTopList,
  normalizeCloudflareTopList,
  parseShare,
  parseDurationSeconds,
  formatDuration,
  queryLocalSites,
  scopeForCountryCode,
  classifyFailure,
  badgeFor,
  signed
} from '../src/core.js';

test('主域名提取', () => {
  const cases = {
    'https://www.spawn.co/a?b=1': 'spawn.co', 'https://docs.google.com/': 'google.com',
    'https://news.bbc.co.uk/': 'bbc.co.uk', 'https://foo.github.io/x': 'foo.github.io',
    'https://a.b.com.cn/': 'b.com.cn', 'http://localhost:3000/': null, 'http://192.168.1.2/': null,
    'http://nas.local/': null, 'http://nas/': null, 'http://[::1]/': null, 'chrome://extensions': null,
    'file:///C:/a.html': null, '': null
  };
  for (const [url, want] of Object.entries(cases)) assert.equal(domainFromUrl(url), want, url);
  assert.equal(domainFromUrl(undefined), null);
});

test('图标文字不超过 4 个字符', () => {
  assert.equal(compact(579590), '580K');
  assert.equal(compact(1234567), '1.2M');
  assert.equal(compact(999_999), '1M');
  assert.equal(compact(9_960), '10K');
  assert.equal(compact(0), '0');
  for (let n = 1; n < 1e13; n = n * 1.07 + 1) assert.ok(compact(n).length <= 4, `${n} ${compact(n)}`);
  for (let n = 1; n < 1e7; n = Math.ceil(n * 1.07)) assert.ok(rankBadge(n).length <= 4, `${n} ${rankBadge(n)}`);
  assert.equal(rankBadge(101384), '>99K');
});

test('记录裁剪', () => {
  assert.equal(trimRecord(null), null);
  assert.equal(trimRecord({ domain: 'a.com' }), null);
  const t = trimRecord({
    totalVisits: 100, visitChangePercent: -3.21, snapshotDate: '2026-11-01T00:00:00+00:00',
    monthlyVisits: [{ month: '2026-10-01', visits: 103 }, { month: '2026-11-01', visits: null }],
    trafficChannels: { mail: 0, direct: 0.3, organicSearch: 0.6 }, topCountries: null
  });
  assert.equal(t.month, '2026-11');
  assert.deepEqual(t.months, [{ month: '2026-10', visits: 103 }]);
  assert.deepEqual(t.channels, [['organicSearch', 0.6], ['direct', 0.3]]);
  assert.deepEqual(t.countries, []);
});

test('全网榜单解析与时长/比例换算', () => {
  assert.equal(parseShare('35.6%'), 0.356);
  assert.equal(parseShare(0.42), 0.42);
  assert.equal(parseDurationSeconds('00:05:09'), 309);
  assert.equal(parseDurationSeconds('03:10'), 190);
  assert.equal(formatDuration(309), '5:09');
  assert.equal(scopeForCountryCode('US'), 'united-states');
  assert.equal(scopeForCountryCode('CN'), 'china');
  assert.equal(scopeForCountryCode('BR'), null);

  const list = normalizeTopList([
    { list: 'top', rank: 2, domain: 'www.youtube.com', rank_change: 0, bounce_rate: 0.215, pages_per_visit: 11.2, avg_visit_duration_seconds: 1205, category: { id: 'streaming', name: 'Streaming' }, snapshot_date: '2026-11-01' },
    { list: 'trending', rank: 1, domain: 'ignored.com' },
    { rank: 1, domain: 'google.com', rankChange: 1, bounceRate: '28%', pagesPerVisit: 8.6, avgVisitDuration: '00:10:12', siteCategory: 'Search' },
    { rank: 1, domain: 'google.com' },
    { rank: 0, domain: 'bad.com' }
  ]);
  assert.equal(list.length, 2);
  assert.equal(list[0].domain, 'google.com');
  assert.equal(list[0].seconds, 612);
  assert.equal(list[0].bounceRate, 0.28);
  assert.equal(list[1].domain, 'youtube.com');
  assert.equal(list[1].category, 'Streaming');
  assert.equal(list[1].bounceRate, 0.215);
  assert.equal(list[1].seconds, 1205);
  assert.equal(list[1].snapshotMonth, '2026-11');

  const cf = normalizeCloudflareTopList({
    success: true,
    result: {
      top_0: [
        { rank: 2, domain: 'www.bilibili.com', categories: [{ name: 'Entertainment' }] },
        { rank: 1, domain: 'baidu.com', categories: [{ name: 'Search' }] }
      ]
    },
    meta: { lastUpdated: '2026-12-30T00:00:00Z' }
  });
  assert.equal(cf.length, 2);
  assert.equal(cf[0].domain, 'baidu.com');
  assert.equal(cf[0].snapshotMonth, '2026-12');
  assert.equal(cf[1].domain, 'bilibili.com');
  assert.equal(cf[1].category, 'Entertainment');
});

test('本地仪表盘筛选与排序', () => {
  const sites = [
    { domain: 'a.com', traffic: { visits: 1000, globalRank: 500, changePercent: 10, seconds: 120, bounceRate: 0.5, country: 'US', channels: [['direct', 0.2], ['organicSearch', 0.7]], countries: [['US', 0.3], ['CN', 0.4]] } },
    { domain: 'b.com', traffic: { visits: 5000, globalRank: 100, changePercent: -5, seconds: 300, bounceRate: 0.3, country: 'US', channels: [['direct', 0.8], ['organicSearch', 0.1]], countries: [['US', 0.6]] } }
  ];
  assert.deepEqual(queryLocalSites(sites, { sort: 'visits' }).map((s) => s.domain), ['b.com', 'a.com']);
  assert.deepEqual(queryLocalSites(sites, { channel: 'organicSearch' }).map((s) => s.domain), ['a.com', 'b.com']);
  assert.deepEqual(queryLocalSites(sites, { country: 'CN' }).map((s) => s.domain), ['a.com']);
  assert.deepEqual(queryLocalSites(sites, { query: 'b.' }).map((s) => s.domain), ['b.com']);
});

test('失败分类', () => {
  assert.equal(classifyFailure(404, { error: { code: 'NO_DATA' } }).reason, 'no_data');
  assert.equal(classifyFailure(404, { error: { code: 'NOT_FOUND' } }).reason, 'error');
  assert.equal(classifyFailure(401, { error: { type: 'user-or-token-not-found' } }).reason, 'bad_token');
  assert.equal(classifyFailure(402, null).reason, 'no_credit');
  assert.equal(classifyFailure(502, null).message, 'HTTP 502');
});

test('图标内容', () => {
  assert.equal(badgeFor(null).text, '');
  assert.equal(badgeFor({ domain: 'a.com', rank: 500 }).text, '#500');
  assert.equal(badgeFor({ domain: 'a.com', rank: null }).text, '–');
  assert.equal(signed(87.853), '+87.9%');
  assert.equal(signed(-0.1), '-0.1%');
});

test('两处版本号一致', () => {
  const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8')).version;
  assert.equal(read('../manifest.json'), read('../package.json'));
});
