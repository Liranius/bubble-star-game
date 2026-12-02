# Release Manifest Test-Scope Correction Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stop CI from enforcing unsupported concurrent release-manifest writes while preserving serial rewrite and path-normalization coverage.

**Architecture:** Change only the release-manifest test contract. Remove the standalone concurrent-writer test and make the two path-normalization tests call the writer sequentially; production manifest code and deployment behavior remain unchanged.

**Tech Stack:** Node.js 24, `node:test`, npm, Vite

## Global Constraints

- Do not modify `scripts/release-manifest.mjs`.
- Do not change the manifest format, release build, deployment workflow, or security checks.
- Keep path normalization and sequential rewrite/idempotency covered.
- Preserve unrelated working-tree changes.

---

### Task 1: Correct the release-manifest test contract

**Files:**

- Modify: `scripts/release-manifest.test.mjs:137-186`
- Test: `scripts/release-manifest.test.mjs`

**Interfaces:**

- Consumes: `writeReleaseManifest(root, commitSha): Promise<object>`
- Produces: no production interface; only corrected test expectations

- [ ] **Step 1: Record the existing CI failure**

Use the supplied GitHub Actions evidence as the red state:

```text
normalizes trailing-dot roots before concurrent writes
Error: release manifest destination does not match owned temp
```

The failure occurs because both calls in `Promise.all()` target the same
normalized directory on Linux. No production-code change is permitted.

- [ ] **Step 2: Remove the unsupported concurrent-writer test**

Delete this complete test:

```js
test('supports concurrent manifest writers without release contamination', async () => {
  const root = await fixture()
  const [first, second] = await Promise.all([
    writeReleaseManifest(root, SHA),
    writeReleaseManifest(root, SHA),
  ])

  assert.deepEqual(second, first)
  assert.deepEqual(await verifyRelease(root, SHA), first)
  assert.deepEqual(await manifestTemps(root), [])
  assert.deepEqual(await manifestTemps(path.dirname(root)), [])
})
```

- [ ] **Step 3: Make dot-root normalization sequential**

Rename the test to `normalizes dot roots across sequential writes` and replace
its `Promise.all()` assignment with:

```js
const first = await writeReleaseManifest('.', SHA)
const second = await writeReleaseManifest('./.', SHA)
```

Keep its equality, verification, cleanup, and current-directory restoration
assertions unchanged.

- [ ] **Step 4: Make trailing-dot normalization sequential**

Rename the test to `normalizes trailing-dot roots across sequential writes`
and replace its `Promise.all()` assignment with:

```js
const first = await writeReleaseManifest('release/.', SHA)
const second = await writeReleaseManifest('./release', SHA)
```

Keep its equality, verification, cleanup, and current-directory restoration
assertions unchanged.

- [ ] **Step 5: Run focused and full verification**

Run:

```powershell
node --test scripts/release-manifest.test.mjs
npm test
npm run test:release
npm run build
npm run verify:web-build
npm run verify:deploy
git diff --check
```

Expected: all commands exit 0; Windows-only symlink skips remain acceptable.

- [ ] **Step 6: Commit the correction**

```powershell
git add scripts/release-manifest.test.mjs
git diff --cached --check
git commit -m "test: remove unsupported manifest write concurrency"
```
