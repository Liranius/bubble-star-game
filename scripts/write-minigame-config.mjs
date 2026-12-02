import { lstat, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const APP_ID_PATTERN = /^wx[0-9a-fA-F]{16}$/
const sourceRoot = fileURLToPath(new URL('../minigame/', import.meta.url))
const defaultFileSystem = { lstat, mkdir, readFile, rename, rm, writeFile }

function selectedAppid(appid) {
  if (appid === undefined || appid === '') return 'touristappid'
  if (typeof appid !== 'string' || !APP_ID_PATTERN.test(appid)) {
    throw new Error('invalid WeChat Mini Game AppID')
  }
  return appid
}

async function existingMetadata(path, fileSystem) {
  try {
    return await fileSystem.lstat(path)
  } catch (error) {
    if (error?.code === 'ENOENT') return undefined
    throw error
  }
}

async function assertWritableDirectory(root, fileSystem) {
  const before = await existingMetadata(root, fileSystem)
  if (before?.isSymbolicLink() || (before && !before.isDirectory())) {
    throw new Error('mini-game output root must be a non-symbolic-link directory')
  }
  if (!before) await fileSystem.mkdir(root, { recursive: true })
  const after = await fileSystem.lstat(root)
  if (after.isSymbolicLink() || !after.isDirectory()) {
    throw new Error('mini-game output root must be a non-symbolic-link directory')
  }
}

async function assertReplaceableRegularFile(path, fileSystem) {
  const metadata = await existingMetadata(path, fileSystem)
  if (metadata && (metadata.isSymbolicLink() || !metadata.isFile())) {
    throw new Error(`mini-game config destination must be a regular file: ${path}`)
  }
  return metadata !== undefined
}

export async function writeMiniGameConfig(
  outputRoot,
  { appid, fileSystem = defaultFileSystem } = {},
) {
  const selected = selectedAppid(appid)
  const [gameSource, projectSource] = await Promise.all([
    fileSystem.readFile(resolve(sourceRoot, 'game.json'), 'utf8'),
    fileSystem.readFile(resolve(sourceRoot, 'project.config.template.json'), 'utf8'),
  ])
  const game = JSON.parse(gameSource)
  const projectTemplate = JSON.parse(projectSource)
  const gameOutput = `${JSON.stringify(game, null, 2)}\n`
  const projectOutput = `${JSON.stringify(
    {
      appid: selected,
      ...projectTemplate,
    },
    null,
    2,
  )}\n`
  const root = resolve(outputRoot)

  await assertWritableDirectory(root, fileSystem)
  const targets = [
    { path: resolve(root, 'game.json'), content: gameOutput },
    { path: resolve(root, 'project.config.json'), content: projectOutput },
  ]
  for (const target of targets) {
    target.existed = await assertReplaceableRegularFile(target.path, fileSystem)
  }

  const nonce = `${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`
  for (const target of targets) {
    const name = target.path.split(/[\\/]/).at(-1)
    target.temporary = resolve(dirname(target.path), `.${name}.${nonce}.tmp`)
    target.backup = resolve(dirname(target.path), `.${name}.${nonce}.backup`)
    target.backedUp = false
    target.published = false
  }
  let transactionComplete = false
  try {
    await Promise.all(
      targets.map((target) =>
        fileSystem.writeFile(target.temporary, target.content, { flag: 'wx' }),
      ),
    )
    try {
      for (const target of targets) {
        if (target.existed) {
          await fileSystem.rename(target.path, target.backup)
          target.backedUp = true
        }
      }
      for (const target of targets) {
        await fileSystem.rename(target.temporary, target.path)
        target.published = true
      }
      transactionComplete = true
    } catch (transactionError) {
      const rollbackErrors = []
      for (const target of targets) {
        if (!target.published) continue
        try {
          await fileSystem.rm(target.path, { force: true })
          target.published = false
        } catch (error) {
          rollbackErrors.push(error)
        }
      }
      for (const target of targets) {
        if (!target.backedUp) continue
        try {
          await fileSystem.rename(target.backup, target.path)
          target.backedUp = false
        } catch (error) {
          rollbackErrors.push(error)
        }
      }
      if (rollbackErrors.length > 0) {
        throw new AggregateError(
          [transactionError, ...rollbackErrors],
          'mini-game config publication and rollback failed',
        )
      }
      throw transactionError
    }
  } finally {
    await Promise.all(
      targets.flatMap((target) => {
        const cleanup = [fileSystem.rm(target.temporary, { force: true })]
        if (transactionComplete || !target.backedUp) {
          cleanup.push(fileSystem.rm(target.backup, { force: true }))
        }
        return cleanup
      }),
    )
  }

  return { appid: selected }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const result = await writeMiniGameConfig(process.argv[2] ?? 'dist/minigame', {
      appid: process.env.WECHAT_MINIGAME_APP_ID,
    })
    const target = result.appid === 'touristappid' ? 'touristappid' : 'configured AppID'
    console.log(`wrote WeChat Mini Game config for ${target}`)
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}
