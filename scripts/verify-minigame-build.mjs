import { lstat, readdir, readFile } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parse } from 'acorn'

export const MAX_MINIGAME_BYTES = 4 * 1024 * 1024

const REQUIRED_FILES = [
  'game.js',
  'game.json',
  'project.config.json',
  'share-friend.png',
  'share-moments.png',
]
const FORBIDDEN_STARTUP_MARKERS = [
  'react-dom',
  'document.getElementById',
  'localStorage',
  'virtual:pwa-register',
  'navigator.serviceWorker',
]
const REAL_APP_ID_PATTERN = /^wx[0-9a-fA-F]{16}$/

function expectedAppidOrTourist(appid) {
  if (appid === undefined || appid === '' || appid === 'touristappid') {
    return 'touristappid'
  }
  if (typeof appid !== 'string' || !REAL_APP_ID_PATTERN.test(appid)) {
    throw new Error('invalid expected WeChat Mini Game AppID')
  }
  return appid
}

async function metadataOrUndefined(path) {
  try {
    return await lstat(path)
  } catch (error) {
    if (error?.code === 'ENOENT') return undefined
    throw error
  }
}

function resolveContained(root, relativePath) {
  const candidate = resolve(root, relativePath)
  const fromRoot = relative(root, candidate)
  if (
    fromRoot === '' ||
    fromRoot === '..' ||
    fromRoot.startsWith(`..${sep}`) ||
    isAbsolute(fromRoot)
  ) {
    throw new Error(`mini-game output path escapes build root: ${relativePath}`)
  }
  return candidate
}

async function assertBuildRoot(root) {
  const metadata = await metadataOrUndefined(root)
  if (metadata?.isSymbolicLink()) {
    throw new Error('mini-game build root must not be a symbolic link')
  }
  if (!metadata || !metadata.isDirectory()) {
    throw new Error('mini-game build root must be a directory')
  }
}

async function assertRequiredRegularFile(root, name) {
  const candidate = resolveContained(root, name)
  const metadata = await metadataOrUndefined(candidate)
  if (!metadata || metadata.isSymbolicLink() || !metadata.isFile()) {
    throw new Error(`required regular file is missing or invalid: ${name}`)
  }
  return { candidate, metadata }
}

async function enumerateEntries(root, directory = root, prefix = '') {
  const paths = []
  for (const name of await readdir(directory)) {
    const relativePath = prefix === '' ? name : `${prefix}/${name}`
    const candidate = resolveContained(root, relativePath)
    const metadata = await lstat(candidate)
    if (metadata.isSymbolicLink()) {
      throw new Error(`symbolic link is not allowed in mini-game output: ${relativePath}`)
    }
    paths.push({ relativePath, metadata })
    if (metadata.isDirectory()) {
      paths.push(...(await enumerateEntries(root, candidate, relativePath)))
    } else if (!metadata.isFile()) {
      throw new Error(`unsupported mini-game output entry: ${relativePath}`)
    }
  }
  return paths
}

async function readConfig(path, label) {
  let value
  try {
    value = JSON.parse(await readFile(path, 'utf8'))
  } catch {
    throw new Error(`invalid ${label} config JSON`)
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`invalid ${label} config JSON`)
  }
  return value
}

function assertGameConfig(game) {
  if (
    game.deviceOrientation !== 'portrait' ||
    game.showStatusBar !== false ||
    game.networkTimeout?.request !== 10_000
  ) {
    throw new Error('invalid game config: portrait settings are required')
  }
}

function assertProjectConfig(project, expectedAppid) {
  if (
    project.compileType !== 'game' ||
    project.projectname !== 'bubble-star-game' ||
    project.miniprogramRoot !== './' ||
    project.libVersion !== 'latest' ||
    project.setting?.es6 !== true ||
    project.setting?.minified !== true ||
    project.setting?.uploadWithSourceMap !== false
  ) {
    throw new Error('invalid project config for a standalone mini-game')
  }
  if (project.appid !== expectedAppid) {
    throw new Error('WeChat Mini Game AppID mismatch')
  }
}

function assertNoModuleLoads(syntaxTree) {
  const pending = [syntaxTree]
  while (pending.length > 0) {
    const node = pending.pop()
    if (node.type === 'ImportExpression') {
      throw new Error('game.js contains module syntax or an external chunk loader')
    }
    if (
      node.type === 'CallExpression' &&
      node.callee?.type === 'Identifier' &&
      node.callee.name === 'require'
    ) {
      throw new Error('game.js contains module syntax or an external chunk loader')
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) {
        for (const item of value) {
          if (item?.type) pending.push(item)
        }
      } else if (value?.type) {
        pending.push(value)
      }
    }
  }
}

function assertStandaloneBundle(source) {
  if (source.trim().length === 0) throw new Error('game.js must not be empty')
  for (const marker of FORBIDDEN_STARTUP_MARKERS) {
    if (source.toLowerCase().includes(marker.toLowerCase())) {
      throw new Error(`game.js contains forbidden startup marker: ${marker}`)
    }
  }
  let syntaxTree
  try {
    syntaxTree = parse(source, { ecmaVersion: 'latest', sourceType: 'script' })
  } catch {
    throw new Error('game.js contains module syntax or is not a valid standalone script')
  }
  assertNoModuleLoads(syntaxTree)
}

export async function verifyMiniGameBuild(
  outputRoot = 'dist/minigame',
  { expectedAppid, maxBytes = MAX_MINIGAME_BYTES } = {},
) {
  const selectedAppid = expectedAppidOrTourist(expectedAppid)
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) {
    throw new Error('invalid maximum byte limit')
  }
  if (maxBytes > MAX_MINIGAME_BYTES) {
    throw new Error(`maximum byte limit cannot exceed ${MAX_MINIGAME_BYTES}`)
  }
  const root = resolve(outputRoot)
  await assertBuildRoot(root)

  const required = new Map()
  for (const name of REQUIRED_FILES) {
    required.set(name, await assertRequiredRegularFile(root, name))
  }

  const entries = await enumerateEntries(root)
  const entryPaths = entries.map((entry) => entry.relativePath).sort()
  const unexpected = entryPaths.filter((path) => !REQUIRED_FILES.includes(path))
  if (unexpected.length > 0 || entryPaths.length !== REQUIRED_FILES.length) {
    throw new Error(
      `unexpected mini-game output: ${unexpected.join(', ') || entryPaths.join(', ')}`,
    )
  }

  const totalBytes = entries.reduce((total, entry) => total + entry.metadata.size, 0)
  if (totalBytes > maxBytes) {
    throw new Error(`mini-game output exceeds ${maxBytes} bytes: ${totalBytes}`)
  }

  const game = await readConfig(required.get('game.json').candidate, 'game')
  const project = await readConfig(required.get('project.config.json').candidate, 'project')
  assertGameConfig(game)
  assertProjectConfig(project, selectedAppid)
  const bundle = await readFile(required.get('game.js').candidate, 'utf8')
  assertStandaloneBundle(bundle)

  return {
    files: [...REQUIRED_FILES],
    totalBytes,
    appid: selectedAppid,
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const result = await verifyMiniGameBuild(process.argv[2] ?? 'dist/minigame', {
      expectedAppid: process.env.WECHAT_MINIGAME_APP_ID,
    })
    const target = result.appid === 'touristappid' ? 'touristappid' : 'configured AppID'
    console.log(
      `verified ${result.files.length} mini-game files (${result.totalBytes} bytes, ${target})`,
    )
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}
