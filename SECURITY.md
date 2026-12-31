# 安全反馈 · Security

## 如何报告

请勿在公开 Issue、Pull Request 或测试附件中披露密钥、个人配置或可供利用的敏感细节。

如仓库启用了 GitHub 私密漏洞报告，请在仓库的 Security 页选择 **Report a vulnerability**。否则先提交不含敏感细节的 Issue，请维护者提供私下联系渠道。私下说明受影响版本、影响范围及最少复现步骤即可，请使用虚构的凭据和数据。

## 配置与隐私

- 本机将自己的 Open Exchange Rates App ID 放在 `.env.local`。线上通过 Worker 密钥配置 `OPEN_EXCHANGE_RATES_APP_ID`。不要将密钥写入前端代码、URL、示例配置、截图或日志。
- `cloudflare.local.json` 用于自己的部署设置。请勿发布数据库 UUID、账户标识、域名绑定、Wrangler 状态、数据库导出、原始跟踪或整个工作目录。提交前核查暂存内容，尤其是新文件。
- 分享查询链接包含金额与费用等设置。发布问题截图或复制链接前先移除个人信息，必要时使用示例金额重建查询。
- 如果密钥已经公开，立即在提供商处撤销或轮换该密钥，更新所有使用该密钥的环境，并核查账户用量。仅删除公开文本无法撤销已泄漏的凭据。

本项目不托管资金或执行交易。参考价格和费用估算不能代替银行成交报价。维护者不会要求用户在 Issue 中提供真实密钥。

## Reporting in English

Keep credentials, private configuration and sensitive technical details out of public issues, pull requests and attachments. If GitHub private reporting is enabled, select **Report a vulnerability** on the repository's Security page. Otherwise ask for a private contact channel in a public issue without sensitive details. Send the affected version, impact and minimal reproduction privately, using synthetic credentials and data.

Store the App ID in `.env.local` for local use and as an `OPEN_EXCHANGE_RATES_APP_ID` Worker secret in production. Keep `cloudflare.local.json`, personal bindings, database and account identifiers, runtime state, generated files and logs private. Review staged changes. Shared query links expose the amount and fees to everyone with the link. Redact them before posting examples.

If credentials were exposed, revoke or rotate them with the provider, update all affected environments and inspect usage. Deleting a post does not invalidate a credential. Maintainers will never ask for a live key in an issue.
