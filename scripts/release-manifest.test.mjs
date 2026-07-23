import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  mkdtemp,
  mkdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises'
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

async function createSymlinkOrSkip(t, target, linkPath) {
  try {
    await symlink(target, linkPath, 'file')
    return true
  } catch (error) {
    if (error?.code === 'EPERM') {
      t.skip('Windows does not permit creating symbolic links in this environment')
      return false
    }
    throw error
  }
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
  const rewritten = await writeReleaseManifest(root, SHA)
  const verified = await verifyRelease(root, SHA)
  assert.deepEqual(rewritten, written)
  assert.deepEqual(verified, written)
  assert.deepEqual(
    written.files.map(({ path: filePath }) => filePath),
    ['tools/verify-release.mjs', 'web/assets/app.js', 'web/index.html'],
  )

  const appRecord = written.files.find(record => record.path === 'web/assets/app.js')
  assert.deepEqual(appRecord, {
    path: 'web/assets/app.js',
    size: 2,
    sha256: createHash('sha256').update('ok').digest('hex'),
  })
})

test('sorts release paths by locale-independent code units', async () => {
  const root = await fixture()
  const names = ['B.js', 'a.js', 'Z.js', 'zeta.js', 'Ä.js', 'é.js']
  await Promise.all(names.map(name => (
    writeFile(path.join(root, 'web', 'assets', name), name)
  )))

  const written = await writeReleaseManifest(root, SHA)

  assert.deepEqual(
    written.files
      .map(record => record.path)
      .filter(filePath => filePath.startsWith('web/assets/') && !filePath.endsWith('/app.js')),
    [
      'web/assets/B.js',
      'web/assets/Z.js',
      'web/assets/a.js',
      'web/assets/zeta.js',
      'web/assets/Ä.js',
      'web/assets/é.js',
    ],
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

test('rejects symbolic links in a release', async t => {
  const root = await fixture()
  const created = await createSymlinkOrSkip(
    t,
    path.join(root, 'web', 'assets', 'app.js'),
    path.join(root, 'web', 'assets', 'linked.js'),
  )
  if (!created) return
  await assert.rejects(
    () => writeReleaseManifest(root, SHA),
    /may not contain symbolic links/,
  )
})

test('does not follow an existing manifest symlink when writing', async t => {
  const root = await fixture()
  const outside = await mkdtemp(path.join(os.tmpdir(), 'bubble-outside-'))
  const outsideManifest = path.join(outside, 'release-manifest.json')
  await writeFile(outsideManifest, 'outside sentinel')
  const created = await createSymlinkOrSkip(
    t,
    outsideManifest,
    path.join(root, 'release-manifest.json'),
  )
  if (!created) return

  await assert.rejects(
    () => writeReleaseManifest(root, SHA),
    /release manifest must be a regular file/,
  )
  assert.equal(await readFile(outsideManifest, 'utf8'), 'outside sentinel')
})

test('does not follow a manifest symlink when verifying', async t => {
  const root = await fixture()
  await writeReleaseManifest(root, SHA)
  const manifestPath = path.join(root, 'release-manifest.json')
  const outside = await mkdtemp(path.join(os.tmpdir(), 'bubble-outside-'))
  const outsideManifest = path.join(outside, 'release-manifest.json')
  await writeFile(outsideManifest, await readFile(manifestPath))
  await rm(manifestPath)
  const created = await createSymlinkOrSkip(t, outsideManifest, manifestPath)
  if (!created) return

  await assert.rejects(
    () => verifyRelease(root, SHA),
    /release manifest must be a regular file/,
  )
})

test('rejects a non-regular manifest path when writing', async () => {
  const root = await fixture()
  await mkdir(path.join(root, 'release-manifest.json'))
  await assert.rejects(
    () => writeReleaseManifest(root, SHA),
    /release manifest must be a regular file/,
  )
})

test('rejects a non-regular manifest path when verifying', async () => {
  const root = await fixture()
  await mkdir(path.join(root, 'release-manifest.json'))
  await assert.rejects(
    () => verifyRelease(root, SHA),
    /release manifest must be a regular file/,
  )
})

test('rejects a release without the required layout', async () => {
  const root = await fixture()
  await rm(path.join(root, 'tools', 'verify-release.mjs'))
  await writeReleaseManifest(root, SHA)
  await assert.rejects(() => verifyRelease(root, SHA), /layout is incomplete/)
})
