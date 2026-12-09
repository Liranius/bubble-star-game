# Bubble Star Game

Bubble Star Game is a browser-based physics puzzle. Drop colorful bubble
stars, combine matching colors and tiers, build combos, and keep the stack
below the danger line. The game runs entirely in the browser.

每局前两枚「远距合并」磁铁各需 500 分，从第三枚起每枚比上一枚多攒 250 分。
磁铁外圈显示下一枚的进度，重新开始时清空。道具位于
屏幕底部左侧，与设置按钮相对；角标始终显示剩余数量。库存为 0 时磁铁图标变淡。
获得道具时，图标会从本次合并或消除的得分位置沿抛物线飞入左下角道具栏。
点击道具后，依次选择两颗已落地、颜色和级别相同的气泡，无视距离合并。
一阶、二阶配对会将先选中的气泡升阶，并移除后选中的气泡；三阶配对会
消除两颗。第二颗气泡飞向第一颗，吸附持续 300 毫秒。两颗接触时才扣除道具、升阶或消除，并结算得分、连击、音效和奖励。
选取和吸附时棋盘、危险线和连击计时暂停。吸附期间不能投放、交换或再次使用磁铁。碰撞结算后，仍压线的气泡从头计时，连续压线 1.5 秒才会结束游戏。
再次点击已选气泡可撤销选择，再次点击道具可取消使用，取消后危险线计时从暂停处继续。
只有存在已落地配对对象的气泡会显示绿色虚线。没有可用配对时会提示玩家，棋盘继续运行且不扣道具。
选取期间可以改变手机倾斜方向，棋盘恢复后按最新方向滚动。选择下一组气泡时，已获得的道具仍会飞入道具栏。

危险线计时和新气泡保护期按物理模拟时间计算。普通合并或消除移走支撑时，上方压线气泡有 0.4 秒下落时间。
这段时间与原倒计时重叠，同一次连续压线最多延长 0.4 秒。其他位置的消除不延长倒计时。
开启“展示下一个”时，点击管道或从管口露出的预览气泡都可以交换。

正式对局投出第一颗气泡后，微信小游戏和 PWA 会在本机保存进度。投放、交换、合并、操作磁铁或切到后台时立即保存，棋盘运动时每秒补存一次。
重新打开时先暂停棋盘，点「继续游戏」后恢复压线、连击和吸附计时。确认重开或游戏结束会清除本局进度，保留最高纪录。教学不会覆盖对局。
系统直接终止应用时，最后一次保存后的运动可能回退。清除本地数据或更换设备后无法恢复。

The unfinished round, first-visit marker, settings, and high score are stored in browser
`localStorage`. They persist across refreshes for the same browser profile and
origin, but they are not synced to an account or shared between development
and production origins. Clearing site data removes them.

Set the Actions variable `PUBLIC_GAME_URL` to the public HTTPS address ending in
`/bubble-star-game/`. Local builds default to the current site origin.

## Local development

CI reads Node.js from `.node-version` and pnpm from `packageManager` in
`package.json`. Install fnm using its [installation guide](https://github.com/Schniz/fnm#installation), initialize the PowerShell session and run
these commands from the repository root. The npm command installs pnpm once
for the selected Node version. Use pnpm for project installs and scripts.
The npm bundled with the supported Node version rejects these operations;
the pnpm launcher selects the exact project version automatically.

```powershell
fnm env --use-on-cd --shell powershell | Out-String | Invoke-Expression
fnm install
fnm use
npm install --global pnpm@12.25.1
pnpm --version
pnpm install --frozen-lockfile
```

Run the local development server on port 5174:

```powershell
pnpm run dev
```

To test on a phone over Wi-Fi, enter this computer’s LAN address:

```powershell
$lanAddress = Read-Host 'LAN IPv4 address'
pnpm run dev:lan --host $lanAddress
```

`pnpm run dev` and `pnpm run dev:lan` use Vite's root base `/`; open the root URL
printed by Vite. Production builds, Vite preview, and the deployed site use
the `/bubble-star-game/` base.

Run the source tests and create a production build:

```powershell
pnpm test
pnpm run build
```

The production files are written to `dist/`. To validate their paths and asset
references as CI does:

```powershell
pnpm run verify:web-build
```

## Engineering checks

The React + Vite application follows the applicable repository and frontend checks
from engineering standards v1.18. Web/PWA and WeChat share one pnpm lockfile.
Run the following commands from the repository root.

| Command                  | Scope                                                                                                                                      |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `pnpm run check:static`  | Oxfmt, type-aware Oxlint, ESLint, Stylelint and strict TypeScript checks across both targets, tooling and tests.                           |
| `pnpm run check`         | Static checks, Vitest, every `scripts/*.test.mjs` suite, both production builds, output verification, and deployment configuration checks. |
| `pnpm run check:ci`      | Runs `check` and exercises the built Web game in Chromium. GitHub Actions also runs the Bash deployment lifecycle suite on Linux.          |
| `pnpm run test:e2e`      | Builds the Web game and runs the browser smoke test alone.                                                                                 |
| `pnpm run hooks:install` | Installs Lefthook pre-commit and commit-msg hooks in the current Git checkout.                                                             |
| `pnpm run lint:styles`   | Checks CSS. Run `pnpm run lint:styles:fix` to apply supported fixes.                                                                       |

Install the Playwright browser once with `pnpm exec playwright install --only-shell chromium`.
The test starts its own preview at `http://127.0.0.1:4174/bubble-star-game/`
and requires port 4174 to be free. It starts a game, opens settings and
checks that a refresh returns to the board. A failed CI smoke test saves
the HTML report, trace and screenshot for seven days.

Oxfmt follows the existing two-space, single-quote, semicolon-free style.
`pnpm run format:check` checks game source and CSS, unit and browser tests,
Node tooling, mini-game JSON, root tool configs, repository Markdown and
GitHub workflow YAML. Markdown code samples retain their original contents. `pnpm run format`
rewrites the same files. Upstream `.agents/skills/bm-*/` files retain their original format.
The pre-commit hook runs Oxlint, ESLint for React Refresh and Playwright,
Stylelint for CSS, then Oxfmt on matching staged files and re-stages fixes. Remaining
lint errors block the commit. Toolchain configuration changes also run
project-wide read-only format, lint and type checks. Review the staged diff
after automatic fixes. CI runs format checks on
the listed paths, Lint and type checks on every PR. Oxlint distinguishes Web, WeChat, Node and
test environments and reports obsolete disable directives.

Run `pnpm run hooks:install` after checkout. Use Conventional Commits such as
`fix(game): restore the board after reload`. The commit-msg hook validates the
message with commitlint. CI checks each non-merge commit from the PR base to
its head. A skipped required step blocks the final verification.

When upgrading tooling, update the lockfile with the pinned pnpm and run
`pnpm install --frozen-lockfile` and `pnpm run check:ci` from a clean checkout. Protected `main`
requires the GitHub Actions `verify` check and rebase merging through a PR.
Maintenance responsibilities, install-script decisions and lint exceptions
are recorded in [Engineering governance](docs/engineering-governance.md).

## 项目知识

本地知识使用 Basic Memory 0.24.1。安装 uv 并加入 PATH 后，在仓库根目录运行
`pnpm knowledge:setup`。它用 uv 准备独立的 Python 3.12 环境，安装指定版本、
下载索引模型并验证 MCP 和 SessionStart。首次安装需要网络，Python 传递依赖未完全锁定。
已有环境用 `pnpm knowledge:doctor` 复查。日常启动不会安装或升级，游戏开发与 CI 无需 Python。

项目标识是 `bubble-star-game`。在受信任的项目会话中，Codex 通过 `.codex/config.toml`
和 `.codex/hooks.json` 加载 MCP、SessionStart 和 PreCompact。新建或变更的项目钩子需要在
Codex CLI 的 `/hooks` 中逐项审阅并信任，详见[官方说明](https://learn.chatgpt.com/docs/hooks#review-and-trust-hooks)。
以实际工具列表及启动上下文确认加载。若首次看不到工具，按服务器名 `basic-memory` 重新发现。
手工调用使用 `pnpm knowledge:cli`。可审查的笔记位于 `docs/knowledge/`，
本机运行时与模型在 `~/.cache/bubble-star-game-memory/`，数据库和绑定按 worktree 路径隔离。
需要改缓存位置时为所有入口统一设置 `BUBBLE_STAR_MEMORY_CACHE`，不要复制绑定文件。

按[项目维护技能](.agents/skills/project-knowledge/SKILL.md)先查 MCP，检索不足时用
`pnpm knowledge:find 发布包 --limit 5`。默认只看现行候选，另可指定
`--scope pending`、`history` 或 `all`。改动后执行 `pnpm knowledge:check --since <起始提交>`。
起始提交必须是 HEAD 或其祖先。基点失效时改用已复核的祖先，无法确认时做全库复核并记录历史覆盖限制。
省略基点只检查工作区。全库及季度复核执行 `pnpm knowledge:check --all`，按各组的 `nextOffset` 继续分页。
扫描不更新复核基点。代码、AGENTS.md 和发布手册仍是依据，笔记只保存必要背景和来源，
不收录私钥、凭据或原始会话。见[复核记录](docs/engineering-governance.md#复核记录)及
[第三方说明](THIRD_PARTY_NOTICES.md)。

## WeChat Mini Game quick start

The Mini Game build and its normal CI gate do not require WeChat credentials:

```powershell
pnpm install --frozen-lockfile
pnpm run test:minigame
pnpm run build:minigame
pnpm run verify:minigame-build
```

The generated `dist/minigame` directory contains a standalone game project.
Without `WECHAT_MINIGAME_APP_ID`, its generated configuration uses
`touristappid`; that value is only a credential-free build template. Import the
directory as a game project in WeChat Developer Tools. Previewing or uploading
with a real account requires a registered WeChat Mini Game AppID.

The Web/PWA build and deployment commands remain unchanged and independent of
the Mini Game upload path. See the dedicated
[WeChat Mini Game release guide](docs/wechat-minigame-release.md) for account,
device-acceptance, credential, upload, review, and publication steps, and use
the [PWA / WeChat Mini Game UI parity acceptance matrix](docs/wechat-minigame-ui-parity-acceptance.md)
for reproducible two-size visual comparisons.

## One-time server preparation

The target is Debian 12 with an existing HTTPS Nginx server block for
`example.com`. Clone or copy this repository to the server, choose the
existing non-root account that GitHub Actions will use over SSH, and run the
bootstrap from the repository root:

```bash
sudo env DEPLOY_USER=deploy DEPLOY_APP_ROOT=/srv/example/your-game \
  NGINX_SNIPPET=/etc/nginx/snippets/apps/example-game.conf bash infra/deploy/server-bootstrap.sh
```

Replace the example account, dedicated application directory and snippet path with the values for your server. The script must run as
root. It installs missing runtime packages, prepares
`/srv/example/your-game/releases`, grants the deployment account ownership of
the application tree, installs the Nginx snippet, and validates Nginx. It does
not modify the existing HTTPS server block or reload Nginx.

As a one-time operator action, ensure the existing HTTPS `server` block
contains this wildcard include:

```nginx
include /etc/nginx/snippets/apps/*.conf;
```

Then validate and reload Nginx:

```bash
sudo nginx -t
sudo systemctl reload nginx
```

Keep this as a wildcard include rather than naming the game snippet directly.
Normal releases only switch files and symlinks under `/srv/example/your-game`;
they do not need root access, another Nginx edit, or a reload.

## GitHub repository Secrets

Set `PUBLIC_GAME_URL` as an Actions repository variable. When importing a repository
without its deployment history, set `WECHAT_INITIAL_VERSION` to the next unused release
version. Successful uploads take precedence over this setting.

Configure these five Actions repository Secrets:

- `DEPLOY_APP_ROOT` (the absolute application directory used for bootstrap)
- `DEPLOY_HOST`
- `DEPLOY_USER`
- `DEPLOY_SSH_KEY`
- `DEPLOY_KNOWN_HOSTS`

Do not put their values in this repository, workflow files, issue comments, or
chat. `DEPLOY_USER` must be the same account passed to the bootstrap.
`DEPLOY_SSH_KEY` is that account's private deployment key.
`DEPLOY_KNOWN_HOSTS` must contain the operator-approved host-key entry used for
strict SSH host verification.

## CI and deployment flow

Pull requests and `main` pushes run static checks, source and tooling tests,
both production builds, a Chromium smoke test, output and deployment checks,
and the remote lifecycle tests in `.github/workflows/ci.yml`.

For a same-repository push to `main`, CI then:

1. builds and verifies a release bound to the exact commit SHA;
2. uploads `bubble-star-game-release-<sha>` as a seven-day GitHub Actions
   artifact;
3. finishes before deployment begins.

The separate `.github/workflows/deploy.yml` workflow runs only after a
successful CI workflow for a same-repository `main` push. It checks out the
verified commit, downloads the artifact from that exact CI run, validates that
all four Secrets are present, writes temporary mode-`0600` SSH files, and
deploys the SHA-bound release. Temporary credentials are removed even if
deployment fails.

The server verifies the release manifest and file hashes before activation.
After activation it probes
`https://example.com/bubble-star-game/`; a successful response must
reference assets under `/bubble-star-game/assets/`.

## Releases and rollback

The deployment layout is:

```text
/srv/example/your-game/
├── releases/
│   └── <40-character-commit-sha>/
│       ├── release-manifest.json
│       └── web/
├── current  -> releases/<active-sha>
└── previous -> releases/<prior-active-sha>
```

Each verified release is immutable and named by its full commit SHA.
Activation atomically switches `current`; Nginx always serves
`current/web`. Before a new activation, `previous` is pointed at the last
installed active release.

If the production probe fails after a switch, deployment automatically
restores `current` to the former release and exits unsuccessfully. For an
operator-directed rollback, repoint `current` atomically to the installed
target held by `previous`, then run the same production HTTP probe. Do not
edit files inside a release or replace the manifest: deploy or select a
complete verified release instead. Cleanup preserves `current`, `previous`,
and one additional recent release.

## Troubleshooting

### CI fails

Open the failed CI step first, then reproduce its command locally. The standard
set is:

```powershell
pnpm install --frozen-lockfile
pnpm exec playwright install --only-shell chromium
pnpm run check:ci
```

A failed CI run does not produce a trusted deployment. Fix the source problem
and use a new normal `main` push; do not bypass the checks or construct an
artifact by hand.

### Deploy reports missing Secrets

The named `Validate deployment secrets` step reports which required Secret is
empty. Configure all four exact names in the target repository and rerun the
failed Deploy workflow while its verified artifact is still available. Never
print a Secret value while diagnosing it.

### SSH trust or authentication fails

Confirm that `DEPLOY_HOST` and `DEPLOY_USER` identify the bootstrapped account,
that its authorized key matches `DEPLOY_SSH_KEY`, and that
`DEPLOY_KNOWN_HOSTS` contains the currently operator-approved host key for the
same host spelling. Host-key rotation requires an operator to verify the new
fingerprint and update the Secret. Do not disable strict host-key checking and
do not add runtime `ssh-keyscan`.

### Release manifest verification fails

A SHA, size, digest, file-set, path, or symlink error means the downloaded
release is not the exact artifact CI verified. Do not edit the artifact or the
installed release. Re-run CI for the intended commit and deploy its newly
verified exact-SHA artifact.

### Nginx validation fails

Run `sudo nginx -t` and follow the reported file and line. Confirm that the
existing HTTPS server block has exactly one effective wildcard include for
`/etc/nginx/snippets/apps/*.conf` and that the committed game snippet is
installed at
`/etc/nginx/snippets/apps/example-game.conf`. The bootstrap restores the
previous game snippet if its validation fails; reload only after `nginx -t`
succeeds.

### Production returns 404

Check `PUBLIC_GAME_URL` including its trailing slash. On the server, verify that
`/srv/example/your-game/current` is a valid link to an installed SHA directory
and that `current/web/index.html` exists. Confirm that the wildcard include is
inside the active HTTPS server block and that Nginx was successfully reloaded
after the one-time setup. If the document loads but assets fail, inspect the
HTML: every JavaScript and CSS URL must begin with
`/bubble-star-game/assets/`, and those files must exist under
`current/web/assets/`.
