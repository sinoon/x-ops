# x-ops

用于管理本机 X/Twitter 运营与增长工具的独立源码仓库。

## 结构

- `skills/`
  - 各个全局 X skill 的源码真身。
- `config/commands.json`
  - 命令清单、skill 归属、运行时和入口。
- `scripts/sync.ts`
  - 把仓库内 skill 回链到 `~/.codex/skills`，并把命令入口写到 `~/.local/bin`。
- `scripts/install.ts`
  - `sync.ts` 的别名入口，便于统一安装。
- `tests/`
  - 仓库级安装/同步回归测试。
- `state/`
  - 只放运行态边界说明，不存真实状态数据。

## 设计原则

1. Git 仓库只管理源码与测试。
2. 运行态状态文件继续留在 `~/.codex/state/x-growth/`。
3. `~/.codex/skills/*` 不是源码真身，而是回链到本仓的部署落点。
4. `~/.local/bin/x-*` 由同步脚本生成，不手工维护。

## 常用命令

```bash
bun test
bun run sync
```

执行 `bun run sync` 后，会完成两件事：

1. 将仓库中的 `skills/*` 回链到 `~/.codex/skills/*`
2. 将命令 wrapper 写到 `~/.local/bin/x-*`
