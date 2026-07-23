import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import {
  lstat,
  open,
  readdir,
  rename,
  rm,
} from 'node:fs/promises'
import path from 'node:path'

const SHA_PATTERN = /^[0-9a-f]{40}$/
const MANIFEST_NAME = 'release-manifest.json'
const MANIFEST_TEMP_PATTERN = /^\.release-manifest\.json\..+\.tmp$/
const READ_ONLY_NO_FOLLOW = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0)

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

function sha256(contents) {
  return createHash('sha256').update(contents).digest('hex')
}

function compareCodeUnits(left, right) {
  if (left < right) return -1
  if (left > right) return 1
  return 0
}

async function assertManifestIsRegular(filePath, allowMissing = false) {
  let metadata
  try {
    metadata = await bigintLstat(filePath)
  } catch (error) {
    if (allowMissing && error?.code === 'ENOENT') return
    throw error
  }
  if (metadata.isSymbolicLink() || !metadata.isFile()) {
    throw new Error('release manifest must be a regular file')
  }
}

function bigintLstat(filePath) {
  return lstat(filePath, { bigint: true })
}

function sameFile(left, right) {
  if (
    typeof left.dev !== 'bigint'
    || typeof left.ino !== 'bigint'
    || typeof right.dev !== 'bigint'
    || typeof right.ino !== 'bigint'
    || left.dev === 0n
    || left.ino === 0n
    || right.dev === 0n
    || right.ino === 0n
  ) {
    return false
  }
  return left.dev === right.dev && left.ino === right.ino
}

function errorAfterCleanup(primaryError, cleanupError, cleanupMessage) {
  if (primaryError && cleanupError) {
    return new AggregateError(
      [primaryError, cleanupError],
      cleanupMessage,
      { cause: primaryError },
    )
  }
  if (primaryError) return primaryError
  if (cleanupError) return new Error(cleanupMessage, { cause: cleanupError })
  return undefined
}

async function readRegularFile(filePath, unsafeMessage, initialMetadata) {
  const before = initialMetadata ?? await bigintLstat(filePath)
  if (before.isSymbolicLink() || !before.isFile()) {
    throw new Error(unsafeMessage)
  }

  let handle
  try {
    handle = await open(filePath, READ_ONLY_NO_FOLLOW)
  } catch (error) {
    if (error?.code === 'ELOOP') {
      throw new Error(unsafeMessage, { cause: error })
    }
    throw error
  }

  let result
  let primaryError
  try {
    const opened = await handle.stat({ bigint: true })
    const afterOpen = await bigintLstat(filePath)
    if (
      !opened.isFile()
      || afterOpen.isSymbolicLink()
      || !afterOpen.isFile()
      || !sameFile(before, opened)
      || !sameFile(opened, afterOpen)
    ) {
      throw new Error(unsafeMessage)
    }
    const contents = await handle.readFile()
    result = { contents, metadata: opened }
  } catch (error) {
    primaryError = error
  }

  let cleanupError
  try {
    await handle.close()
  } catch (error) {
    cleanupError = error
  }
  const failure = errorAfterCleanup(
    primaryError,
    cleanupError,
    'failed to close release file handle',
  )
  if (failure) throw failure
  return result
}

async function inspectAtomicRenameContext(root) {
  const parent = path.dirname(root)
  let rootMetadata
  try {
    rootMetadata = await bigintLstat(root)
  } catch (error) {
    throw new Error('failed to inspect release root for atomic manifest rename', {
      cause: error,
    })
  }
  if (rootMetadata.isSymbolicLink() || !rootMetadata.isDirectory()) {
    throw new Error('release root must be a non-symbolic-link directory')
  }

  let parentMetadata
  try {
    parentMetadata = await bigintLstat(parent)
  } catch (error) {
    throw new Error(
      'failed to inspect release root parent for atomic manifest rename',
      { cause: error },
    )
  }
  if (parentMetadata.isSymbolicLink() || !parentMetadata.isDirectory()) {
    throw new Error(
      'release root parent must be a non-symbolic-link directory',
    )
  }
  if (
    typeof rootMetadata.dev !== 'bigint'
    || typeof parentMetadata.dev !== 'bigint'
    || rootMetadata.dev === 0n
    || parentMetadata.dev === 0n
    || rootMetadata.dev !== parentMetadata.dev
  ) {
    throw new Error(
      'atomic release manifest rename requires root and parent on the same device',
    )
  }
  return { parent, parentMetadata, rootMetadata }
}

function assertAllowedRootEntries(entries) {
  for (const entry of entries) {
    if (
      entry.name !== MANIFEST_NAME
      && entry.name.toLowerCase() === MANIFEST_NAME
    ) {
      throw new Error(
        `release contains a case-insensitive release manifest alias: ${entry.name}`,
      )
    }
    if (MANIFEST_TEMP_PATTERN.test(entry.name)) {
      throw new Error(
        `release contains a reserved release manifest temporary file: ${entry.name}`,
      )
    }
  }
}

async function listFiles(root, relative = '') {
  const directory = path.join(root, ...relative.split('/').filter(Boolean))
  const entries = await readdir(directory, { withFileTypes: true })
  if (relative === '') assertAllowedRootEntries(entries)
  const files = []
  for (const entry of entries.sort((a, b) => compareCodeUnits(a.name, b.name))) {
    const next = relative ? `${relative}/${entry.name}` : entry.name
    if (next === MANIFEST_NAME) continue
    const absolute = path.join(root, ...next.split('/'))
    const metadata = await bigintLstat(absolute)
    if (metadata.isSymbolicLink()) {
      throw new Error(`release may not contain symbolic links: ${next}`)
    }
    if (metadata.isDirectory()) {
      files.push(...await listFiles(root, next))
    } else if (metadata.isFile()) {
      assertSafeRelativePath(next)
      const { contents } = await readRegularFile(
        absolute,
        `release file must remain a regular file: ${next}`,
        metadata,
      )
      files.push({
        path: next,
        size: contents.byteLength,
        sha256: sha256(contents),
      })
    } else {
      throw new Error(`release contains unsupported entry: ${next}`)
    }
  }
  return files
}

export async function writeReleaseManifest(root, commitSha) {
  const initialContext = await inspectAtomicRenameContext(root)
  const manifestPath = path.join(root, MANIFEST_NAME)
  await assertManifestIsRegular(manifestPath, true)
  const manifest = {
    schemaVersion: 1,
    commitSha: validateCommitSha(commitSha),
    files: await listFiles(root),
  }
  const confirmedContext = await inspectAtomicRenameContext(root)
  if (
    !sameFile(initialContext.rootMetadata, confirmedContext.rootMetadata)
    || !sameFile(initialContext.parentMetadata, confirmedContext.parentMetadata)
  ) {
    throw new Error(
      'atomic release manifest rename requires stable root and parent identities',
    )
  }
  const temporaryPath = path.join(
    confirmedContext.parent,
    `.${MANIFEST_NAME}.${process.pid}.${randomUUID()}.tmp`,
  )

  let temporaryHandle
  let ownsTemporaryPath = false
  try {
    temporaryHandle = await open(temporaryPath, 'wx')
    ownsTemporaryPath = true
  } catch (error) {
    throw new Error(
      'failed to create release manifest temp in root parent',
      { cause: error },
    )
  }

  const failures = []
  let renamed = false
  try {
    await temporaryHandle.writeFile(`${JSON.stringify(manifest, null, 2)}\n`)
  } catch (error) {
    failures.push(error)
  }
  try {
    await temporaryHandle.close()
  } catch (error) {
    failures.push(error)
  }
  if (failures.length === 0) {
    try {
      await rename(temporaryPath, manifestPath)
      renamed = true
    } catch (error) {
      failures.push(error)
    }
  }

  if (ownsTemporaryPath && !renamed) {
    try {
      await rm(temporaryPath, { force: true })
    } catch (error) {
      failures.push(error)
    }
  }
  if (failures.length === 1) throw failures[0]
  if (failures.length > 1) {
    throw new AggregateError(
      failures,
      'release manifest write failed and cleanup also failed',
      { cause: failures[0] },
    )
  }
  return manifest
}

export async function verifyRelease(root, expectedSha) {
  const expected = validateCommitSha(expectedSha)
  assertAllowedRootEntries(await readdir(root, { withFileTypes: true }))
  const manifestPath = path.join(root, MANIFEST_NAME)
  const { contents } = await readRegularFile(
    manifestPath,
    'release manifest must be a regular file',
  )
  const manifest = JSON.parse(contents.toString('utf8'))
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
