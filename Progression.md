# 演进记录

## 0.0.5（2026-12-31）

- 改名为「门可罗雀 Sparrow Net」：插件名、工具栏提示、弹窗与面板标题、package 名与目录名统一改为 sparrow-net；README 改为中英双语。
- `manifest.json` 加入固定 `key`，插件 ID 固定为 `ikdedfjikamnlpabbdmjneffphidoknn`，以后挪动目录不再丢失本地密钥与缓存。

## 0.0.4（2026-12-31）

- 中国 Top 50 榜改接 Cloudflare Radar 免费分国域名榜（`/radar/ranking/top?location=CN&limit=50`），缓存 30 天；在设置面板新增 Cloudflare 密钥（需 `Radar:Read` 权限）配置项，中国榜表格按实际返回字段精简为排名、域名、分类与本地月访。

## 0.0.3（2026-12-31）

- 全网榜单 Actor 从 `seemuapps/similarweb-top-websites` 切换为 `omkar-cloud/similarweb-top-websites-scraper`（近 30 天零失败、无启动费、支持 ISO 国家代码），兼容其 snake_case 返回字段。
- 榜单拉取失败时自动读取 Apify run log 末尾错误行，不再只显示笼统的 `status: FAILED`。

## 0.0.2（2026-12-31）

- 弹窗外置「自动查询」开关：开启时进入网页自动查询，关闭时点开插件图标直接触发查询（移除弹窗内二次「查询」按钮）。
- 新增内置数据面板（`dashboard.html`）：支持本地已查网站按月访问量、全球排名、环比、停留、跳出率、访问方式与国家占比多维查看，并支持使用同一 Apify 密钥按需拉取全球、美国、中国等全网 Top 50 榜单（缓存 30 天）；弹窗中的排名、访问方式、国家项及顶栏入口均可直接跳转对应视图。
- 保留已查到有效流量的本地站点历史，供仪表盘长期对比。
- 验证：单元测试与无头 Chromium 端到端测试（含仪表盘与弹窗截图）全部通过。

## 0.0.1（2026-12-30）

- 首版：图标显示月访问量，弹窗显示详情；数据走 Apify 单域名接口，没有数据时退回 Tranco 排名。
- 验证：单元测试和无头 Chromium 端到端测试通过，Apify 接口为本机模拟。
- 未完成：还没有用真实密钥查询过。
