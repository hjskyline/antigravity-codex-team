# Adaptive routing · 自适应模型调度

[English](#english) · [中文](#中文) · [Operations / 运维](operations.md)

## English

**Start with a status check.** Ask Gemini to call only `team_status(domain="code")` and report the routes, pending reviews, exclusions and remaining probe slots. This reads the catalog without launching a worker. Repeat with `general`, `math`, `research` or `writing` as needed. Use the same domain when dispatching the task.

### When a model changes

1. The [coordinator](../plugin/rules/AGENTS.md) checks the local Codex catalog on demand. Results can be cached. A disk-only catalog can authorize only the matching configured primary when it is also the default and the profile is known. Hidden or retired models are filtered. A change in supported effort levels starts a fresh profile. A silent update under an identical ID and capability list can only be detected through outcomes.
2. When the full Gemini picker is visible, the coordinator reports the exact labels with `team_observe_gemini`. Missing labels in a submitted list are treated as withdrawn. Refresh observations within 30 days. Recommendations guide native delegation. A capability class such as Flash cannot prove the exact worker identity. Neither main session is switched.
3. The IDs in [models.json](../plugin/models.json) are trusted starting choices. Only list baselines you intend to trust. For an unfamiliar candidate relevant to a task, the coordinator reads the vendor's documentation, then uses `team_review_model` with a public URL, short rationale and tier (`quality`, `light` or `skip`). The server checks URL structure and vendor host. The coordinator must verify what the page actually says. No background crawler runs.
4. A new candidate must pass a short, fixed-answer `team_evaluate` probe in that domain before a routine trial. Light models are restricted to simple checks. A new quality model needs at least two real passes, at least 75% passes in up to 12 recent verdicts, and no failures or rework among the last three verdicts since the probe to qualify for complex or higher work. Established baselines bypass admission tests.
5. After a task closes with evidence, the coordinator sends `team_feedback` once per run (`pass`, `fail` or `rework`). A successful process exit is insufficient. A failed probe or two adverse verdicts among the last three since the latest probe suspend that model for the domain, including baselines. The relay picks an eligible alternative within the provider or reports no route. Use `team_model_history` to inspect the record.

Within an eligible tier the score is `(2 + passes) / (4 + verdicts)` over up to 12 recent verdicts. Ties favor a passed probe, then lower median tokens and duration when both have at least three metric records. This small sample helps choose trials. It cannot establish scientific correctness. The project ledger remains the source for checking evidence.

### Budget and data

Public builds ship with `evaluationEnabled` set to `false`. To opt in, edit the installed `models.json`, set it to `true`, choose `dailyLimit` from 0 to 2 and restart Antigravity. Keep it off if you cannot verify billing. Without probes, trusted baselines and previously qualified profiles can still run. The rolling 24-hour limit covers both providers together. Each provider/model/domain combination can reserve one probe every seven days. Errors after reservation count against the budget. Ordinary tasks, documentation lookups and native model calls outside the relay have separate usage.

- Codex probes require ChatGPT login, a live Medium route and at least 10% remaining in both the five-hour and weekly windows. Unknown quota or conflicting API settings stop the probe. Only a synthetic question is sent from a temporary empty directory, with a 45-second timeout. A preflight cannot guarantee future billing or available capacity.
- Gemini probes return a question for the coordinator to pass to a native worker after checking subscription access. Submit the original answer with `team_grade_gemini` within ten minutes only if platform evidence confirms the requested model. The plugin cannot authenticate native identity or remaining Gemini quota independently.
- The local per-user registry at `~/.gemini/antigravity/plugin_data/ai-team-workflow/routing/models-v4.sqlite3` shares model statistics across projects. It holds model names, reviews, timestamps, probe scores, up to 200 outcomes and 200 metric records per active profile, three previous profile summaries and run hashes for deduplication. Keep review text public. The registry omits task prompts, raw answers and project paths. Other logs have [different retention rules](operations.md#privacy). To reset history, stop the app and move the routing directory to a private backup. This also resets local limits. Preserve it during ordinary updates.

## 中文

**先看状态。** 可以让 Gemini “仅调用 team_status，domain 选 code，报告可用模型、待核验项、排除原因和剩余评测名额，不派单”。其他领域可选通用 general、数学 math、科研 research、写作 writing。派单时沿用相同领域。

### 模型更新后

1. [协调者](../plugin/rules/AGENTS.md)按需检查本机 Codex 目录，结果可能有缓存。仅有磁盘缓存时，只有已登记、与默认型号一致的主模型可能获准。隐藏和下架型号会被过滤。支持档位变化后重新建档。同名且档位不变的静默升级只能从后续表现发现。
2. 能看到完整 Gemini 选择器时，协调者用 `team_observe_gemini` 登记原名，提交清单中缺失的旧型号会被视为已移除。30 天内需要刷新。原生子任务按推荐选型，Flash 这样的能力档无法证明具体执行型号。两端主会话均保留原选择。
3. [models.json](../plugin/models.json) 中的型号是受信任的初始选择。遇到影响当前任务的新型号，协调者先阅读厂商资料，再通过 `team_review_model` 记录公开链接、简短依据和分组，分别为强模型 quality、轻量模型 light 或排除 skip。服务检查网址格式和厂商域名，页面内容由协调者核实。没有后台爬虫。
4. 新型号通过所在领域的固定小测 `team_evaluate` 后才可试用。轻量模型只做简单核对。新强模型接复杂及以上任务前，需要至少两次真实验收通过，最近最多 12 次验收通过率至少 75%，且小测后最近三次验收中没有失败或返工。受信任的初始型号免准入测试。
5. 任务有证据并结单后，协调者用 `team_feedback` 记录通过 pass、失败 fail 或返工 rework。每次运行只能计分一次，进程成功退出不能自动得分。小测答错，或最近一次小测后最近三次验收中有两次失败或返工，该型号就会在该领域暂停使用，初始型号同样受限。服务会在同一平台内另选合格型号，无可用候选时明确报告。可用 `team_model_history` 查看依据。

同组候选按最近最多 12 次验收计算 `(2 + 通过次数) / (4 + 验收次数)`。同分时优先选小测通过的型号，双方各有至少三条性能记录时再比较 Token 和耗时的中位数。小样本只辅助派单，科研结论仍需回到项目账本核对原始证据。

### 额度与数据

公开版默认关闭额外评测。如需启用，在安装目录的 `models.json` 中将 `evaluationEnabled` 改为 `true`，将 `dailyLimit` 设为 0 至 2，重启 Antigravity。无法确认计费时保持关闭，原有受信任和已合格型号仍可用。两端共用滚动 24 小时的上限，同一平台、型号和领域七天内只能预约一次，预约后发生调用错误也占名额。正常任务、查资料和服务外的原生调用另计。

- Codex 小测要求使用 ChatGPT 登录，实时确认支持 Medium，五小时和每周额度均至少剩余 10%。余量未知或存在冲突的 API 设置时跳过。使用临时空目录和固定合成题，45 秒超时。预检无法保证之后的计费或剩余额度。
- Gemini 小测返回题目，由协调者确认订阅后交给原生子任务。只有平台回执能确认实际型号时，才在十分钟内通过 `team_grade_gemini` 提交原答。插件无法独立验证 Gemini 执行型号和余量。
- 本机跨项目共用的模型统计位于 `~/.gemini/antigravity/plugin_data/ai-team-workflow/routing/models-v4.sqlite3`。保存型号、公开依据、时间、小测成绩、每份当前档案最多各 200 条验收与性能记录、三份旧档案摘要和去重用的运行编号哈希。依据只填写公开信息。库中不写任务提示、原始答案或项目路径，[其他日志另有保留规则](operations.md#privacy)。如需重置，退出应用后将 routing 目录移到私密备份位置，这也会清空本地计数。正常升级应保留该目录。
