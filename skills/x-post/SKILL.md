---
name: x-post
description: 在当前机器上发布 X/Twitter 帖子时使用。适用于“发推”“发 X 帖子”“带图宣传”“发版本公告到 X/Twitter”“tweet with image”“post on X”这类请求。优先使用本机全局命令 `x-post`，它会复用 `bb-browser` 的登录态与 x.com Web 私有接口，通常比纯浏览器点击更稳。
---

# X Post

Use this skill when the user wants to publish a post on X/Twitter from this Mac.

## What It Does

- Posts plain text to X
- Posts text plus a single local image
- Supports reply mode through `--reply-to <tweet-id-or-url>`
- Reuses the current `bb-browser` / x.com login state
- Supports `--dry-run` before a real send

## Command

Global command path:

`/Users/bytedance/.local/bin/x-post`

Recommended usage:

```bash
x-post --text "hello world" --dry-run
```

```bash
x-post --text "release is out" --image /abs/path/to/image.png --send
```

```bash
x-post --reply-to 2042094050464223496 --text "follow-up" --send
```

## Execution Rules

1. Prefer `--dry-run` first when the user wants validation or when the final wording is still changing.
2. If the user clearly asked to publish and there is no remaining ambiguity, use `--send` and return the post URL.
3. Always use an absolute local path for `--image`.
4. Current scope is one post or one reply with at most one image. Do not assume multi-image or thread support.
5. If login state is missing, recover it through `bb-browser` / x.com instead of falling back to fragile DOM clicking first.

## Output Expectations

- For dry run: report that validation succeeded and mention key metadata if useful.
- For send: return the final tweet URL or tweet ID.

## Troubleshooting

- If `ct0` is missing, the active x.com session is not ready; verify login in the shared browser context.
- If GraphQL returns code `186`, the post is too long; shorten the copy and retry.
- If media upload fails, check that the file exists locally and is one of: `png`, `jpg`, `jpeg`, `webp`, `gif`.
