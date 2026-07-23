import { createHash, randomUUID } from 'node:crypto'
import {
  lstat,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises'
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

function compareCodeUnits(left, right) {
  if (left < right) return -1
  if (left > right) return 1
  return 0
}

async function assertManifestIsRegular(filePath, allowMissing = false) {
  let metadata
  try {
    metadata = await lstat(filePath)
  } catch (error) {
    if (allowMissing && error?.code === 'ENOENT') return
    throw error
  }
  if (metadata.isSymbolicLink() || !metadata.isFile()) {
    throw new Error('release manifest must be a regular file')
  }
}

async function listFiles(root, relative = '') {
  const directory = path.join(root, ...relative.split('/').filter(Boolean))
  const entries = await readdir(directory, { withFileTypes: true })
  const files = []
  for (const entry of entries.sort((a, b) => compareCodeUnits(a.name, b.name))) {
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
  const manifestPath = path.join(root, MANIFEST_NAME)
  await assertManifestIsRegular(manifestPath, true)
  const manifest = {
    schemaVersion: 1,
    commitSha: validateCommitSha(commitSha),
    files: await listFiles(root),
  }
  const temporaryPath = path.join(
    root,
    `.${MANIFEST_NAME}.${process.pid}.${randomUUID()}.tmp`,
  )
  try {
    await writeFile(
      temporaryPath,
      `${JSON.stringify(manifest, null, 2)}\n`,
      { flag: 'wx' },
    )
    await rename(temporaryPath, manifestPath)
  } finally {
    await rm(temporaryPath, { force: true })
  }
  return manifest
}

export async function verifyRelease(root, expectedSha) {
  const expected = validateCommitSha(expectedSha)
  const manifestPath = path.join(root, MANIFEST_NAME)
  await assertManifestIsRegular(manifestPath)
  const manifest = JSON.parse(
    await readFile(manifestPath, 'utf8'),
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
