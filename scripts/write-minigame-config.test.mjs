import assert from 'node:assert/strict'
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { writeMiniGameConfig } from './write-minigame-config.mjs'

async function withTempDirectory(callback) {
  const root = await mkdtemp(join(tmpdir(), 'bubble-star-minigame-config-'))
  try {
    await callback(root)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

test('writes the source game config and touristappid by default', async () => {
  await withTempDirectory(async root => {
    const output = join(root, 'output')
    await writeMiniGameConfig(output, {})

    assert.deepEqual(JSON.parse(await readFile(join(output, 'game.json'))), {
      deviceOrientation: 'portrait',
      showStatusBar: false,
      networkTimeout: { request: 10_000 },
    })
    assert.equal(
      JSON.parse(await readFile(join(output, 'project.config.json'))).appid,
      'touristappid',
    )
  })
})

test('injects a strictly formatted real AppID', async () => {
  await withTempDirectory(async root => {
    const output = join(root, 'output')
    await writeMiniGameConfig(output, {})
    await writeMiniGameConfig(output, { appid: 'wx0123456789abcDEF' })
    const project = JSON.parse(await readFile(join(output, 'project.config.json')))

    assert.deepEqual(project, {
      appid: 'wx0123456789abcDEF',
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
  })
})

test('treats an absent or empty AppID as touristappid', async () => {
  await withTempDirectory(async root => {
    for (const [index, appid] of [undefined, ''].entries()) {
      const output = join(root, String(index))
      await writeMiniGameConfig(output, { appid })
      assert.equal(
        JSON.parse(await readFile(join(output, 'project.config.json'))).appid,
        'touristappid',
      )
    }
  })
})

test('rejects malformed non-empty AppIDs without creating partial output', async t => {
  for (const appid of [
    'touristappid',
    'wx0123456789abcde',
    'wx0123456789abcdef0',
    'wx0123456789abcdeg',
    ' wx0123456789abcdef',
    'wx0123456789abcdef\n',
    123,
    null,
  ]) {
    await t.test(JSON.stringify(appid), async () => {
      await withTempDirectory(async root => {
        const output = join(root, 'output')
        await assert.rejects(
          writeMiniGameConfig(output, { appid }),
          /invalid WeChat Mini Game AppID/,
        )
        await assert.rejects(access(output))
      })
    })
  }
})

test('does not replace existing config files after AppID validation fails', async () => {
  await withTempDirectory(async root => {
    const gamePath = join(root, 'game.json')
    const projectPath = join(root, 'project.config.json')
    await writeFile(gamePath, 'existing-game')
    await writeFile(projectPath, 'existing-project')

    await assert.rejects(
      writeMiniGameConfig(root, { appid: 'not-an-appid' }),
      /invalid WeChat Mini Game AppID/,
    )
    assert.equal(await readFile(gamePath, 'utf8'), 'existing-game')
    assert.equal(await readFile(projectPath, 'utf8'), 'existing-project')
  })
})
