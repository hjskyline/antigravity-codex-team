<!-- 中英文任选。疑似漏洞请按 SECURITY.md 私下报告。Use Chinese or English. Report suspected vulnerabilities privately via SECURITY.md. -->

## 目的与改动 · Purpose and changes

<!-- 说明用户可见的变化，可附相关 Issue。Describe user-visible changes and link any related issue. -->

## 验证结果 · Verification

<!-- 勾选通过的检查，补充手动验证结果及未运行或未通过的原因。Check passing tests. Include manual results and explain skipped or failing checks. -->

- [ ] `python3 -B -m unittest discover -s tests`
- [ ] `node tests/relay.mjs`

## 兼容性和权限 · Compatibility and permissions

<!-- 注明对现有项目记录、文件写入、外部调用和费用的影响。Note effects on existing records, file writes, external calls and costs. -->

- [ ] 已检查差异，确认未包含凭据、私人日志或真实项目记录。I checked the diff for credentials, private logs and real project records and found none.
