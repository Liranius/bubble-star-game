# Project workflow

Use the Node version in `.node-version` and pnpm version in `package.json`.
Install with `pnpm install --frozen-lockfile`. Run `pnpm run check:static` for quick feedback and
`pnpm run check:ci` for changes affecting the game, build or toolchain.
Browser setup and formatting scope are in the README under Engineering checks.
Use Conventional Commits. Install both Git hooks with `pnpm run hooks:install`.

Before development, record HEAD and consult [project knowledge](.agents/skills/project-knowledge/SKILL.md)
for relevant decisions. At handoff run `pnpm knowledge:check --since <starting-SHA>` and review
affected sources. Only record durable context. Keep read-only tasks read-only.
Initialization, retrieval and review boundaries are in the README under 项目知识.

Record deferred fixes near their source with a `TODO:` explaining the impact
and the condition for removing it. For a tooling exception, update
[Engineering governance](docs/engineering-governance.md) with its scope,
reason and review trigger. At handoff, check the final diff for new or
resolved exceptions and report the commands, results and pending validation.

`src/game` contains shared rules and physics. Web UI lives in `src/components`,
the WeChat runtime in `src/minigame`, and shared presentation in `src/ui`.
Validate both targets when changing shared code. Package the Web release
before building the mini game into `dist/minigame`.

For WeChat test builds, upload locally with robot 1 and a `0.1.xx` version.
Reserve `1.x.x` for the release workflow on GitHub Actions using robot 2.
Check the robot and version together before uploading. Track test builds
separately from the last successful release workflow.

When the repository root contains a `.codegraph/` index, use
`codegraph_explore` or `codegraph explore` before text search or direct
file reads to locate or understand code. Without an index, use normal
repository search.
