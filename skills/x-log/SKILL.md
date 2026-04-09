---
name: x-log
description: 在当前机器上记录或查看 X/Twitter 增长实验台账时使用。适用于“记录今天的 followers / following / 发帖 / 回复 / 点赞 / repost / follow 数据”“写入 30 天实验 CSV”“查看最近几天的 X 增长日志”这类请求。优先使用本机全局命令 `x-log`，它会自动抓当前账号公开指标，并把人工动作计数写进 CSV。
---

# X Log

Use this skill when the user wants to record or inspect a day-by-day X/Twitter growth ledger.

## What It Does

- Infers the current account from `x-profile`
- Supports an explicit `--screen-name` override when profile inference is flaky
- Fetches public account metrics from X
- Writes or updates a CSV row for the target date
- Reads back the ledger when needed

## Command

Global command path:

`/Users/bytedance/.local/bin/x-log`

Recommended usage:

```bash
x-log --record --day 2 --main-posts 1 --replies-sent 6 --likes-sent 3 --reposts-sent 1 --follows-added 4 \
  --top-post-url https://x.com/... --notes "Strong follow-up hook" \
  --csv /abs/path/to/30-day-log.csv
```

```bash
x-log --record --screen-name CLang17792 --day 2 --main-posts 1 --replies-sent 6 --likes-sent 3 --reposts-sent 1 --follows-added 4
```

```bash
x-log --show --csv /abs/path/to/30-day-log.csv
```

## Execution Rules

1. Prefer `--record` after a day’s activity is complete.
2. Let the command auto-fill followers, following, and total posts unless the workflow explicitly needs overrides.
3. Prefer the command's default global state path unless the user explicitly wants a repo-local ledger.
4. If `x-profile` is unstable, pass `--screen-name` explicitly instead of blocking the whole logging step.
5. Keep notes short and factual. This file is an experiment ledger, not a diary.

## Output Expectations

- For record: return the saved row.
- For show: return the most recent rows from the target CSV.
