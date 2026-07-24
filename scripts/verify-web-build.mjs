import { lstat, readFile } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

const DEPLOYMENT_BASE = new URL('https://bubble-star-game.invalid/')
const ASSET_PREFIX = '/bubble-star-game/assets/'
const DEPLOYMENT_PREFIX = '/bubble-star-game/'
const ENCODED_SEPARATOR_OR_NUL = /%(?:00|2f|5c)/i

function unsafeAssetReference(value) {
  throw new Error(`unsafe asset reference: ${JSON.stringify(value)}`)
}

function decodeSafely(value, original) {
  try {
    return decodeURIComponent(value)
  } catch {
    unsafeAssetReference(original)
  }
}

function assertSafePathSyntax(value, original) {
  if (
    value.includes('\\')
    || value.includes('\0')
    || value.split('/').some(segment => segment === '.' || segment === '..')
  ) {
    unsafeAssetReference(original)
  }
}

function parseAssetReference(value) {
  let url
  try {
    url = new URL(value, DEPLOYMENT_BASE)
  } catch {
    unsafeAssetReference(value)
  }
  if (url.origin !== DEPLOYMENT_BASE.origin) return undefined

  const rawPath = value.split(/[?#]/, 1)[0]
  const targetsAssets = (
    rawPath.includes('/bubble-star-game/assets')
    || url.pathname.startsWith(ASSET_PREFIX)
  )
  if (!targetsAssets) return undefined

  if (ENCODED_SEPARATOR_OR_NUL.test(rawPath)) {
    unsafeAssetReference(value)
  }
  assertSafePathSyntax(rawPath, value)
  assertSafePathSyntax(decodeSafely(rawPath, value), value)

  if (!url.pathname.startsWith(ASSET_PREFIX)) {
    unsafeAssetReference(value)
  }
  const pathname = decodeSafely(url.pathname, value)
  assertSafePathSyntax(pathname, value)
  return pathname
}

function attributeValue(tag, name) {
  return tag.match(new RegExp(`\\b${name}\\s*=\\s*"([^"]+)"`, 'i'))?.[1]
}

function executableStyleReferences(html) {
  const references = []
  for (const match of html.matchAll(/<script\b[^>]*>/gi)) {
    const source = attributeValue(match[0], 'src')
    if (source !== undefined) references.push(source)
  }
  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const relationship = attributeValue(match[0], 'rel')
    const href = attributeValue(match[0], 'href')
    if (
      href !== undefined
      && relationship?.split(/\s+/).some(value => value.toLowerCase() === 'stylesheet')
    ) {
      references.push(href)
    }
  }
  return references
}

export async function verifyWebBuild(rootInput = 'dist') {
  const root = resolve(rootInput)
  const rootPrefix = root.endsWith(sep) ? root : `${root}${sep}`
  const html = await readFile(resolve(root, 'index.html'), 'utf8')
  for (const reference of executableStyleReferences(html)) {
    let url
    try {
      url = new URL(reference, DEPLOYMENT_BASE)
    } catch {
      unsafeAssetReference(reference)
    }
    if (
      url.origin === DEPLOYMENT_BASE.origin
      && parseAssetReference(reference) === undefined
    ) {
      throw new Error(
        `same-origin executable and stylesheet references must use the production asset prefix: ${JSON.stringify(reference)}`,
      )
    }
  }
  const matches = [...new Map(
    [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
      .map(match => parseAssetReference(match[1]))
      .filter(Boolean)
      .map(pathname => [pathname, pathname]),
  ).values()]

  const hasJavaScript = matches.some(pathname => /\.m?js$/i.test(pathname))
  const hasCss = matches.some(pathname => /\.css$/i.test(pathname))
  if (!hasJavaScript || !hasCss) {
    throw new Error(
      'built HTML must reference both JavaScript and CSS under /bubble-star-game/assets/',
    )
  }
  for (const pathname of matches) {
    const relative = pathname.slice(DEPLOYMENT_PREFIX.length)
    const candidate = resolve(root, relative)
    if (candidate === root || !candidate.startsWith(rootPrefix)) {
      throw new Error(`built asset resolves outside web build root: ${pathname}`)
    }
    const metadata = await lstat(candidate)
    if (!metadata.isFile()) {
      throw new Error(`built asset must be a regular file: ${pathname}`)
    }
  }
  return matches.length
}

if (
  process.argv[1]
  && import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const count = await verifyWebBuild(process.argv[2])
  console.log(`verified ${count} deployed asset references`)
}
