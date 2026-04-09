---
name: x-repost
description: 在当前机器上对单条 X/Twitter 帖子执行普通 repost 时使用。适用于“转发这条推文”“repost 这个帖子”“把这条内容转出去”“repost on X/Twitter”这类请求。优先使用本机全局命令 `x-repost`，它会复用 `bb-browser` 的登录态与真实推文按钮状态，支持 dry-run 和单条 send，不做撤销 repost 或引用转发。
---

# X Repost

Use this skill when the user wants to repost one specific X/Twitter post from this Mac.

## What It Does

- Opens the target post with the current browser login state
- Detects whether the post is already reposted or still repostable
- Supports `--dry-run` for state inspection
- Supports `--send` for one explicit repost action
- Chooses the plain `Repost` menu item instead of `Quote`
- Closes the temporary tab after the operation

## Command

Global command path:

`/Users/bytedance/.local/bin/x-repost`

Recommended usage:

```bash
x-repost --tweet-id 2041945287917236642 --dry-run
```

```bash
x-repost --tweet-id https://x.com/olivercamp_/status/2041945287917236642 --send
```

## Execution Rules

1. Use one tweet at a time. No bulk mode.
2. Prefer `--dry-run` first when validating a shortlist.
3. If the tweet is already reposted, treat the command as an idempotent no-op.
4. This tool only performs a plain repost. It does not quote-post or undo reposts.

## Output Expectations

- For dry run: show the target tweet id, current repost state, and the detected button label.
- For send: report whether the tweet was newly reposted or already reposted.
