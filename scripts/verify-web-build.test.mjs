import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { verifyWebBuild } from './verify-web-build.mjs'

const validManifest = {
  id: '/bubble-star-game/',
  name: '气泡星星',
  short_name: '气泡星星',
  start_url: '/bubble-star-game/',
  scope: '/bubble-star-game/',
  display: 'standalone',
  theme_color: '#eef3ff',
  background_color: '#eef3ff',
  icons: [
    {
      src: 'pwa-192x192.png',
      sizes: '192x192',
      type: 'image/png',
      purpose: 'any',
    },
    {
      src: 'pwa-512x512.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'any',
    },
    {
      src: 'maskable-icon-512x512.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'maskable',
    },
  ],
}

const validHead = [
  '<link rel="manifest" href="/bubble-star-game/manifest.webmanifest">',
  '<link rel="icon" href="/bubble-star-game/favicon.ico" sizes="48x48">',
  '<link rel="icon" href="/bubble-star-game/pwa-icon.svg" type="image/svg+xml">',
  '<link rel="apple-touch-icon" href="/bubble-star-game/apple-touch-icon-180x180.png">',
].join('')

const validPwaFiles = [
  'favicon.ico',
  'pwa-icon.svg',
  'pwa-64x64.png',
  'pwa-192x192.png',
  'pwa-512x512.png',
  'maskable-icon-512x512.png',
  'apple-touch-icon-180x180.png',
  'manifest.webmanifest',
  'sw.js',
]

const validServiceWorker = `self.__WB_MANIFEST = [
  "index.html",
  "assets/app.js",
  "assets/app.css",
  "favicon.ico",
  "pwa-icon.svg",
  "pwa-64x64.png",
  "apple-touch-icon-180x180.png",
  "pwa-192x192.png",
  "pwa-512x512.png",
  "maskable-icon-512x512.png"
]`

async function withWebBuild({
  html,
  files = [],
  directories = [],
  outsideFiles = [],
  manifest = validManifest,
  serviceWorker = validServiceWorker,
  omitPwaFiles = [],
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
    for (const relative of validPwaFiles) {
      if (omitPwaFiles.includes(relative)) continue
      const contents = relative === 'manifest.webmanifest'
        ? JSON.stringify(manifest)
        : relative === 'sw.js'
          ? serviceWorker
          : relative
      await writeFile(join(root, relative), contents)
    }
    await writeFile(join(root, 'index.html'), html)
    await run(root)
  } finally {
    await rm(parent, { recursive: true, force: true })
  }
}

test('accepts a real JavaScript and CSS asset pair', async () => {
  await withWebBuild({
    html: validHead + [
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
    html: validHead + [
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
    html: validHead + [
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
    html: validHead + [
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
    html: validHead + [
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
    html: validHead + [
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
    html: validHead + [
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
    html: validHead + [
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
        html: validHead + [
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
    html: validHead + [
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
        html: validHead + [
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
    html: validHead + [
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

test('rejects a missing service worker', async () => {
  await withWebBuild({
    html: validHead + [
      '<script src="/bubble-star-game/assets/app.js"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
    ].join(''),
    files: ['assets/app.js', 'assets/app.css'],
    omitPwaFiles: ['sw.js'],
  }, async root => {
    await assert.rejects(verifyWebBuild(root), /missing PWA file: sw\.js/)
  })
})

test('rejects a manifest outside the deployment prefix', async () => {
  await withWebBuild({
    html: validHead.replace(
      '/bubble-star-game/manifest.webmanifest',
      '/manifest.webmanifest',
    ) + [
      '<script src="/bubble-star-game/assets/app.js"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
    ].join(''),
    files: ['assets/app.js', 'assets/app.css'],
  }, async root => {
    await assert.rejects(verifyWebBuild(root), /manifest link must use/)
  })
})

test('rejects manifest identity that escapes the application scope', async () => {
  await withWebBuild({
    html: validHead + [
      '<script src="/bubble-star-game/assets/app.js"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
    ].join(''),
    files: ['assets/app.js', 'assets/app.css'],
    manifest: { ...validManifest, start_url: '/' },
  }, async root => {
    await assert.rejects(verifyWebBuild(root), /invalid manifest start_url/)
  })
})

test('rejects combined any and maskable icon purpose', async () => {
  await withWebBuild({
    html: validHead + [
      '<script src="/bubble-star-game/assets/app.js"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
    ].join(''),
    files: ['assets/app.js', 'assets/app.css'],
    manifest: {
      ...validManifest,
      icons: validManifest.icons.map((icon, index) => (
        index === 2 ? { ...icon, purpose: 'any maskable' } : icon
      )),
    },
  }, async root => {
    await assert.rejects(verifyWebBuild(root), /invalid manifest icon purpose/)
  })
})

test('rejects a service worker missing a built asset from its precache', async () => {
  await withWebBuild({
    html: validHead + [
      '<script src="/bubble-star-game/assets/app.js"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
    ].join(''),
    files: ['assets/app.js', 'assets/app.css'],
    serviceWorker: 'self.__WB_MANIFEST = ["index.html"]',
  }, async root => {
    await assert.rejects(verifyWebBuild(root), /service worker does not precache/)
  })
})

test('does not accept a longer service worker path as a precache match', async () => {
  await withWebBuild({
    html: validHead + [
      '<script src="/bubble-star-game/assets/app.js"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
    ].join(''),
    files: ['assets/app.js', 'assets/app.css'],
    serviceWorker: validServiceWorker.replace(
      '"assets/app.js",',
      '"assets/app.js.map",',
    ),
  }, async root => {
    await assert.rejects(
      verifyWebBuild(root),
      /service worker does not precache assets\/app\.js/,
    )
  })
})

test('does not accept a service worker comment as a precache match', async () => {
  await withWebBuild({
    html: validHead + [
      '<script src="/bubble-star-game/assets/app.js"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
    ].join(''),
    files: ['assets/app.js', 'assets/app.css'],
    serviceWorker: validServiceWorker.replace(
      '  "assets/app.js",\n',
      '',
    ) + '\n// "assets/app.js"',
  }, async root => {
    await assert.rejects(
      verifyWebBuild(root),
      /service worker does not precache assets\/app\.js/,
    )
  })
})

test('does not accept a decoy precache manifest before the real one', async t => {
  const manifestArray = validServiceWorker.slice(validServiceWorker.indexOf('['))
  for (const decoy of [
    `/* precacheAndRoute(${manifestArray}) */`,
    `const decoy = \`precacheAndRoute(${manifestArray})\``,
  ]) {
    await t.test(decoy.slice(0, 24), async () => {
      await withWebBuild({
        html: validHead + [
          '<script src="/bubble-star-game/assets/app.js"></script>',
          '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
        ].join(''),
        files: ['assets/app.js', 'assets/app.css'],
        serviceWorker: `${decoy}\nprecacheAndRoute(["index.html"])`,
      }, async root => {
        await assert.rejects(
          verifyWebBuild(root),
          /service worker does not precache assets\/app\.js/,
        )
      })
    })
  }
})

test('does not accept nested metadata as precache entries', async t => {
  const nestedReferences = [
    'assets/app.js',
    'assets/app.css',
    'favicon.ico',
    'pwa-icon.svg',
    'pwa-64x64.png',
    'apple-touch-icon-180x180.png',
    'pwa-192x192.png',
    'pwa-512x512.png',
    'maskable-icon-512x512.png',
  ]
  for (const metadata of [
    JSON.stringify(nestedReferences),
    `[${nestedReferences.map(reference => (
      `{url:${JSON.stringify(reference)}}`
    )).join(',')}]`,
  ]) {
    await t.test(metadata.slice(0, 24), async () => {
      await withWebBuild({
        html: validHead + [
          '<script src="/bubble-star-game/assets/app.js"></script>',
          '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
        ].join(''),
        files: ['assets/app.js', 'assets/app.css'],
        serviceWorker: `precacheAndRoute([{url:"index.html",metadata:${metadata}}])`,
      }, async root => {
        await assert.rejects(
          verifyWebBuild(root),
          /service worker does not precache assets\/app\.js/,
        )
      })
    })
  }
})

test('rejects a missing required PWA icon file', async () => {
  await withWebBuild({
    html: validHead + [
      '<script src="/bubble-star-game/assets/app.js"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
    ].join(''),
    files: ['assets/app.js', 'assets/app.css'],
    omitPwaFiles: ['pwa-64x64.png'],
  }, async root => {
    await assert.rejects(
      verifyWebBuild(root),
      /missing PWA file: pwa-64x64\.png/,
    )
  })
})

test('rejects a non-regular service worker', async () => {
  await withWebBuild({
    html: validHead + [
      '<script src="/bubble-star-game/assets/app.js"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
    ].join(''),
    files: ['assets/app.js', 'assets/app.css'],
    directories: ['sw.js'],
    omitPwaFiles: ['sw.js'],
  }, async root => {
    await assert.rejects(verifyWebBuild(root), /missing PWA file: sw\.js/)
  })
})

test('rejects missing required PWA HTML links', async t => {
  for (const [label, head, message] of [
    [
      'apple touch icon',
      validHead.replace(
        '<link rel="apple-touch-icon" href="/bubble-star-game/apple-touch-icon-180x180.png">',
        '',
      ),
      /apple-touch-icon link must use/,
    ],
    [
      'SVG icon',
      validHead.replace(
        '<link rel="icon" href="/bubble-star-game/pwa-icon.svg" type="image/svg+xml">',
        '',
      ),
      /icon links must include.*pwa-icon\.svg/,
    ],
  ]) {
    await t.test(label, async () => {
      await withWebBuild({
        html: head + [
          '<script src="/bubble-star-game/assets/app.js"></script>',
          '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
        ].join(''),
        files: ['assets/app.js', 'assets/app.css'],
      }, async root => {
        await assert.rejects(verifyWebBuild(root), message)
      })
    })
  }
})

test('does not accept PWA HTML links inside a comment', async () => {
  await withWebBuild({
    html: `<!--${validHead}-->` + [
      '<script src="/bubble-star-game/assets/app.js"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
    ].join(''),
    files: ['assets/app.js', 'assets/app.css'],
  }, async root => {
    await assert.rejects(verifyWebBuild(root), /manifest link must use/)
  })
})

test('does not accept PWA HTML links inside script raw text', async () => {
  await withWebBuild({
    html: `<script>const template = '${validHead}'</script>` + [
      '<script src="/bubble-star-game/assets/app.js"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
    ].join(''),
    files: ['assets/app.js', 'assets/app.css'],
  }, async root => {
    await assert.rejects(verifyWebBuild(root), /manifest link must use/)
  })
})

test('does not end script raw text at a longer tag name', async () => {
  await withWebBuild({
    html: `<script>const marker = '</scripture>';${validHead}</script>` + [
      '<script src="/bubble-star-game/assets/app.js"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
    ].join(''),
    files: ['assets/app.js', 'assets/app.css'],
  }, async root => {
    await assert.rejects(verifyWebBuild(root), /manifest link must use/)
  })
})

test('does not accept PWA HTML links inside an unclosed comment', async () => {
  await withWebBuild({
    html: [
      '<script src="/bubble-star-game/assets/app.js"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
      `<!--${validHead}`,
    ].join(''),
    files: ['assets/app.js', 'assets/app.css'],
  }, async root => {
    await assert.rejects(verifyWebBuild(root), /manifest link must use/)
  })
})

test('rejects an orientation-locked manifest', async () => {
  await withWebBuild({
    html: validHead + [
      '<script src="/bubble-star-game/assets/app.js"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
    ].join(''),
    files: ['assets/app.js', 'assets/app.css'],
    manifest: { ...validManifest, orientation: 'portrait' },
  }, async root => {
    await assert.rejects(verifyWebBuild(root), /manifest must not set orientation/)
  })
})

test('rejects a manifest without the exact required icon set', async () => {
  await withWebBuild({
    html: validHead + [
      '<script src="/bubble-star-game/assets/app.js"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
    ].join(''),
    files: ['assets/app.js', 'assets/app.css'],
    manifest: {
      ...validManifest,
      icons: [validManifest.icons[1], validManifest.icons[2]],
    },
  }, async root => {
    await assert.rejects(verifyWebBuild(root), /invalid manifest icons/)
  })
})

test('rejects unsafe manifest icon paths', async t => {
  for (const value of [
    '../outside.png',
    '%2e%2e/outside.png',
    'nested%2ficon.png',
    'nested%5cicon.png',
    'nested\\icon.png',
    'bad\0.png',
    'bad%00.png',
  ]) {
    await t.test(JSON.stringify(value), async () => {
      await withWebBuild({
        html: validHead + [
          '<script src="/bubble-star-game/assets/app.js"></script>',
          '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
        ].join(''),
        files: ['assets/app.js', 'assets/app.css'],
        manifest: {
          ...validManifest,
          icons: validManifest.icons.map((icon, index) => (
            index === 0 ? { ...icon, src: value } : icon
          )),
        },
      }, async root => {
        await assert.rejects(verifyWebBuild(root), /unsafe asset reference/)
      })
    })
  }
})

test('rejects a manifest icon URL outside the deployment prefix', async () => {
  await withWebBuild({
    html: validHead + [
      '<script src="/bubble-star-game/assets/app.js"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
    ].join(''),
    files: ['assets/app.js', 'assets/app.css'],
    manifest: {
      ...validManifest,
      icons: validManifest.icons.map((icon, index) => (
        index === 0 ? { ...icon, src: '/outside.png' } : icon
      )),
    },
  }, async root => {
    await assert.rejects(
      verifyWebBuild(root),
      /manifest icon must stay within \/bubble-star-game\//,
    )
  })
})

test('rejects a drive-qualified manifest icon path inside the URL prefix', async () => {
  await withWebBuild({
    html: validHead + [
      '<script src="/bubble-star-game/assets/app.js"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
    ].join(''),
    files: ['assets/app.js', 'assets/app.css'],
    manifest: {
      ...validManifest,
      icons: validManifest.icons.map((icon, index) => (
        index === 0
          ? { ...icon, src: '/bubble-star-game/C:/outside.png' }
          : icon
      )),
    },
  }, async root => {
    await assert.rejects(
      verifyWebBuild(root),
      /PWA file resolves outside web build root/,
    )
  })
})

test('rejects a manifest icon path that is not a regular file', async () => {
  await withWebBuild({
    html: validHead + [
      '<script src="/bubble-star-game/assets/app.js"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
    ].join(''),
    files: ['assets/app.js', 'assets/app.css'],
    directories: ['pwa-192x192.png'],
    omitPwaFiles: ['pwa-192x192.png'],
  }, async root => {
    await assert.rejects(
      verifyWebBuild(root),
      /missing PWA file: pwa-192x192\.png/,
    )
  })
})
