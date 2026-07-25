# Release manifest test-scope correction

## Problem

The release workflow calls `writeReleaseManifest()` once, serially, from
`scripts/build-release.mjs`. Three unit tests additionally require multiple
writers to update the same release directory concurrently. That unsupported
requirement exposes a POSIX rename race and blocks CI, even though the
production workflow never creates concurrent writers.

## Design

- Remove the concurrent-writer requirement from the release-manifest tests.
- Keep coverage for root-path normalization, but perform the equivalent path
  calls sequentially.
- Keep the existing sequential rewrite/idempotency coverage.
- Do not change `scripts/release-manifest.mjs`, the manifest format, release
  build behavior, deployment workflow, or security checks.

## Verification

The corrected tests must pass on the project’s supported platforms. Run the
focused release-manifest tests, the full source and release suites, production
build, deployment verification, and web-build verification before pushing.
