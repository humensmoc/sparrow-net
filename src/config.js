export const APIFY_BASE = 'https://automation-lab--similarweb-traffic-intelligence-scraper.apify.actor';
export const APIFY_API_BASE = 'https://api.apify.com/v2';
export const TOP_ACTOR_ID = 'omkar-cloud~similarweb-top-websites-scraper';
export const CF_RADAR_BASE = 'https://api.cloudflare.com/client/v4/radar';
export const TRANCO_BASE = 'https://tranco-list.eu';

// 免费版每月 5 美元，每次有结果的查询 0.0018 美元；2500 次约 4.5 美元，留一点余量。
export const DEFAULT_SETTINGS = { token: '', cfToken: '', auto: true, monthlyCap: 2500 };

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
export const TTL = { traffic: 30 * DAY, noData: 7 * DAY, blocked: DAY, error: 10 * MINUTE, topList: 30 * DAY };

// 停留这么久才查询，避免跳转页和一闪而过的页面消耗额度。
export const DWELL_MS = 1500;
// 后台脚本里超过 30 秒没有响应的请求会被浏览器中断，所以提前结束。
export const REQUEST_TIMEOUT_MS = 28_000;
// 全网榜单 Actor 冷启动较慢，给足同步返回时间。
export const TOP_TIMEOUT_MS = 75_000;
