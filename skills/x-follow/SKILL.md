---
name: x-follow
description: 在当前机器上关注单个 X/Twitter 账号时使用。适用于“关注这个人”“follow 这个账号”“把 shortlist 里的人加关注”“follow on X/Twitter”这类请求。优先使用本机全局命令 `x-follow`，它会复用 `bb-browser` 的登录态与真实主页按钮状态，支持 dry-run 和单账号 send，不做批量 follow。
---

# X Follow

Use this skill when the user wants to follow a specific X/Twitter account from this Mac.

## What It Does

- Opens the target profile page with the current browser login state
- Detects whether the account is already followed, requested, or followable
- Supports `--dry-run` for state inspection
- Supports `--send` for one explicit follow action
- Closes the temporary tab after the operation

## Command

Global command path:

`/Users/bytedance/.local/bin/x-follow`

Recommended usage:

```bash
x-follow --screen-name KrauseFx --dry-run
```

```bash
x-follow --screen-name https://x.com/KrauseFx --send
```

## Execution Rules

1. Use one account at a time. No bulk mode.
2. Prefer `--dry-run` first when the user wants review or you are validating the shortlist.
3. If the target is already followed, treat the command as an idempotent no-op.
4. If the target is the current account, fail clearly instead of clicking anything.

## Output Expectations

- For dry run: show the target, current follow state, and the detected button label.
- For send: report whether the account was newly followed, already followed, or has a pending request.
