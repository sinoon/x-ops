---
name: x-profile
description: 在当前机器上管理 X/Twitter 个人资料时使用。适用于“改 X 简介”“改 bio”“改昵称”“设置个人网站”“置顶某条帖子”“优化 X 主页承接”这类请求。优先使用本机全局命令 `x-profile`，它会复用 `bb-browser` 的登录态与 x.com 前端真实链路，而不是依赖脆弱的页面点击。
---

# X Profile

Use this skill when the user wants to inspect or update their X/Twitter profile from this Mac.

## What It Does

- Reads the current profile for the logged-in X account
- Updates display name, bio, and website
- Pins a specific post to the profile
- Reuses the current `bb-browser` / x.com login state
- Supports `--dry-run` before a real mutation

## Command

Global command path:

`/Users/bytedance/.local/bin/x-profile`

Recommended usage:

```bash
x-profile --get
```

```bash
x-profile --name "沧浪 | Codex Rate Watcher" \
  --bio "Building Codex Rate Watcher." \
  --website "https://github.com/sinoon/codex-rate-watcher" \
  --dry-run
```

```bash
x-profile --pin-post 2042094050464223496 --send
```

## Execution Rules

1. Use `--get` first when the user wants to inspect the current profile or validate a prior change.
2. For profile edits, support only display name, bio, and website in the current version.
3. Prefer `--dry-run` first when copy is still changing or when the user wants review before mutation.
4. If the user clearly asked to apply the profile change or pin a post, use `--send`.
5. Do not claim success unless the response payload or follow-up readback reflects the new profile state.
6. Avatar and banner are intentionally out of scope for now. Do not improvise them through brittle DOM flows.

## Output Expectations

- For `--get`: return current display name, screen name, bio, website, and pinned post ids if available.
- For edit dry runs: return current values, target values, and changed fields.
- For edit sends: return the updated profile payload.
- For post pinning: return the target tweet id and mutation result.

## Troubleshooting

- If `ct0` is missing, the current x.com session is not ready.
- If the ProfileScreen React instance is missing, refresh or reopen the settings profile page and retry.
- If a mutation returns success but the readback did not change, treat it as a failed write path and surface that clearly.
