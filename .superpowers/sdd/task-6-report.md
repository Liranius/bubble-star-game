# Task 6 Report: Exact Successful CI Artifact Deployment

## Status and scope

Task 6 was implemented from clean commit `f54d10c`. The change is limited to:

- `.github/workflows/ci.yml`
- `.github/workflows/deploy.yml`
- `scripts/verify-deploy.mjs`
- this report

The Handy Stock workflows were used as a structural reference for the
`workflow_run` trust boundary. The Bubble Star Game workflows use npm and a
static release directory and include no API/runtime behavior.

## RED

Normal deployment verification was extended before either workflow existed.
The new assertions cover:

- exact workflow triggers, permissions, concurrency, action versions, Node
  version, npm commands, shell checks, and same-repository release gates;
- exact SHA-bound artifact names, upload retention, checkout SHA, CI run ID,
  and artifact download;
- all four repository Secrets, the named preflight, two runner-temp credential
  files, mode `0600`, Task 5 runtime path variables, and `always()` cleanup;
- rejection of unsafe SSH host discovery/options and raw key/known-hosts
  secrets in the deploy step.

`npm run verify:deploy` then exited 1 with
`missing deployment file: CI workflow`.

## Review hardening RED

The review follow-up first strengthened only `scripts/verify-deploy.mjs`.
Named workflow steps must now appear exactly once and are checked within their
own step blocks. The deploy job is extracted from the exact `jobs.deploy` line
to the next same-indentation job (or EOF), and its unique job-level `if` must
contain all four trust gates. Checkout, artifact download, secret preflight,
release upload, and release gates are likewise enforced in their local blocks,
so unrelated text elsewhere in a workflow cannot satisfy those contracts.

With the workflows otherwise unchanged, `npm run verify:deploy` exited 1 with:

```text
Error: missing release upload contract include-hidden-files: true
```

This is required because `upload-artifact@v7` excludes hidden files and files
under hidden directories by default, while the release root is
`.artifacts/release`.

## GREEN implementation

### CI

- Triggers are exactly `main` pushes and pull requests.
- Top-level permissions are only `contents: read`; stale work for the same ref
  is cancelled.
- Checkout and Node setup use v6, Node is pinned to `24.17.0`, and dependency
  installation uses `npm ci`.
- Every event runs source tests, release tests, production build, web-build
  verification, normal deployment verification, shell syntax checks, and the
  remote lifecycle/security test.
- Only a same-repository `main` push builds a release with
  `RELEASE_SHA=${{ github.sha }}`, verifies it, and uploads
  `bubble-star-game-release-${{ github.sha }}` for seven days. The upload
  explicitly sets `include-hidden-files: true` so the `.artifacts` release
  directory is not omitted.

### Deploy

- The only trigger is completion of CI. The job additionally requires success,
  an originating push, `main`, and the same repository.
- Permissions are exactly `contents: read` and `actions: read`; production
  deployment is serialized and never cancels an in-progress deployment.
- Checkout uses `workflow_run.head_sha`; artifact download uses the matching
  SHA name and exact `workflow_run.id`.
- A named preflight fails clearly when any of `DEPLOY_HOST`, `DEPLOY_USER`,
  `DEPLOY_SSH_KEY`, or `DEPLOY_KNOWN_HOSTS` is empty.
- Raw key and known-hosts secrets are written only in the SSH setup step to two
  ordinary runner-temp files. Both are explicitly mode `0600` and their paths
  are exposed as step outputs.
- The deploy step receives host/user plus only
  `DEPLOY_IDENTITY_FILE`/`DEPLOY_KNOWN_HOSTS_FILE`; raw SSH secrets are not in
  that step. An `always()` step removes both credential files.

The verifier strips full-line and trailing YAML comments before checking these
contracts. It also requires exact trigger/concurrency/permission blocks,
rejects job-level permission overrides, requires a unique deploy job condition,
and checks the same-repository main-push gate separately on both release build
and upload steps. Named checkout, download, preflight, upload, SSH setup,
runtime deploy, and cleanup steps must be unique and satisfy their contracts
locally.

## Fresh verification

```text
npm run verify:deploy                              exit 0
node scripts/verify-deploy.mjs --infra-only        exit 0
Git Bash -n deploy/bootstrap/remote scripts        exit 0
Git Bash infra/deploy/remote-apply.test.sh          exit 0
npm test                                          26/26 files, 223/223 tests
npm run test:release                              44 pass, 0 fail, 3 Windows skips
npm run build                                     exit 0
npm run verify:web-build                          verified 2 asset references
git diff --check                                  exit 0
```

## Concerns and next gates

- The workflow files were verified statically and through the repository's
  local commands; they have not yet executed on GitHub Actions.
- Repository Secrets are not configured or exercised here. A missing secret
  will intentionally fail the named preflight.
- No server bootstrap, SSH upload, production Nginx integration, or production
  HTTP deployment occurred. Task 6 is not production deployment success.
