import { lstat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { verifyMiniGameBuild } from './verify-minigame-build.mjs'

const APP_ID_PATTERN = /^wx[0-9a-fA-F]{16}$/
const VERSION_PATTERN = /^\d+\.\d+\.\d+$/

class SafeUploadError extends Error {}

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

export async function uploadMiniGame({ ci, env, projectPath }) {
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

  const project = new ci.Project({
    appid: options.appid,
    type: 'miniGame',
    projectPath: selectedProjectPath,
    privateKeyPath: selectedPrivateKeyPath,
    ignores: [],
  })
  try {
    return await ci.upload({
      project,
      version: options.version,
      desc: options.description,
      robot: options.robot,
      setting: {
        es6: true,
        minify: true,
      },
    })
  } catch {
    throw new SafeUploadError('WeChat Mini Game upload failed')
  }
}

if (
  process.argv[1]
  && import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    validateUploadOptions(process.env)
    const importedCi = await import('miniprogram-ci')
    const ci = importedCi.default ?? importedCi
    await uploadMiniGame({
      ci,
      env: process.env,
      projectPath: process.argv[2] ?? 'dist/minigame',
    })
    console.log('uploaded WeChat Mini Game development build')
  } catch (error) {
    console.error(error instanceof SafeUploadError ? error.message : 'WeChat Mini Game upload failed')
    process.exitCode = 1
  }
}
