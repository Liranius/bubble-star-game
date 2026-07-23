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
