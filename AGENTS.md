# Project workflow

Use the Node version in `.node-version` and npm version in `package.json`.
Install with `npm ci`. Run `npm run check:static` for quick feedback and
`npm run check:ci` for changes affecting the game, build or toolchain.
Browser setup and formatting scope are in the README under Engineering checks.

`src/game` contains shared rules and physics. Web UI lives in `src/components`,
the WeChat runtime in `src/minigame`, and shared presentation in `src/ui`.
Validate both targets when changing shared code. Package the Web release
before building the mini game into `dist/minigame`.

When the repository root contains a `.codegraph/` index, use
`codegraph_explore` or `codegraph explore` before text search or direct
file reads to locate or understand code. Without an index, use normal
repository search.
