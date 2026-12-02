import assert from 'node:assert/strict'
import { lstat, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { uploadMiniGame, validateUploadOptions } from './upload-minigame.mjs'

const APP_ID = 'wx0123456789abcdef'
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
    await writeValidProject(projectPath, 'wxabcdef0123456789')
    const { calls, ci } = recordingCi()
    await assert.rejects(
      uploadMiniGame({ ci, projectPath, env: validEnvironment(privateKeyPath) }),
      (error) => {
        assert.equal(error.message, 'projectPath failed mini-game verification')
        assert.equal(error.message.includes(APP_ID), false)
        assert.equal(error.message.includes('wxabcdef0123456789'), false)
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

test('manual workflow locks credential handling and execution order', async () => {
  const workflow = await readFile(
    new URL('../.github/workflows/upload-minigame.yml', import.meta.url),
    'utf8',
  )

  assert.match(workflow, /^name: Upload WeChat Mini Game$/m)
  assert.match(workflow, /^on:\r?\n  workflow_dispatch:\r?\n/m)
  assert.doesNotMatch(workflow, /^  (push|pull_request|workflow_run|schedule):/m)
  assert.match(workflow, /^permissions:\r?\n  contents: read$/m)
  assert.match(workflow, /^  group: wechat-minigame-upload$/m)
  assert.match(workflow, /^  cancel-in-progress: false$/m)
  assert.match(workflow, /node-version-file: \.node-version/)

  for (const input of ['version', 'description']) {
    assert.match(workflow, new RegExp(`^      ${input}:\\r?$`, 'm'))
  }
  assert.match(workflow, /^      robot:\r?$/m)
  assert.match(workflow, /^        type: choice$/m)
  assert.match(workflow, /^        default: '1'$/m)
  for (let robot = 1; robot <= 30; robot += 1) {
    assert.match(workflow, new RegExp(`^          - '${robot}'\\r?$`, 'm'))
  }

  const orderedSteps = [
    'Check out repository',
    'Set up Node.js',
    'Set up pnpm',
    'Install dependencies',
    'Validate WeChat Mini Game secrets',
    'Write WeChat Mini Game private key',
    'Test, build, and verify mini game',
    'Upload WeChat Mini Game development build',
    'Remove WeChat Mini Game private key',
  ]
  let previousIndex = -1
  for (const name of orderedSteps) {
    const index = workflow.indexOf(`- name: ${name}`)
    assert.ok(index > previousIndex, `${name} must follow the preceding required step`)
    previousIndex = index
  }

  assert.match(workflow, /secrets\.WECHAT_MINIGAME_APP_ID/)
  assert.match(workflow, /secrets\.WECHAT_MINIGAME_PRIVATE_KEY/)
  assert.match(
    workflow,
    /for variable in \\\r?\n            WECHAT_MINIGAME_APP_ID WECHAT_MINIGAME_PRIVATE_KEY/,
  )
  assert.match(workflow, /\$RUNNER_TEMP\/wechat-minigame-upload\.key/)
  assert.match(workflow, /install -m 600 \/dev\/null "\$key_file"/)
  assert.match(workflow, /chmod 600 "\$key_file"/)
  assert.match(workflow, /if: always\(\)/)
  assert.match(workflow, /rm -f --\r?\n          "\$RUNNER_TEMP\/wechat-minigame-upload\.key"/)
  assert.doesNotMatch(workflow, /echo\s+['"]?\$WECHAT_MINIGAME_PRIVATE_KEY/)
  assert.doesNotMatch(workflow, /ssh-keyscan|printenv|set -x/)
})
