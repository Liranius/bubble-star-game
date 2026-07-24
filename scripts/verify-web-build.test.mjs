import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { verifyWebBuild } from './verify-web-build.mjs'

async function withWebBuild({
  html,
  files = [],
  directories = [],
  outsideFiles = [],
}, run) {
  const parent = await mkdtemp(join(tmpdir(), 'verify-web-build-'))
  const root = join(parent, 'dist')
  await mkdir(root)
  try {
    for (const relative of directories) {
      await mkdir(join(root, relative), { recursive: true })
    }
    for (const relative of files) {
      const target = join(root, relative)
      await mkdir(join(target, '..'), { recursive: true })
      await writeFile(target, relative)
    }
    for (const relative of outsideFiles) {
      const target = join(parent, relative)
      await mkdir(join(target, '..'), { recursive: true })
      await writeFile(target, relative)
    }
    await writeFile(join(root, 'index.html'), html)
    await run(root)
  } finally {
    await rm(parent, { recursive: true, force: true })
  }
}

test('accepts a real JavaScript and CSS asset pair', async () => {
  await withWebBuild({
    html: [
      '<script src="/bubble-star-game/assets/app.js"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
    ].join(''),
    files: ['assets/app.js', 'assets/app.css'],
  }, async root => {
    assert.equal(await verifyWebBuild(root), 2)
  })
})

test('ignores query strings and fragments when resolving asset files', async () => {
  await withWebBuild({
    html: [
      '<script src="/bubble-star-game/assets/app.js?v=1#entry"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css#theme">',
    ].join(''),
    files: ['assets/app.js', 'assets/app.css'],
  }, async root => {
    assert.equal(await verifyWebBuild(root), 2)
  })
})

test('rejects a same-origin executable outside the production asset prefix', async () => {
  await withWebBuild({
    html: [
      '<script src="/bubble-star-game/assets/app.js"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
      '<script src="/assets/bad.js"></script>',
    ].join(''),
    files: ['assets/app.js', 'assets/app.css'],
  }, async root => {
    await assert.rejects(
      verifyWebBuild(root),
      /must use the production asset prefix/,
    )
  })
})

test('rejects two JavaScript assets when no CSS asset is referenced', async () => {
  await withWebBuild({
    html: [
      '<script src="/bubble-star-game/assets/app.js"></script>',
      '<script src="/bubble-star-game/assets/vendor.mjs"></script>',
    ].join(''),
    files: ['assets/app.js', 'assets/vendor.mjs'],
  }, async root => {
    await assert.rejects(
      verifyWebBuild(root),
      /must reference both JavaScript and CSS/,
    )
  })
})

test('deduplicates repeated asset references', async () => {
  await withWebBuild({
    html: [
      '<script src="/bubble-star-game/assets/app.js"></script>',
      '<script src="/bubble-star-game/assets/app.js#entry"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
    ].join(''),
    files: ['assets/app.js', 'assets/app.css'],
  }, async root => {
    assert.equal(await verifyWebBuild(root), 2)
  })
})

test('rejects an asset path that is a directory', async () => {
  await withWebBuild({
    html: [
      '<script src="/bubble-star-game/assets/app.js"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
    ].join(''),
    files: ['assets/app.css'],
    directories: ['assets/app.js'],
  }, async root => {
    await assert.rejects(
      verifyWebBuild(root),
      /must be a regular file/,
    )
  })
})

test('rejects parent traversal to an existing file outside the build root', async () => {
  await withWebBuild({
    html: [
      '<script src="/bubble-star-game/assets/../../outside.js"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
    ].join(''),
    files: ['assets/app.css'],
    outsideFiles: ['outside.js'],
  }, async root => {
    await assert.rejects(
      verifyWebBuild(root),
      /unsafe asset reference/,
    )
  })
})

test('rejects percent-encoded traversal', async () => {
  await withWebBuild({
    html: [
      '<script src="/bubble-star-game/assets/%2e%2e/outside.js"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
    ].join(''),
    files: ['assets/app.css'],
  }, async root => {
    await assert.rejects(
      verifyWebBuild(root),
      /unsafe asset reference/,
    )
  })
})

test('rejects percent-encoded path separators', async t => {
  for (const value of [
    '/bubble-star-game/assets/nested%2fapp.js',
    '/bubble-star-game/assets/nested%5capp.js',
  ]) {
    await t.test(value, async () => {
      await withWebBuild({
        html: [
          `<script src="${value}"></script>`,
          '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
        ].join(''),
        files: ['assets/app.css'],
      }, async root => {
        await assert.rejects(
          verifyWebBuild(root),
          /unsafe asset reference/,
        )
      })
    })
  }
})

test('rejects Windows backslashes in an asset reference', async () => {
  await withWebBuild({
    html: [
      '<script src="/bubble-star-game/assets\\..\\outside.js"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
    ].join(''),
    files: ['assets/app.css'],
  }, async root => {
    await assert.rejects(
      verifyWebBuild(root),
      /unsafe asset reference/,
    )
  })
})

test('rejects raw and percent-encoded NUL bytes', async t => {
  for (const value of [
    '/bubble-star-game/assets/\0app.js',
    '/bubble-star-game/assets/%00app.js',
  ]) {
    await t.test(JSON.stringify(value), async () => {
      await withWebBuild({
        html: [
          `<script src="${value}"></script>`,
          '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
        ].join(''),
        files: ['assets/app.css'],
      }, async root => {
        await assert.rejects(
          verifyWebBuild(root),
          /unsafe asset reference/,
        )
      })
    })
  }
})

test('ignores a cross-origin asset reference', async () => {
  await withWebBuild({
    html: [
      '<script src="https://example.com/bubble-star-game/assets/app.js"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
    ].join(''),
    files: ['assets/app.css'],
  }, async root => {
    await assert.rejects(
      verifyWebBuild(root),
      /must reference both JavaScript and CSS/,
    )
  })
})
