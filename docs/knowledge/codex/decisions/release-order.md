---
title: Web 发布包先于微信小游戏构建
type: decision
status: accepted
project: bubble-star-game
permalink: bubble-star-game/codex/decisions/release-order
sources:
  - AGENTS.md
  - .github/workflows/ci.yml
  - scripts/build-release.mjs
  - scripts/minigame-docs.test.mjs
---

# Web 发布包先于微信小游戏构建

两个目标共用 `dist`。如果先生成 `dist/minigame` 再从整个目录制作 Web 发布包，小游戏文件就可能随网站分发。调整构建顺序或缓存策略时，要同时核对产物内容与工作流顺序。

## Observations

- [decision] 按 AGENTS.md 的发布约定，在主线先构建并校验 Web，再制作并校验发布包，最后构建微信小游戏。
- [verification] `scripts/minigame-docs.test.mjs` 检查工作流顺序，并验证 Web 文件树和清单均不含小游戏文件。
- [scope] PR 验证两个目标，正式 Web 发布包仅在主线生成。普通本地检查不触发发布或上传。
