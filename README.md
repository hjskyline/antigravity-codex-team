# Antigravity Codex Team

**English** · [简体中文](README.zh-CN.md) · [Operator guide / 操作指南](docs/operations.md)

[![CI](https://github.com/hjskyline/antigravity-codex-team/actions/workflows/ci.yml/badge.svg)](https://github.com/hjskyline/antigravity-codex-team/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-276849)](LICENSE)
[![Platform: macOS](https://img.shields.io/badge/platform-macOS-333333)](docs/operations.md)

Let Gemini coordinate Codex work from a local Antigravity project. Keep decisions, runs and evidence together so the next session can tell which conclusions still hold.

For example, a reviewer computes a mean of **3** from two rows. A third row arrives. When the coordinator checks the ledger, both the old result and the evidence citing it become **stale**. Try this example in a temporary directory without installing the plugin or calling a model.

```sh
git clone https://github.com/hjskyline/antigravity-codex-team.git
cd antigravity-codex-team
/usr/bin/python3 -IB examples/offline.py
```

## How it works

```mermaid
flowchart LR
  U[Your request] --> G{Gemini}
  G -->|Small task| A[Answer]
  G -->|Project work| L[(Project ledger)]
  L -->|Ticket| R[Team MCP server]
  R -->|Scoped job| C[Codex]
  C -->|Receipt| L
  L -->|Evidence and changes| G
  G -->|Review| A
```

- **One coordinator.** The always-on rule asks Gemini to handle small tasks directly and delegate work that benefits from independent execution. A focused review can omit the original author's answer.
- **Project memory.** SQLite records tasks, file fingerprints, decisions and dependencies. A Markdown summary and snapshots help with handoffs. Only explicitly tracked inputs and dependencies are checked.
- **Bounded retries.** The relay allows three bound attempts per task ID, counting failures. Retries require a reason. A change of reasoning level alone is insufficient.
- **Separate installation.** The plugin ships an adapted runtime and leaves the Powertools installation untouched. It still shares settings and worker storage with Powertools.

## What changes when a new model appears?

The coordinator checks the available catalog, reviews official documentation for relevant candidates and compares accepted work in five domains. A model can qualify for routine coding while research still goes to an established reviewer. Gemini recommendations depend on visible picker labels. Extra evaluations are **off by default**. See [admission, fallback, usage and history](docs/adaptive.md#english).

## Install on macOS

Use a trusted local project. For live delegation you need Antigravity, [Agy Powertools](https://github.com/WhiteBr1ck/agy-powertools) (integration baseline 2.20.7), a working authenticated Codex CLI, Node.js 24, and Python 3.9+ at `/usr/bin/python3`. No npm or pip install is required. Review [data handling](docs/operations.md#privacy) before delegating sensitive work.

1. In Powertools, enable external subagents and select the default Codex target (`codex::default`). The native model override switch can stay off.
2. Review [models.json](plugin/models.json). The sample IDs come from the original deployment. If your local catalog differs, set `primary` to an exact supported Codex ID and `simple` to another ID or `null`. Availability varies by account and CLI. Unsupported levels are refused.
3. Preview, then install from the repository root.

```sh
/usr/bin/python3 -I install.py
/usr/bin/python3 -I install.py --apply
```

4. Restart Antigravity. Check that **Antigravity Codex Team** is enabled, open a project folder and start a new Gemini chat. Ask for a connectivity check.

> Call only team_status. Report enabled, teamRelay, primaryModel, available levels and any error. Do not dispatch a worker.

Expect `enabled: true`, `teamRelay: 4`, an eligible normal model and an empty error. This checks routing without launching a Codex inference. Gemini still processes the request. For a first real task try **“Reproduce the failing test. Have a read-only reviewer check the smallest counterexample. Show the commands, observations and remaining uncertainty.”**

## Routing policy

| Task class | Effort | Example |
|---|---|---|
| simple | Medium | Independent check with an eligible light model if confirmed live, otherwise a quality model |
| normal | Medium | Routine implementation or review |
| complex | High | Multi-file change or derivation |
| critical | XHigh | Conflicting experimental results |
| frontier | Max | Exceptional unresolved problem, explicit reason required |

Gemini chooses the class. The relay enforces the mapping on its own calls. Native clients, other tools and the main Gemini session have independent controls. There is no account-wide token cap or continuous background chat. Live calls can consume quota or incur charges depending on your local authentication and billing setup.

## Scope and maintenance

This is a community project for a trusted single-user Mac. The operating instructions and some runtime messages are in Chinese. Users can ask questions in either language. The plugin does not provide a multi-user security boundary. Review files and tests before accepting results. Use [the bilingual guide](docs/operations.md) for troubleshooting, upgrades, removal, worker instructions and data retention.

[Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Changes](CHANGELOG.md) · [Third-party notices](THIRD_PARTY_NOTICES.md) · [MIT](LICENSE)
