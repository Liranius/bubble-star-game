import { lstat, readFile } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

const DEPLOYMENT_BASE = new URL('https://bubble-star-game.invalid/')
const ASSET_PREFIX = '/bubble-star-game/assets/'
const DEPLOYMENT_PREFIX = '/bubble-star-game/'
const MANIFEST_BASE = new URL(DEPLOYMENT_PREFIX, DEPLOYMENT_BASE)
const ENCODED_SEPARATOR_OR_NUL = /%(?:00|2f|5c)/i
const REQUIRED_PWA_FILES = [
  'favicon.ico',
  'pwa-icon.svg',
  'pwa-64x64.png',
  'pwa-192x192.png',
  'pwa-512x512.png',
  'maskable-icon-512x512.png',
  'apple-touch-icon-180x180.png',
  'manifest.webmanifest',
  'sw.js',
]
const REQUIRED_HTML_LINKS = [
  ['manifest', '/bubble-star-game/manifest.webmanifest'],
  ['apple-touch-icon', '/bubble-star-game/apple-touch-icon-180x180.png'],
]
const REQUIRED_ICON_LINKS = [
  '/bubble-star-game/favicon.ico',
  '/bubble-star-game/pwa-icon.svg',
]
const EXPECTED_MANIFEST = {
  id: '/bubble-star-game/',
  name: '气泡星星',
  short_name: '气泡星星',
  start_url: '/bubble-star-game/',
  scope: '/bubble-star-game/',
  display: 'standalone',
  theme_color: '#eef3ff',
  background_color: '#eef3ff',
}
const REQUIRED_MANIFEST_ICONS = [
  ['192x192', 'any'],
  ['512x512', 'any'],
  ['512x512', 'maskable'],
]
const INACTIVE_HTML_ELEMENTS = new Set([
  'textarea',
  'title',
  'xmp',
  'iframe',
  'noembed',
  'noframes',
  'noscript',
])
const REGEX_CONTROL_STATEMENTS = new Set(['if', 'for', 'while', 'with'])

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
    || /(?:^|\/)[a-z]:/i.test(value)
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

function parseManifestIconReference(value) {
  if (typeof value !== 'string') {
    throw new Error('invalid manifest icon src')
  }
  const rawPath = value.split(/[?#]/, 1)[0]
  if (ENCODED_SEPARATOR_OR_NUL.test(rawPath)) {
    unsafeAssetReference(value)
  }
  assertSafePathSyntax(rawPath, value)
  assertSafePathSyntax(decodeSafely(rawPath, value), value)

  let url
  try {
    url = new URL(value, MANIFEST_BASE)
  } catch {
    unsafeAssetReference(value)
  }
  if (
    url.origin !== MANIFEST_BASE.origin
    || !url.pathname.startsWith(DEPLOYMENT_PREFIX)
  ) {
    throw new Error(
      `manifest icon must stay within ${DEPLOYMENT_PREFIX}: ${JSON.stringify(value)}`,
    )
  }

  const pathname = decodeSafely(url.pathname, value)
  assertSafePathSyntax(pathname, value)
  if (!pathname.startsWith(DEPLOYMENT_PREFIX)) {
    throw new Error(
      `manifest icon must stay within ${DEPLOYMENT_PREFIX}: ${JSON.stringify(value)}`,
    )
  }
  const relative = pathname.slice(DEPLOYMENT_PREFIX.length)
  if (relative === '' || relative.startsWith('/')) {
    unsafeAssetReference(value)
  }
  return relative
}

function attributeValue(tag, name) {
  for (const match of tag.matchAll(
    /\s+([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g,
  )) {
    if (match[1].toLowerCase() === name.toLowerCase()) {
      return match[2] ?? match[3] ?? match[4] ?? ''
    }
  }
  return undefined
}

function linkReferences(html) {
  return [...html.matchAll(/<link\b[^>]*>/gi)].map(match => ({
    relationships: (
      attributeValue(match[0], 'rel')
        ?.split(/\s+/)
        .map(value => value.toLowerCase())
      ?? []
    ),
    href: attributeValue(match[0], 'href'),
  }))
}

function findTagEnd(html, start) {
  let quote
  for (let index = start; index < html.length; index += 1) {
    const character = html[index]
    if (quote !== undefined) {
      if (character === quote) quote = undefined
    } else if (character === '"' || character === '\'') {
      quote = character
    } else if (character === '>') {
      return index
    }
  }
  return -1
}

function findRawTextClosing(lowerHtml, name, start) {
  let searchFrom = start
  while (searchFrom < lowerHtml.length) {
    const candidate = lowerHtml.indexOf(`</${name}`, searchFrom)
    if (candidate === -1) return -1
    const following = lowerHtml[candidate + name.length + 2]
    if (following === undefined || /[\s/>]/.test(following)) {
      return candidate
    }
    searchFrom = candidate + name.length + 2
  }
  return -1
}

function findTemplateClosing(html, lowerHtml, start) {
  let depth = 1
  let index = start
  while (index < lowerHtml.length) {
    const tagStart = lowerHtml.indexOf('<', index)
    if (tagStart === -1) return -1
    if (lowerHtml.startsWith('<!--', tagStart)) {
      const commentEnd = lowerHtml.indexOf('-->', tagStart + 4)
      if (commentEnd === -1) return -1
      index = commentEnd + 3
      continue
    }

    const end = findTagEnd(html, tagStart + 1)
    if (end === -1) return -1
    const nameMatch = html
      .slice(tagStart + 1, end)
      .match(/^\s*(\/?)\s*([a-z][\w-]*)/i)
    if (!nameMatch) {
      index = end + 1
      continue
    }

    const closingTag = nameMatch[1] === '/'
    const name = nameMatch[2].toLowerCase()
    if (name === 'template') {
      depth += closingTag ? -1 : 1
      if (depth === 0) return tagStart
    } else if (!closingTag && name === 'plaintext') {
      return -1
    } else if (!closingTag && INACTIVE_HTML_ELEMENTS.has(name)) {
      const closingStart = findRawTextClosing(lowerHtml, name, end + 1)
      if (closingStart === -1) return -1
      const closingEnd = findTagEnd(html, closingStart + name.length + 2)
      if (closingEnd === -1) return -1
      index = closingEnd + 1
      continue
    } else if (!closingTag && (name === 'script' || name === 'style')) {
      const closingStart = findRawTextClosing(lowerHtml, name, end + 1)
      if (closingStart === -1) return -1
      const closingEnd = findTagEnd(html, closingStart + name.length + 2)
      if (closingEnd === -1) return -1
      index = closingEnd + 1
      continue
    }
    index = end + 1
  }
  return -1
}

function activeHtmlTags(html) {
  const lowerHtml = html.toLowerCase()
  let active = ''
  let index = 0
  while (index < html.length) {
    const opening = html.indexOf('<', index)
    if (opening === -1) break
    if (html.startsWith('<!--', opening)) {
      const closing = html.indexOf('-->', opening + 4)
      if (closing === -1) break
      index = closing + 3
      continue
    }

    const end = findTagEnd(html, opening + 1)
    if (end === -1) break
    const tag = html.slice(opening, end + 1)
    const nameMatch = tag.match(/^<\s*(\/?)\s*([a-z][\w-]*)/i)
    if (!nameMatch) {
      index = end + 1
      continue
    }

    const closingTag = nameMatch[1] === '/'
    const name = nameMatch[2].toLowerCase()
    if (!closingTag && name === 'plaintext') break
    const inactive = !closingTag && (
      name === 'template'
      || INACTIVE_HTML_ELEMENTS.has(name)
    )
    if (!closingTag && !inactive) active += tag
    if (
      !closingTag
      && (name === 'script' || name === 'style' || inactive)
    ) {
      const closingStart = name === 'template'
        ? findTemplateClosing(html, lowerHtml, end + 1)
        : findRawTextClosing(lowerHtml, name, end + 1)
      if (closingStart === -1) break
      const closingEnd = findTagEnd(html, closingStart + name.length + 2)
      if (closingEnd === -1) break
      index = closingEnd + 1
    } else {
      index = end + 1
    }
  }
  return active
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

function htmlAssetReferences(html) {
  const references = []
  for (const match of html.matchAll(/<[a-z][\w-]*\b[^>]*>/gi)) {
    for (const name of ['src', 'href']) {
      const value = attributeValue(match[0], name)
      if (value !== undefined) references.push(value)
    }
  }
  return references
}

async function assertRegularFile(
  root,
  relative,
  message = `missing PWA file: ${relative}`,
) {
  const normalizedRoot = resolve(root)
  const rootPrefix = normalizedRoot.endsWith(sep)
    ? normalizedRoot
    : `${normalizedRoot}${sep}`
  const candidate = resolve(normalizedRoot, relative)
  if (candidate === normalizedRoot || !candidate.startsWith(rootPrefix)) {
    throw new Error(`PWA file resolves outside web build root: ${relative}`)
  }
  let metadata
  try {
    metadata = await lstat(candidate)
  } catch {
    throw new Error(message)
  }
  if (!metadata.isFile()) throw new Error(message)
  return candidate
}

async function readJson(candidate) {
  return JSON.parse(await readFile(candidate, 'utf8'))
}

function assertRequiredHtmlLinks(html) {
  const links = linkReferences(html)
  for (const [relationship, href] of REQUIRED_HTML_LINKS) {
    if (!links.some(link => (
      link.href === href && link.relationships.includes(relationship)
    ))) {
      throw new Error(`${relationship} link must use ${href}`)
    }
  }
  const icons = links.filter(link => link.relationships.includes('icon'))
  for (const href of REQUIRED_ICON_LINKS) {
    if (!icons.some(icon => icon.href === href)) {
      throw new Error(`icon links must include ${href}`)
    }
  }
}

function validateManifest(manifest) {
  if (manifest === null || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error('invalid manifest')
  }
  for (const [key, value] of Object.entries(EXPECTED_MANIFEST)) {
    if (manifest[key] !== value) {
      throw new Error(`invalid manifest ${key}`)
    }
  }
  if (Object.hasOwn(manifest, 'orientation')) {
    throw new Error('manifest must not set orientation')
  }
  if (!Array.isArray(manifest.icons)) {
    throw new Error('invalid manifest icons')
  }

  const relativeIcons = []
  const iconSignatures = []
  for (const icon of manifest.icons) {
    if (icon === null || typeof icon !== 'object' || Array.isArray(icon)) {
      throw new Error('invalid manifest icons')
    }
    if (icon.purpose !== 'any' && icon.purpose !== 'maskable') {
      throw new Error('invalid manifest icon purpose')
    }
    relativeIcons.push(parseManifestIconReference(icon.src))
    iconSignatures.push([icon.sizes, icon.purpose, icon.type])
  }

  const hasExactRequiredIcons = (
    iconSignatures.length === REQUIRED_MANIFEST_ICONS.length
    && REQUIRED_MANIFEST_ICONS.every(([sizes, purpose]) => (
      iconSignatures.filter(signature => (
        signature[0] === sizes
        && signature[1] === purpose
        && signature[2] === 'image/png'
      )).length === 1
    ))
  )
  if (!hasExactRequiredIcons) {
    throw new Error('invalid manifest icons')
  }
  return relativeIcons
}

function skipQuotedJavaScript(source, start) {
  const quote = source[start]
  let escaped = false
  for (let index = start + 1; index < source.length; index += 1) {
    const character = source[index]
    if (escaped) {
      escaped = false
    } else if (character === '\\') {
      escaped = true
    } else if (character === quote) {
      return index + 1
    }
  }
  return source.length
}

function canStartRegularExpression(source, start) {
  let previous = start - 1
  while (previous >= 0 && /\s/.test(source[previous])) previous -= 1
  if (previous < 0 || /[([{=,:;!?&|}]/.test(source[previous])) return true
  if (source[previous] === '>' && source[previous - 1] === '=') return true
  if (source[previous] === ')') {
    let depth = 1
    for (let index = previous - 1; index >= 0; index -= 1) {
      if (source[index] === ')') {
        depth += 1
      } else if (source[index] === '(') {
        depth -= 1
        if (depth === 0) {
          const keyword = source
            .slice(0, index)
            .match(/([a-z_$][\w$]*)\s*$/i)?.[1]
          if (REGEX_CONTROL_STATEMENTS.has(keyword)) return true
          break
        }
      }
    }
  }
  const keyword = source.slice(0, previous + 1).match(/([a-z_$][\w$]*)$/i)?.[1]
  return new Set([
    'await',
    'case',
    'delete',
    'do',
    'else',
    'in',
    'instanceof',
    'new',
    'of',
    'return',
    'throw',
    'typeof',
    'void',
    'yield',
  ]).has(keyword)
}

function skipRegularExpression(source, start) {
  let escaped = false
  let characterClass = false
  for (let index = start + 1; index < source.length; index += 1) {
    const character = source[index]
    if (escaped) {
      escaped = false
    } else if (character === '\\') {
      escaped = true
    } else if (character === '[') {
      characterClass = true
    } else if (character === ']' && characterClass) {
      characterClass = false
    } else if (character === '/' && !characterClass) {
      let end = index + 1
      while (/[a-z]/i.test(source[end] ?? '')) end += 1
      return end
    } else if (character === '\n' || character === '\r') {
      return index
    }
  }
  return source.length
}

function skipJavaScriptWhitespace(source, start) {
  let index = start
  while (/\s/.test(source[index] ?? '')) index += 1
  return index
}

function findPrecacheArrayStart(serviceWorker) {
  const identifierCharacter = /[\w$]/
  for (let index = 0; index < serviceWorker.length;) {
    if (serviceWorker.startsWith('//', index)) {
      const newline = serviceWorker.indexOf('\n', index + 2)
      index = newline === -1 ? serviceWorker.length : newline + 1
      continue
    }
    if (serviceWorker.startsWith('/*', index)) {
      const closing = serviceWorker.indexOf('*/', index + 2)
      index = closing === -1 ? serviceWorker.length : closing + 2
      continue
    }
    if (
      serviceWorker[index] === '"'
      || serviceWorker[index] === '\''
      || serviceWorker[index] === '`'
    ) {
      index = skipQuotedJavaScript(serviceWorker, index)
      continue
    }
    if (
      serviceWorker[index] === '/'
      && canStartRegularExpression(serviceWorker, index)
    ) {
      index = skipRegularExpression(serviceWorker, index)
      continue
    }

    const previous = serviceWorker[index - 1] ?? ''
    if (
      !identifierCharacter.test(previous)
      && serviceWorker.startsWith('self.__WB_MANIFEST', index)
    ) {
      let next = skipJavaScriptWhitespace(
        serviceWorker,
        index + 'self.__WB_MANIFEST'.length,
      )
      if (serviceWorker[next] === '=') {
        next = skipJavaScriptWhitespace(serviceWorker, next + 1)
        if (serviceWorker[next] === '[') return next
      }
    }
    if (
      !identifierCharacter.test(previous)
      && serviceWorker.startsWith('precacheAndRoute', index)
    ) {
      let next = skipJavaScriptWhitespace(
        serviceWorker,
        index + 'precacheAndRoute'.length,
      )
      if (serviceWorker[next] === '(') {
        next = skipJavaScriptWhitespace(serviceWorker, next + 1)
        if (serviceWorker[next] === '[') return next
      }
    }
    index += 1
  }
  return -1
}

function precacheManifestSource(serviceWorker) {
  const start = findPrecacheArrayStart(serviceWorker)
  if (start === -1) return ''
  let depth = 0
  for (let index = start; index < serviceWorker.length; index += 1) {
    const character = serviceWorker[index]
    if (serviceWorker.startsWith('//', index)) {
      const newline = serviceWorker.indexOf('\n', index + 2)
      index = newline === -1 ? serviceWorker.length : newline
      continue
    }
    if (serviceWorker.startsWith('/*', index)) {
      const closing = serviceWorker.indexOf('*/', index + 2)
      index = closing === -1 ? serviceWorker.length : closing + 1
      continue
    }
    if (character === '"' || character === '\'' || character === '`') {
      index = skipQuotedJavaScript(serviceWorker, index) - 1
    } else if (character === '[') {
      depth += 1
    } else if (character === ']') {
      depth -= 1
      if (depth === 0) return serviceWorker.slice(start, index + 1)
    }
  }
  return ''
}

function withoutJavaScriptComments(source) {
  let active = ''
  for (let index = 0; index < source.length;) {
    if (source.startsWith('//', index)) {
      const newline = source.indexOf('\n', index + 2)
      index = newline === -1 ? source.length : newline
      continue
    }
    if (source.startsWith('/*', index)) {
      const closing = source.indexOf('*/', index + 2)
      index = closing === -1 ? source.length : closing + 2
      continue
    }
    if (
      source[index] === '"'
      || source[index] === '\''
      || source[index] === '`'
    ) {
      const end = skipQuotedJavaScript(source, index)
      active += source.slice(index, end)
      index = end
      continue
    }
    active += source[index]
    index += 1
  }
  return active
}

function splitTopLevel(source) {
  const segments = []
  let start = 0
  let squareDepth = 0
  let objectDepth = 0
  let parenthesisDepth = 0
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index]
    if (character === '"' || character === '\'' || character === '`') {
      index = skipQuotedJavaScript(source, index) - 1
    } else if (character === '[') {
      squareDepth += 1
    } else if (character === ']') {
      squareDepth -= 1
    } else if (character === '{') {
      objectDepth += 1
    } else if (character === '}') {
      objectDepth -= 1
    } else if (character === '(') {
      parenthesisDepth += 1
    } else if (character === ')') {
      parenthesisDepth -= 1
    } else if (
      character === ','
      && squareDepth === 0
      && objectDepth === 0
      && parenthesisDepth === 0
    ) {
      segments.push(source.slice(start, index).trim())
      start = index + 1
    }
  }
  segments.push(source.slice(start).trim())
  return segments.filter(Boolean)
}

function referenceLiteralValue(value) {
  const literal = value.trim()
  if (literal.startsWith('"') && literal.endsWith('"')) {
    try {
      const parsed = JSON.parse(literal)
      return typeof parsed === 'string' ? parsed : undefined
    } catch {
      return undefined
    }
  }
  if (literal.startsWith('\'') && literal.endsWith('\'')) {
    return literal.slice(1, -1)
  }
  return undefined
}

function precacheReferences(precacheManifest) {
  const references = new Set()
  const source = withoutJavaScriptComments(precacheManifest).trim()
  if (!source.startsWith('[') || !source.endsWith(']')) return references
  const entries = splitTopLevel(source.slice(1, -1))
  for (const entry of entries) {
    const direct = referenceLiteralValue(entry)
    if (direct !== undefined) {
      references.add(direct)
      continue
    }
    if (!entry.startsWith('{') || !entry.endsWith('}')) continue
    const properties = splitTopLevel(entry.slice(1, -1))
    if (properties.some(property => property.startsWith('...'))) {
      throw new Error('ambiguous service worker precache entry: object spread')
    }
    if (properties.some(property => property.startsWith('['))) {
      throw new Error('ambiguous service worker precache entry: computed property')
    }
    const urlProperties = []
    for (const property of properties) {
      if (/^(?:get|set)\s+(?:url|"url"|'url')\s*\(/.test(property)) {
        throw new Error('ambiguous service worker precache entry: url accessor')
      }
      const match = property.match(/^(?:url|"url"|'url')\s*:\s*([\s\S]+)$/)
      if (match) urlProperties.push(match[1])
    }
    if (urlProperties.length > 1) {
      throw new Error('ambiguous service worker precache entry: duplicate url')
    }
    if (urlProperties.length === 1) {
      const url = referenceLiteralValue(urlProperties[0])
      if (url !== undefined) references.add(url)
    }
  }
  return references
}

export async function verifyWebBuild(rootInput = 'dist') {
  const root = resolve(rootInput)
  const rootPrefix = root.endsWith(sep) ? root : `${root}${sep}`
  const indexPath = await assertRegularFile(
    root,
    'index.html',
    'index.html must be a regular file inside the web build root',
  )
  const html = await readFile(indexPath, 'utf8')
  const activeHtml = activeHtmlTags(html)
  for (const reference of executableStyleReferences(activeHtml)) {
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
    htmlAssetReferences(activeHtml)
      .map(reference => parseAssetReference(reference))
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

  assertRequiredHtmlLinks(activeHtml)
  const pwaFiles = new Map()
  for (const relative of REQUIRED_PWA_FILES) {
    pwaFiles.set(relative, await assertRegularFile(root, relative))
  }

  const manifest = await readJson(pwaFiles.get('manifest.webmanifest'))
  const manifestIcons = validateManifest(manifest)
  for (const relative of manifestIcons) {
    await assertRegularFile(root, relative)
  }

  const serviceWorker = await readFile(pwaFiles.get('sw.js'), 'utf8')
  const precacheManifest = precacheManifestSource(serviceWorker)
  const serviceWorkerReferences = precacheReferences(precacheManifest)
  const requiredPrecacheReferences = new Set([
    'index.html',
    ...matches.map(pathname => pathname.slice(DEPLOYMENT_PREFIX.length)),
    ...manifestIcons,
    'favicon.ico',
    'pwa-icon.svg',
    'pwa-64x64.png',
    'apple-touch-icon-180x180.png',
  ])
  for (const reference of requiredPrecacheReferences) {
    if (!serviceWorkerReferences.has(reference)) {
      throw new Error(`service worker does not precache ${reference}`)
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
