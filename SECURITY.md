# 安全报告 · Security reporting

如果发现任务能越权写入文件、读取其他项目的记录，或意外将私密数据发给外部服务，请按潜在漏洞处理。

1. 若仓库的 **Security** 页签提供 **Report a vulnerability**，请用该入口私下报告。
2. 若该入口不可用，请在普通 Issue 中仅询问如何私下联系维护者。请勿公开漏洞细节、复现代码、日志或截图，也不要提交公开的修复 PR。
3. 获取私密渠道后，请提供受影响的版本或提交号、运行环境、预期权限、实际影响及使用虚构数据的最小复现步骤。请移除令牌、个人路径和真实项目记录。

请仅在自己有权测试的隔离项目中验证问题。与维护者商定披露时间后再公开细节。

Treat unexpected writes outside a task’s permissions, access to another project’s records or accidental disclosure to an external service as potential vulnerabilities.

1. If available, use **Report a vulnerability** under the repository’s **Security** tab to send a private report.
2. If that option is unavailable, open a regular issue asking only for a private reporting channel. Keep vulnerability details, reproduction code, logs and screenshots out of public posts and avoid opening a public fix PR.
3. Once you have a private channel, include the affected version or commit, environment, expected permissions, observed impact and minimal reproduction steps using synthetic data. Remove tokens, personal paths and real project records.

Test only in an isolated project you have permission to use. Coordinate disclosure timing with maintainers before publishing details.
