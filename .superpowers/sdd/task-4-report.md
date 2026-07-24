# Task 4 Report: Atomic Remote Activation and Rollback

## Status

Complete. The original implementer produced the two scoped files and verified
the initial RED. After the original and first recovery agents stopped making
progress during Windows symlink adaptation, the controller preserved their
work, removed only their verified `.tmp-link-check/` scratch directory, ran
the completed test suite, and committed the two scoped files.

## RED

The first meaningful run of:

```powershell
& 'C:\Program Files\Git\bin\bash.exe' infra/deploy/remote-apply.test.sh
```

failed because `infra/deploy/remote-apply.sh` did not exist. An earlier
environment-only failure (`dirname`/`mktemp` absent from a non-login Git Bash
PATH) was corrected before accepting RED.

## Implementation

- Canonical 40-character lowercase SHA validation.
- Tar path validation and rejection of links.
- Extraction with `--no-same-owner --no-same-permissions`.
- Manifest SHA, size, digest, and exact payload-file-set verification through
  injectable `jq` and `curl` binaries.
- Same-SHA idempotence and conflicting-content rejection.
- Relative, atomic `current` and `previous` link updates.
- Production HTML probe requiring `/bubble-star-game/assets/`.
- Upgrade rollback and first-release failure cleanup.
- Retention of current, previous, and one older release.
- Incoming-stage cleanup through a trap.

The MINGW test harness enables `MSYS=winsymlinks:sys`, because this Windows
account cannot create native symlinks. This changes only test execution;
Debian production continues to use normal GNU/Linux symbolic links.

## Fresh GREEN Evidence

```powershell
& 'C:\Program Files\Git\bin\bash.exe' -n infra/deploy/remote-apply.sh
& 'C:\Program Files\Git\bin\bash.exe' -n infra/deploy/remote-apply.test.sh
& 'C:\Program Files\Git\bin\bash.exe' infra/deploy/remote-apply.test.sh
```

All syntax checks and lifecycle/security assertions passed. Expected rejection
output covered invalid SHA, conflicting same-SHA content, failed production
probes, unsafe archive traversal, archive links, payload size tampering, and
an extra file outside the manifest.

```powershell
npm test
```

Result: 26/26 files and 223/223 tests passed.

```powershell
npm run test:release
```

Result: 44 passed, 0 failed, and 3 Windows file-symlink skips.

`git diff --check` and `git diff --cached --check` both passed. The final
tracked worktree was clean after commit.

## Files and Commit

- `infra/deploy/remote-apply.sh`
- `infra/deploy/remote-apply.test.sh`

Commit:

`7d82a33 feat: activate static releases atomically`

## Concerns

The Windows harness uses MSYS sysfile symlinks because native symlink creation
returns `Operation not permitted`. GitHub Actions runs on Linux and therefore
exercises native symlink behavior.

## Review Remediation (2026-07-24)

### Scope and takeover state

This pass started from clean Task 4 commit `7d82a33`. The previously verified
worktree-root scratch directory `.tmp-link-check/` was confirmed absent before
editing. Only `infra/deploy/remote-apply.sh`,
`infra/deploy/remote-apply.test.sh`, and this appended report were changed.

### RED evidence

Each production change followed a focused regression test that failed against
the prior implementation:

- An unlisted `web/nested/release-manifest.json` was incorrectly accepted
  because payload discovery excluded that basename at every depth.
- A valid release archive with an appended FIFO was incorrectly activated
  because only links were rejected and FIFO nodes were invisible to the
  regular-file comparison.
- An injected existing-release comparison returning exit 2 with empty stdout
  was incorrectly treated as an identical retry.
- An injected retention `find` failure was hidden by process substitution and
  the deployment incorrectly returned success.
- An injected failure while atomically restoring `current` produced no
  rollback-specific diagnostic.

### GREEN changes

- Expected and actual payload lists now live outside the extraction stage;
  only the root `release-manifest.json` is excluded from payload comparison.
  Both listed and unlisted nested basename cases are covered.
- Tar metadata and the extracted stage allow only regular files and
  directories, rejecting links, FIFO, device, socket, and other special nodes.
- `DIFF_BIN`, `FIND_BIN`, and `MV_BIN` are injectable for isolated failure
  tests and retain `diff`, `find`, and `mv` production defaults.
- Existing-release identity checks use the comparison command's exit status;
  every non-zero status rejects the retry.
- Retention captures and validates the complete `find | sort | awk` pipeline
  before deletion. Deletion remains limited to direct children of `releases`
  whose names match the canonical 40-character lowercase SHA pattern.
- A failed rollback relink now reports `rollback failed` and exits without
  probing a release that was not restored. The separate old-release probe
  failure diagnostic is also covered, and the relink-failure test counts curl
  calls to prove no follow-up probe occurs.
- The digest fixture now mutates content without changing its byte length.
  Retention tests assert the exact three-SHA set, readable non-dangling
  `current` and `previous` links, preservation of a non-SHA sentinel, and the
  newest remaining third release.

The Windows-only harness setting remains `MSYS=winsymlinks:sys`; no Debian
production symlink semantics changed.

### Fresh verification

```text
bash -n infra/deploy/remote-apply.sh             exit 0
bash -n infra/deploy/remote-apply.test.sh        exit 0
bash infra/deploy/remote-apply.test.sh           exit 0
npm test                                         26/26 files, 223/223 tests
npm run test:release                             44 pass, 0 fail, 3 Windows skips
```

The remediation commit is created with this report; its SHA is recorded in the
final handoff because a commit cannot contain a stable reference to its own
hash.

## Follow-up Review Remediation (2026-07-24)

This pass started from clean review-fix commit `c198aee`.

### RED

- With rollback link creation routed to an injected `LN_BIN`, the old
  implementation ignored the injection and restored `current`; the regression
  test failed because `rollback failed` was absent.
- With an injected `MKTEMP_BIN`, the first deployment never called it; the
  regression test failed because no exclusively created scratch directory was
  recorded.

### GREEN

- `atomic_link` now explicitly checks removal of a stale temporary link,
  creation through `LN_BIN` (default `ln`), and replacement through `MV_BIN`
  (default `mv`). Every failure performs best-effort temporary-link cleanup
  and returns non-zero. The rollback `ln` failure test confirms that `current`
  remains on the failed new release, the diagnostic contains
  `rollback failed`, and only the initial probe occurs.
- Expected, actual, and retention scan lists now live in a unique sibling
  directory created exclusively by `mktemp -d`; no predictable ordinary list
  files are created directly under `APP_ROOT`.
- Ownership flags ensure the EXIT trap touches only the incoming stage and
  scratch directory successfully created by this process. A scratch-like
  foreign directory is preserved by the lifecycle test.
- EXIT cleanup captures the original status, attempts stage and scratch
  cleanup independently, ignores cleanup errors, removes its own trap, and
  exits with the original status. Tests cover normal incoming/scratch cleanup,
  scratch cleanup after injected incoming cleanup failure, preservation of
  the original digest error, and preservation of a successful deployment
  status when scratch cleanup fails.

### Fresh verification

```text
bash -n infra/deploy/remote-apply.sh             exit 0
bash -n infra/deploy/remote-apply.test.sh        exit 0
bash infra/deploy/remote-apply.test.sh           exit 0
npm test                                         26/26 files, 223/223 tests
npm run test:release                             44 pass, 0 fail, 3 Windows skips
git diff --check                                 exit 0
```
