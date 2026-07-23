import { resolve } from 'node:path'
import { verifyRelease } from './release-manifest.mjs'

const [root, expectedSha] = process.argv.slice(2)
if (!root || !expectedSha) {
  throw new Error('usage: node scripts/verify-release.mjs <release-root> <sha>')
}
await verifyRelease(resolve(root), expectedSha)
console.log(`release ${expectedSha} is valid`)
