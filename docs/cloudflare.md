# 在自己的 Cloudflare 账户中部署汇观 FX

[中文首页](../README.md) · [English quick start](../README.en.md#deploy-to-cloudflare) · [返回部署检查](#验收)

一个 Worker 同时提供网页、静态资源和三个汇率接口。D1 以 `DB` 绑定到 Worker，保存共享报价和刷新状态。浏览器的自选与提醒留在本机。首次部署可以使用 Cloudflare 分配的 `workers.dev` 网址，先验证免费日线，再按需启用小时报价和自定义域名。

## 1. 准备环境

在项目根目录运行以下命令。推荐 Node.js 24，命令使用仓库锁定版本的 Wrangler。Windows PowerShell 如果拦截脚本，可使用 `npm.cmd`、`npx.cmd`。

```sh
npm run install:ci
npm run check
npm run build
npm run test:worker
npm run preview:deploy
```

此时不需要账户或 App ID，预演不会上传文件。没有 `cloudflare.local.json` 时，构建使用本地占位数据库。运行 `npm run start -- --port 5173` 可以在本机体验每日模式，按 Ctrl+C 停止。本地 D1 位于被忽略的 `.wrangler/state`。单独运行 `npm run db:local` 可再次准备本地表，已有的报价记录会保留。

## 2. 选择自己的 Worker 与 D1

```sh
npx wrangler login
npx wrangler whoami
npx wrangler d1 create my-fx-cache
```

检查账号和资源名称，按需替换示例名称。已有数据库可以使用 `npx wrangler d1 list` 核对，跳过创建操作。选择尚未使用的 Worker 名称，以免覆盖同名服务。参阅 [Wrangler 的 D1 命令](https://developers.cloudflare.com/workers/wrangler/commands/d1/)。

将根目录的 [cloudflare.example.json](../cloudflare.example.json) 复制为 `cloudflare.local.json`，替换下面三个字段。请使用 D1 创建命令返回的数据库 UUID，勿填账户编号。

```json
{
  "workerName": "my-fx",
  "databaseName": "my-fx-cache",
  "databaseId": "REPLACE_WITH_YOUR_D1_UUID"
}
```

此配置文件只在本机保存。程序不会从中读取密钥。首次使用或变更配置后，重新构建并检查预演显示的目标。

```sh
npm run build
npm run test:worker
npm run preview:deploy
```

## 3. 首次建表与发布

确认 `whoami` 返回预期账户，且预演显示正确的 Worker 和 D1 绑定。下面的命令会操作远程资源。

| 命令 | 作用 |
| --- | --- |
| `npm run db:remote` | 仅在初始化自己的新库时使用。构建配置并在远程 D1 创建缓存表。 |
| `npm run deploy` | 根据当前本地配置重新构建，校验绑定并发布 Worker 和静态资源。 |

部署流程不会自动初始化远程数据库，也不会把本机 App ID 上传到 Worker。没有有效的 `cloudflare.local.json` 时，两条远程命令都会停止。运行 GitHub Actions 的检查不会触发远程发布。

**从已有 Cloudflare 版本升级**　沿用原 Worker 和 D1。原配置中的 `databaseId` 与可选的 `customHostname` 仍可用，省略名称时默认使用 `huiguan-fx` 和 `huiguan-fx-cache`。先备份数据库并对照 [初始表结构](../drizzle/0000_ancient_satana.sql) 检查现有的 `fx_snapshots`。若表已匹配，直接跳过远程建表。建表语句不会修复字段不兼容的旧表。不要删除运行中的表、重建密钥或把原始导出提交到 Git。

## 4. 启用小时报价和域名

默认日线由 Frankfurter 提供。需要小时报价时，在自己的 Worker 设置中增加名为 `OPEN_EXCHANGE_RATES_APP_ID` 的 **Secret**，或在确认构建目标后使用交互式提示输入。设置密钥会更新线上 Worker。参阅 [Worker 密钥管理](https://developers.cloudflare.com/workers/configuration/secrets/)。

```sh
npx wrangler secret put OPEN_EXCHANGE_RATES_APP_ID --config dist/server/wrangler.json
```

仅把值输入交互提示。请勿放进命令行参数、前端变量、网页截图、工单或部署配置。`.env.local` 仅用于本机预览。无需在公开仓库或 GitHub Actions 设置真实密钥。

自定义域名可选。确认域名在自己的 Cloudflare 区域中并核对现有 DNS 记录后，在本地 JSON 增加 `"customHostname": "fx.example.com"`，替换为自己的主机名，勿带协议或路径。先构建、预演，再发布。该配置会启用自定义域名，同时保留 `workers.dev`。若存在其他服务的 CNAME，先制定切换与恢复方案。参阅 [Cloudflare 自定义域名](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)。

## 验收

在浏览器检查实际报价频率、时间、换算与历史曲线。也可用 PowerShell 7.5 或更新版本，将示例地址换成自己的 HTTPS 地址，日线模式选择 `daily`，已启用小时报价时选择 `hourly`。

```powershell
./scripts/verify-api.ps1 -BaseUrl https://fx.example.com -ExpectedFrequency daily -CheckWorker
```

`-CheckWorker` 检查 v0.3.0 首页与接口的 `huiguan-worker-v1` 标记。脚本还会核对汇率方向、时间、历史区间和异常响应。结果保存在本机 `outputs/api-verification.json`。跨越缓存过期时刻时，两次请求可能处于不同的快照周期，请结合时间判断。真实请求可能占用上游额度。

## 运行与恢复

| 现象 | 优先核对 |
| --- | --- |
| 页面只有日线 | 检查当前 Worker 是否已设置密钥，或本机预览是否在配置后重启。 |
| 小时数据不可用 | 分别确认 D1 绑定、表结构、上游授权和额度。刷新失败后有 5 分钟共享冷却期。 |
| 预演显示意外目标 | 暂停发布，核实账户和本地 JSON，重新构建。勿手改生成的 `dist/server/wrangler.json`。 |
| 版本更新后出现异常 | 在 Cloudflare 的部署历史中回退到上一个可用 Worker 版本，另行检查数据库、路由与密钥。回退代码不会还原数据库内容。 |

定期核对 Workers 请求与错误、D1 读写及上游用量。共享缓存按需刷新，不会在无人访问时定时拉取。本机、不同 D1 或并行的独立部署可能分别计费。具体限额见 [Workers](https://developers.cloudflare.com/workers/platform/limits/) 和 [D1](https://developers.cloudflare.com/d1/platform/limits/)。
