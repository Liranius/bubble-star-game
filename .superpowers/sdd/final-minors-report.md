# Final Minor Review Fixes

## Scope

This follow-up closes the final two branch-review minor findings. Changes are
limited to:

- `scripts/verify-web-build.mjs`
- `scripts/verify-web-build.test.mjs`
- `infra/deploy/remote-apply.sh`
- `infra/deploy/remote-apply.test.sh`
- this report

## Minor 1: production asset-prefix completeness

### RED

A mixed fixture was added with a valid production JavaScript reference, valid
production stylesheet reference, and invalid same-origin
`/assets/bad.js` script. With the verifier unchanged:

```text
node --test scripts/verify-web-build.test.mjs
not ok - rejects a same-origin executable outside the production asset prefix
error: Missing expected rejection.
15 pass, 1 fail
```

This proved the old verifier filtered references by the production prefix
before deciding whether all same-origin executable/style references were
valid, so the bad script was silently ignored.

### GREEN

The verifier now identifies `script[src]` and stylesheet `link[href]`
references first. Cross-origin references remain outside the deployment
contract. Every same-origin executable/style reference must pass the existing
asset parser and use `/bubble-star-game/assets/`.

The initial implementation exposed a regression in error classification:
traversal and backslash cases were reported as prefix failures. Reusing the
existing parser in the preflight restored the raw path, query/fragment,
decoded traversal, encoded separator, NUL, and backslash safety semantics.

```text
node --test scripts/verify-web-build.test.mjs
16 pass, 0 fail
```

## Minor 2: remote manifest schema defense

The canonical Node manifest is an object with exactly
`schemaVersion`, `commitSha`, and `files`; schema version is `1`; the commit
SHA is 40 lowercase hexadecimal characters; and each file record has exactly
`path`, `size`, and `sha256`. Paths are strings, sizes are nonnegative safe
integers, and digests are 64 lowercase hexadecimal characters.

### RED

The remote lifecycle test added two valid tar archives:

- `schemaVersion: 2` with otherwise valid files;
- `schemaVersion: 1` with a file size encoded as a JSON string.

The test runs and accumulates both checks before failing. With
`remote-apply.sh` unchanged:

```text
FAIL: invalid schemaVersion must be rejected (archive was accepted)
FAIL: malformed manifest record must be rejected (archive was accepted)
FAIL: 2 manifest schema fixtures were not rejected
```

### GREEN

Before reading the commit SHA or streaming file records,
`remote-apply.sh` now runs one explicit `jq -e` schema query. It validates the
exact object keys, schema version, commit-SHA type/pattern, files array, exact
record keys, path type, nonnegative safe-integer size, and digest
type/pattern. Failure exits with `release manifest schema mismatch`.

Normal test manifests now use schema version 1. The fake `jq` normalizes and
supports the same query, using JavaScript `Number.isSafeInteger` for the
canonical size constraint.

```text
Git Bash infra/deploy/remote-apply.test.sh
remote-apply lifecycle and security tests passed
```

## Final verification

```text
node --test scripts/verify-web-build.test.mjs       16 pass, 0 fail
Git Bash infra/deploy/remote-apply.test.sh          exit 0
npm test                                           26/26 files, 223/223 tests
npm run test:release                               45 pass, 0 fail, 3 Windows skips
npm run build                                      exit 0
npm run verify:web-build                           verified 2 asset references
npm run verify:deploy                              exit 0
git diff --check                                   exit 0
```

## Concerns

- The remote lifecycle suite exercises the schema query through its
  deterministic fake `jq`; the query uses standard jq 1.6 operators available
  on the required Debian 12 target.
- No live SSH, Nginx, GitHub Actions, or production deployment occurred in
  this local review follow-up.
