# 参与汇观 FX · Contributing

欢迎通过 [Issue](https://github.com/ggh-cioud/huiguan-fx/issues/new/choose) 反馈问题或提出改进。请提供浏览器及设备、项目版本、复现步骤、预期结果和实际结果。涉及身份凭据、私人配置或安全问题时，请先阅读[安全反馈说明](SECURITY.md)。

## 准备与验证

按[快速开始](README.md#本机运行)安装 Node.js 24 和依赖。日常修改界面可用 `npm run dev` 和 Frankfurter 每日数据。验证本地 D1 与 Worker 行为时请使用构建后的预览。修复小时报价逻辑时优先补充固定样本，不需要真实 App ID 或 Cloudflare 账户。

```sh
npm run install:ci
npm run check
npm run build
npm run test:worker
npm run test:browser:install
npm run test:browser
npm run preview:deploy
```

- `install:ci` 按锁文件安装，首次检出或依赖变化后执行。已有可用的 Playwright Chromium 时可跳过浏览器安装。
- `check` 运行类型检查和固定样本测试。价差、费用、比较日期、缓存边界、提醒及 CSV 变更都应覆盖正常和异常输入。
- `test:worker` 使用构建产物、独立 D1 和模拟上游。修改 Worker 或缓存时验证并发、到期、请求取消及失败冷却，检查实际模拟上游调用次数。
- `test:browser` 使用独立浏览器上下文和固定接口样本。请留空本机 5174 端口。覆盖桌面与手机尺寸，失败截图和跟踪写入 `outputs/`。复制功能测试可能覆盖系统剪贴板内容。
- `preview:deploy` 只预演部署。贡献代码无需发布 Worker 或操作远程数据库。真实接口验证见 [README](README.md#开发与验证)，请使用自己的账户并留意额度。

GitHub Actions 在 Windows 和 Linux 上进行类型检查、固定样本检查与生产构建，Linux 另运行 Worker、部署预演及浏览器测试。CI 无需维护者的上游密钥或 Cloudflare 凭据。

## 数据和界面约定

- 列表方向保持 `1 单位外币 = x 单位基准货币`。涨跌幅使用同一来源和明确的比较日期，小时数据与历史日线分开。
- 失败时显示实际状态，保留原始报价时间，避免生成占位行情、隐藏切换数据源或用过期数据触发提醒。
- 共享缓存只存储上游快照与刷新状态。用户查询、自选和提醒留在浏览器。不要记录密钥或完整分享链接。
- CSV 保留原始精度、来源和时间。汇率列表保留过期标记，所有文本字段防止表格公式注入。
- 界面变更请同步中英文及无障碍标签，兼顾键盘、窄屏与减少动态效果的偏好。
- 若修改启动命令、配置或数据表，请同步 [README.md](README.md)、[README.en.md](README.en.md) 和[部署指南](docs/cloudflare.md)。给已有数据库提供增量迁移与回滚说明。

## 提交前

在 Git 克隆中暂存本次要公开的文件后，运行 `npm run check:public`。它只检查 Git 索引，校验版本并排查常见的本地配置路径、密钥格式和部署标识。它不会读取未跟踪的私有文件，也无法识别所有敏感信息。仍需人工检查暂存差异和图片。

每个 Pull Request 聚焦一个问题，说明改动、验证步骤、实际结果和未验证范围。界面改动建议附桌面与手机截图。检查暂存差异，移除真实凭据、个人域名绑定、数据库标识、部署产物、原始日志和未脱敏的测试材料。请勿把个人环境文件或本地状态加入版本控制。

## English

Start with the [English setup guide](README.en.md). Daily mode requires no account. Use fixed examples for hourly behavior and run the command sequence above from the repository root. Reinstall dependencies after lockfile changes. Browser tests need a free port 5174 and may overwrite the clipboard. Tests use simulated providers. A deployment dry run does not require publishing a Worker or changing remote data.

Keep one concern per pull request. Include reproduction steps, expected and actual behavior, checks run and any untested areas. For UI changes, update both languages and accessible names and check desktop and mobile layouts. Include redacted screenshots when useful. For cache changes, test concurrent requests, expiry, cancellation and cooldowns. Preserve rate direction, publication timestamps and same-source comparisons. Keep personal settings local and escape spreadsheet formulas in CSV text.

Update both READMEs and the deployment guide when changing commands, configuration or migrations. Review the staged diff for credentials, account identifiers, deployment settings, generated files and logs. Follow the [security policy](SECURITY.md) for private reports.
