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

  const appRecord = written.files.find(record => record.path === 'web/assets/app.js')
  assert.deepEqual(appRecord, {
    path: 'web/assets/app.js',
    size: 2,
    sha256: createHash('sha256').update('ok').digest('hex'),
  })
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
  try {
    await symlink(
      path.join(root, 'web', 'assets', 'app.js'),
      path.join(root, 'web', 'assets', 'linked.js'),
      'file',
    )
  } catch (error) {
    if (error?.code === 'EPERM') {
      t.skip('Windows does not permit creating symbolic links in this environment')
      return
    }
    throw error
  }
  await assert.rejects(
    () => writeReleaseManifest(root, SHA),
    /may not contain symbolic links/,
  )
})

test('rejects a release without the required layout', async () => {
  const root = await fixture()
  await rm(path.join(root, 'tools', 'verify-release.mjs'))
  await writeReleaseManifest(root, SHA)
  await assert.rejects(() => verifyRelease(root, SHA), /layout is incomplete/)
})
