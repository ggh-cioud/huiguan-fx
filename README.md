# 汇观 FX · 全球汇率看板

[在线体验](https://fx.radiance.cv/) · [English](README.en.md) · [部署到 Cloudflare](docs/cloudflare.md) · [更新记录](CHANGELOG.md) · [参与贡献](CONTRIBUTING.md) · [问题反馈](https://github.com/ggh-cioud/huiguan-fx/issues/new/choose)

[![检查状态](https://github.com/ggh-cioud/huiguan-fx/actions/workflows/checks.yml/badge.svg)](https://github.com/ggh-cioud/huiguan-fx/actions/workflows/checks.yml)

查汇率、看日线、估算扣费后的到账金额。无需注册即可使用。**本地不填密钥就能查看每日参考价**，配置自己的 Open Exchange Rates App ID 后可开启小时报价。

**v0.4.0** 支持自定义首页卡片、按币种反推支付额、切换外观和手机底栏导航。本机与 Cloudflare Workers 使用同一份源码，D1 在多个实例间共享报价。

![汇观 FX 浅色桌面版，展示主要汇率、历史日线和换算器](docs/desktop-v040.jpg)

<details>
<summary>查看手机界面</summary>

<img src="docs/mobile-v040.jpg" alt="深色手机首页和底部导航" width="310">
<img src="docs/cards-v040.jpg" alt="在手机上选择和排列首页卡片" width="310">

</details>

截图来自无密钥的本地日线模式。请以页面标注的报价时间、数据源和频率为准。

## 按你的习惯使用

- **首页卡片**　在刷新按钮旁打开“自定义”，搜索代码、中文名或英文名，选择 1–8 种货币。可以追加自选、拖动排序或用上下箭头调整。点击“保存”生效，“取消”放弃本次修改。要回到初始四张卡片，选择“恢复默认”并保存。
- **基准和缺失报价**　当前基准和暂缺报价的卡片会临时隐藏，恢复后按原顺序显示。若全部隐藏，看板暂时展示默认卡片。自选列表与首页卡片分开管理。
- **外观**　点击顶部的主题图标，选择深色、浅色或跟随系统。首次访问沿用深色。主题和卡片顺序保存在当前浏览器，同一站点的标签页之间可同步，分享链接不包含这些偏好。
- **手机导航**　屏幕宽度不超过 820 像素时，底栏可直接进入首页、换算、走势、自选和提醒。点击首页卡片可跳到对应货币的走势。“自选”会清空列表搜索条件，换算输入和分享片段保持不变。

## 本机运行

推荐使用 **Node.js 24** 和 npm，与 CI 保持一致。安装依赖和查询真实数据需要网络。本机预览无需 Cloudflare 账户。

```sh
git clone https://github.com/ggh-cioud/huiguan-fx.git
cd huiguan-fx
npm run install:ci
npm run build
npm run start -- --port 5173
```

打开 [http://127.0.0.1:5173/](http://127.0.0.1:5173/)。启动脚本自动准备本地 D1。保持终端运行，按 Ctrl+C 停止。Windows 用户在首次安装并构建后也可双击 `启动汇率网站.cmd`。修改源码后请先停止预览，再重新构建、启动。

| 目标 | 需要做什么 |
| --- | --- |
| 使用每日参考价 | 直接启动。Frankfurter 提供当前参考价和历史日线。 |
| 在本机使用小时报价 | 复制 `.env.example` 为 `.env.local`，将自己的 [App ID](https://openexchangerates.org/signup/free) 填在 `OPEN_EXCHANGE_RATES_APP_ID` 下，重启本地服务。 |
| 部署自己的公开站点 | 按[部署指南](docs/cloudflare.md)创建 D1、配置 Worker、初始化远程表并验证站点。云端密钥须单独设置。 |

`.env.local` 和 `cloudflare.local.json` 仅供本机使用。不要分享这些文件、Wrangler 状态、数据库导出、日志或构建目录。遇到认证或额度错误时请检查当前配置，页面会显示错误，不会自动更换数据源。

## 部署到 Cloudflare

首次部署时，按[部署指南](docs/cloudflare.md)登录 Wrangler，在自己的账户内创建 D1。复制 `cloudflare.example.json` 为 `cloudflare.local.json`，填写自己的 Worker 名称、数据库名称与 UUID。先不设置自定义域名。更改部署设置后重新构建，再运行下方的验证和部署预演。

确认目标账户、Worker 和数据库后，首次安装可运行 `npm run db:remote` 为新库建表，再运行 `npm run deploy` 重新构建并发布。已有数据库请按部署指南检查表结构。小时模式还需要在 Worker 上配置 `OPEN_EXCHANGE_RATES_APP_ID` 密钥。上线后检查网页实际显示的数据频率和报价时间。

## 看懂报价

- **方向**　列表按 1 单位行内货币能兑换多少基准货币显示。默认基准为 CNY，USD 行表示 `1 USD = x CNY`。基于同一快照的交叉汇率为 `rates[to] / rates[from]`，相同货币的汇率为 1。
- **涨跌幅**　小时模式用 [Open Exchange Rates 当前报价](https://docs.openexchangerates.org/reference/latest-json)对比该来源的[前一 UTC 日末](https://docs.openexchangerates.org/reference/historical-json)，对应北京时间次日约 08:00。每日模式对比上次发布的价格。缺少可比数据时显示“暂无对比”。
- **趋势图**　主图与卡片小图都用 [Frankfurter](https://frankfurter.dev/) 日线。小图显示一段时间的走势，其方向可能与当日涨跌幅不同。主图可切换 7 天、30 天、90 天和 1 年，悬浮查看或展开数据表。部分货币缺少日线，周末报价可能不变。
- **时间与可用性**　小时报价按北京时间（UTC+8）显示，每日数据保留报价日期。先加载当前报价，再补充涨跌幅和趋势。历史服务失败时仍可查看已取得的报价。使用浏览器保存的报价时，页面保留原始报价时间并提示状态。

## 换算、分享与提醒

**换算**　在“我支付”输入支付总额，或用“我希望到账”反推需要支付多少。“手续费与点差”默认均为 0。固定费用按支付币种计，交换货币后单位也随之改变。下式中的费率与点差用小数表示，例如 1% 取 0.01。

```text
换算汇率 = 参考汇率 × (1 − 点差)
估算到账 = [支付总额 × (1 − 手续费率) − 固定费用] × 换算汇率
反推支付总额 = (目标到账 / 换算汇率 + 固定费用) / (1 − 手续费率)
```

金额和费用须非负，费率与点差须小于 100%。支付额不足以扣费时不显示结果。日线换算优先使用看板相同方向的原始报价，避免正反向分别舍入造成差异。

“我希望到账”按支付币种的最小单位向上取整，再将支付额代回公式复算，显示预计到账和超出目标的金额。以零费用、1 USD = 7 CNY 为例，目标为 10,000 CNY 时，1,428.57 USD 只能换得 9,999.99 CNY，因此显示 1,428.58 USD，预计到账 10,000.06 CNY。日元按整日元计算，美元通常按美分计算。币种小数位取自运行环境的 `Intl.NumberFormat`。银行实际费率和舍入规则可能不同，汇观 FX 仅提供参考估算。

**分享**　“复制结果”包含费用和报价时间。“分享查询”会生成 `#q=1&…` 链接，打开后重新获取报价。片段中包含币种、金额、费用、模式、基准、周期和语言，不含报价快照、自选、提醒或密钥。片段不会随 HTTP 请求发送给服务器，但**拿到链接的人可以读取金额和费用**。打开链接时优先使用链接设置，无效字段恢复默认值。剪贴板受限时可手动复制。本机地址只适用于运行服务的电脑。

**提醒**　到达或越过目标时提示一次。页面须保持运行且联网，关闭后无后台推送，两次取价间的波动可能错过。时间无效的报价、超过 2 小时或超前超过 5 分钟的小时报价，以及超过 4 天的每日报价，不会触发提醒。暂停自动更新后，页面每分钟及重新可见时仍在本地检查过期状态。

**自选与语言**　可按中文名、英文名或代码搜索、排序或加星，支持键盘和窄屏。首次访问默认为中文，右上角可切换英文。语言会在同源标签页间同步，切换时保留查询条件且不额外取价。查询、自选、提醒、刷新偏好和最近报价保存在当前浏览器，没有账户同步。禁用浏览器存储会影响设置保存。

**CSV**　列表导出当前筛选、排序下的全部结果，含过期标记。主图可导出指定货币对和时间范围的日线。两类 CSV 均使用带 BOM 的 UTF-8，按界面语言输出，保留未格式化数值、来源和时间。小时数据使用 UTC，每日数据保留报价日期。导出会处理可能被表格软件当作公式的文本。

## 数据流与用量

```mermaid
flowchart LR
    UI["浏览器 · React"] --> API["Worker · Vinext / Vite"]
    API -->|每日参考价与历史日线| F["Frankfurter"]
    API -->|小时报价| D[("D1 · 共享快照")]
    API -->|获得刷新权后请求| O["Open Exchange Rates"]
```

同一 D1 和同一 App ID 下，列表、换算、提醒与不同基准复用一份 USD 报价。按**获取时间**缓存 3,600 秒，过期后的第一次请求触发刷新。多个实例同时请求时由一个实例取价，其余实例等待共享结果。前日末数据按日期单独缓存。上游失败后有短暂冷却期，减少重复请求。

自动更新开启时，页面按下次检查时间、重新可见或联网状态检查服务端缓存。无人访问时没有后台轮询。若每小时获取一次当前报价、每天获取一次前日末报价，30 天约 750 次、31 天约 775 次上游请求。重试、清空缓存、并行运行独立数据库可能增加用量。请按自己的套餐核算。

支持 `document.modelContext` 的浏览器还可使用 `read_exchange_rates` 和 `convert_currency`。普通页面操作不依赖这两个工具。

## 开发与验证

查看 [v0.4.0 验证记录](docs/verification-v0.4.0.md)。从 Git 克隆提交改动前，运行 `npm run check:public` 检查已暂存的文件与版本信息。

安装依赖后，在仓库根目录运行以下命令。

```sh
npm run check
npm run build
npm run test:worker
npm run test:browser:install
npm run test:browser
npm run preview:deploy
```

| 检查 | 验证内容 |
| --- | --- |
| `check` | 类型检查及固定样本，覆盖计算、双语、CSV、分享、缓存边界、提醒和部署配置。 |
| `test:worker` | 构建后的 Worker 使用独立 D1 和模拟上游，覆盖并发、缓存到期、请求取消及错误冷却。 |
| `test:browser` | Playwright 在桌面和手机尺寸的 Chromium 中使用固定接口样本，自动管理本地 5174 端口。 |
| `preview:deploy` | 用 Wrangler 预演部署，检查构建和资源配置，不发布。 |

Worker 与浏览器测试无需真实 App ID，不消耗上游额度。测试报告及失败跟踪保存在 `outputs/`。已有 Microsoft Edge 时，可在 PowerShell 设置 `$env:PLAYWRIGHT_CHANNEL = 'msedge'`，跳过 Chromium 安装。模拟测试无法验证真实服务可用性或线上长期运行情况。

需要验证真实接口时，先启动 5173 端口的本地预览，在 PowerShell 7.5+ 执行 `./scripts/verify-api.ps1 -ExpectedFrequency daily`。使用本机 App ID 时改用 `-ExpectedFrequency hourly`，并可运行 `node scripts/verify-secrets.mjs` 检查构建产物与指定响应中是否出现该密钥。这些检查需要网络，小时模式可能占用额度。

| 代码入口 | 职责 |
| --- | --- |
| `app/dashboard.tsx`、`app/fx-components.tsx`、`app/rate-chart.tsx` | 看板、选择器和图表 |
| `app/quote-customizer.tsx`、`lib/quote-cards.ts` | 首页卡片选择、排序与持久化 |
| `app/theme.tsx`、`app/theme.css`、`app/mobile-navigation.tsx` | 主题、系统偏好与移动导航 |
| `app/use-market.ts`、`app/rate-alerts.tsx` | 浏览器缓存和本机提醒 |
| `app/language-provider.tsx`、`lib/i18n.ts` | 语言记忆与本地化 |
| `app/converter.tsx`、`lib/conversion.ts`、`lib/query-state.ts` | 费用换算、反推和分享 |
| `lib/fx.ts`、`lib/fx-export.ts`、`lib/market-view.ts` | 报价、过期规则、导出与筛选 |
| `app/api/`、`lib/fx-server.ts` | 报价、换算和历史接口 |
| `lib/worker-rates.ts`、`lib/shared-oxr.ts`、`lib/oxr.ts` | 请求绑定、D1 共享缓存和取价 |
| `scripts/deployment.mjs`、`scripts/worker-command.mjs` | 配置校验、本地启动、建表和部署 |
| `tests/browser/`、`scripts/` | 浏览器、规则及 Worker 回归检查 |

## 后续方向与许可

后续计划探索小时走势、多币种对比和历史汇率换算。欢迎阅读[贡献指南](CONTRIBUTING.md)，敏感问题请按[安全反馈说明](SECURITY.md)处理。

项目代码采用 [MIT 许可证](LICENSE)。第三方依赖和数据另有使用条件，参见[第三方声明](THIRD_PARTY_NOTICES.md)、[Open Exchange Rates 条款](https://openexchangerates.org/terms)和 [Frankfurter 文档](https://frankfurter.dev/)。
