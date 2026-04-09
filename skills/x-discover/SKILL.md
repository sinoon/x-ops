---
name: x-discover
description: 在当前机器上为 X/Twitter 增长和互动寻找高相关线程时使用。适用于“找值得回复的人”“找 Codex/Claude Code 相关帖子”“筛今天该关注/回复的 X 账号”“为发版宣传找讨论入口”这类请求。优先使用本机全局命令 `x-discover`，它会复用 `bb-browser` 的登录态与 X 搜索结果，输出 shortlist，而不是自动批量互动。
---

# X Discover

Use this skill when the user wants a shortlist of relevant X/Twitter posts to reply to or accounts to consider following.

## What It Does

- Searches X with the current browser login state
- Runs one or more query themes and merges results
- Scores posts for relevance, recency, and basic engagement
- Outputs a shortlist for manual review

## Command

Global command path:

`/Users/bytedance/.local/bin/x-discover`

Recommended usage:

```bash
x-discover --profile codex-growth --limit 8
```

```bash
x-discover --query "codex rate limit" --query "claude code" --limit 10 --json
```

## Execution Rules

1. Use `--profile codex-growth` for Codex / AI coding / builder outreach unless the user gave a better custom query.
2. Do not auto-reply, auto-like, or auto-follow. This tool is discovery only.
3. Prefer a short, high-signal shortlist over a long dump of noisy tweets.
4. If the user wants outreach help after discovery, pair the shortlist with a human-reviewed reply draft.

## Output Expectations

- For normal output: show the top-ranked tweets with author, URL, matched query, score, and a short reason.
- For JSON output: include tweet id, author, url, text, score, reasons, and suggested action.
