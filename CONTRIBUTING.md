# 贡献指南 · Contributing

欢迎用中文或英文提交问题、改进文档、补充测试或修复缺陷。请遵守[行为准则](CODE_OF_CONDUCT.md)。涉及漏洞时，请按[安全报告指南](SECURITY.md)私下联系维护者。

Issues, documentation, tests and fixes are welcome in Chinese or English. Follow the [code of conduct](CODE_OF_CONDUCT.md) and use the [security reporting guide](SECURITY.md) for suspected vulnerabilities.

## 复现问题 · Reproduce the problem

先搜索已有 Issue。用临时项目和虚构数据复现，注明版本、最短操作步骤、预期结果和实际结果。例如，若任务回执缺失，请说明问题出现在派发、执行还是接收阶段。不要上传真实项目的 `.team/`、会话记录或凭据。

Search existing issues first. Reproduce the problem in a temporary project with synthetic data. Include versions, minimal steps, expected behavior and observed results. For a missing task receipt, identify whether the failure occurred during dispatch, execution or collection. Keep real project `.team/` directories, transcripts and credentials private.

## 本地测试 · Local tests

在 macOS 上使用 Python 3.9 或更高版本及 Node.js 24，从仓库根目录运行以下命令。测试无需登录或提供密钥。

On macOS, use Python 3.9 or later and Node.js 24. Run both commands from the repository root. The tests require no sign-in or API keys.

```sh
python3 -B -m unittest discover -s tests
node tests/relay.mjs
```

## 提交改动 · Submit a change

- 每个 PR 聚焦一个问题。说明用户会看到什么变化，修复缺陷时尽量补充能复现原问题的测试。
- 列出实际运行的检查和结果，注明未覆盖的情况。若改动涉及项目记录、写入范围或外部调用，请说明兼容性和权限影响。
- 提交前检查暂存的差异和新增文件，移除个人路径、日志与本地配置。

- Keep each PR focused. Describe the user-visible change and, for fixes, add a regression test when possible.
- List the checks you ran, their results and any gaps. For changes to project records, write access or external calls, explain compatibility and permission effects.
- Review staged changes and new files for personal paths, logs and local configuration before committing.
