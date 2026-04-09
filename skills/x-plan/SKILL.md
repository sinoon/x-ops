---
name: x-plan
description: 在当前机器上为 X/Twitter 增长实验生成次日行动计划时使用。适用于“根据最近几天台账生成明天计划”“今天该发什么、回谁、关注谁”“把 x-log 和 x-discover 串起来给出 Day 2/Day 3 运营建议”这类请求。优先使用本机全局命令 `x-plan`，它会读取全局增长台账并拉取一份最新 shortlist，只做计划，不自动发送。
---

# X Plan

Use this skill when the user wants a concrete next-day X/Twitter action plan from this Mac.

## What It Does

- Reads the current growth ledger from `x-log`
- Pulls a fresh shortlist from `x-discover`
- Generates a structured plan for the next day
- Suggests one main post angle, reply targets, and follow targets
- Keeps outbound actions manual

## Command

Global command path:

`/Users/bytedance/.local/bin/x-plan`

Recommended usage:

```bash
x-plan
```

```bash
x-plan --date 2026-04-10 --json
```

## Execution Rules

1. Use the default global CSV unless the user explicitly wants another ledger.
2. Treat the output as a planning artifact, not an automation command.
3. Do not auto-send posts or replies from this tool.
4. If `x-discover` returns weak results, keep the plan but note that discovery should be rerun later in the day.

## Output Expectations

- For normal output: concise Day N plan with focus, main post draft, reply targets, follow targets, and logging reminder.
- For JSON output: structured fields suitable for later tools or agent handoff.
