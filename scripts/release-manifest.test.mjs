import assert from 'node:assert/strict'
import crypto, { createHash } from 'node:crypto'
import fsPromises, {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  validateCommitSha,
  verifyRelease,
  writeReleaseManifest,
} from './release-manifest.mjs'

const SHA = 'a'.repeat(40)
const TEMP_PATTERN = /^\.release-manifest\.json\..+\.tmp$/

async function populateFixture(root) {
  await mkdir(path.join(root, 'web', 'assets'), { recursive: true })
  await mkdir(path.join(root, 'tools'), { recursive: true })
  await writeFile(
    path.join(root, 'web', 'index.html'),
    '<script src="/bubble-star-game/assets/app.js"></script>',
  )
  await writeFile(path.join(root, 'web', 'assets', 'app.js'), 'ok')
  await writeFile(path.join(root, 'tools', 'verify-release.mjs'), 'export {}')
}

async function fixture() {
  const parent = await mkdtemp(path.join(os.tmpdir(), 'bubble-release-parent-'))
  const root = path.join(parent, 'release')
  await populateFixture(root)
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

async function manifestTemps(directory) {
  return (await readdir(directory)).filter(name => TEMP_PATTERN.test(name))
}

async function createDirectoryLinkOrSkip(t, target, linkPath) {
  try {
    await symlink(
      target,
      linkPath,
      process.platform === 'win32' ? 'junction' : 'dir',
    )
    return true
  } catch (error) {
    if (error?.code === 'EPERM') {
      t.skip('Windows does not permit creating directory links in this environment')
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

test('rejects a stale reserved manifest temporary file in the release root', async () => {
  const root = await fixture()
  await writeFile(path.join(root, '.release-manifest.json.stale.tmp'), 'stale')
  await assert.rejects(
    () => writeReleaseManifest(root, SHA),
    /reserved release manifest temporary file/,
  )
})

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

test('normalizes dot roots before concurrent writes', async () => {
  const root = await fixture()
  const parent = path.dirname(root)
  const previousDirectory = process.cwd()
  process.chdir(root)
  try {
    const [first, second] = await Promise.all([
      writeReleaseManifest('.', SHA),
      writeReleaseManifest('./.', SHA),
    ])
    assert.deepEqual(second, first)
    assert.deepEqual(await verifyRelease('.', SHA), first)
  } finally {
    process.chdir(previousDirectory)
  }
  assert.deepEqual(await manifestTemps(root), [])
  assert.deepEqual(await manifestTemps(parent), [])
})

test('normalizes trailing-dot roots before concurrent writes', async () => {
  const root = await fixture()
  const parent = path.dirname(root)
  const previousDirectory = process.cwd()
  process.chdir(parent)
  try {
    const [first, second] = await Promise.all([
      writeReleaseManifest('release/.', SHA),
      writeReleaseManifest('./release', SHA),
    ])
    assert.deepEqual(second, first)
    assert.deepEqual(await verifyRelease('release/.', SHA), first)
  } finally {
    process.chdir(previousDirectory)
  }
  assert.deepEqual(await manifestTemps(root), [])
  assert.deepEqual(await manifestTemps(parent), [])
})

test('rejects a filesystem root before reading its contents', async () => {
  const filesystemRoot = path.parse(process.cwd()).root
  const originalReaddir = fsPromises.readdir
  let readdirCalls = 0
  fsPromises.readdir = async () => {
    readdirCalls += 1
    throw new Error('filesystem root contents must not be read')
  }
  syncBuiltinESMExports()
  try {
    await assert.rejects(
      () => writeReleaseManifest(filesystemRoot, SHA),
      /filesystem root cannot be a release root/,
    )
    await assert.rejects(
      () => verifyRelease(filesystemRoot, SHA),
      /filesystem root cannot be a release root/,
    )
  } finally {
    fsPromises.readdir = originalReaddir
    syncBuiltinESMExports()
  }
  assert.equal(readdirCalls, 0)
})

test('rejects a non-directory release root before writing', async () => {
  const parent = await mkdtemp(path.join(os.tmpdir(), 'bubble-release-parent-'))
  const root = path.join(parent, 'release')
  await writeFile(root, 'not a directory')
  await assert.rejects(
    () => writeReleaseManifest(root, SHA),
    /release root must be a non-symbolic-link directory/,
  )
})

test('rejects a symbolic-link release root before writing', async t => {
  const target = await fixture()
  const root = path.join(path.dirname(target), 'release-link')
  const created = await createDirectoryLinkOrSkip(t, target, root)
  if (!created) return
  await assert.rejects(
    () => writeReleaseManifest(root, SHA),
    /release root must be a non-symbolic-link directory/,
  )
})

test('rejects verification through a symbolic-link release root', async t => {
  const target = await fixture()
  await writeReleaseManifest(target, SHA)
  const root = path.join(path.dirname(target), 'verify-link')
  const created = await createDirectoryLinkOrSkip(t, target, root)
  if (!created) return
  await assert.rejects(
    () => verifyRelease(root, SHA),
    /release root must be a non-symbolic-link directory/,
  )
})

test('rejects an atomic manifest rename across devices', async () => {
  const root = await fixture()
  const parent = path.dirname(root)
  const originalLstat = fsPromises.lstat
  fsPromises.lstat = async (target, options) => {
    const metadata = await originalLstat(target, options)
    if (path.resolve(target) !== path.resolve(parent)) return metadata
    return new Proxy(metadata, {
      get(object, property) {
        if (property === 'dev') return object.dev + 1n
        const value = Reflect.get(object, property, object)
        return typeof value === 'function' ? value.bind(object) : value
      },
    })
  }
  syncBuiltinESMExports()
  try {
    await assert.rejects(
      () => writeReleaseManifest(root, SHA),
      /atomic release manifest rename requires root and parent on the same device/,
    )
  } finally {
    fsPromises.lstat = originalLstat
    syncBuiltinESMExports()
  }
  assert.deepEqual(await manifestTemps(parent), [])
})

test('reports a parent temp permission failure with its cause', async () => {
  const root = await fixture()
  const originalOpen = fsPromises.open
  const permissionError = new Error('simulated parent permission failure')
  permissionError.code = 'EACCES'
  fsPromises.open = async (target, ...args) => {
    if (TEMP_PATTERN.test(path.basename(target))) throw permissionError
    return originalOpen(target, ...args)
  }
  syncBuiltinESMExports()
  try {
    await assert.rejects(
      () => writeReleaseManifest(root, SHA),
      error => (
        error.message === 'failed to create release manifest temp in root parent'
        && error.cause === permissionError
      ),
    )
  } finally {
    fsPromises.open = originalOpen
    syncBuiltinESMExports()
  }
  await assert.rejects(
    () => readFile(path.join(root, 'release-manifest.json')),
    error => error?.code === 'ENOENT',
  )
})

test('does not delete a colliding temp file it does not own', async () => {
  const root = await fixture()
  const parent = path.dirname(root)
  const fixedUuid = 'owned-by-another-writer'
  const temporaryPath = path.join(
    parent,
    `.release-manifest.json.${process.pid}.${fixedUuid}.tmp`,
  )
  await writeFile(temporaryPath, 'foreign temp')
  const originalRandomUuid = crypto.randomUUID
  crypto.randomUUID = () => fixedUuid
  syncBuiltinESMExports()
  try {
    await assert.rejects(
      () => writeReleaseManifest(root, SHA),
      error => error.cause?.code === 'EEXIST',
    )
    assert.equal(await readFile(temporaryPath, 'utf8'), 'foreign temp')
  } finally {
    crypto.randomUUID = originalRandomUuid
    syncBuiltinESMExports()
    await rm(temporaryPath, { force: true })
  }
})

test('removes the parent temporary file when destination rename fails', async () => {
  const root = await fixture()
  const parent = path.dirname(root)
  const manifestPath = path.join(root, 'release-manifest.json')
  const originalRename = fsPromises.rename
  const primaryError = new Error('simulated rename failure')
  let observedTemporaryPath
  fsPromises.rename = async (source, destination) => {
    observedTemporaryPath = source
    primaryError.dest = destination
    throw primaryError
  }
  syncBuiltinESMExports()
  let leftovers
  try {
    await assert.rejects(
      () => writeReleaseManifest(root, SHA),
      error => error === primaryError,
    )
  } finally {
    fsPromises.rename = originalRename
    syncBuiltinESMExports()
    leftovers = await manifestTemps(parent)
    await Promise.all(
      leftovers.map(name => rm(path.join(parent, name), { force: true })),
    )
  }
  assert.equal(path.dirname(observedTemporaryPath), parent)
  assert.match(path.basename(observedTemporaryPath), TEMP_PATTERN)
  assert.equal(primaryError.dest, manifestPath)
  assert.deepEqual(leftovers, [])
})

test('uses BigInt file-handle identities and fails closed', async () => {
  const source = await readFile(
    new URL('./release-manifest.mjs', import.meta.url),
    'utf8',
  )
  assert.doesNotMatch(
    source,
    /import\s*\{[^}]*\breadFile\b[^}]*\}\s*from 'node:fs\/promises'/s,
  )
  assert.match(source, /\bopen\b[^}]*\}\s*from 'node:fs\/promises'/s)
  assert.match(source, /O_NOFOLLOW/)
  assert.match(source, /\.readFile\(\)/)
  assert.match(source, /lstat\(filePath,\s*\{\s*bigint:\s*true\s*\}\)/)
  assert.match(source, /\.stat\(\{\s*bigint:\s*true\s*\}\)/)
  assert.match(source, /typeof left\.dev !== 'bigint'/)
  assert.match(source, /typeof left\.ino !== 'bigint'/)
  assert.match(source, /left\.dev === 0n/)
  assert.match(source, /left\.ino === 0n/)

  const root = await fixture()
  const handle = await fsPromises.open(
    path.join(root, 'web', 'assets', 'app.js'),
    'r',
  )
  try {
    const metadata = await handle.stat({ bigint: true })
    assert.equal(typeof metadata.dev, 'bigint')
    assert.equal(typeof metadata.ino, 'bigint')
  } finally {
    await handle.close()
  }
})

test('preserves both the write and cleanup failures', async () => {
  const root = await fixture()
  const parent = path.dirname(root)
  const originalRename = fsPromises.rename
  const originalRm = fsPromises.rm
  const primaryError = new Error('simulated rename failure')
  const cleanupError = new Error('simulated cleanup failure')
  fsPromises.rename = async () => { throw primaryError }
  fsPromises.rm = async () => { throw cleanupError }
  syncBuiltinESMExports()
  try {
    await assert.rejects(
      () => writeReleaseManifest(root, SHA),
      error => (
        error instanceof AggregateError
        && error.cause === primaryError
        && error.errors[0] === primaryError
        && error.errors[1] === cleanupError
      ),
    )
  } finally {
    fsPromises.rename = originalRename
    fsPromises.rm = originalRm
    syncBuiltinESMExports()
    await Promise.all(
      (await manifestTemps(parent)).map(name => (
        rm(path.join(parent, name), { force: true })
      )),
    )
  }
})

test('preserves write, close, and cleanup failures together', async () => {
  const root = await fixture()
  const originalOpen = fsPromises.open
  const originalRm = fsPromises.rm
  const writeError = new Error('simulated temp write failure')
  const closeError = new Error('simulated temp close failure')
  const cleanupError = new Error('simulated temp cleanup failure')
  fsPromises.open = async (target, ...args) => {
    const handle = await originalOpen(target, ...args)
    if (!TEMP_PATTERN.test(path.basename(target))) return handle
    return {
      stat: handle.stat.bind(handle),
      async writeFile() {
        throw writeError
      },
      async close() {
        await handle.close()
        throw closeError
      },
    }
  }
  fsPromises.rm = async (target, options) => {
    if (!TEMP_PATTERN.test(path.basename(target))) {
      return originalRm(target, options)
    }
    await originalRm(target, options)
    throw cleanupError
  }
  syncBuiltinESMExports()
  try {
    await assert.rejects(
      () => writeReleaseManifest(root, SHA),
      error => (
        error instanceof AggregateError
        && error.cause === writeError
        && error.errors[0] === writeError
        && error.errors[1] === closeError
        && error.errors[2] === cleanupError
      ),
    )
  } finally {
    fsPromises.open = originalOpen
    fsPromises.rm = originalRm
    syncBuiltinESMExports()
  }
  assert.deepEqual(await manifestTemps(path.dirname(root)), [])
})

test('does not clean a temp path after a successful rename', async () => {
  const root = await fixture()
  const originalRm = fsPromises.rm
  let cleanupCalls = 0
  fsPromises.rm = async () => {
    cleanupCalls += 1
    throw new Error('unexpected cleanup after rename')
  }
  syncBuiltinESMExports()
  try {
    await writeReleaseManifest(root, SHA)
  } finally {
    fsPromises.rm = originalRm
    syncBuiltinESMExports()
  }
  assert.equal(cleanupCalls, 0)
  await verifyRelease(root, SHA)
})

test('keeps the owned temp handle open through rename and closes it', async () => {
  const root = await fixture()
  const originalOpen = fsPromises.open
  const originalRename = fsPromises.rename
  let closed = false
  let renameObserved = false
  fsPromises.open = async (target, ...args) => {
    const handle = await originalOpen(target, ...args)
    if (!TEMP_PATTERN.test(path.basename(target))) return handle
    return {
      stat: handle.stat.bind(handle),
      writeFile: handle.writeFile.bind(handle),
      async close() {
        closed = true
        await handle.close()
      },
    }
  }
  fsPromises.rename = async (...args) => {
    renameObserved = true
    assert.equal(closed, false)
    return originalRename(...args)
  }
  syncBuiltinESMExports()
  try {
    await writeReleaseManifest(root, SHA)
  } finally {
    fsPromises.open = originalOpen
    fsPromises.rename = originalRename
    syncBuiltinESMExports()
  }
  assert.equal(renameObserved, true)
  assert.equal(closed, true)
  await verifyRelease(root, SHA)
})

test('rejects a foreign temp replacement before rename and closes the handle', async () => {
  const root = await fixture()
  const parent = path.dirname(root)
  const originalOpen = fsPromises.open
  const originalRename = fsPromises.rename
  let temporaryPath
  let detachedPath
  let closed = false
  fsPromises.open = async (target, ...args) => {
    const handle = await originalOpen(target, ...args)
    if (!TEMP_PATTERN.test(path.basename(target))) return handle
    temporaryPath = target
    detachedPath = `${target}.detached`
    return {
      stat: handle.stat.bind(handle),
      async writeFile(contents) {
        await handle.writeFile(contents)
        await originalRename(target, detachedPath)
        await writeFile(target, 'foreign temp')
      },
      async close() {
        closed = true
        await handle.close()
      },
    }
  }
  syncBuiltinESMExports()
  try {
    await assert.rejects(
      () => writeReleaseManifest(root, SHA),
      /release manifest temp identity changed before rename/,
    )
    assert.equal(await readFile(temporaryPath, 'utf8'), 'foreign temp')
  } finally {
    fsPromises.open = originalOpen
    syncBuiltinESMExports()
    await rm(temporaryPath, { force: true })
    await rm(detachedPath, { force: true })
  }
  assert.equal(closed, true)
  assert.deepEqual(await manifestTemps(parent), [])
})

test('rejects a foreign destination replacement after rename and closes the handle', async () => {
  const root = await fixture()
  const originalOpen = fsPromises.open
  const originalRename = fsPromises.rename
  let detachedPath
  let destinationPath
  let closed = false
  fsPromises.open = async (target, ...args) => {
    const handle = await originalOpen(target, ...args)
    if (!TEMP_PATTERN.test(path.basename(target))) return handle
    return {
      stat: handle.stat.bind(handle),
      writeFile: handle.writeFile.bind(handle),
      async close() {
        closed = true
        await handle.close()
      },
    }
  }
  fsPromises.rename = async (source, destination) => {
    detachedPath = `${source}.detached`
    destinationPath = destination
    await originalRename(source, detachedPath)
    await writeFile(source, 'foreign destination')
    await originalRename(source, destination)
  }
  syncBuiltinESMExports()
  try {
    await assert.rejects(
      () => writeReleaseManifest(root, SHA),
      /release manifest destination does not match owned temp/,
    )
    assert.equal(await readFile(destinationPath, 'utf8'), 'foreign destination')
  } finally {
    fsPromises.open = originalOpen
    fsPromises.rename = originalRename
    syncBuiltinESMExports()
    await rm(detachedPath, { force: true })
    await rm(destinationPath, { force: true })
  }
  assert.equal(closed, true)
})

test('rejects a case-folded release manifest alias', async () => {
  const root = await fixture()
  await writeFile(path.join(root, 'Release-Manifest.json'), 'alias')
  await assert.rejects(
    () => writeReleaseManifest(root, SHA),
    /case-insensitive release manifest alias/,
  )
})

test('rejects a case-folded release manifest alias before verifying', async () => {
  const root = await fixture()
  await writeFile(path.join(root, 'Release-Manifest.json'), 'alias')
  await assert.rejects(
    () => verifyRelease(root, SHA),
    /case-insensitive release manifest alias/,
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
