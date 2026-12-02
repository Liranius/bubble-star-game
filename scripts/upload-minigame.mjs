import { AsyncLocalStorage } from 'node:async_hooks'
import { writeSync } from 'node:fs'
import { lstat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { verifyMiniGameBuild } from './verify-minigame-build.mjs'

const APP_ID_PATTERN = /^wx[0-9a-fA-F]{16}$/
const VERSION_PATTERN = /^\d+\.\d+\.\d+$/
const CONSOLE_METHODS = ['log', 'info', 'debug', 'warn', 'error']
const SAFE_PROGRESS_FILES = ['game.js', 'game.json', 'project.config.json']
const uploadLogContext = new AsyncLocalStorage()

let activeUploadLogContexts = 0
let uploadConsoleGates

class SafeUploadError extends Error {}

function uploadFailure(cause) {
  const details = []
  const message = cause instanceof Error && typeof cause.message === 'string' ? cause.message : ''
  const providerCode = message.match(/\berrcode["']?\s*:\s*["']?(-?\d{1,6})\b/i)?.[1]
  if (providerCode) details.push(`WeChat ${providerCode}`)
  if (Number.isInteger(cause?.code) && cause.code > 0 && cause.code < 100000) {
    details.push(`SDK ${cause.code}`)
  }
  if (/invalid ip\b|ip[^\n]{0,30}(?:white\s?list|allowlist|白名单)/i.test(message)) {
    details.push('IP allowlist')
  } else if (/_lruCache is not a constructor/.test(message)) {
    details.push('compiler dependency lru-cache')
  }
  return new SafeUploadError(
    'WeChat Mini Game upload failed' + (details.length ? ` (${details.join(', ')})` : ''),
  )
}

function installUploadConsoleBoundary() {
  if (activeUploadLogContexts === 0) {
    uploadConsoleGates = {}
    for (const method of CONSOLE_METHODS) {
      const originalDescriptor = Object.getOwnPropertyDescriptor(console, method)
      const gate = {
        originalDescriptor,
        outsideTarget: console[method],
      }
      const proxy = function (...args) {
        if (uploadLogContext.getStore() === true) return undefined
        const target = gate.outsideTarget
        return typeof target === 'function' ? target.apply(this, args) : undefined
      }
      const get = () => proxy
      const set = (value) => {
        gate.outsideTarget = value
      }
      gate.get = get
      gate.set = set
      uploadConsoleGates[method] = gate
      Object.defineProperty(console, method, {
        configurable: originalDescriptor?.configurable ?? true,
        enumerable: originalDescriptor?.enumerable ?? true,
        get,
        set,
      })
    }
  }
  activeUploadLogContexts += 1

  let released = false
  return () => {
    if (released) return
    released = true
    activeUploadLogContexts -= 1
    if (activeUploadLogContexts !== 0) return
    for (const method of CONSOLE_METHODS) {
      const gate = uploadConsoleGates[method]
      const currentDescriptor = Object.getOwnPropertyDescriptor(console, method)
      if (currentDescriptor?.get !== gate.get || currentDescriptor?.set !== gate.set) continue
      const descriptor = gate.originalDescriptor
      const restoredDescriptor =
        descriptor && 'value' in descriptor
          ? { ...descriptor, value: gate.outsideTarget }
          : {
              configurable: descriptor?.configurable ?? true,
              enumerable: descriptor?.enumerable ?? true,
              writable: true,
              value: gate.outsideTarget,
            }
      Object.defineProperty(console, method, restoredDescriptor)
    }
    uploadConsoleGates = undefined
  }
}

async function withControlledUploadLogs(operation) {
  const release = installUploadConsoleBoundary()
  try {
    return await uploadLogContext.run(true, operation)
  } finally {
    release()
  }
}

function safeProgressMessage(update) {
  let text = ''
  try {
    if (typeof update === 'string') text = update
    else if (typeof update?.message === 'string') text = update.message
  } catch {
    return undefined
  }
  const percent = text.match(/(?:^|[^0-9])((?:100|[0-9]{1,2})(?:\.[0-9]+)?%)(?![0-9])/)?.[1]
  const files = SAFE_PROGRESS_FILES.filter((file) => text.includes(file))
  const details = [...(percent ? [percent] : []), ...files]
  return details.length > 0 ? `WeChat Mini Game upload progress: ${details.join(', ')}` : undefined
}

function writeSafeProgress(logger, update) {
  const message = safeProgressMessage(update)
  if (!message) return
  try {
    if (logger === console) {
      const output = uploadConsoleGates?.log.outsideTarget ?? console.log
      if (typeof output === 'function') output.call(console, message)
    } else if (typeof logger?.log === 'function') {
      logger.log(message)
    }
  } catch {
    // Upload behavior must not depend on logging availability.
  }
}

export function validateUploadOptions(env) {
  const invalid = []
  const appid = env?.WECHAT_MINIGAME_APP_ID
  const privateKeyPath = env?.WECHAT_MINIGAME_PRIVATE_KEY_PATH
  const version = env?.WECHAT_MINIGAME_VERSION
  const rawDescription = env?.WECHAT_MINIGAME_DESCRIPTION
  const rawRobot = env?.WECHAT_MINIGAME_ROBOT
  const description = typeof rawDescription === 'string' ? rawDescription.trim() : ''
  const robot = rawRobot === undefined ? 1 : Number(rawRobot)

  if (typeof appid !== 'string' || !APP_ID_PATTERN.test(appid)) {
    invalid.push('WECHAT_MINIGAME_APP_ID')
  }
  if (typeof privateKeyPath !== 'string' || privateKeyPath.trim().length === 0) {
    invalid.push('WECHAT_MINIGAME_PRIVATE_KEY_PATH')
  }
  if (typeof version !== 'string' || !VERSION_PATTERN.test(version)) {
    invalid.push('WECHAT_MINIGAME_VERSION')
  }
  if (description.length < 1 || description.length > 100) {
    invalid.push('WECHAT_MINIGAME_DESCRIPTION')
  }
  if (!Number.isInteger(robot) || robot < 1 || robot > 30) {
    invalid.push('WECHAT_MINIGAME_ROBOT')
  }

  if (invalid.length > 0) {
    throw new SafeUploadError(`invalid upload variables: ${invalid.join(', ')}`)
  }

  return {
    appid,
    privateKeyPath,
    version,
    description,
    robot,
  }
}

async function assertPathRole(path, role, message) {
  let metadata
  try {
    metadata = await lstat(path)
  } catch {
    throw new SafeUploadError(message)
  }
  const hasExpectedRole = role === 'directory' ? metadata.isDirectory() : metadata.isFile()
  if (metadata.isSymbolicLink() || !hasExpectedRole) {
    throw new SafeUploadError(message)
  }
}

export async function uploadMiniGame({ ci, env, projectPath, logger = console }) {
  const options = validateUploadOptions(env)
  if (typeof projectPath !== 'string' || projectPath.trim().length === 0) {
    throw new SafeUploadError('projectPath must be a regular non-symbolic-link directory')
  }
  const selectedProjectPath = resolve(projectPath)
  const selectedPrivateKeyPath = resolve(options.privateKeyPath)

  await assertPathRole(
    selectedProjectPath,
    'directory',
    'projectPath must be a regular non-symbolic-link directory',
  )
  await assertPathRole(
    selectedPrivateKeyPath,
    'file',
    'WECHAT_MINIGAME_PRIVATE_KEY_PATH must be a regular non-symbolic-link file',
  )

  try {
    await verifyMiniGameBuild(selectedProjectPath, { expectedAppid: options.appid })
  } catch {
    throw new SafeUploadError('projectPath failed mini-game verification')
  }

  let project
  try {
    project = new ci.Project({
      appid: options.appid,
      type: 'miniGame',
      projectPath: selectedProjectPath,
      privateKeyPath: selectedPrivateKeyPath,
      ignores: [],
    })
  } catch {
    throw new SafeUploadError('WeChat Mini Game project initialization failed')
  }
  try {
    return await withControlledUploadLogs(() =>
      ci.upload({
        project,
        version: options.version,
        desc: options.description,
        robot: options.robot,
        setting: {
          es6: true,
          minify: true,
        },
        onProgressUpdate: (update) => writeSafeProgress(logger, update),
      }),
    )
  } catch (error) {
    throw uploadFailure(error)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    validateUploadOptions(process.env)
    // TODO: Remove the Babel 6 compilation and decompress archive risks when the SDK drops
    // these dependencies or ships fixes for the three advisories in engineering-governance.md.
    const importedCi = await import('miniprogram-ci')
    const ci = importedCi.default ?? importedCi
    await uploadMiniGame({
      ci,
      env: process.env,
      projectPath: process.argv[2] ?? 'dist/minigame',
    })
    console.log('uploaded WeChat Mini Game development build')
  } catch (error) {
    const message =
      error instanceof SafeUploadError ? error.message : 'WeChat Mini Game upload failed'
    // SDK workers can keep the CLI alive after rejection and delay the runner's key cleanup.
    writeSync(2, message + '\n')
    process.exit(1)
  }
}
