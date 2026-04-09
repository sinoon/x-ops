# Runtime State Boundary

本仓库不存放真实运行态数据。

以下内容继续保留在本机状态目录：

- `~/.codex/state/x-growth/30-day-log.csv`
- `~/.codex/state/x-growth/browser-action.lock`
- 后续的缓存、临时输出和其他运行态文件

这样做的目的：

1. Git 历史只保留源码与测试
2. 避免把本机状态、隐私数据和临时文件混进仓库
3. 保持迁移、回滚和多机部署的边界清晰
