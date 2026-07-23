# Static Artifact Deployment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Publish Bubble Star Game at `https://example.com/bubble-star-game/` through verified GitHub Actions artifacts and an atomic SSH deployment to the existing Debian/Nginx server.

**Architecture:** Vite builds the SPA for the `/bubble-star-game/` production base while preserving root-based local development. CI tests the repository, constructs a content-addressed static release, and uploads it under the exact commit SHA; a separate workflow consumes only that successful same-repository `main` artifact and atomically switches an Nginx-backed release symlink with rollback on failed production probing.

**Tech Stack:** Node.js 24.17.0, npm, Vite 8, Vitest 4, GitHub Actions, Bash, OpenSSH, `tar`, `jq`, `sha256sum`, Debian 12, Nginx.

## Global Constraints

- Production URL is exactly `https://example.com/bubble-star-game/`.
- Production Vite base is exactly `/bubble-star-game/`; development base remains `/`.
- GitHub remote is exactly `https://github.com/OWNER/bubble-star-game.git`.
- The integration branch becomes `main`; preserve and merge the remote `LICENSE` commit without force-pushing.
- CI deploys only the exact successful same-repository `main` push artifact.
- Required repository Secrets are exactly `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`, and `DEPLOY_KNOWN_HOSTS`.
- SSH host verification may not use `ssh-keyscan` or `StrictHostKeyChecking=no`.
- Server state lives under `/srv/example/your-game`; it must not depend on Handy Stock's runtime, service, ports, or release directory.
- The server runs no Bubble Star Game Node process, package manager, API, or systemd unit.
- Daily artifact deployment does not modify or reload Nginx.
- Releases are named by a 40-character lowercase Git SHA and retain current, previous, and one older release.
- Existing gameplay, browser storage, local development commands, and LAN binding remain unchanged.
- The untracked `resume` entry is user-owned: do not read, modify, stage, commit, or remove it.
- Do not claim production deployment success until bootstrap, Secrets, Deploy, production HTTP, asset, fallback, and mobile smoke checks all pass.

---

## Planned File Structure

### Create

- `.github/workflows/ci.yml` — verify source and upload one exact-SHA static release.
- `.github/workflows/deploy.yml` — consume the successful CI artifact and deploy it through SSH.
- `scripts/release-manifest.mjs` — validate SHAs, enumerate release files, hash payloads, write and verify the manifest.
- `scripts/release-manifest.test.mjs` — exercise valid, tampered, malformed, and escaping manifests.
- `scripts/build-release.mjs` — create `.artifacts/release/{web,tools,release-manifest.json}`.
- `scripts/verify-release.mjs` — CLI wrapper for release verification.
- `scripts/verify-web-build.mjs` — inspect the actual built HTML and referenced local assets.
- `scripts/verify-deploy.mjs` — statically assert workflow, Nginx, and SSH safety invariants.
- `infra/nginx/bubble-star-game.conf` — isolated static SPA Nginx location.
- `infra/deploy/server-bootstrap.sh` — one-time root setup for directory ownership, jq, and Nginx snippet.
- `infra/deploy/deploy.sh` — runner-side verification, packing, upload, and remote invocation.
- `infra/deploy/remote-apply.sh` — safe extraction, verification, atomic switch, probe, rollback, and cleanup.
- `infra/deploy/remote-apply.test.sh` — isolated release lifecycle tests with fake curl and jq.
- `README.md` — project, development, deployment, first-time setup, and troubleshooting documentation.

### Modify

- `vite.config.ts` — command-aware production base.
- `src/viteConfig.test.ts` — test build and serve bases by evaluating the exported config.
- `package.json` — release and deployment verification scripts.
- `.gitignore` — ignore `.artifacts/`.

## Task 1: Make the Production Build Subpath-Aware

**Files:**

- Create: `src/viteConfig.test.ts`
- Modify: `vite.config.ts`

**Interfaces:**

- Produces: build and preview config `base === '/bubble-star-game/'`.
- Produces: serve config `base === '/'`.
- Preserves: the existing React plugin and Vitest CSS/jsdom/setup configuration.

- [ ] **Step 1: Write the failing config test**

Create `src/viteConfig.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import type { ConfigEnv } from 'vite'
import config from '../vite.config'

const resolveConfig = async (
  command: ConfigEnv['command'],
  isPreview = false,
) => {
  if (typeof config !== 'function') {
    throw new Error('expected a command-aware Vite config')
  }
  return await config({
    command,
    mode: command === 'build' ? 'production' : 'development',
    isSsrBuild: false,
    isPreview,
  })
}

describe('vite deployment base', () => {
  it('builds production assets under the deployed subpath', async () => {
    expect((await resolveConfig('build')).base).toBe('/bubble-star-game/')
  })

  it('keeps local development at the origin root', async () => {
    expect((await resolveConfig('serve')).base).toBe('/')
  })

  it('serves the production preview from the deployed subpath', async () => {
    expect((await resolveConfig('serve', true)).base).toBe('/bubble-star-game/')
  })
})
```

- [ ] **Step 2: Run the focused test and verify RED**

Run:

```powershell
npm test -- src/viteConfig.test.ts
```

Expected: FAIL because the current exported config is an object rather than a callable command-aware config.

- [ ] **Step 3: Implement the minimal command-aware config**

Replace `vite.config.ts` with:

```ts
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/bubble-star-game/' : '/',
  plugins: [react()],
  test: {
    css: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
  },
}))
```

- [ ] **Step 4: Run focused and full tests**

Run:

```powershell
npm test -- src/viteConfig.test.ts
npm test
npm run build
Select-String -Path dist/index.html -SimpleMatch '/bubble-star-game/assets/'
```

Expected: 3 focused tests pass; the full suite passes; build succeeds; built HTML contains `/bubble-star-game/assets/`.

- [ ] **Step 5: Commit**

```powershell
git add vite.config.ts src/viteConfig.test.ts
git commit -m "feat: build game for production subpath"
```

## Task 2: Create and Verify Content-Addressed Releases

**Files:**

- Create: `scripts/release-manifest.mjs`
- Create: `scripts/release-manifest.test.mjs`
- Create: `scripts/verify-release.mjs`
- Modify: `package.json`

**Interfaces:**

- Produces: `validateCommitSha(value: string): string`.
- Produces: `writeReleaseManifest(root: string, commitSha: string): Promise<object>`.
- Produces: `verifyRelease(root: string, expectedSha: string): Promise<object>`.
- Manifest schema:

```ts
type ReleaseManifest = {
  schemaVersion: 1
  commitSha: string
  files: Array<{ path: string; size: number; sha256: string }>
}
```

- [ ] **Step 1: Write failing manifest tests**

Create `scripts/release-manifest.test.mjs` with Node's test runner. The test must:

```js
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  validateCommitSha,
  verifyRelease,
  writeReleaseManifest,
} from './release-manifest.mjs'

const SHA = 'a'.repeat(40)

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'bubble-release-'))
  await mkdir(path.join(root, 'web', 'assets'), { recursive: true })
  await mkdir(path.join(root, 'tools'), { recursive: true })
  await writeFile(
    path.join(root, 'web', 'index.html'),
    '<script src="/bubble-star-game/assets/app.js"></script>',
  )
  await writeFile(path.join(root, 'web', 'assets', 'app.js'), 'ok')
  await writeFile(path.join(root, 'tools', 'verify-release.mjs'), 'export {}')
  return root
}

test('accepts only canonical commit SHAs', () => {
  assert.equal(validateCommitSha(SHA), SHA)
  for (const value of ['main', '../main', 'A'.repeat(40), 'a'.repeat(39)]) {
    assert.throws(() => validateCommitSha(value), /40 lowercase/)
  }
})

test('writes and verifies a deterministic release manifest', async () => {
  const root = await fixture()
  const written = await writeReleaseManifest(root, SHA)
  const verified = await verifyRelease(root, SHA)
  assert.deepEqual(verified, written)
  assert.deepEqual(
    written.files.map(({ path: filePath }) => filePath),
    ['tools/verify-release.mjs', 'web/assets/app.js', 'web/index.html'],
  )
})

test('rejects a payload changed after manifest creation', async () => {
  const root = await fixture()
  await writeReleaseManifest(root, SHA)
  await writeFile(path.join(root, 'web', 'assets', 'app.js'), 'tampered')
  await assert.rejects(() => verifyRelease(root, SHA), /manifest mismatch/)
})

test('rejects an escaping path injected into the manifest', async () => {
  const root = await fixture()
  await writeReleaseManifest(root, SHA)
  const manifestPath = path.join(root, 'release-manifest.json')
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  manifest.files[0].path = '../outside'
  await writeFile(manifestPath, JSON.stringify(manifest))
  await assert.rejects(() => verifyRelease(root, SHA), /safe relative path/)
})
```

- [ ] **Step 2: Run the Node tests and verify RED**

Run:

```powershell
node --test scripts/release-manifest.test.mjs
```

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `release-manifest.mjs`.

- [ ] **Step 3: Implement the manifest module**

Create `scripts/release-manifest.mjs` with these exact rules:

```js
import { createHash } from 'node:crypto'
import { lstat, readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const SHA_PATTERN = /^[0-9a-f]{40}$/
const MANIFEST_NAME = 'release-manifest.json'

export function validateCommitSha(value) {
  if (!SHA_PATTERN.test(value)) {
    throw new Error('release SHA must be 40 lowercase hexadecimal characters')
  }
  return value
}

function assertSafeRelativePath(value) {
  const segments = value.split('/')
  if (
    value.length === 0
    || value.startsWith('/')
    || value.includes('\\')
    || segments.some(segment => segment === '' || segment === '.' || segment === '..')
  ) {
    throw new Error(`manifest path is not a safe relative path: ${value}`)
  }
}

async function sha256(filePath) {
  return createHash('sha256').update(await readFile(filePath)).digest('hex')
}

async function listFiles(root, relative = '') {
  const directory = path.join(root, ...relative.split('/').filter(Boolean))
  const entries = await readdir(directory, { withFileTypes: true })
  const files = []
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const next = relative ? `${relative}/${entry.name}` : entry.name
    if (next === MANIFEST_NAME) continue
    const absolute = path.join(root, ...next.split('/'))
    const metadata = await lstat(absolute)
    if (metadata.isSymbolicLink()) {
      throw new Error(`release may not contain symbolic links: ${next}`)
    }
    if (metadata.isDirectory()) {
      files.push(...await listFiles(root, next))
    } else if (metadata.isFile()) {
      assertSafeRelativePath(next)
      files.push({ path: next, size: metadata.size, sha256: await sha256(absolute) })
    } else {
      throw new Error(`release contains unsupported entry: ${next}`)
    }
  }
  return files
}

export async function writeReleaseManifest(root, commitSha) {
  const manifest = {
    schemaVersion: 1,
    commitSha: validateCommitSha(commitSha),
    files: await listFiles(root),
  }
  await writeFile(
    path.join(root, MANIFEST_NAME),
    `${JSON.stringify(manifest, null, 2)}\n`,
  )
  return manifest
}

export async function verifyRelease(root, expectedSha) {
  const expected = validateCommitSha(expectedSha)
  const manifest = JSON.parse(
    await readFile(path.join(root, MANIFEST_NAME), 'utf8'),
  )
  if (
    manifest.schemaVersion !== 1
    || manifest.commitSha !== expected
    || !Array.isArray(manifest.files)
  ) {
    throw new Error('release manifest metadata mismatch')
  }
  for (const record of manifest.files) {
    assertSafeRelativePath(record.path)
    if (
      !Number.isSafeInteger(record.size)
      || record.size < 0
      || !/^[0-9a-f]{64}$/.test(record.sha256)
    ) {
      throw new Error(`invalid manifest record: ${record.path}`)
    }
  }
  const actual = {
    schemaVersion: 1,
    commitSha: expected,
    files: await listFiles(root),
  }
  if (JSON.stringify(actual) !== JSON.stringify(manifest)) {
    throw new Error('release manifest mismatch')
  }
  const paths = new Set(actual.files.map(record => record.path))
  if (!paths.has('web/index.html') || !paths.has('tools/verify-release.mjs')) {
    throw new Error('release layout is incomplete')
  }
  return manifest
}
```

- [ ] **Step 4: Create the verification CLI**

Create `scripts/verify-release.mjs`:

```js
import { resolve } from 'node:path'
import { verifyRelease } from './release-manifest.mjs'

const [root, expectedSha] = process.argv.slice(2)
if (!root || !expectedSha) {
  throw new Error('usage: node scripts/verify-release.mjs <release-root> <sha>')
}
await verifyRelease(resolve(root), expectedSha)
console.log(`release ${expectedSha} is valid`)
```

- [ ] **Step 5: Add and run the release test script**

Add to `package.json`:

```json
"test:release": "node --test scripts/release-manifest.test.mjs"
```

Run:

```powershell
npm run test:release
npm test
```

Expected: all manifest tests and all Vitest tests pass.

- [ ] **Step 6: Commit**

```powershell
git add package.json scripts/release-manifest.mjs scripts/release-manifest.test.mjs scripts/verify-release.mjs
git commit -m "feat: verify static release manifests"
```

## Task 3: Build and Inspect a Portable Static Artifact

**Files:**

- Create: `scripts/build-release.mjs`
- Create: `scripts/verify-web-build.mjs`
- Modify: `package.json`
- Modify: `.gitignore`

**Interfaces:**

- Consumes: a successful `dist/` build and `RELEASE_SHA`.
- Produces: `.artifacts/release/{web,tools,release-manifest.json}`.
- Produces: `npm run build:release` and `npm run verify:web-build`.

- [ ] **Step 1: Write the web-build verifier**

Create `scripts/verify-web-build.mjs`:

```js
import { access, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const root = resolve(process.argv[2] ?? 'dist')
const html = await readFile(resolve(root, 'index.html'), 'utf8')
const matches = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
  .map(match => match[1])
  .filter(value => value.startsWith('/bubble-star-game/assets/'))

if (matches.length < 2) {
  throw new Error('built HTML must reference JS and CSS under /bubble-star-game/assets/')
}
for (const assetUrl of matches) {
  const relative = assetUrl.replace('/bubble-star-game/', '')
  await access(resolve(root, relative))
}
console.log(`verified ${matches.length} deployed asset references`)
```

- [ ] **Step 2: Create the release builder**

Create `scripts/build-release.mjs`:

```js
import { access, cp, mkdir, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { validateCommitSha, verifyRelease, writeReleaseManifest } from './release-manifest.mjs'

const sha = validateCommitSha(process.env.RELEASE_SHA ?? '')
const source = resolve('dist')
const root = resolve('.artifacts/release')
await access(resolve(source, 'index.html'))
await rm(root, { recursive: true, force: true })
await mkdir(resolve(root, 'tools'), { recursive: true })
await cp(source, resolve(root, 'web'), { recursive: true })
await Promise.all([
  cp(resolve('scripts/release-manifest.mjs'), resolve(root, 'tools/release-manifest.mjs')),
  cp(resolve('scripts/verify-release.mjs'), resolve(root, 'tools/verify-release.mjs')),
])
await writeReleaseManifest(root, sha)
await verifyRelease(root, sha)
console.log(`release ${sha} is ready at ${root}`)
```

- [ ] **Step 3: Add scripts and ignore generated artifacts**

Add to `package.json`:

```json
"verify:web-build": "node scripts/verify-web-build.mjs dist",
"build:release": "node scripts/build-release.mjs"
```

Add to `.gitignore`:

```gitignore
.artifacts/
```

- [ ] **Step 4: Run the real build/release integration**

Run:

```powershell
npm run build
npm run verify:web-build
$env:RELEASE_SHA = git rev-parse HEAD
npm run build:release
node scripts/verify-release.mjs .artifacts/release $env:RELEASE_SHA
Remove-Item Env:RELEASE_SHA
```

Expected: build succeeds, at least the JS and CSS asset references resolve, and the release verifies under the current commit SHA.

- [ ] **Step 5: Commit**

```powershell
git add .gitignore package.json scripts/build-release.mjs scripts/verify-web-build.mjs
git commit -m "feat: build portable static releases"
```

## Task 4: Implement Atomic Remote Activation and Rollback

**Files:**

- Create: `infra/deploy/remote-apply.sh`
- Create: `infra/deploy/remote-apply.test.sh`

**Interfaces:**

- CLI: `bash remote-apply.sh <archive.tar.gz> <40-char-sha>`.
- Environment: `APP_ROOT` defaults to `/srv/example/your-game`.
- Environment: `PRODUCTION_URL` defaults to the fixed production URL.
- Environment: `CURL_BIN` and `JQ_BIN` default to `curl` and `jq` for isolated tests.

- [ ] **Step 1: Write the failing lifecycle shell test**

Create `infra/deploy/remote-apply.test.sh`. It must:

1. create a temporary `APP_ROOT`;
2. create two release archives with valid `release-manifest.json`;
3. put fake `curl` and fake `jq` executables first on `PATH`;
4. assert first deployment creates `current`;
5. assert the second deployment moves the first target to `previous`;
6. set `FAIL_SHA` to the third release, assert deployment fails, and assert
   `current` returns to the second release;
7. deploy enough releases to assert only three release directories remain;
8. remove the temporary directory through `trap`.

The fake curl must read `$APP_ROOT/current/web/index.html`, fail when the
current target basename equals `$FAIL_SHA`, and otherwise print the HTML. The
fake jq must support only the production queries used by `remote-apply.sh`:
`.commitSha` and `.files[] | [.path,.size,.sha256] | @tsv`, implemented with
the available Node executable.

- [ ] **Step 2: Run the test and verify RED**

Run:

```powershell
& 'C:\Program Files\Git\bin\bash.exe' infra/deploy/remote-apply.test.sh
```

Expected: FAIL because `remote-apply.sh` does not exist.

- [ ] **Step 3: Implement strict archive and manifest validation**

Create `infra/deploy/remote-apply.sh` with `set -euo pipefail` and these
concrete checks before activation:

```bash
sha_pattern='^[0-9a-f]{40}$'
[[ "${2:-}" =~ $sha_pattern ]] || {
  echo "release SHA must be 40 lowercase hexadecimal characters" >&2
  exit 1
}
archive=$1
sha=$2
app_root=${APP_ROOT:-/srv/example/your-game}
production_url=${PRODUCTION_URL:-https://example.com/bubble-star-game/}
curl_bin=${CURL_BIN:-curl}
jq_bin=${JQ_BIN:-jq}
releases="$app_root/releases"
stage="$app_root/.incoming-$sha-$$"
target="$releases/$sha"

tar -tzf "$archive" | while IFS= read -r entry; do
  case "$entry" in
    /*|../*|*/../*|*/..) echo "unsafe archive path: $entry" >&2; exit 1 ;;
  esac
done
if tar -tvzf "$archive" | awk '$1 ~ /^[lh]/ { found=1 } END { exit !found }'; then
  echo "release archive may not contain links" >&2
  exit 1
fi
```

After extracting with `tar --no-same-owner --no-same-permissions`, verify:

```bash
manifest="$stage/release-manifest.json"
[[ -f "$manifest" && -f "$stage/web/index.html" ]] || exit 1
[[ "$("$jq_bin" -er '.commitSha' "$manifest")" == "$sha" ]] || exit 1

expected_paths="$stage/.expected-paths"
"$jq_bin" -er '.files[] | [.path,.size,.sha256] | @tsv' "$manifest" |
while IFS=$'\t' read -r relative size digest; do
  [[ "$relative" != /* && "$relative" != *\\* && "$relative" != ../* && "$relative" != */../* ]] || exit 1
  file="$stage/$relative"
  [[ -f "$file" && ! -L "$file" ]] || exit 1
  [[ "$(wc -c < "$file" | tr -d ' ')" == "$size" ]] || exit 1
  [[ "$(sha256sum "$file" | awk '{print $1}')" == "$digest" ]] || exit 1
  printf '%s\n' "$relative"
done | sort > "$expected_paths"

find "$stage" -type l -print -quit | grep -q . && exit 1
find "$stage" -type f \
  ! -name release-manifest.json \
  ! -name .expected-paths \
  -printf '%P\n' | sort > "$stage/.actual-paths"
diff -u "$expected_paths" "$stage/.actual-paths"
rm "$expected_paths" "$stage/.actual-paths"
```

- [ ] **Step 4: Implement atomic switching, probing, rollback, and cleanup**

Use relative symlink targets and same-directory temporary links:

```bash
atomic_link() {
  local link_name=$1
  local target_name=$2
  local temporary="$app_root/.${link_name##*/}.tmp.$$"
  ln -s "$target_name" "$temporary"
  mv -Tf "$temporary" "$link_name"
}

probe() {
  local html
  html=$("$curl_bin" -fsS --max-time 15 "$production_url")
  grep -Fq '/bubble-star-game/assets/' <<<"$html"
}
```

The implementation must:

- create `releases` before extraction;
- treat an existing identical target as an idempotent retry by comparing
  `release-manifest.json`;
- reject an existing target with different content;
- atomically rename the verified stage to `releases/<sha>`;
- record the old `current` target, set `previous`, then set `current`;
- on failed `probe`, restore the old `current`, probe it, and exit non-zero;
- if no old release exists, remove the failed `current` link and exit non-zero;
- preserve the targets of `current` and `previous`, plus the newest remaining
  third release, and delete older release directories only after success;
- clean the incoming stage on every exit through `trap`.

- [ ] **Step 5: Run the shell test and syntax check**

Run:

```powershell
& 'C:\Program Files\Git\bin\bash.exe' -n infra/deploy/remote-apply.sh
& 'C:\Program Files\Git\bin\bash.exe' -n infra/deploy/remote-apply.test.sh
& 'C:\Program Files\Git\bin\bash.exe' infra/deploy/remote-apply.test.sh
```

Expected: syntax checks exit 0 and all lifecycle assertions pass.

- [ ] **Step 6: Commit**

```powershell
git add infra/deploy/remote-apply.sh infra/deploy/remote-apply.test.sh
git commit -m "feat: activate static releases atomically"
```

## Task 5: Add Runner Upload, Server Bootstrap, and Nginx

**Files:**

- Create: `infra/deploy/deploy.sh`
- Create: `infra/deploy/server-bootstrap.sh`
- Create: `infra/nginx/bubble-star-game.conf`
- Create: `scripts/verify-deploy.mjs`
- Modify: `package.json`

**Interfaces:**

- `deploy.sh <release-directory> <sha>` consumes the four deployment Secrets.
- `server-bootstrap.sh` requires explicit root `DEPLOY_USER`.
- Nginx serves `/bubble-star-game/` from `/srv/example/your-game/current/web/`.

- [ ] **Step 1: Write the deployment verifier first**

Create `scripts/verify-deploy.mjs` to read the three infra files and fail unless
all of these exact invariants are present:

```js
const requirements = [
  [nginx, 'location ^~ /bubble-star-game/assets/', 'immutable asset location'],
  [nginx, 'location /bubble-star-game/', 'SPA location'],
  [nginx, '/srv/example/your-game/current/web/', 'isolated static root'],
  [nginx, 'try_files $uri $uri/ /bubble-star-game/index.html;', 'SPA fallback'],
  [bootstrap, 'DEPLOY_USER must name an existing user', 'explicit deploy user'],
  [bootstrap, 'nginx -t', 'Nginx validation'],
  [bootstrap, 'jq', 'manifest parser dependency'],
  [deploy, 'BatchMode=yes', 'non-interactive SSH'],
  [deploy, 'infra/deploy/remote-apply.sh', 'remote activation upload'],
]
for (const [source, expected, label] of requirements) {
  if (!source.includes(expected)) throw new Error(`missing ${label}`)
}
for (const forbidden of ['ssh-keyscan', 'StrictHostKeyChecking=no', 'systemctl']) {
  if (`${deploy}\n${bootstrap}`.includes(forbidden)) {
    throw new Error(`forbidden deployment behavior: ${forbidden}`)
  }
}
```

The verifier must also read both workflow files once Task 6 creates them; until
then it may skip absent workflow checks only when invoked with
`--infra-only`. The normal `npm run verify:deploy` mode must require them.

- [ ] **Step 2: Run infra-only verification and verify RED**

Run:

```powershell
node scripts/verify-deploy.mjs --infra-only
```

Expected: FAIL because Nginx/bootstrap/deploy files are absent.

- [ ] **Step 3: Create the Nginx snippet**

Create `infra/nginx/bubble-star-game.conf` with separate asset and SPA
locations. It must use `alias /srv/example/your-game/current/web/`, set
`Cache-Control "public, max-age=31536000, immutable"` only for assets, set
`Cache-Control "no-cache"` for the SPA document, use
`try_files $uri $uri/ /bubble-star-game/index.html`, and add:

```nginx
add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
```

It must not declare a proxy, upstream, listen directive, or server block.

- [ ] **Step 4: Create the one-time bootstrap**

`infra/deploy/server-bootstrap.sh` must:

- require UID 0;
- require Debian 12 and an explicit existing `DEPLOY_USER`;
- install missing `nginx`, `jq`, `curl`, `tar`, and `coreutils` through apt;
- create `/srv/example/your-game/releases`;
- set `/srv/example/your-game` ownership to `DEPLOY_USER`;
- install the repository snippet at
  `/etc/nginx/snippets/example-game.conf`;
- run `nginx -t`;
- print the exact wildcard include reminder;
- never reload Nginx or modify an existing `server` block.

- [ ] **Step 5: Create the runner-side deployment script**

`infra/deploy/deploy.sh` must:

- validate its release directory and SHA;
- require the four `DEPLOY_*` environment values;
- run `node scripts/verify-release.mjs <dir> <sha>`;
- create a temporary tarball and remove it through `trap`;
- use SSH options `BatchMode=yes`, `IdentitiesOnly=yes`, and
  `StrictHostKeyChecking=yes`;
- upload the archive and `remote-apply.sh` with `scp`;
- execute the uploaded script with the exact SHA;
- remove remote temporary files even when activation fails.

- [ ] **Step 6: Run infrastructure verification**

Run:

```powershell
node scripts/verify-deploy.mjs --infra-only
& 'C:\Program Files\Git\bin\bash.exe' -n infra/deploy/deploy.sh
& 'C:\Program Files\Git\bin\bash.exe' -n infra/deploy/server-bootstrap.sh
```

Expected: infra verification and both syntax checks pass.

- [ ] **Step 7: Add the normal verifier script and commit**

Add to `package.json`:

```json
"verify:deploy": "node scripts/verify-deploy.mjs"
```

Commit:

```powershell
git add package.json scripts/verify-deploy.mjs infra/deploy/deploy.sh infra/deploy/server-bootstrap.sh infra/nginx/bubble-star-game.conf
git commit -m "feat: provision static game deployment"
```

## Task 6: Gate Deployment on the Exact Successful CI Artifact

**Files:**

- Create: `.github/workflows/ci.yml`
- Create: `.github/workflows/deploy.yml`
- Modify: `scripts/verify-deploy.mjs`

**Interfaces:**

- CI artifact name: `bubble-star-game-release-${{ github.sha }}`.
- Deploy downloads with `run-id: ${{ github.event.workflow_run.id }}`.
- Deploy checks out `github.event.workflow_run.head_sha`.

- [ ] **Step 1: Extend the verifier with failing workflow assertions**

Normal verification must require:

```js
requireText(ci, 'branches: [main]', 'main CI trigger')
requireText(ci, 'npm ci', 'frozen dependency install')
requireText(ci, 'npm test', 'Vitest verification')
requireText(ci, 'npm run test:release', 'manifest verification')
requireText(ci, 'actions/upload-artifact@v7', 'release upload')
requireText(ci, 'retention-days: 7', 'bounded artifact retention')
requireText(deployWorkflow, "github.event.workflow_run.event == 'push'", 'push gate')
requireText(deployWorkflow, "github.event.workflow_run.head_branch == 'main'", 'main gate')
requireText(deployWorkflow, 'github.event.workflow_run.head_repository.full_name == github.repository', 'same repository gate')
requireText(deployWorkflow, 'ref: ${{ github.event.workflow_run.head_sha }}', 'verified checkout')
requireText(deployWorkflow, 'actions/download-artifact@v8', 'artifact download')
requireText(deployWorkflow, 'run-id: ${{ github.event.workflow_run.id }}', 'exact run')
```

Run `npm run verify:deploy` and expect failure because workflows are absent.

- [ ] **Step 2: Create CI**

`.github/workflows/ci.yml` must:

- trigger on `push.branches: [main]` and `pull_request`;
- use `permissions: contents: read`;
- cancel stale CI for the same ref;
- use `actions/checkout@v6` and `actions/setup-node@v6`;
- pin Node `24.17.0` and npm cache;
- run `npm ci`, `npm test`, `npm run test:release`, `npm run build`,
  `npm run verify:web-build`, shell syntax/tests, and
  `npm run verify:deploy`;
- on a same-repository `main` push, set `RELEASE_SHA=${{ github.sha }}`,
  run `npm run build:release`, verify it, and upload
  `bubble-star-game-release-${{ github.sha }}` for seven days.

- [ ] **Step 3: Create Deploy**

`.github/workflows/deploy.yml` must mirror Handy Stock's verified
`workflow_run` gate, request only `contents: read` and `actions: read`, use a
non-cancelling `production` concurrency group, check out the verified SHA,
download the exact artifact/run ID, and fail with a clear named preflight step
when any of the four Secrets is empty.

The SSH setup step must write known hosts and the key with modes 600/600, then
run:

```yaml
- name: Deploy verified release
  env:
    DEPLOY_HOST: ${{ secrets.DEPLOY_HOST }}
    DEPLOY_USER: ${{ secrets.DEPLOY_USER }}
  run: >-
    bash infra/deploy/deploy.sh
    .artifacts/download
    "${{ github.event.workflow_run.head_sha }}"
```

- [ ] **Step 4: Run static and complete local verification**

Run:

```powershell
npm run verify:deploy
npm test
npm run test:release
npm run build
npm run verify:web-build
& 'C:\Program Files\Git\bin\bash.exe' infra/deploy/remote-apply.test.sh
git diff --check
```

Expected: every command exits 0.

- [ ] **Step 5: Commit**

```powershell
git add .github/workflows/ci.yml .github/workflows/deploy.yml scripts/verify-deploy.mjs
git commit -m "ci: deploy verified static releases"
```

## Task 7: Document Operations and Run Browser Acceptance

**Files:**

- Create: `README.md`
- Modify only if acceptance exposes a scoped defect.

**Interfaces:**

- Documents exact local commands, production URL, bootstrap, Secrets, Actions,
  rollback, and troubleshooting.
- Browser acceptance verifies the built application under the production base.

- [ ] **Step 1: Write the README**

README must include:

- game description and browser-local score/settings persistence;
- `npm ci`, `npm run dev`, `npm run dev:lan`, `npm test`, and
  `npm run build`;
- fixed URL `https://example.com/bubble-star-game/`;
- root bootstrap command with explicit `DEPLOY_USER`;
- wildcard Nginx include and `nginx -t`/reload as a one-time operator action;
- exact four repository Secrets without sample secret values;
- CI → artifact → Deploy flow;
- release/current/previous layout and rollback behavior;
- troubleshooting for CI, missing Secrets, SSH trust, manifest mismatch,
  Nginx config, and production 404s.

- [ ] **Step 2: Build and serve the production base locally**

Run:

```powershell
npm run build
npm exec vite -- preview --host=127.0.0.1 --port=4174
```

Use Chromium at `http://127.0.0.1:4174/bubble-star-game/` and verify:

- HTTP 200 and no console errors;
- every JS/CSS request is under `/bubble-star-game/assets/` and returns 200;
- 390×844 DPR 3 fits without scrolling;
- starting a game, opening settings, and reloading preserve existing behavior;
- a request to `/bubble-star-game/test-route` returns the SPA document when
  exercised through an Nginx-equivalent fallback harness.

Stop only the preview/Chrome processes created by this task.

- [ ] **Step 3: Run final local verification**

Run:

```powershell
npm test
npm run test:release
npm run build
npm run verify:web-build
npm run verify:deploy
& 'C:\Program Files\Git\bin\bash.exe' infra/deploy/remote-apply.test.sh
git diff --check
git status --short
```

Expected: all commands pass; status contains only intentional README changes
and the untouched `?? resume`.

- [ ] **Step 4: Commit**

```powershell
git add README.md
git commit -m "docs: explain production deployment"
```

## Task 8: Integrate the GitHub Repository Without Rewriting History

**Files:**

- Git references and remote configuration only.
- Preserve remote file: `LICENSE`.

**Interfaces:**

- Produces local integration branch `main`.
- Produces `origin` at the exact requested URL.
- Preserves local project history and remote initial history.

- [ ] **Step 1: Verify local and remote preconditions**

Run:

```powershell
git status --short --branch
git remote -v
git ls-remote --heads https://github.com/OWNER/bubble-star-game.git
```

Expected: local product work is clean except `?? resume`; remote has
`refs/heads/main` at `83459510e83b3a360d84905bd24133aedf4adabb`.

- [ ] **Step 2: Rename and connect the integration branch**

After the reviewed implementation branch has been merged locally:

```powershell
git branch -m master main
git remote add origin https://github.com/OWNER/bubble-star-game.git
```

If `origin` already exists, verify its current value and use:

```powershell
git remote set-url origin https://github.com/OWNER/bubble-star-game.git
```

- [ ] **Step 3: Merge the remote initial commit**

Run:

```powershell
git fetch origin main
git merge origin/main --allow-unrelated-histories -m "chore: merge remote repository history"
```

Expected: `LICENSE` is added without overwriting project files and both
histories are ancestors of `main`.

- [ ] **Step 4: Re-run post-merge verification**

Run the complete Task 7 verification suite again. Also run:

```powershell
git merge-base --is-ancestor origin/main main
git status --short --branch
```

Expected: verification passes; remote history is preserved; only `resume`
remains untracked.

- [ ] **Step 5: Push and monitor CI**

Push without force:

```powershell
git push -u origin main
```

Monitor the new GitHub Actions CI run through completion. Expected: CI passes
and uploads `bubble-star-game-release-<sha>`. Because the target repository
Secrets are currently absent, the Deploy workflow may fail only at its
explicit secret preflight; report this as an external prerequisite, not a
successful production deployment.

## Task 9: Complete First-Time Production Enablement

**Files:**

- No repository modifications unless production acceptance exposes a scoped
  defect.

**Interfaces:**

- Consumes: server administrator access and the four repository Secret values.
- Produces: a successful Deploy run and verified production site.

- [ ] **Step 1: Pause for the two external prerequisites**

Ask the user to:

1. run the committed `infra/deploy/server-bootstrap.sh` on the target Debian
   server with the same SSH deployment account intended for Actions;
2. verify/reload the existing Nginx wildcard include once;
3. configure the four repository Secrets in `OWNER/bubble-star-game`.

Do not request Secret values in chat and do not place them in shell history.

- [ ] **Step 2: Re-run the failed Deploy or trigger a new verified main push**

Prefer re-running the existing Deploy workflow after Secrets are present so it
uses the already verified exact-SHA artifact. If the artifact expired, create
a normal documentation commit only when there is a real documentation change;
otherwise use GitHub's CI re-run facility rather than an empty commit.

- [ ] **Step 3: Monitor deployment and inspect the production release**

Verify:

```text
CI conclusion = success
Deploy conclusion = success
GET https://example.com/bubble-star-game/ = 200
HTML contains /bubble-star-game/assets/
Every referenced JS/CSS asset = 200
Cache-Control for index = no-cache
Cache-Control for hashed assets includes immutable
```

- [ ] **Step 4: Run production browser smoke**

At 390×844 DPR 3:

- load the production URL with no console/runtime errors;
- start a game and drop a star;
- open settings;
- reload and confirm browser-local visit/settings/high-score behavior remains;
- verify no horizontal/vertical document scrollbar;
- verify `/bubble-star-game/test-route` falls back to the SPA.

- [ ] **Step 5: Record completion truthfully**

If every production check passes, record the deployed commit SHA and production
URL. If bootstrap, Secrets, SSH, Nginx, artifact, or probe is still blocked,
report the exact blocker and leave the goal active; do not claim the site is
online.

## Plan Self-Review

- Spec coverage: branch/remote preservation, production base, CI trust gate,
  exact-SHA artifact, four Secrets, SSH trust, isolated static server,
  Nginx caching/fallback, manifest integrity, atomic switch, rollback, release
  retention, bootstrap, documentation, GitHub monitoring, and production
  browser acceptance all map to explicit tasks.
- Placeholder scan: no TBD/TODO, deferred implementation marker, undefined
  file path, or “similar to another task” instruction remains.
- Interface consistency: `RELEASE_SHA`, `release-manifest.json`,
  `.artifacts/release`, `APP_ROOT`, `PRODUCTION_URL`, `CURL_BIN`, `JQ_BIN`,
  artifact naming, and the four Secret names are consistent across build,
  deployment, workflow, tests, and documentation.
- External gate: repository implementation and CI can complete before Secrets,
  but Task 9 explicitly prevents claiming online deployment until bootstrap,
  Secrets, Deploy, HTTP, asset, fallback, and mobile checks pass.
