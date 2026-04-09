---
name: x-reply
description: 在当前机器上回复 X/Twitter 帖子时使用。适用于“回复这条推文”“给这个帖子留评论”“在 X 上接话”“reply on X/Twitter”“带图回复某条帖子”这类请求。优先使用本机全局命令 `x-reply`，它会复用现有 `x-post` 的发送链路和 `bb-browser` 登录态，而不是继续硬点 X 的富文本编辑器。
---

# X Reply

Use this skill when the user wants to reply to an existing X/Twitter post from this Mac.

## What It Does

- Replies to a specific tweet by ID or URL
- Supports plain text or text plus a single local image
- Reuses the current `bb-browser` / x.com login state
- Delegates to the verified `x-post` send path
- Supports `--dry-run` before a real send

## Command

Global command path:

`/Users/bytedance/.local/bin/x-reply`

Recommended usage:

```bash
x-reply --tweet-id 2042094050464223496 --text "follow-up" --dry-run
```

```bash
x-reply --tweet-id https://x.com/user/status/2042094050464223496 --text "follow-up" --image /abs/path/to/card.png --send
```

## Execution Rules

1. Prefer `--dry-run` first when the wording is still changing or the user wants validation.
2. If the user clearly asked to publish and the reply copy is settled, use `--send`.
3. Always use an absolute local path for `--image`.
4. Current scope is one reply with at most one image. Do not assume threads or multi-image support.
5. If the target is a full tweet URL, pass it directly through `--tweet-id`; the tool will normalize it to the numeric tweet id.

## Output Expectations

- For dry run: report that validation succeeded and include the normalized reply target if useful.
- For send: return the final reply URL or tweet ID.
