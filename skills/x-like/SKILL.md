---
name: x-like
description: 在当前机器上给单条 X/Twitter 帖子点赞时使用。适用于“给这条推文点个赞”“like 这个帖子”“给 shortlist 里的某条推文点赞”“like on X/Twitter”这类请求。优先使用本机全局命令 `x-like`，它会复用 `bb-browser` 的登录态与真实推文按钮状态，支持 dry-run 和单条 send，不做批量点赞。
---

# X Like

Use this skill when the user wants to like one specific X/Twitter post from this Mac.

## What It Does

- Opens the target post with the current browser login state
- Detects whether the post is already liked or still likeable
- Supports `--dry-run` for state inspection
- Supports `--send` for one explicit like action
- Closes the temporary tab after the operation

## Command

Global command path:

`/Users/bytedance/.local/bin/x-like`

Recommended usage:

```bash
x-like --tweet-id 2041945287917236642 --dry-run
```

```bash
x-like --tweet-id https://x.com/olivercamp_/status/2041945287917236642 --send
```

## Execution Rules

1. Use one tweet at a time. No bulk mode.
2. Prefer `--dry-run` first when validating a shortlist.
3. If the tweet is already liked, treat the command as an idempotent no-op.
4. The command accepts either a bare tweet id or a full X status URL.

## Output Expectations

- For dry run: show the target tweet id, current like state, and the detected button label.
- For send: report whether the tweet was newly liked or already liked.
