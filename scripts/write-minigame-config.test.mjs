import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  access,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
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

test('CLI reports a configured AppID without echoing its value', async () => {
  await withTempDirectory(async root => {
    const appid = 'wx0123456789abcDEF'
    const script = fileURLToPath(new URL('./write-minigame-config.mjs', import.meta.url))
    const result = spawnSync(process.execPath, [script, join(root, 'output')], {
      encoding: 'utf8',
      env: { ...process.env, WECHAT_MINIGAME_APP_ID: appid },
    })

    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stdout, /configured AppID/)
    assert.doesNotMatch(result.stdout, new RegExp(appid, 'i'))
    assert.equal(
      JSON.parse(await readFile(join(root, 'output', 'project.config.json'))).appid,
      appid,
    )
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

test('rolls back both config files when the second publication rename fails', async t => {
  for (const existingTargets of [true, false]) {
    await t.test(existingTargets ? 'existing targets' : 'no targets', async () => {
      await withTempDirectory(async root => {
        const gamePath = join(root, 'game.json')
        const projectPath = join(root, 'project.config.json')
        if (existingTargets) {
          await writeFile(gamePath, 'existing-game')
          await writeFile(projectPath, 'existing-project')
        }

        let injected = false
        const fileSystem = {
          lstat,
          mkdir,
          readFile,
          rename: async (source, destination) => {
            if (
              !injected
              && source.endsWith('.tmp')
              && destination === projectPath
            ) {
              injected = true
              throw new Error('injected second publication failure')
            }
            await rename(source, destination)
          },
          rm,
          writeFile,
        }

        await assert.rejects(
          writeMiniGameConfig(root, {
            appid: 'wx0123456789abcdef',
            fileSystem,
          }),
          /injected second publication failure/,
        )

        assert.equal(injected, true)
        assert.deepEqual(
          (await readdir(root)).sort(),
          existingTargets ? ['game.json', 'project.config.json'] : [],
        )
        if (existingTargets) {
          assert.equal(await readFile(gamePath, 'utf8'), 'existing-game')
          assert.equal(await readFile(projectPath, 'utf8'), 'existing-project')
        } else {
          await assert.rejects(access(gamePath))
          await assert.rejects(access(projectPath))
        }
      })
    })
  }
})

test('restores the first old config when staging the second backup fails', async () => {
  await withTempDirectory(async root => {
    const gamePath = join(root, 'game.json')
    const projectPath = join(root, 'project.config.json')
    await writeFile(gamePath, 'existing-game')
    await writeFile(projectPath, 'existing-project')

    const fileSystem = {
      lstat,
      mkdir,
      readFile,
      rename: async (source, destination) => {
        if (source === projectPath && destination.endsWith('.backup')) {
          throw new Error('injected second backup failure')
        }
        await rename(source, destination)
      },
      rm,
      writeFile,
    }

    await assert.rejects(
      writeMiniGameConfig(root, {
        appid: 'wx0123456789abcdef',
        fileSystem,
      }),
      /injected second backup failure/,
    )

    assert.deepEqual(
      (await readdir(root)).sort(),
      ['game.json', 'project.config.json'],
    )
    assert.equal(await readFile(gamePath, 'utf8'), 'existing-game')
    assert.equal(await readFile(projectPath, 'utf8'), 'existing-project')
  })
})

test('preserves the publication error and recoverable backup when rollback fails', async () => {
  await withTempDirectory(async root => {
    const gamePath = join(root, 'game.json')
    const projectPath = join(root, 'project.config.json')
    await writeFile(gamePath, 'existing-game')
    await writeFile(projectPath, 'existing-project')

    const fileSystem = {
      lstat,
      mkdir,
      readFile,
      rename: async (source, destination) => {
        if (source.endsWith('.tmp') && destination === projectPath) {
          throw new Error('injected publication failure')
        }
        if (source.endsWith('.backup') && destination === gamePath) {
          throw new Error('injected rollback failure')
        }
        await rename(source, destination)
      },
      rm,
      writeFile,
    }

    let publicationError
    await assert.rejects(
      writeMiniGameConfig(root, {
        appid: 'wx0123456789abcdef',
        fileSystem,
      }),
      error => {
        publicationError = error
        return true
      },
    )

    assert(publicationError instanceof AggregateError)
    assert.match(publicationError.message, /publication and rollback failed/)
    assert.match(publicationError.errors[0].message, /injected publication failure/)
    assert.match(publicationError.errors[1].message, /injected rollback failure/)

    const entries = (await readdir(root)).sort()
    assert.equal(entries.some(entry => entry.endsWith('.tmp')), false)
    const backups = entries.filter(entry => entry.endsWith('.backup'))
    assert.equal(backups.length, 1)
    assert.match(backups[0], /^\.game\.json\..+\.backup$/)
    assert.equal(await readFile(join(root, backups[0]), 'utf8'), 'existing-game')
    assert.equal(await readFile(projectPath, 'utf8'), 'existing-project')
  })
})
