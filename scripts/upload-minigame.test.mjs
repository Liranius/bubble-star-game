import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { generateKeyPairSync } from 'node:crypto'
import {
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { CORE_SCHEMA, load } from 'js-yaml'
import { uploadMiniGame, validateUploadOptions } from './upload-minigame.mjs'
import { lastSuccessfulUpload, nextVersion } from './wechat-release-version.mjs'

const APP_ID = 'wx' + 'aB'.repeat(8)
const PRIVATE_KEY_CONTENT = 'PRIVATE-KEY-CONTENT-MUST-NOT-LEAK'

function validEnvironment(privateKeyPath, overrides = {}) {
  return {
    WECHAT_MINIGAME_APP_ID: APP_ID,
    WECHAT_MINIGAME_PRIVATE_KEY_PATH: privateKeyPath,
    WECHAT_MINIGAME_VERSION: '1.2.3',
    WECHAT_MINIGAME_DESCRIPTION: '  微信首版  ',
    WECHAT_MINIGAME_ROBOT: '1',
    ...overrides,
  }
}

async function writeValidProject(projectPath, appid = APP_ID) {
  await mkdir(projectPath, { recursive: true })
  await Promise.all([
    writeFile(join(projectPath, 'game.js'), '(() => {})()\n'),
    writeFile(join(projectPath, 'share-friend.png'), 'friend cover'),
    writeFile(join(projectPath, 'share-moments.png'), 'moments cover'),
    writeFile(
      join(projectPath, 'game.json'),
      `${JSON.stringify({
        deviceOrientation: 'portrait',
        showStatusBar: false,
        networkTimeout: { request: 10_000 },
      })}\n`,
    ),
    writeFile(
      join(projectPath, 'project.config.json'),
      `${JSON.stringify({
        appid,
        compileType: 'game',
        projectname: 'bubble-star-game',
        miniprogramRoot: './',
        libVersion: 'latest',
        setting: {
          es6: true,
          minified: true,
          uploadWithSourceMap: false,
        },
      })}\n`,
    ),
  ])
}

async function withUploadFixture(callback) {
  const root = await mkdtemp(join(tmpdir(), 'upload-minigame-'))
  const projectPath = join(root, 'artifact')
  const privateKeyPath = join(root, 'private.key')
  try {
    await writeValidProject(projectPath)
    await writeFile(privateKeyPath, PRIVATE_KEY_CONTENT)
    await callback({ root, projectPath, privateKeyPath })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

function recordingCi() {
  const calls = []
  class Project {
    constructor(options) {
      this.options = options
      calls.push(['project', options, this])
    }
  }
  return {
    calls,
    ci: {
      Project,
      upload: async (options) => {
        calls.push(['upload', options])
        return { strUint64Version: 'uploaded-version-id' }
      },
    },
  }
}

async function withCapturedConsole(callback) {
  const methods = ['log', 'info', 'debug', 'warn', 'error']
  const originals = Object.fromEntries(methods.map((method) => [method, console[method]]))
  const captured = []
  const replacements = {}
  for (const method of methods) {
    replacements[method] = function (...args) {
      captured.push({ method, receiver: this, args })
    }
    console[method] = replacements[method]
  }
  try {
    await callback({ captured, replacements })
  } finally {
    for (const method of methods) console[method] = originals[method]
  }
}

test('normalizes strict upload inputs and defaults the robot to one', () => {
  const options = validateUploadOptions(
    validEnvironment('/tmp/key', {
      WECHAT_MINIGAME_ROBOT: undefined,
    }),
  )
  assert.deepEqual(options, {
    appid: APP_ID,
    privateKeyPath: '/tmp/key',
    version: '1.2.3',
    description: '微信首版',
    robot: 1,
  })
})

test('reports every missing variable by name without reporting a value', () => {
  assert.throws(
    () => validateUploadOptions({}),
    (error) => {
      assert.equal(
        error.message,
        'invalid upload variables: WECHAT_MINIGAME_APP_ID, ' +
          'WECHAT_MINIGAME_PRIVATE_KEY_PATH, WECHAT_MINIGAME_VERSION, ' +
          'WECHAT_MINIGAME_DESCRIPTION',
      )
      assert.doesNotMatch(error.message, /undefined|null/)
      return true
    },
  )
})

test('rejects malformed values with variable names only', () => {
  const cases = [
    ['WECHAT_MINIGAME_APP_ID', 'wx-secret-invalid'],
    ['WECHAT_MINIGAME_PRIVATE_KEY_PATH', '   '],
    ['WECHAT_MINIGAME_VERSION', 'release-secret'],
    ['WECHAT_MINIGAME_DESCRIPTION', `secret-${'x'.repeat(101)}`],
    ['WECHAT_MINIGAME_ROBOT', '31-secret'],
  ]
  for (const [name, invalidValue] of cases) {
    assert.throws(
      () => validateUploadOptions(validEnvironment('/tmp/key', { [name]: invalidValue })),
      (error) => {
        assert.equal(error.message, `invalid upload variables: ${name}`)
        assert.equal(error.message.includes(invalidValue), false)
        return true
      },
    )
  }
})

test('rejects version, description, and robot boundary violations', () => {
  for (const overrides of [
    { WECHAT_MINIGAME_VERSION: '1.2' },
    { WECHAT_MINIGAME_VERSION: '1.2.3.4' },
    { WECHAT_MINIGAME_DESCRIPTION: '   ' },
    { WECHAT_MINIGAME_DESCRIPTION: 'x'.repeat(101) },
    { WECHAT_MINIGAME_ROBOT: '0' },
    { WECHAT_MINIGAME_ROBOT: '31' },
    { WECHAT_MINIGAME_ROBOT: '1.5' },
  ]) {
    assert.throws(() => validateUploadOptions(validEnvironment('/tmp/key', overrides)))
  }
})

test('verifies the artifact before constructing and forwarding an exact miniGame upload', async () => {
  await withUploadFixture(async ({ projectPath, privateKeyPath }) => {
    const { calls, ci } = recordingCi()
    const result = await uploadMiniGame({
      ci,
      projectPath,
      env: validEnvironment(privateKeyPath),
    })

    assert.equal(calls.length, 2)
    assert.deepEqual(calls[0][1], {
      appid: APP_ID,
      type: 'miniGame',
      projectPath: resolve(projectPath),
      privateKeyPath: resolve(privateKeyPath),
      ignores: [],
    })
    const { onProgressUpdate, ...uploadOptions } = calls[1][1]
    assert.equal(typeof onProgressUpdate, 'function')
    assert.deepEqual(uploadOptions, {
      project: calls[0][2],
      version: '1.2.3',
      desc: '微信首版',
      robot: 1,
      setting: {
        es6: true,
        minify: true,
      },
    })
    assert.deepEqual(result, { strUint64Version: 'uploaded-version-id' })
  })
})

test('redacts a synchronous Project construction failure from the exported function', async () => {
  await withUploadFixture(async ({ projectPath, privateKeyPath }) => {
    const constructorError = [APP_ID, privateKeyPath, projectPath, PRIVATE_KEY_CONTENT].join(' | ')
    const ci = {
      Project: class Project {
        constructor() {
          throw new Error(constructorError)
        }
      },
      upload: async () => assert.fail('upload must not run after Project construction fails'),
    }

    await assert.rejects(
      uploadMiniGame({ ci, projectPath, env: validEnvironment(privateKeyPath) }),
      (error) => {
        assert.equal(error.message, 'WeChat Mini Game project initialization failed')
        for (const value of [APP_ID, privateKeyPath, projectPath, PRIVATE_KEY_CONTENT]) {
          assert.equal(error.message.includes(value), false)
        }
        return true
      },
    )
  })
})

test('suppresses official upload logs, emits only whitelisted progress, and restores after rejection', async () => {
  await withUploadFixture(async ({ projectPath, privateKeyPath }) => {
    await withCapturedConsole(async ({ captured, replacements }) => {
      const safeProgress = []
      const secretLog = [
        APP_ID,
        privateKeyPath,
        projectPath,
        PRIVATE_KEY_CONTENT,
        '1.2.3',
        '微信首版',
      ].join(' | ')
      class Project {}
      const ci = {
        Project,
        upload: (options) => {
          for (const method of ['log', 'info', 'debug', 'warn', 'error']) {
            console[method](`official ${method}: ${secretLog}`)
          }
          options.onProgressUpdate(`uploading game.js 42% ${secretLog}`)
          return Promise.reject(new Error(`official rejection: ${secretLog}`))
        },
      }

      await assert.rejects(
        uploadMiniGame({
          ci,
          projectPath,
          env: validEnvironment(privateKeyPath),
          logger: { log: (message) => safeProgress.push(message) },
        }),
        (error) => {
          assert.equal(error.message, 'WeChat Mini Game upload failed')
          assert.equal(error.message.includes(secretLog), false)
          return true
        },
      )

      assert.deepEqual(safeProgress, ['WeChat Mini Game upload progress: 42%, game.js'])
      assert.deepEqual(captured, [])
      for (const method of ['log', 'info', 'debug', 'warn', 'error']) {
        assert.equal(console[method], replacements[method])
      }
    })
  })
})

test('CLI flushes only the diagnostic codes and exits despite a retained SDK timer', async () => {
  await withUploadFixture(async ({ root, projectPath, privateKeyPath }) => {
    const mock = join(root, 'mock-sdk.mjs')
    const loader = join(root, 'loader.mjs')
    await writeFile(
      mock,
      [
        'export class Project {}',
        'export function upload() {',
        '  setInterval(() => {}, 60000)',
        "  const error = new Error('errCode: -10008; errMsg: invalid IP (test-only detail)')",
        '  error.code = 20003',
        '  throw error',
        '}',
      ].join('\n'),
    )
    await writeFile(
      loader,
      [
        "import { registerHooks } from 'node:module'",
        'registerHooks({ resolve(name, context, next) {',
        `  if (name === 'miniprogram-ci') return { url: ${JSON.stringify(pathToFileURL(mock).href)}, shortCircuit: true }`,
        '  return next(name, context)',
        '}})',
      ].join('\n'),
    )
    const result = spawnSync(
      process.execPath,
      [
        '--import',
        pathToFileURL(loader).href,
        fileURLToPath(new URL('./upload-minigame.mjs', import.meta.url)),
        projectPath,
      ],
      {
        env: { ...process.env, ...validEnvironment(privateKeyPath) },
        encoding: 'utf8',
        timeout: 10000,
      },
    )
    assert.ifError(result.error)
    assert.equal(result.status, 1)
    assert.equal(
      result.stderr.trim(),
      'WeChat Mini Game upload failed (WeChat -10008, SDK 20003, IP allowlist)',
    )
    assert.equal(result.stdout, '')
  })
})

test('restores logging after a synchronous upload throw and ignores safe logger failures', async () => {
  await withUploadFixture(async ({ projectPath, privateKeyPath }) => {
    await withCapturedConsole(async ({ captured, replacements }) => {
      const safeMessages = []
      const ci = {
        Project: class Project {},
        upload: (options) => {
          console.error(`must not escape ${PRIVATE_KEY_CONTENT}`)
          options.onProgressUpdate({
            status: 'doing',
            message: `project.config.json 100% ${PRIVATE_KEY_CONTENT}`,
            secret: PRIVATE_KEY_CONTENT,
          })
          throw new Error(`sync upload failure ${PRIVATE_KEY_CONTENT}`)
        },
      }
      const logger = {
        log(message) {
          safeMessages.push(message)
          throw new Error(`logger failed ${PRIVATE_KEY_CONTENT}`)
        },
      }

      await assert.rejects(
        uploadMiniGame({ ci, projectPath, env: validEnvironment(privateKeyPath), logger }),
        { message: 'WeChat Mini Game upload failed' },
      )
      assert.deepEqual(safeMessages, [
        'WeChat Mini Game upload progress: 100%, project.config.json',
      ])
      assert.deepEqual(captured, [])
      for (const method of ['log', 'info', 'debug', 'warn', 'error']) {
        assert.equal(console[method], replacements[method])
      }
    })
  })
})

test('keeps assignment replacements outside the upload context while suppressing official logs', async () => {
  await withUploadFixture(async ({ projectPath, privateKeyPath }) => {
    await withCapturedConsole(async () => {
      const methods = ['log', 'info', 'debug', 'warn', 'error']
      const captured = []
      const replacements = {}
      const initialDescriptors = Object.fromEntries(
        methods.map((method) => [method, Object.getOwnPropertyDescriptor(console, method)]),
      )
      const secretLog = [
        APP_ID,
        privateKeyPath,
        projectPath,
        PRIVATE_KEY_CONTENT,
        '1.2.3',
        '微信首版',
      ].join(' | ')
      let uploadStartedResolve
      let releaseUploadResolve
      const uploadStarted = new Promise((resolveStarted) => {
        uploadStartedResolve = resolveStarted
      })
      const releaseUpload = new Promise((resolveUpload) => {
        releaseUploadResolve = resolveUpload
      })
      const ci = {
        Project: class Project {},
        upload: async () => {
          uploadStartedResolve()
          await releaseUpload
          for (const method of methods) {
            console[method](`official ${method}: ${secretLog}`)
          }
          return { uploaded: true }
        },
      }

      const upload = uploadMiniGame({
        ci,
        projectPath,
        env: validEnvironment(privateKeyPath),
      })
      await uploadStarted

      for (const method of methods) {
        replacements[method] = function (...args) {
          captured.push({ method, receiver: this, args })
        }
        console[method] = replacements[method]
      }
      const receiver = { marker: 'outside-receiver' }
      const outsideArgument = { marker: 'outside-argument' }
      for (const method of methods) {
        console[method].call(receiver, 'safe', outsideArgument)
      }

      releaseUploadResolve()
      assert.deepEqual(await upload, { uploaded: true })
      assert.equal(captured.length, methods.length)
      for (const [index, method] of methods.entries()) {
        assert.equal(captured[index].method, method)
        assert.equal(captured[index].receiver, receiver)
        assert.deepEqual(captured[index].args, ['safe', outsideArgument])
        assert.equal(console[method], replacements[method])
        const descriptor = Object.getOwnPropertyDescriptor(console, method)
        assert.equal(descriptor.get, undefined)
        assert.equal(descriptor.set, undefined)
        assert.equal(descriptor.value, replacements[method])
        assert.equal(descriptor.configurable, initialDescriptors[method].configurable)
        assert.equal(descriptor.enumerable, initialDescriptors[method].enumerable)
        assert.equal(descriptor.writable, initialDescriptors[method].writable)

        const nextReplacement = () => undefined
        console[method] = nextReplacement
        assert.equal(console[method], nextReplacement)
      }
      const rendered = captured
        .flatMap((entry) => entry.args)
        .map(String)
        .join(' ')
      for (const value of [
        APP_ID,
        privateKeyPath,
        projectPath,
        PRIVATE_KEY_CONTENT,
        '1.2.3',
        '微信首版',
      ]) {
        assert.equal(rendered.includes(value), false)
      }
    })
  })
})

test('preserves a non-function assignment without throwing outside the upload context', async () => {
  await withUploadFixture(async ({ projectPath, privateKeyPath }) => {
    await withCapturedConsole(async () => {
      let uploadStartedResolve
      let releaseUploadResolve
      const uploadStarted = new Promise((resolveStarted) => {
        uploadStartedResolve = resolveStarted
      })
      const releaseUpload = new Promise((resolveUpload) => {
        releaseUploadResolve = resolveUpload
      })
      const ci = {
        Project: class Project {},
        upload: async () => {
          uploadStartedResolve()
          await releaseUpload
          console.warn(`official warning ${PRIVATE_KEY_CONTENT}`)
        },
      }

      const upload = uploadMiniGame({
        ci,
        projectPath,
        env: validEnvironment(privateKeyPath),
      })
      await uploadStarted
      console.warn = null
      assert.doesNotThrow(() => console.warn('safe outside warning'))
      releaseUploadResolve()
      await upload

      assert.equal(console.warn, null)
      const descriptor = Object.getOwnPropertyDescriptor(console, 'warn')
      assert.equal(descriptor.get, undefined)
      assert.equal(descriptor.set, undefined)
      assert.equal(descriptor.value, null)
      const replacement = () => undefined
      console.warn = replacement
      assert.equal(console.warn, replacement)
    })
  })
})

test('keeps concurrent assignment gates until the final upload restores the latest target', async () => {
  await withUploadFixture(async ({ projectPath, privateKeyPath }) => {
    await withCapturedConsole(async ({ captured }) => {
      const releases = []
      let started = 0
      let allStartedResolve
      let logged = 0
      let allLoggedResolve
      const allStarted = new Promise((resolveStarted) => {
        allStartedResolve = resolveStarted
      })
      const allLogged = new Promise((resolveLogged) => {
        allLoggedResolve = resolveLogged
      })
      const ciFor = (index) => ({
        Project: class Project {},
        upload: async () => {
          started += 1
          if (started === 2) allStartedResolve()
          await new Promise((resolveUpload) => (releases[index] = resolveUpload))
          console.log(`concurrent upload ${index} ${PRIVATE_KEY_CONTENT}`)
          logged += 1
          if (logged === 2) allLoggedResolve()
          return { index }
        },
      })

      const first = uploadMiniGame({
        ci: ciFor(0),
        projectPath,
        env: validEnvironment(privateKeyPath),
      })
      const second = uploadMiniGame({
        ci: ciFor(1),
        projectPath,
        env: validEnvironment(privateKeyPath),
      })
      await allStarted

      const replacementCalls = []
      const replacement = function (...args) {
        replacementCalls.push({ receiver: this, args })
      }
      console.log = replacement
      const receiver = { marker: 'outside-receiver' }
      const outsideArgument = { marker: 'outside-argument' }
      console.log.call(receiver, 'safe', outsideArgument)
      assert.deepEqual(replacementCalls, [
        {
          receiver,
          args: ['safe', outsideArgument],
        },
      ])

      releases[0]()
      await first
      const activeDescriptor = Object.getOwnPropertyDescriptor(console, 'log')
      assert.equal(typeof activeDescriptor.get, 'function')
      assert.equal(typeof activeDescriptor.set, 'function')
      assert.notEqual(console.log, replacement)
      releases[1]()
      await second
      await allLogged
      assert.equal(console.log, replacement)

      const rendered = [...captured, ...replacementCalls]
        .flatMap((entry) => entry.args)
        .map(String)
        .join(' ')
      assert.equal(rendered.includes(PRIVATE_KEY_CONTENT), false)
    })
  })
})

test('rejects an AppID-mismatched artifact before Project or upload', async () => {
  await withUploadFixture(async ({ projectPath, privateKeyPath }) => {
    const otherAppId = 'wx' + 'cd'.repeat(8)
    await writeValidProject(projectPath, otherAppId)
    const { calls, ci } = recordingCi()
    await assert.rejects(
      uploadMiniGame({ ci, projectPath, env: validEnvironment(privateKeyPath) }),
      (error) => {
        assert.equal(error.message, 'projectPath failed mini-game verification')
        assert.equal(error.message.includes(APP_ID), false)
        assert.equal(error.message.includes(otherAppId), false)
        return true
      },
    )
    assert.deepEqual(calls, [])
  })
})

test('requires the project and private key paths to have regular non-symlink roles', async () => {
  await withUploadFixture(async ({ root, projectPath, privateKeyPath }) => {
    const { calls, ci } = recordingCi()
    const projectFile = join(root, 'project-file')
    const keyDirectory = join(root, 'key-directory')
    await writeFile(projectFile, 'not a directory')
    await mkdir(keyDirectory)

    await assert.rejects(
      uploadMiniGame({ ci, projectPath: projectFile, env: validEnvironment(privateKeyPath) }),
      (error) => {
        assert.equal(error.message, 'projectPath must be a regular non-symbolic-link directory')
        assert.equal(error.message.includes(projectFile), false)
        return true
      },
    )
    await assert.rejects(
      uploadMiniGame({ ci, projectPath, env: validEnvironment(keyDirectory) }),
      (error) => {
        assert.equal(
          error.message,
          'WECHAT_MINIGAME_PRIVATE_KEY_PATH must be a regular non-symbolic-link file',
        )
        assert.equal(error.message.includes(keyDirectory), false)
        return true
      },
    )
    assert.deepEqual(calls, [])
  })
})

test('rejects a symbolic-link project root before Project or upload', async (t) => {
  await withUploadFixture(async ({ root, projectPath, privateKeyPath }) => {
    const linkedProject = join(root, 'linked-artifact')
    try {
      await symlink(projectPath, linkedProject, 'junction')
    } catch (error) {
      if (error?.code === 'EPERM') {
        t.skip('symbolic links are unavailable on this Windows host')
        return
      }
      throw error
    }
    assert.equal((await lstat(linkedProject)).isSymbolicLink(), true)
    const { calls, ci } = recordingCi()
    await assert.rejects(
      uploadMiniGame({ ci, projectPath: linkedProject, env: validEnvironment(privateKeyPath) }),
      /projectPath must be a regular non-symbolic-link directory/,
    )
    assert.deepEqual(calls, [])
  })
})

async function manualWorkflow() {
  const source = await readFile(
    new URL('../.github/workflows/upload-minigame.yml', import.meta.url),
    'utf8',
  )
  return load(source, { schema: CORE_SCHEMA })
}

test('manual upload binds the build and protected upload to the same run', async () => {
  const workflow = await manualWorkflow()
  assert.equal(workflow.name, 'Upload WeChat Mini Game')
  assert.deepEqual(Object.keys(workflow.on), ['workflow_dispatch'])
  assert.deepEqual(workflow.permissions, { contents: 'read', deployments: 'read' })
  assert.deepEqual(workflow.concurrency, {
    group: 'wechat-minigame-upload',
    'cancel-in-progress': false,
  })
  const { inputs } = workflow.on.workflow_dispatch
  assert.deepEqual(Object.keys(inputs), ['version', 'description', 'robot'])
  assert.equal(inputs.version.required, false)
  assert.equal(inputs.version.type, 'string')
  assert.equal(inputs.description.required, false)
  assert.equal(inputs.robot.default, '2')
  assert.deepEqual(
    inputs.robot.options,
    Array.from({ length: 30 }, (_, index) => String(index + 1)),
  )

  const { build, upload } = workflow.jobs
  assert.equal(build.if, "github.ref == 'refs/heads/main'")
  assert.equal(upload.if, build.if)
  assert.equal(build['runs-on'], 'ubuntu-latest')
  assert.equal(upload['runs-on'], 'ubuntu-latest')
  assert.equal(upload.needs, 'build')
  assert.equal(build.environment, undefined)
  assert.deepEqual(upload.environment, {
    name: 'wechat-upload',
    url: '${{ github.server_url }}/${{ github.repository }}/actions/runs/${{ github.run_id }}?wechat_version=${{ needs.build.outputs.version }}',
  })
  assert.doesNotMatch(JSON.stringify([workflow.env, build]), /secrets\.|PRIVATE_KEY/)
  assert.equal(build.steps.at(-2).run.trim().split('\n').at(-1), 'pnpm run verify:minigame-build')
  const save = build.steps.at(-1)
  assert.match(save.uses, /^actions\/upload-artifact@[a-f0-9]{40}$/)
  assert.equal(save.with.path, 'dist/minigame')
  assert.equal(save.with['if-no-files-found'], 'error')
  assert.equal(save.with['retention-days'], 1)
  assert.equal(build.outputs.artifact_id, '${{ steps.' + save.id + '.outputs.artifact-id }}')

  const [install, requireId, download, verify, configure, invoke] = upload.steps.slice(-6)
  assert.equal(
    install.run,
    'pnpm --config.node-linker=hoisted install --frozen-lockfile --ignore-scripts',
  )
  assert.equal(requireId.env.ARTIFACT_ID, '${{ needs.build.outputs.artifact_id }}')
  assert.equal(requireId.run, 'test -n "$ARTIFACT_ID"')
  assert.match(download.uses, /^actions\/download-artifact@[a-f0-9]{40}$/)
  assert.deepEqual(download.with, {
    'artifact-ids': requireId.env.ARTIFACT_ID,
    path: 'dist/minigame',
    'merge-multiple': true,
    'digest-mismatch': 'error',
  })
  assert.equal(verify.env, undefined)
  assert.deepEqual(verify.run.trim().split('\n'), [
    'node scripts/verify-minigame-build.mjs dist/minigame',
    'node scripts/verify-wechat-compiler.mjs dist/minigame',
  ])
  assert.equal(configure.env.WECHAT_MINIGAME_APP_ID, '${{ secrets.WECHAT_MINIGAME_APP_ID }}')
  assert.deepEqual(configure.run.trim().split('\n').slice(-2), [
    'node scripts/write-minigame-config.mjs dist/minigame',
    'node scripts/verify-minigame-build.mjs dist/minigame',
  ])
  for (const step of upload.steps.slice(upload.steps.indexOf(install) + 1)) {
    assert.doesNotMatch(step.run ?? '', /\bpnpm\b/)
  }
  for (const step of upload.steps) {
    assert.equal(step['continue-on-error'], undefined)
    assert.equal(step.if, undefined)
  }
  assert.doesNotMatch(JSON.stringify([upload.env, upload.steps.slice(0, -1)]), /PRIVATE_KEY/)
  assert.equal(invoke.env.WECHAT_MINIGAME_PRIVATE_KEY, '${{ secrets.WECHAT_MINIGAME_PRIVATE_KEY }}')
  assert.equal(invoke.env.WECHAT_MINIGAME_VERSION, '${{ needs.build.outputs.version }}')
  assert.equal(invoke.env.WECHAT_MINIGAME_ROBOT, '${{ inputs.robot }}')
  assert.equal(
    invoke.env.WECHAT_MINIGAME_DESCRIPTION,
    '上传者：CI（GitHub Actions） ${{ inputs.description }}',
  )
  assert.match(invoke.run, /node scripts\/upload-minigame\.mjs dist\/minigame/)
})

function workflowShell() {
  return process.platform === 'win32'
    ? join(
        dirname(execFileSync('git', ['var', 'GIT_SHELL_PATH'], { encoding: 'utf8' }).trim()),
        'bash.exe',
      )
    : 'bash'
}

test('both jobs calculate the same optional version before the SDK is invoked', async () => {
  const { build, upload } = (await manualWorkflow()).jobs
  const release = build.steps.find((step) => step.id === 'release')
  assert.equal(build.outputs.version, '${{ steps.release.outputs.version }}')
  assert.equal(release.run, 'node scripts/wechat-release-version.mjs')
  assert.deepEqual(release.env, {
    GH_TOKEN: '${{ github.token }}',
    REQUESTED_VERSION: '${{ inputs.version }}',
  })
  const recheck = upload.steps.find((step) => step.run === release.run)
  assert.deepEqual(recheck.env, {
    ...release.env,
    EXPECTED_VERSION: '${{ needs.build.outputs.version }}',
  })
  assert.ok(upload.steps.indexOf(recheck) < upload.steps.length - 1)
})

test('blank starts at 1.0.1 and only advances the previous successful patch', () => {
  assert.equal(nextVersion('', null, '10'), '1.0.1')
  assert.equal(nextVersion('', null, '10', '1.0.5'), '1.0.5')
  assert.throws(() => nextVersion('', null, '10', '1.0'), /Invalid initial/)
  assert.equal(nextVersion('', { runId: '9', version: '1.0.6' }, '10', '1.0.5'), '1.0.7')
  assert.equal(nextVersion('', { runId: '10', version: '1.0.1' }, '13'), '1.0.2')
  assert.equal(nextVersion(' 2.3.7 ', { runId: '10', version: '1.0.1' }, '13'), '2.3.7')
  const manual = { runId: '13', version: '2.3.7' }
  assert.equal(nextVersion('  ', manual, '15'), '2.3.8')
  assert.equal(nextVersion('', { runId: '15', version: '2.3.99' }, '16'), '2.3.100')
  assert.equal(nextVersion('', manual, '13'), '2.3.7')
  assert.throws(() => nextVersion('', manual, '9'), /newer run/)
  for (const invalid of ['1.2', '01.2.3', '-1.0.0', '1.0.1-beta', '1.2.3\nother=value']) {
    assert.throws(() => nextVersion(invalid, null, '10'), /X.Y.Z/)
  }
})

test('reads the most recent successful version across deployment pages', () => {
  const repository = 'owner/game'
  const server = 'https://github.com'
  const url = server + '/' + repository + '/actions/runs/11?wechat_version=2.3.7'
  function deployment(...entries) {
    return {
      statuses: {
        nodes: entries.map(([state, environmentUrl]) => ({ state, environmentUrl })),
        pageInfo: { hasNextPage: false },
      },
    }
  }
  const first = [
    deployment(['IN_PROGRESS', url]),
    deployment(['FAILURE', url]),
    deployment(['SUCCESS', null]),
  ]
  const second = [deployment(['INACTIVE', null], ['SUCCESS', url])]
  const previous = lastSuccessfulUpload(repository, server, (repo, cursor) => {
    assert.equal(repo, repository)
    if (!cursor) return { nodes: first, pageInfo: { hasNextPage: true, endCursor: 'next' } }
    assert.equal(cursor, 'next')
    return { nodes: second, pageInfo: { hasNextPage: false } }
  })
  assert.deepEqual(previous, { runId: '11', version: '2.3.7' })
  const scan = (nodes) =>
    lastSuccessfulUpload(repository, server, () => ({ nodes, pageInfo: { hasNextPage: false } }))
  assert.equal(scan(first), null)
  const olderStatus = lastSuccessfulUpload(
    repository,
    server,
    () => ({
      nodes: [
        {
          id: 'deployment',
          statuses: { nodes: [], pageInfo: { hasNextPage: true, endCursor: 'more' } },
        },
      ],
      pageInfo: { hasNextPage: false },
    }),
    (id, cursor) => {
      assert.deepEqual([id, cursor], ['deployment', 'more'])
      return deployment(['SUCCESS', url]).statuses
    },
  )
  assert.deepEqual(olderStatus, previous)
  for (const bad of [url.replace('/game/', '/other/'), url.replace('2.3.7', 'invalid')]) {
    assert.throws(() => scan([deployment(['SUCCESS', bad])]), /Unexpected version receipt/)
  }
  assert.throws(
    () =>
      lastSuccessfulUpload(repository, server, () => {
        throw new Error('API unavailable')
      }),
    /API unavailable/,
  )
})

test('upload step removes its temporary key on success and SDK failure; invalid builds stop earlier', async () => {
  const { jobs } = await manualWorkflow()
  const [verify, configure, invoke] = jobs.upload.steps.slice(-3)
  const bash = workflowShell()
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const pem = privateKey.export({ format: 'pem', type: 'pkcs8' }).toString()
  const artifacts = fileURLToPath(new URL('../.artifacts/', import.meta.url))
  await mkdir(artifacts, { recursive: true })
  const root = await mkdtemp(join(artifacts, 'wechat-workflow-'))
  try {
    const scripts = join(root, 'scripts')
    const temp = join(root, 'runner-temp')
    await mkdir(scripts)
    await mkdir(temp)
    await copyFile(
      new URL('./verify-minigame-build.mjs', import.meta.url),
      join(scripts, 'verify-minigame-build.mjs'),
    )
    await writeFile(
      join(scripts, 'upload-minigame.mjs'),
      [
        "import assert from 'node:assert/strict'",
        "import { createPrivateKey } from 'node:crypto'",
        "import { readFileSync, statSync } from 'node:fs'",
        'const path = process.env.WECHAT_MINIGAME_PRIVATE_KEY_PATH',
        'assert.equal(process.env.WECHAT_MINIGAME_PRIVATE_KEY, undefined)',
        "assert.equal(createPrivateKey(readFileSync(path)).asymmetricKeyType, 'rsa')",
        "if (process.platform !== 'win32') assert.equal(statSync(path).mode & 0o777, 0o600)",
        "console.log('mock SDK invoked')",
        'process.exitCode = Number(process.env.MOCK_EXIT)',
      ].join('\n'),
    )
    function runStep(run, exitCode = 0) {
      // Git for Windows starts a non-login shell without its core utilities on PATH.
      const script = process.platform === 'win32' ? 'export PATH="/usr/bin:$PATH"\n' + run : run
      return spawnSync(bash, ['-eu', '-o', 'pipefail', '-c', script], {
        cwd: root,
        encoding: 'utf8',
        env: {
          ...process.env,
          RUNNER_TEMP: temp.replaceAll('\\', '/'),
          WECHAT_MINIGAME_APP_ID: APP_ID,
          WECHAT_MINIGAME_PRIVATE_KEY: pem,
          MOCK_EXIT: String(exitCode),
        },
      })
    }
    for (const exitCode of [0, 7]) {
      const result = runStep(invoke.run, exitCode)
      assert.equal(result.status, exitCode, result.stderr)
      assert.match(result.stdout, /mock SDK invoked/)
      assert.doesNotMatch(result.stdout + result.stderr, /BEGIN PRIVATE KEY/)
      assert.deepEqual(await readdir(temp), [])
    }
    const artifact = join(root, 'dist', 'minigame')
    await writeValidProject(artifact, 'touristappid')
    await writeFile(join(artifact, 'unexpected.txt'), 'unexpected')
    const rejected = runStep([verify.run, configure.run, invoke.run].join('\n'))
    assert.notEqual(rejected.status, 0)
    assert.match(rejected.stderr, /unexpected mini-game output/)
    assert.doesNotMatch(rejected.stdout, /mock SDK invoked/)
    assert.deepEqual(await readdir(temp), [])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
