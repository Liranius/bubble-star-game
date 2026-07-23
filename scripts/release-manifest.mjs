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
