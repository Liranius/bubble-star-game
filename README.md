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

The project adopts the React + Vite single-package guidance from
`ai-workflow-research` (v1.14). The Web/PWA and WeChat targets share one
pnpm lockfile. Run the following commands from the repository root.

| Command                  | Scope                                                                                                                                      |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `pnpm run check:static`  | Oxfmt, Oxlint, and strict TypeScript project checks. Includes the app, both Vite configs, mini-game runtime, unit tests, and Playwright.   |
| `pnpm run check`         | Static checks, Vitest, every `scripts/*.test.mjs` suite, both production builds, output verification, and deployment configuration checks. |
| `pnpm run check:ci`      | Runs `check` and exercises the built Web game in Chromium. GitHub Actions also runs the Bash deployment lifecycle suite on Linux.          |
| `pnpm run test:e2e`      | Builds the Web game and runs the browser smoke test alone.                                                                                 |
| `pnpm run hooks:install` | Installs Lefthook in the current Git checkout.                                                                                             |

Install the Playwright browser once with `pnpm exec playwright install --only-shell chromium`.
The test starts its own preview at `http://127.0.0.1:4174/bubble-star-game/`
and requires port 4174 to be free. It starts a game, opens settings and
checks that a refresh returns to the board. A failed CI smoke test saves
the HTML report, trace and screenshot for seven days.

Oxfmt follows the existing two-space, single-quote, semicolon-free style.
`pnpm run format:check` checks game source and CSS, unit and browser tests,
Node tooling, mini-game JSON, root tool configs, repository Markdown and
GitHub workflow YAML. Markdown code samples retain their original contents. `pnpm run format`
rewrites the same files. The pre-commit hook applies Oxlint fixes to matching
staged code, then formats the staged files and re-stages the fixes. Remaining
lint errors block the commit. Toolchain configuration changes also run
project-wide read-only format, lint and type checks. Review the staged diff
after automatic fixes. CI runs format checks on
the listed paths, Lint and type checks on every PR. Oxlint distinguishes Web, WeChat, Node and
test environments and reports obsolete disable directives.

When upgrading tooling, update the lockfile with the pinned pnpm and run
`pnpm install --frozen-lockfile` and `pnpm run check:ci` from a clean checkout. Protected `main`
requires the GitHub Actions `verify` check and rebase merging through a PR.
Maintenance responsibilities, install-script decisions and lint exceptions
are recorded in [Engineering governance](docs/engineering-governance.md).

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
