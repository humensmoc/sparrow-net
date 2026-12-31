# 门可罗雀 Sparrow Net

[中文](#中文) | [English](#english)

> 名字取自《史记·汲郑列传》里的“门外可设雀罗”：门前冷清得能张网捕雀。这是一个数网站人来人往的插件，查不到数据时角标显示的灰色“–”，就是门可罗雀。
>
> The name comes from a Chinese idiom, "you could net sparrows at the gate" — a place so deserted that birds gather at its door. This extension counts how many people visit a site; when there is no data, the grey "–" on the badge is exactly that empty gate.

---

## 中文

自用浏览器插件：在工具栏图标上显示当前网站的估算月访问量，点开看近三个月走势、排名、流量来源和国家分布，并内置多维榜单仪表盘。

### 安装

1. 打开 `chrome://extensions`（Edge 为 `edge://extensions`），开启“开发者模式”。
2. 选择“加载已解压的扩展程序”，选中本文件夹。
3. 把插件固定到工具栏，点开后填入 Apify 密钥。

`manifest.json` 里写了固定的 `key`，所以无论文件夹放在哪里，插件 ID 都是 `ikdedfjikamnlpabbdmjneffphidoknn`，本地保存的密钥和缓存不会因为挪目录而丢失。

改动代码后，在扩展页点插件卡片上的刷新按钮，弹窗右下角的版本号应随之变化。

### 图标与查询方式

- **自动查询开关**：位于弹窗右下角。开启时，停留网页 1.5 秒以上自动查询；关闭时，仅在点击工具栏插件图标时立即触发当前网站的查询。
- 绿色角标：月访问量，例如 `580K`。
- 灰色 `#12K`、`>99K`、`>1M`：没有访问量时改用 Tranco 排名，悬停可看准确名次。
- 灰色 `–`：两边都没有数据。

### 内置数据面板

点击弹窗顶栏的面板图标，或直接点击弹窗里的全球排名、国家排名、访问方式、国家占比条目，即可打开内置数据面板：

- **全网排行榜**：
  - 全球、美国、日本、英国、德国 Top 50 榜：共用 Apify 密钥（基于 `omkar-cloud/similarweb-top-websites-scraper`，无启动费、约 $0.05/次）。
  - 中国 Top 50 榜：走 Cloudflare Radar 免费接口（需在设置中填写具备 `Radar:Read` 权限的 Cloudflare API Token）。
  - 全部榜单按需拉取、本地缓存 30 天，并与本地已查站点的月访问量联动显示。
- **本地已查网站**：零额外费用，汇总所有本地查过的网站，支持按月访问量、全球排名、环比、停留时长、跳出率排序，以及按访问方式占比、国家占比筛选排行。

### 查询与费用

- 单域名访问量来自 Apify 上的 `automation-lab/similarweb-traffic-intelligence-scraper`，每次有结果收 0.0018 美元，没有数据不收费。
- 子域名合并到主域名；结果缓存 30 天（过期后本地仍保留历史记录供面板查看，再次访问时更新），没有数据的缓存 7 天，出错 10 分钟后可重试。
- 默认每月最多 2500 次，约 4.5 美元。插件按自然月计数，Apify 按账单周期计费，实际用量以 Apify 控制台为准。

### 隐私

- 访问的网站主域名会发给 Apify，没查到访问量时还会发给 Tranco；不发送完整网址。
- 本机、内网地址和无痕窗口不会自动查询。
- 密钥以明文存在本机浏览器的插件存储里，不会同步到其他设备。

### 测试

- `npm test`：纯逻辑单元测试。
- `npm run e2e`：在无头 Chromium 里加载插件，接口用本机模拟，不消耗额度；截图在 `test/shots/`。

---

## English

A personal browser extension that shows the estimated monthly visits of the current site on the toolbar icon. Open the popup for a three-month trend, rankings, traffic sources and country breakdown, plus a built-in dashboard of top-site rankings.

### Install

1. Open `chrome://extensions` (`edge://extensions` in Edge) and turn on Developer mode.
2. Click "Load unpacked" and select this folder.
3. Pin the extension to the toolbar, open it and enter your Apify token.

`manifest.json` contains a fixed `key`, so the extension ID is always `ikdedfjikamnlpabbdmjneffphidoknn` wherever the folder lives; saved tokens and cache survive moving the folder.

After changing code, click the reload button on the extension card; the version number at the bottom right of the popup should update.

### Badge and lookup

- **Auto lookup toggle** (bottom right of the popup): when on, a site is looked up after you stay on it for 1.5 seconds; when off, a lookup runs only when you click the toolbar icon.
- Green badge: monthly visits, e.g. `580K`.
- Grey `#12K`, `>99K`, `>1M`: no visit data, so the Tranco rank is shown instead; hover for the exact rank.
- Grey `–`: no data from either source.

### Dashboard

Open it from the dashboard icon in the popup header, or by clicking the global rank, country rank, traffic source or country share items in the popup:

- **Top-site rankings**:
  - Global, US, Japan, UK and Germany Top 50: use the same Apify token (`omkar-cloud/similarweb-top-websites-scraper`, no start fee, about $0.05 per run).
  - China Top 50: uses the free Cloudflare Radar API (set a Cloudflare API token with `Radar:Read` permission in settings).
  - All rankings are fetched on demand, cached locally for 30 days, and shown alongside monthly visits of sites you have already looked up.
- **Sites looked up locally**: no extra cost. Lists every site you have looked up, sortable by monthly visits, global rank, month-over-month change, visit duration and bounce rate, and filterable by traffic source share or country share.

### Data source and cost

- Per-domain visits come from `automation-lab/similarweb-traffic-intelligence-scraper` on Apify, charged $0.0018 per result; no charge when there is no data.
- Subdomains are merged into the main domain. Results are cached for 30 days (expired entries stay in local history for the dashboard and refresh on your next visit); empty results are cached for 7 days; errors can be retried after 10 minutes.
- Default limit is 2,500 lookups per month, about $4.50. The extension counts by calendar month while Apify bills by billing cycle; check the Apify console for actual usage.

### Privacy

- The main domain of sites you visit is sent to Apify, and to Tranco when no visit data is found; full URLs are never sent.
- Localhost, intranet addresses and incognito windows are never looked up automatically.
- Tokens are stored in plain text in the extension's local browser storage and are not synced to other devices.

### Tests

- `npm test`: pure logic unit tests.
- `npm run e2e`: loads the extension in headless Chromium with mocked APIs (no quota used); screenshots go to `test/shots/`.
