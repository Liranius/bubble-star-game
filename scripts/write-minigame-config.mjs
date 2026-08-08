import {
  lstat,
  mkdir,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const APP_ID_PATTERN = /^wx[0-9a-fA-F]{16}$/
const sourceRoot = fileURLToPath(new URL('../minigame/', import.meta.url))

function selectedAppid(appid) {
  if (appid === undefined || appid === '') return 'touristappid'
  if (typeof appid !== 'string' || !APP_ID_PATTERN.test(appid)) {
    throw new Error('invalid WeChat Mini Game AppID')
  }
  return appid
}

async function existingMetadata(path) {
  try {
    return await lstat(path)
  } catch (error) {
    if (error?.code === 'ENOENT') return undefined
    throw error
  }
}

async function assertWritableDirectory(root) {
  const before = await existingMetadata(root)
  if (before?.isSymbolicLink() || (before && !before.isDirectory())) {
    throw new Error('mini-game output root must be a non-symbolic-link directory')
  }
  if (!before) await mkdir(root, { recursive: true })
  const after = await lstat(root)
  if (after.isSymbolicLink() || !after.isDirectory()) {
    throw new Error('mini-game output root must be a non-symbolic-link directory')
  }
}

async function assertReplaceableRegularFile(path) {
  const metadata = await existingMetadata(path)
  if (metadata && (metadata.isSymbolicLink() || !metadata.isFile())) {
    throw new Error(`mini-game config destination must be a regular file: ${path}`)
  }
}

export async function writeMiniGameConfig(outputRoot, { appid } = {}) {
  const selected = selectedAppid(appid)
  const [gameSource, projectSource] = await Promise.all([
    readFile(resolve(sourceRoot, 'game.json'), 'utf8'),
    readFile(resolve(sourceRoot, 'project.config.template.json'), 'utf8'),
  ])
  const game = JSON.parse(gameSource)
  const projectTemplate = JSON.parse(projectSource)
  const gameOutput = `${JSON.stringify(game, null, 2)}\n`
  const projectOutput = `${JSON.stringify({
    appid: selected,
    ...projectTemplate,
  }, null, 2)}\n`
  const root = resolve(outputRoot)

  await assertWritableDirectory(root)
  const targets = [
    [resolve(root, 'game.json'), gameOutput],
    [resolve(root, 'project.config.json'), projectOutput],
  ]
  await Promise.all(targets.map(([target]) => assertReplaceableRegularFile(target)))

  const nonce = `${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`
  const temporary = targets.map(([target, content]) => [
    resolve(dirname(target), `.${target.split(/[\\/]/).at(-1)}.${nonce}.tmp`),
    target,
    content,
  ])
  try {
    await Promise.all(temporary.map(([path, , content]) => (
      writeFile(path, content, { flag: 'wx' })
    )))
    for (const [path, target] of temporary) await rename(path, target)
  } finally {
    await Promise.all(temporary.map(([path]) => rm(path, { force: true })))
  }

  return { appid: selected }
}

if (
  process.argv[1]
  && import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    const result = await writeMiniGameConfig(process.argv[2] ?? 'dist/minigame', {
      appid: process.env.WECHAT_MINIGAME_APP_ID,
    })
    console.log(`wrote WeChat Mini Game config for ${result.appid}`)
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}
