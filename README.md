# Bubble Star Game

Bubble Star Game is a browser-based physics puzzle. Drop colorful bubble
stars, combine matching colors and tiers, build combos, and keep the stack
below the danger line. The game runs entirely in the browser.

The first-visit marker, settings, and high score are stored in browser
`localStorage`. They persist across refreshes for the same browser profile and
origin, but they are not synced to an account or shared between development
and production origins. Clearing site data removes them.

The planned, fixed production URL (after the first successful deployment) is:
[https://example.com/bubble-star-game/](https://example.com/bubble-star-game/)

## Local development

Node.js `24.17.0` is the CI version. Install exactly the locked dependencies:

```powershell
npm ci
```

Run the local development server on port 5174:

```powershell
npm run dev
```

For the repository's configured LAN address (`127.0.0.1:5173`), run:

```powershell
npm run dev:lan
```

`npm run dev` and `npm run dev:lan` use Vite's root base `/`; open the root URL
printed by Vite. Production builds, Vite preview, and the deployed site use
the `/bubble-star-game/` base.

Run the source tests and create a production build:

```powershell
npm test
npm run build
```

The production files are written to `dist/`. To validate their paths and asset
references as CI does:

```powershell
npm run verify:web-build
```

## WeChat Mini Game quick start

The Mini Game build and its normal CI gate do not require WeChat credentials:

```powershell
npm ci
npm run test:minigame
npm run build:minigame
npm run verify:minigame-build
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
sudo env DEPLOY_USER=deploy bash infra/deploy/server-bootstrap.sh
```

Replace `deploy` with the actual deployment account. The script must run as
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

Configure these four Actions repository Secrets:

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

Pull requests and `main` pushes run the source tests, release tests, production
build, web-output checks, deployment checks, and remote lifecycle/security
tests in `.github/workflows/ci.yml`.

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
npm ci
npm test
npm run test:release
npm run build
npm run verify:web-build
npm run verify:deploy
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
`/etc/nginx/snippets/example-game.conf`. The bootstrap restores the
previous game snippet if its validation fails; reload only after `nginx -t`
succeeds.

### Production returns 404

Check the fixed URL including its trailing slash. On the server, verify that
`/srv/example/your-game/current` is a valid link to an installed SHA directory
and that `current/web/index.html` exists. Confirm that the wildcard include is
inside the active HTTPS server block and that Nginx was successfully reloaded
after the one-time setup. If the document loads but assets fail, inspect the
HTML: every JavaScript and CSS URL must begin with
`/bubble-star-game/assets/`, and those files must exist under
`current/web/assets/`.
