# Task 5 Report: Runner Upload, Bootstrap, and Nginx

## Status and scope

Task 5 was implemented from clean commit `ba93c54`. The change is limited to:

- `infra/deploy/deploy.sh`
- `infra/deploy/server-bootstrap.sh`
- `infra/nginx/bubble-star-game.conf`
- `scripts/verify-deploy.mjs`
- `package.json`
- this report

The Handy Stock deployment files were used only as structural references. The
Bubble Star Game implementation deliberately omits its Node runtime, API
proxy, service unit, privileged restart rules, and service control.

## RED

The verifier was written before the infrastructure files. The first run of:

```text
node scripts/verify-deploy.mjs --infra-only
```

exited 1 with `missing deployment file: Nginx snippet`. This demonstrated that
infra-only mode did not silently accept absent Task 5 files.

After the three infrastructure files existed, the first GREEN attempt also
failed because the bootstrap constructed its release path through a variable
and did not expose the exact `/srv/example/your-game/releases` invariant. The
implementation was corrected to declare and use that exact path; the verifier
was not weakened.

## GREEN implementation

- The Nginx file contains only the assets and SPA location snippets. Assets
  receive one-year immutable caching; the SPA receives `no-cache`, fallback to
  `/bubble-star-game/index.html`, and both locations set the required security
  headers.
- The bootstrap requires root, Debian 12, and an explicit existing deployment
  user. It installs only missing `nginx`, `jq`, `curl`, `tar`, and `coreutils`
  packages, owns the isolated application root as that user, installs only the
  application snippet, validates Nginx, and prints the wildcard include
  reminder. It neither edits an existing server block nor controls a service.
- The runner validates its two arguments, rejects a symlink release root,
  checks the canonical SHA, runs the committed release verifier, creates a
  trapped local archive, and uploads into a unique remotely created directory.
  SSH and SCP use batch mode, explicit identities, strict known-host checking,
  and a connection timeout. The EXIT trap preserves the deployment result
  while removing local and remote temporary data even after upload or
  activation failure.
- `DEPLOY_SSH_KEY` and `DEPLOY_KNOWN_HOSTS` remain workflow SSH-setup inputs;
  raw secret material is never added to the release or accepted by the runner.
  Normal verifier mode requires the workflow to reference all four exact
  repository Secrets.
- The verifier statically checks the critical shell and Nginx invariants and
  forbidden behavior. No extra shell test file was added because the brief
  permits these Task 5 structural checks in the verifier; direct shell runs
  additionally covered argument count, release directory, SHA, missing secret,
  and non-root bootstrap rejection.

Normal `npm run verify:deploy` currently exits 1 with
`missing deployment file: CI workflow`. This is intentional: only
`--infra-only` may skip the Task 6 workflow files.

## Fresh verification

```text
node scripts/verify-deploy.mjs --infra-only       exit 0
bash -n infra/deploy/deploy.sh                    exit 0
bash -n infra/deploy/server-bootstrap.sh          exit 0
deploy/bootstrap early rejection checks          exit 0
npm test                                         26/26 files, 223/223 tests
npm run test:release                             44 pass, 0 fail, 3 Windows skips
npm run build                                    exit 0
npm run verify:web-build                         verified 2 asset references
git diff --check                                 exit 0
```

## Concerns and next gates

- Task 6 workflows do not exist yet, so normal deployment verification is
  intentionally red and no repository Secrets have been exercised.
- Bootstrap was syntax-checked and its non-root path was exercised locally;
  package installation, ownership changes, snippet installation, and
  `nginx -t` require the target Debian 12 host.
- No SSH upload, remote activation, Nginx integration, or production HTTP
  deployment was performed. Task 5 must not be interpreted as production
  deployment success.

## Review Remediation (2026-07-24)

This pass started from clean Task 5 commit `28db150`.

### RED

The verifier was strengthened before either shell script changed. It strips
full-line shell/YAML comments before checking executable requirements and then
requires:

- four runtime deployment inputs: `DEPLOY_HOST`, `DEPLOY_USER`,
  `DEPLOY_IDENTITY_FILE`, and `DEPLOY_KNOWN_HOSTS_FILE`;
- real file validation, exact mode checks, and explicit identity/known-host
  SSH options;
- banner-safe remote path extraction and assignment of the validated path;
- a status-preserving, best-effort Nginx backup cleanup trap.

`node scripts/verify-deploy.mjs --infra-only` then exited 1 with
`missing Nginx backup cleanup trap`, proving that the old scripts did not
satisfy the new executable contract.

### GREEN

- `deploy.sh` now requires the four runtime values. The identity and
  known-hosts paths must each be regular non-symlink files with mode exactly
  `0600`.
- Every SSH and SCP call shares options that explicitly select the identity
  and user known-hosts file. `-F /dev/null` and
  `GlobalKnownHostsFile=/dev/null` prevent ambient SSH configuration and
  global host keys from satisfying deployment.
- Raw `DEPLOY_SSH_KEY` and `DEPLOY_KNOWN_HOSTS` remain Task 6 workflow
  secrets. That workflow must write them securely and pass the two resulting
  paths through the runtime variables.
- Remote directory creation output is captured separately; only its final
  line is considered, that line must match the SHA-bound `/tmp` pattern, and
  only then is it assigned to the cleanup-owned remote directory. This handles
  an informational banner before the command result without weakening path
  validation.
- The bootstrap installs its Nginx backup cleanup trap before creating a
  backup. The trap captures the original status, removes itself, attempts
  backup removal without replacing that status, and runs on success and every
  error path.
- Normal workflow secret checks also strip full-line YAML comments, so a
  commented secret name cannot satisfy Task 6 verification.

Updated direct shell checks cover missing runtime variables, nonexistent SSH
files, and non-`0600` files. The final verification result is:

```text
node scripts/verify-deploy.mjs --infra-only       exit 0
bash -n infra/deploy/deploy.sh                    exit 0
bash -n infra/deploy/server-bootstrap.sh          exit 0
updated deploy early rejection checks            exit 0
npm test                                         26/26 files, 223/223 tests
npm run test:release                             44 pass, 0 fail, 3 Windows skips
npm run build                                    exit 0
npm run verify:web-build                         verified 2 asset references
```
