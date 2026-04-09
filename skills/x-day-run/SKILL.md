---
name: x-day-run
description: 在当前机器上串行执行一批 X/Twitter 互动动作时使用。适用于“把今天选好的回复/点赞/转发/关注顺序跑掉”“把 manifest 里的 X 动作稳定执行完”“批量执行但不要并发串台”这类请求。优先使用本机全局命令 `x-day-run`，它会顺序调用现有 `x-reply / x-like / x-repost / x-follow`，并输出结构化结果。
---

# X Day Run

Use this skill when the user wants to execute a prepared batch of X/Twitter actions from this Mac in a stable, serialized way.

## What It Does

- Loads a manifest JSON with ordered actions
- Dedupes exact duplicate actions while preserving order
- Executes actions sequentially
- Continues after failures and returns a full result summary
- Reuses the verified global X tools instead of re-implementing actions

## Command

Global command path:

`/Users/bytedance/.local/bin/x-day-run`

Recommended usage:

```bash
x-day-run --manifest /abs/path/to/manifest.json --dry-run
```

```bash
x-day-run --manifest /abs/path/to/manifest.json --send --json
```

## Manifest

```json
{
  "actions": [
    { "type": "reply", "tweetId": "2042162859983917506", "text": "..." },
    { "type": "like", "tweetId": "2042162859983917506" },
    { "type": "repost", "tweetId": "2042165667877499195" },
    { "type": "follow", "screenName": "chemeris" }
  ]
}
```

## Execution Rules

1. Current scope only supports `reply`, `like`, `repost`, and `follow`.
2. Actions run sequentially. Do not parallelize X actions in the same browser context.
3. Prefer `--dry-run` when validating a manifest or handing work to another agent.
4. Failures do not abort the whole run; inspect the result summary afterwards.

## Output Expectations

- For normal output: concise run summary plus one line per action.
- For JSON output: summary counts and per-action results, suitable for later logging or agent handoff.
