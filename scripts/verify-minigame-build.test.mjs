import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { lstat, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { verifyMiniGameBuild } from './verify-minigame-build.mjs'

const MAX_BYTES = 4 * 1024 * 1024
const gameConfig = JSON.stringify({
  deviceOrientation: 'portrait',
  showStatusBar: false,
  networkTimeout: { request: 10_000 },
})
const projectConfig = JSON.stringify({
  appid: 'touristappid',
  compileType: 'game',
  projectname: 'bubble-star-game',
  miniprogramRoot: './',
  libVersion: 'latest',
  setting: {
    es6: true,
    minified: true,
    uploadWithSourceMap: false,
  },
})

function validMiniGameBuild(overrides = {}) {
  return {
    'game.js': '(()=>{"use strict";const game=true})()\n',
    'game.json': gameConfig,
    'project.config.json': projectConfig,
    'share-friend.png': 'friend cover',
    'share-moments.png': 'moments cover',
    ...overrides,
  }
}

async function withTempDirectory(callback) {
  const parent = await mkdtemp(join(tmpdir(), 'bubble-star-minigame-verify-'))
  try {
    await callback(parent)
  } finally {
    await rm(parent, { recursive: true, force: true })
  }
}

async function writeFixture(root, files) {
  await mkdir(root, { recursive: true })
  for (const [relative, content] of Object.entries(files)) {
    const candidate = join(root, relative)
    await mkdir(dirname(candidate), { recursive: true })
    await writeFile(candidate, content)
  }
}

async function withMiniGameBuild(files, callback) {
  await withTempDirectory(async (parent) => {
    const root = join(parent, 'build')
    await writeFixture(root, files)
    await callback(root, parent)
  })
}

async function createSymlinkOrSkip(t, target, path, type) {
  try {
    await symlink(target, path, type)
    return true
  } catch (error) {
    if (error?.code === 'EPERM' || error?.code === 'EACCES') {
      t.skip('Windows does not permit creating symbolic links in this environment')
      return false
    }
    throw error
  }
}

test('accepts the portrait game project and its two share covers under four MiB', async () => {
  await withMiniGameBuild(validMiniGameBuild(), async (root) => {
    const result = await verifyMiniGameBuild(root, { expectedAppid: 'touristappid' })
    assert.deepEqual(result.files, Object.keys(validMiniGameBuild()))
    assert.equal(result.appid, 'touristappid')
    assert.ok(result.totalBytes > 0)
    assert.ok(result.totalBytes < MAX_BYTES)
  })
})

test('accepts a real expected AppID with hexadecimal letters in either case', async () => {
  const appid = 'wx' + 'aB'.repeat(8)
  const project = JSON.stringify({ ...JSON.parse(projectConfig), appid })
  await withMiniGameBuild(validMiniGameBuild({ 'project.config.json': project }), async (root) => {
    await assert.doesNotReject(verifyMiniGameBuild(root, { expectedAppid: appid }))
  })
})

test('CLI verifies a configured AppID without echoing its value', async () => {
  const appid = 'wx' + 'aB'.repeat(8)
  const project = JSON.stringify({ ...JSON.parse(projectConfig), appid })
  await withMiniGameBuild(validMiniGameBuild({ 'project.config.json': project }), async (root) => {
    const script = fileURLToPath(new URL('./verify-minigame-build.mjs', import.meta.url))
    const result = spawnSync(process.execPath, [script, root], {
      encoding: 'utf8',
      env: { ...process.env, WECHAT_MINIGAME_APP_ID: appid },
    })

    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stdout, /configured AppID/)
    assert.doesNotMatch(result.stdout, new RegExp(appid, 'i'))
  })
})

test('rejects each missing required file', async (t) => {
  for (const name of Object.keys(validMiniGameBuild())) {
    await t.test(name, async () => {
      const files = validMiniGameBuild()
      delete files[name]
      await withMiniGameBuild(files, async (root) => {
        await assert.rejects(
          verifyMiniGameBuild(root),
          new RegExp(`required regular file.*${name.replace('.', '\\.')}`),
        )
      })
    })
  }
})

test('rejects directories in place of required files', async (t) => {
  for (const name of Object.keys(validMiniGameBuild())) {
    await t.test(name, async () => {
      const files = validMiniGameBuild()
      delete files[name]
      await withMiniGameBuild(files, async (root) => {
        await mkdir(join(root, name))
        await assert.rejects(verifyMiniGameBuild(root), /required regular file/)
      })
    })
  }
})

test('rejects a symlinked required file without following it', async (t) => {
  await withTempDirectory(async (parent) => {
    const root = join(parent, 'build')
    const files = validMiniGameBuild()
    delete files['game.js']
    await writeFixture(root, files)
    const outside = join(parent, 'outside.js')
    await writeFile(outside, 'safe bundle')
    if (!(await createSymlinkOrSkip(t, outside, join(root, 'game.js'), 'file'))) return
    await assert.rejects(verifyMiniGameBuild(root), /symbolic link|required regular file/)
  })
})

test('rejects a symlinked directory without traversing it', async (t) => {
  await withMiniGameBuild(validMiniGameBuild(), async (root, parent) => {
    const outside = join(parent, 'outside')
    await mkdir(outside)
    await writeFile(join(outside, 'private.wx.key'), 'secret')
    if (!(await createSymlinkOrSkip(t, outside, join(root, 'linked'), 'junction'))) return
    await assert.rejects(verifyMiniGameBuild(root), /symbolic link|unexpected mini-game output/)
  })
})

test('rejects a symbolic-link build root', async (t) => {
  await withTempDirectory(async (parent) => {
    const actual = join(parent, 'actual')
    const linked = join(parent, 'linked')
    await writeFixture(actual, validMiniGameBuild())
    if (!(await createSymlinkOrSkip(t, actual, linked, 'junction'))) return
    await assert.rejects(verifyMiniGameBuild(linked), /build root.*symbolic link/)
  })
})

test('rejects a missing or non-directory build root', async () => {
  await withTempDirectory(async (parent) => {
    await assert.rejects(verifyMiniGameBuild(join(parent, 'missing')), /build root.*directory/)
    const file = join(parent, 'file')
    await writeFile(file, 'not a directory')
    await assert.rejects(verifyMiniGameBuild(file), /build root.*directory/)
  })
})

test('rejects Web/PWA output, private keys, nested paths, and arbitrary extras', async (t) => {
  for (const forbidden of [
    'index.html',
    'sw.js',
    'manifest.webmanifest',
    'private.wx.key',
    'assets/chunk.js',
    'debug.log',
  ]) {
    await t.test(forbidden, async () => {
      await withMiniGameBuild(validMiniGameBuild({ [forbidden]: 'unexpected' }), async (root) =>
        assert.rejects(verifyMiniGameBuild(root), /unexpected mini-game output/),
      )
    })
  }
})

test('rejects bad JSON and non-object JSON configs', async (t) => {
  for (const [name, value] of [
    ['bad game JSON', { 'game.json': '{' }],
    ['bad project JSON', { 'project.config.json': '{' }],
    ['array game JSON', { 'game.json': '[]' }],
    ['null project JSON', { 'project.config.json': 'null' }],
  ]) {
    await t.test(name, async () => {
      await withMiniGameBuild(validMiniGameBuild(value), async (root) => {
        await assert.rejects(verifyMiniGameBuild(root), /invalid .*config JSON/)
      })
    })
  }
})

test('rejects landscape and incomplete game configuration', async (t) => {
  for (const invalid of [
    { ...JSON.parse(gameConfig), deviceOrientation: 'landscape' },
    { ...JSON.parse(gameConfig), showStatusBar: true },
    { ...JSON.parse(gameConfig), networkTimeout: { request: 9_999 } },
  ]) {
    await t.test(JSON.stringify(invalid), async () => {
      await withMiniGameBuild(
        validMiniGameBuild({ 'game.json': JSON.stringify(invalid) }),
        async (root) => {
          await assert.rejects(verifyMiniGameBuild(root), /invalid game config/)
        },
      )
    })
  }
})

test('rejects non-game compile type and unsafe project roots', async (t) => {
  for (const invalid of [
    { ...JSON.parse(projectConfig), compileType: 'miniprogram' },
    { ...JSON.parse(projectConfig), miniprogramRoot: '../outside' },
    { ...JSON.parse(projectConfig), miniprogramRoot: 'C:/outside' },
    { ...JSON.parse(projectConfig), miniprogramRoot: 'C:\\outside' },
  ]) {
    await t.test(JSON.stringify(invalid), async () => {
      await withMiniGameBuild(
        validMiniGameBuild({ 'project.config.json': JSON.stringify(invalid) }),
        async (root) => {
          await assert.rejects(verifyMiniGameBuild(root), /invalid project config/)
        },
      )
    })
  }
})

test('rejects an AppID mismatch and invalid expected AppID', async () => {
  await withMiniGameBuild(validMiniGameBuild(), async (root) => {
    await assert.rejects(verifyMiniGameBuild(root, { expectedAppid: 'wx' + 'ab'.repeat(8) }), {
      message: 'WeChat Mini Game AppID mismatch',
    })
    await assert.rejects(
      verifyMiniGameBuild(root, { expectedAppid: 'not-an-appid' }),
      /invalid expected WeChat Mini Game AppID/,
    )
  })
})

test('uses touristappid when expectedAppid is absent or empty', async () => {
  await withMiniGameBuild(validMiniGameBuild(), async (root) => {
    await assert.doesNotReject(verifyMiniGameBuild(root, {}))
    await assert.doesNotReject(verifyMiniGameBuild(root, { expectedAppid: '' }))
  })
})

test('rejects an empty or whitespace-only game bundle', async (t) => {
  for (const source of ['', ' \r\n\t']) {
    await t.test(JSON.stringify(source), async () => {
      await withMiniGameBuild(validMiniGameBuild({ 'game.js': source }), async (root) => {
        await assert.rejects(verifyMiniGameBuild(root), /game\.js must not be empty/)
      })
    })
  }
})

test('rejects external, dynamic, and CommonJS chunk imports', async (t) => {
  for (const source of [
    'import "./chunk.js"',
    'import value from "./chunk.js"',
    'import("./chunk.js")',
    'const chunk = import("./chunk.js")',
    'require("./chunk.js")',
    'export const game = true',
  ]) {
    await t.test(source, async () => {
      await withMiniGameBuild(validMiniGameBuild({ 'game.js': source }), async (root) => {
        await assert.rejects(verifyMiniGameBuild(root), /standalone script|module syntax/)
      })
    })
  }
})

test('rejects module syntax across comments, adjacency, and line breaks', async (t) => {
  for (const source of [
    'import/*comment*/("./chunk.js")',
    'const chunk = import/*comment*/("./chunk.js")',
    '/* lead */ import "./chunk.js"',
    'import{}from"./chunk.js"',
    'import\n{}\nfrom "./chunk.js"',
    'export{}',
    'export/*comment*/{}',
    'export\n{}',
    'require/*comment*/("./chunk.js")',
  ]) {
    await t.test(source, async () => {
      await withMiniGameBuild(validMiniGameBuild({ 'game.js': source }), async (root) => {
        await assert.rejects(verifyMiniGameBuild(root), /standalone script|module syntax/)
      })
    })
  }
})

test('accepts an IIFE containing inert module-syntax text', async () => {
  const source = [
    '(function(){',
    '  const text = "import/*comment*/(\\"./chunk.js\\")";',
    '  /* export{}; require("./chunk.js") */',
    '  return text;',
    '})();',
  ].join('\n')
  await withMiniGameBuild(validMiniGameBuild({ 'game.js': source }), async (root) => {
    await assert.doesNotReject(verifyMiniGameBuild(root))
  })
})

test('rejects forbidden Web and PWA startup markers', async (t) => {
  for (const marker of [
    'react-dom',
    'document.getElementById',
    'globalThis.localStorage',
    'virtual:pwa-register',
    'navigator.serviceWorker',
  ]) {
    await t.test(marker, async () => {
      await withMiniGameBuild(
        validMiniGameBuild({ 'game.js': `(()=>{${marker}})()` }),
        async (root) => {
          await assert.rejects(verifyMiniGameBuild(root), /forbidden startup marker/)
        },
      )
    })
  }
})

test('accepts exactly four MiB and rejects one byte over', async () => {
  const otherBytes = Object.values(validMiniGameBuild({ 'game.js': '' })).reduce(
    (total, file) => total + Buffer.byteLength(file),
    0,
  )
  const exactBundle = 'x'.repeat(MAX_BYTES - otherBytes)
  await withMiniGameBuild(validMiniGameBuild({ 'game.js': exactBundle }), async (root) => {
    const result = await verifyMiniGameBuild(root)
    assert.equal(result.totalBytes, MAX_BYTES)
  })
  await withMiniGameBuild(validMiniGameBuild({ 'game.js': `${exactBundle}x` }), async (root) => {
    await assert.rejects(verifyMiniGameBuild(root), /exceeds 4194304 bytes/)
  })
})

test('honors a stricter explicit byte limit and rejects invalid limits', async () => {
  await withMiniGameBuild(validMiniGameBuild(), async (root) => {
    const totalBytes = Object.values(validMiniGameBuild()).reduce(
      (total, value) => total + Buffer.byteLength(value),
      0,
    )
    await assert.doesNotReject(verifyMiniGameBuild(root, { maxBytes: totalBytes }))
    await assert.rejects(verifyMiniGameBuild(root, { maxBytes: totalBytes - 1 }), /exceeds/)
    for (const maxBytes of [-1, 0, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      await assert.rejects(verifyMiniGameBuild(root, { maxBytes }), /invalid maximum byte limit/)
    }
  })
})

test('does not allow maxBytes to raise the hard four MiB limit', async () => {
  const configBytes = Buffer.byteLength(gameConfig) + Buffer.byteLength(projectConfig)
  const oversizedBundle = 'x'.repeat(MAX_BYTES - configBytes + 1)
  await withMiniGameBuild(validMiniGameBuild({ 'game.js': oversizedBundle }), async (root) => {
    await assert.rejects(
      verifyMiniGameBuild(root, { maxBytes: 5 * 1024 * 1024 }),
      /maximum byte limit cannot exceed 4194304/,
    )
  })
})

test('enumeration does not mutate or follow unexpected entries', async () => {
  await withMiniGameBuild(validMiniGameBuild({ 'nested/file.txt': 'data' }), async (root) => {
    await assert.rejects(verifyMiniGameBuild(root), /unexpected mini-game output/)
    assert.equal((await lstat(join(root, 'nested', 'file.txt'))).isFile(), true)
  })
})
