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
