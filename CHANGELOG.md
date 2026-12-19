# Changelog · 更新日志

## [4.0.0](https://github.com/hjskyline/antigravity-codex-team/releases/tag/v4.0.0) · Adaptive routing / 自适应选型

- **Adaptive routing.** Discover local Codex changes, record visible Gemini choices and compare outcomes across five domains. Keep the main sessions unchanged. / **自适应选型。** 发现 Codex 目录变化，登记可见的 Gemini 型号，按五个领域比较表现，保留两端主会话。
- **Evidence and fallback.** New candidates need a source review and domain trial. Complex work also needs real acceptances. Repeated failures or rework suspend a model in that domain. / **验收与回退。** 新型号先核对官方说明并通过领域小测，复杂任务还需真实验收。反复失败或返工时暂停该型号在对应领域的派单。
- **Optional probes.** Public builds default to off. Both providers share up to two attempts per rolling 24 hours. Native Gemini identity and subscription checks depend on the coordinator. / **可选评测。** 公开版默认关闭，开启后两端共用滚动 24 小时最多两次的上限。Gemini 原生型号和订阅由协调者核实。

## [3.0.1](https://github.com/hjskyline/antigravity-codex-team/releases/tag/v3.0.1) · First public release / 首次公开发布

- Gemini coordination rules, a local Codex MCP relay and task-scoped retries. / Gemini 协调规则、本地 Codex MCP 服务和按任务计数的重试机制。
- Project ledger, input fingerprints, evidence dependencies and summary snapshots. / 项目账本、输入指纹、证据依赖和摘要快照。
- A fresh-install macOS installer, operator-configurable model IDs, bilingual documentation, offline demo and automated tests. / macOS 首次安装器、可配置模型编号、双语文档、离线示例和自动化测试。
- Relative to the private 3.0.0 build, removes machine-specific study instructions, rejects direct image attachments and limits waits to workers known to the running service. / 相比本地 3.0.0，移除个人学习路径，拒绝直接附图，仅允许等待当前服务已登记的任务。

See [installation / 安装](README.md) and [data handling / 数据处理](docs/operations.md#privacy) before live use.
