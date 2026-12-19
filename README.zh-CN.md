# Antigravity Codex Team · 双模型项目副手

[English](README.md) · **简体中文** · [操作指南](docs/operations.md)

[![CI](https://github.com/hjskyline/antigravity-codex-team/actions/workflows/ci.yml/badge.svg)](https://github.com/hjskyline/antigravity-codex-team/actions/workflows/ci.yml)
[![MIT 许可](https://img.shields.io/badge/license-MIT-276849)](LICENSE)
[![macOS 平台](https://img.shields.io/badge/platform-macOS-333333)](docs/operations.md)

在本地 Antigravity 项目中，让 Gemini 按需安排 Codex 做实现、计算和独立复核。换一个会话后，仍能查清当时做了什么决定、依据是什么、哪些结论需要重新验证。

假设复核者根据两行数据算出均值为 **3**，后来有人补录了第三行。协调者检查账本时，旧结果和引用它的证据都会标为 **待复核**。下面的示例在临时目录演示这个过程，无需安装插件或调用模型。

```sh
git clone https://github.com/hjskyline/antigravity-codex-team.git
cd antigravity-codex-team
/usr/bin/python3 -IB examples/offline.py
```

## 工作方式

```mermaid
flowchart LR
  U[用户目标] --> G{Gemini 判断}
  G -->|简单任务| A[直接交付]
  G -->|项目任务| L[(项目账本)]
  L -->|任务票据| R[团队 MCP 服务]
  R -->|限定范围| C[Codex 执行]
  C -->|结果回执| L
  L -->|证据和变化| G
  G -->|验收| A
```

- **一位协调者**。Gemini 根据常驻规则自行处理小事。需要独立执行时再分工。做盲审时可以先不提供原作者的答案。
- **一份项目记忆**。SQLite 记录任务、文件指纹、决策和依赖。Markdown 摘要和快照便于交接。只有明确登记的文件和依赖能触发检查。
- **有条件地重试**。同一任务编号最多绑定三次外派，失败也计入。再次派发须说明新增证据或方法，单纯升档不够。
- **独立安装**。插件自带改编的运行代码，保留 Powertools 原文件，仍共用部分设置及任务存储。

## 新模型发布后会怎样？

协调者按需核对可用目录和官方说明，再按五个领域比较实际验收表现。新型号可以先试做常规编程，科研结论仍交给已有可靠记录的模型复核。Gemini 选型建议取决于实际可见的型号。公开版**默认关闭额外评测**。详见[准入、回退、额度与历史记录](docs/adaptive.md#中文)。

## 在 macOS 上安装

请在可信的本地项目里使用。实际派单需要 Antigravity、[Agy Powertools](https://github.com/WhiteBr1ck/agy-powertools)（适配基准为 2.20.7）、已登录可用的 Codex CLI、Node.js 24，以及位于 `/usr/bin/python3` 的 Python 3.9 或更高版本。无需安装 npm 或 pip 依赖。涉及敏感资料时先阅读[数据处理说明](docs/operations.md#privacy)。

1. 在 Powertools 中开启外部子智能体，选择默认 Codex 目标 `codex::default`。原生模型覆盖开关可保持关闭。
2. 检查 [models.json](plugin/models.json)。示例编号来自原始部署环境。若本机目录不同，将 `primary` 改为当前 Codex 支持的完整模型编号，`simple` 填另一编号或 `null`。可用模型取决于账号和 CLI，缺少所需档位时会拒绝派单。
3. 在仓库根目录预览后安装。

```sh
/usr/bin/python3 -I install.py
/usr/bin/python3 -I install.py --apply
```

4. 重启 Antigravity，确认 **Antigravity Codex Team** 已启用。在项目文件夹中新建 Gemini 对话，可先检查一次连接。

> 仅调用 team_status，报告 enabled、teamRelay、primaryModel、可用档位和错误信息。不要派发任务。

预期 `enabled` 为 true，`teamRelay` 为 4，常规任务有合格型号，报错为空。检查不启动 Codex 推理，Gemini 仍会处理消息。正式使用时直接说目标，例如 **“复现失败的测试，让只读复核者检查最小反例，告诉我执行了哪些命令、观察到什么、还有什么不确定。”**

## 自动选档

| 任务类别 | 档位 | 使用情境 |
|---|---|---|
| simple | Medium | 值得单独做的小检查。实时确认合格轻量模型可用后选用它，否则用合格强模型 |
| normal | Medium | 常规实现或复核 |
| complex | High | 多文件联动或复杂推导 |
| critical | XHigh | 重要实验结果相互矛盾 |
| frontier | Max | 低档仍未解决的关键问题，必须说明理由 |

Gemini 负责判断类别，团队服务对经由自身发出的任务执行档位限制。其他工具、原生客户端和 Gemini 主会话有独立设置。系统没有账户级 Token 上限，也不会持续在后台聊天。真实调用会消耗额度，具体费用取决于本机登录和计费方式。

## 适用范围与维护

这是面向可信单用户 Mac 的社区项目。工作规则和部分运行提示使用中文，用户可用中英文提问。项目记忆无法提供多用户安全隔离，验收时需要核对成果和测试。升级、卸载、执行者指令、存储与排错见[双语操作指南](docs/operations.md)。

[参与贡献](CONTRIBUTING.md) · [安全报告](SECURITY.md) · [行为准则](CODE_OF_CONDUCT.md) · [更新日志](CHANGELOG.md) · [第三方声明](THIRD_PARTY_NOTICES.md) · [MIT 许可](LICENSE)
