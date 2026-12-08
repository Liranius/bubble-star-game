import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { access, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { CORE_SCHEMA, load, loadAll } from 'js-yaml'

const repositoryRoot = new URL('../', import.meta.url)

async function readRepositoryFile(relativePath) {
  return readFile(new URL(relativePath, repositoryRoot), 'utf8')
}

function markdownSection(markdown, heading) {
  const marker = `## ${heading}`
  const start = markdown.indexOf(marker)
  assert.notEqual(start, -1, `missing Markdown section: ${marker}`)
  const contentStart = start + marker.length
  const nextHeading = markdown.indexOf('\n## ', contentStart)
  return markdown.slice(contentStart, nextHeading === -1 ? undefined : nextHeading)
}

function shellCommands(run) {
  assert.equal(typeof run, 'string')
  return run
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
}

function collectStrings(value, strings = []) {
  if (typeof value === 'string') strings.push(value)
  else if (Array.isArray(value)) value.forEach((item) => collectStrings(item, strings))
  else if (value && typeof value === 'object') {
    Object.entries(value).forEach(([key, item]) => {
      strings.push(key)
      collectStrings(item, strings)
    })
  }
  return strings
}

test('CI and manual upload use the pinned project pnpm and frozen lockfile', async () => {
  for (const [path, job] of [
    ['.github/workflows/ci.yml', 'checks'],
    ['.github/workflows/upload-minigame.yml', 'build'],
    ['.github/workflows/upload-minigame.yml', 'upload'],
  ]) {
    const workflow = load(await readRepositoryFile(path), { schema: CORE_SCHEMA })
    const steps = workflow.jobs[job].steps
    const setup = steps.find((step) => step.name === 'Set up pnpm')
    assert.match(setup.uses, /^pnpm\/action-setup@[a-f0-9]{40}$/)
    assert.deepEqual(setup.with, { cache: job !== 'upload' })
    assert.equal(
      steps.find((step) => step.name === 'Install dependencies').run,
      job === 'upload'
        ? 'pnpm --config.node-linker=hoisted install --frozen-lockfile --ignore-scripts'
        : 'pnpm install --frozen-lockfile',
    )
  }
})

test('normal CI runs the credential-free mini-game gate after Web verification', async () => {
  const source = await readRepositoryFile('.github/workflows/ci.yml')
  const workflow = load(source, { schema: CORE_SCHEMA })

  assert.equal(workflow.name, 'CI')
  assert.deepEqual(Object.keys(workflow.on).sort(), ['pull_request', 'push'])
  assert.deepEqual(workflow.permissions, { contents: 'read' })

  const gate = workflow.jobs.verify
  assert.equal(gate.needs, 'checks')
  assert.equal(gate.if, '${{ always() }}')
  assert.equal(gate.steps[0].env.CHECKS_RESULT, '${{ needs.checks.result }}')
  assert.equal(gate.steps[0].run, 'test "$CHECKS_RESULT" = success')
  const steps = workflow.jobs.checks.steps
  const stepByName = new Map(steps.map((step) => [step.name, step]))
  assert.deepEqual(
    steps.map((step) => step.name),
    [
      'Check out repository',
      'Set up Node.js',
      'Set up pnpm',
      'Install dependencies',
      'Check PR commit messages',
      'Audit runtime dependencies',
      'Check format, lint and types',
      'Test source and release tooling',
      'Build and verify web output',
      'Smoke test the production game',
      'Save browser failure report',
      'Build verified release',
      'Build and verify mini game output',
      'Compile the verified game with the WeChat SDK',
      'Verify deployment infrastructure',
      'Upload verified release',
      'Require expected steps to have run',
    ],
  )
  assert.deepEqual(stepByName.get('Check out repository').with, {
    'fetch-depth': 0,
    'persist-credentials': false,
  })
  const commits = stepByName.get('Check PR commit messages')
  assert.equal(commits.if, "github.event_name == 'pull_request'")
  assert.deepEqual(commits.env, {
    BASE_SHA: '${{ github.event.pull_request.base.sha }}',
    HEAD_SHA: '${{ github.event.pull_request.head.sha }}',
  })
  assert.equal(commits.shell, 'bash')
  assert.match(commits.run, /git rev-list --reverse --no-merges "\$BASE_SHA\.\.\$HEAD_SHA"/)
  assert.match(commits.run, /git show --no-patch --format=%B "\$commit" \| pnpm exec commitlint/)
  assert.equal(
    stepByName.get('Audit runtime dependencies').run,
    'pnpm audit --prod --audit-level=high',
  )
  assert.deepEqual(shellCommands(stepByName.get('Test source and release tooling')?.run), [
    'pnpm test',
    'pnpm run test:tools',
  ])
  assert.deepEqual(shellCommands(stepByName.get('Build and verify web output')?.run), [
    'pnpm run bundle:web',
    'pnpm run verify:web-build',
  ])
  assert.deepEqual(shellCommands(stepByName.get('Build and verify mini game output')?.run), [
    'pnpm run build:minigame',
    'pnpm run verify:minigame-build',
  ])
  assert.equal(stepByName.get('Build and verify mini game output')?.env, undefined)
  assert.deepEqual(stepByName.get('Build verified release')?.env, {
    RELEASE_SHA: '${{ github.sha }}',
  })
  assert.deepEqual(shellCommands(stepByName.get('Build verified release')?.run), [
    'test -n "$PUBLIC_GAME_URL"',
    'pnpm run build:release',
    'node scripts/verify-release.mjs .artifacts/release "$RELEASE_SHA"',
  ])

  const orderedGates = [
    ['Build and verify web output', 'pnpm run verify:web-build'],
    ['Build verified release', 'pnpm run build:release'],
    ['Build and verify mini game output', 'pnpm run build:minigame'],
    ['Build and verify mini game output', 'pnpm run verify:minigame-build'],
    [
      'Compile the verified game with the WeChat SDK',
      'pnpm --config.node-linker=hoisted install --frozen-lockfile --ignore-scripts',
    ],
    [
      'Compile the verified game with the WeChat SDK',
      'node verify-wechat-compiler.mjs "$GITHUB_WORKSPACE/dist/minigame"',
    ],
    ['Verify deployment infrastructure', 'pnpm run verify:deploy'],
  ]
  let previousStepIndex = -1
  let previousCommandIndex = -1
  for (const [stepName, command] of orderedGates) {
    const stepIndex = steps.findIndex((step) => step.name === stepName)
    const commandIndex = shellCommands(steps[stepIndex]?.run).indexOf(command)
    assert.ok(stepIndex >= previousStepIndex, `${command} is in the wrong CI step order`)
    if (stepIndex === previousStepIndex) {
      assert.ok(commandIndex > previousCommandIndex, `${command} is in the wrong command order`)
    }
    previousStepIndex = stepIndex
    previousCommandIndex = commandIndex
  }
  assert.ok(
    steps.findIndex((step) => step.name === 'Verify deployment infrastructure') <
      steps.findIndex((step) => step.name === 'Upload verified release'),
    'verified release upload must remain after deployment verification',
  )

  const workflowStrings = collectStrings(workflow).join('\n')
  assert.doesNotMatch(workflowStrings, /secrets\./i)
  assert.doesNotMatch(
    workflowStrings,
    /WECHAT_MINIGAME_(?:APP_ID|PRIVATE_KEY|PRIVATE_KEY_PATH|VERSION|DESCRIPTION|ROBOT)/,
  )
  assert.doesNotMatch(
    workflowStrings,
    /upload:minigame|upload-minigame|miniprogram-ci|\bci\.upload\b/,
  )
})

test('CI rejects missing, skipped, failed or cancelled checks for the current event', async () => {
  const { jobs } = load(await readRepositoryFile('.github/workflows/ci.yml'), {
    schema: CORE_SCHEMA,
  })
  const steps = jobs.checks.steps
  const gate = steps.at(-1)
  assert.equal(gate.env.STEPS, '${{ toJSON(steps) }}')
  const source = gate.run.trim().split('\n').slice(1, -1).join('\n')
  for (const event of ['pull_request', 'push']) {
    const optional = event === 'pull_request' ? ['release', 'artifact'] : ['commits']
    const outcomes = Object.fromEntries(
      steps
        .filter(({ id }) => id)
        .map(({ id }) => [id, { outcome: optional.includes(id) ? 'skipped' : 'success' }]),
    )
    const verify = (results) =>
      runInNewContext(source, {
        process: { env: { STEPS: JSON.stringify(results), GITHUB_EVENT_NAME: event } },
      })
    verify(outcomes)
    for (const id of Object.keys(outcomes).filter((key) => !optional.includes(key))) {
      for (const result of [undefined, 'skipped', 'failure', 'cancelled']) {
        const replacement = result ? { outcome: result } : undefined
        assert.throws(
          () => verify({ ...outcomes, [id]: replacement }),
          new RegExp('succeed: ' + id),
        )
      }
    }
  }
})

test('CI-equivalent release-before-mini order keeps mini-game output out of Web artifacts', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bubble-star-ci-release-order-'))
  try {
    await mkdir(join(root, 'dist'), { recursive: true })
    await mkdir(join(root, 'scripts'), { recursive: true })
    await writeFile(join(root, 'dist', 'index.html'), '<!doctype html><title>Web</title>')
    await Promise.all([
      copyFile(
        new URL('./release-manifest.mjs', import.meta.url),
        join(root, 'scripts', 'release-manifest.mjs'),
      ),
      copyFile(
        new URL('./verify-release.mjs', import.meta.url),
        join(root, 'scripts', 'verify-release.mjs'),
      ),
    ])

    const release = spawnSync(
      process.execPath,
      [fileURLToPath(new URL('./build-release.mjs', import.meta.url))],
      {
        cwd: root,
        encoding: 'utf8',
        env: { ...process.env, RELEASE_SHA: 'a'.repeat(40) },
      },
    )
    assert.equal(release.status, 0, release.stderr)

    await mkdir(join(root, 'dist', 'minigame'), { recursive: true })
    await writeFile(join(root, 'dist', 'minigame', 'game.js'), 'mini game')

    await assert.rejects(
      access(join(root, '.artifacts', 'release', 'web', 'minigame')),
      (error) => error?.code === 'ENOENT',
    )
    const manifest = JSON.parse(
      await readFile(join(root, '.artifacts', 'release', 'release-manifest.json'), 'utf8'),
    )
    assert.equal(
      manifest.files.some((file) => file.path.startsWith('web/minigame/')),
      false,
    )
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('README provides a credential-free mini-game quick start without changing Web commands', async () => {
  const readme = await readRepositoryFile('README.md')
  const quickStart = markdownSection(readme, 'WeChat Mini Game quick start')

  for (const command of [
    'pnpm install --frozen-lockfile',
    'pnpm run test:minigame',
    'pnpm run build:minigame',
    'pnpm run verify:minigame-build',
  ]) {
    assert.match(quickStart, new RegExp(`^${command.replaceAll(':', '\\:')}$`, 'm'))
  }
  assert.match(quickStart, /`touristappid`/)
  assert.match(quickStart, /`dist\/minigame`/)
  assert.match(quickStart, /WeChat Mini Game AppID/)
  assert.match(quickStart, /game project/i)
  assert.match(quickStart, /\[.*release guide.*\]\(docs\/wechat-minigame-release\.md\)/i)

  const localDevelopment = markdownSection(readme, 'Local development')
  assert.match(localDevelopment, /^pnpm run build$/m)
  assert.match(localDevelopment, /^pnpm run verify:web-build$/m)
})

test('Chinese runbook covers the complete credential-safe operator path in order', async () => {
  const guide = await readRepositoryFile('docs/wechat-minigame-release.md')
  const headings = [
    '1. 注册微信小游戏账号并取得 AppID',
    '2. 生成代码上传私钥并选择 IP 白名单方案',
    '3. 使用真实 AppID 本地构建与验证',
    '4. 导入微信开发者工具',
    '5. 完成模拟器与真机验收',
    '6. 配置 GitHub Actions Secrets',
    '7. 上传开发版本',
    '8. 设为体验版',
    '9. 提交审核并人工发布',
  ]
  let previousHeading = -1
  for (const heading of headings) {
    const index = guide.indexOf(`## ${heading}`)
    assert.ok(index > previousHeading, `${heading} must follow the previous operator phase`)
    previousHeading = index
  }

  const keySection = markdownSection(guide, headings[1])
  assert.match(keySection, /固定出口 IP/)
  assert.match(keySection, /self-hosted runner/i)
  assert.match(keySection, /关闭 IP 白名单限制/)
  assert.match(keySection, /风险/)
  assert.match(keySection, /泄露/)

  const localSection = markdownSection(guide, headings[2])
  assert.match(localSection, /WECHAT_MINIGAME_APP_ID/)
  assert.match(localSection, /^pnpm run build:minigame$/m)
  assert.match(localSection, /^pnpm run verify:minigame-build$/m)
  assert.match(localSection, /AppID.*`dist\/minigame\/project\.config\.json`/s)

  const importSection = markdownSection(guide, headings[3])
  assert.match(importSection, /`dist\/minigame`/)
  assert.match(importSection, /游戏项目/)

  const acceptanceSection = markdownSection(guide, headings[4])
  for (const item of [
    '模拟器',
    'iOS',
    'Android',
    '触摸',
    '音效',
    '摇晃',
    '安全区',
    '隐藏',
    '恢复',
    '持久化',
  ]) {
    assert.match(acceptanceSection, new RegExp(item))
  }

  const secretsSection = markdownSection(guide, headings[5])
  assert.match(secretsSection, /`WECHAT_MINIGAME_APP_ID`/)
  assert.match(secretsSection, /`WECHAT_MINIGAME_PRIVATE_KEY`/)
  assert.match(secretsSection, /完整.*私钥内容/s)
  assert.match(secretsSection, /`wechat-upload`/)
  assert.match(secretsSection, /`\$RUNNER_TEMP`/)
  assert.match(secretsSection, /`0600`/)
  assert.match(secretsSection, /仓库.*Secrets/)
  assert.match(secretsSection, /`dist\/minigame`/)

  const uploadSection = markdownSection(guide, headings[6])
  assert.match(uploadSection, /“Upload WeChat Mini Game”/)
  assert.match(uploadSection, /`X\.Y\.Z`/)
  assert.match(uploadSection, /`1\.0\.1`/)
  assert.match(uploadSection, /本地测试使用机器人 1.*`0\.1\.xx`/)
  assert.match(uploadSection, /GitHub Actions 使用机器人 2.*`1\.x\.x`/)
  assert.match(uploadSection, /`1\.0\.3`.*`1\.0\.4`/)
  assert.match(uploadSection, /上传者：CI（GitHub Actions）/)
  assert.match(uploadSection, /默认使用机器人 2/)
  assert.match(uploadSection, /1–30/)
  assert.match(uploadSection, /开发版本/)

  assert.match(markdownSection(guide, headings[7]), /体验版/)
  const releaseSection = markdownSection(guide, headings[8])
  assert.match(releaseSection, /类目/)
  assert.match(releaseSection, /隐私/)
  assert.match(releaseSection, /版本信息/)
  assert.match(releaseSection, /提交审核/)
  assert.match(releaseSection, /人工.*发布/s)
  assert.match(releaseSection, /开发版本.*体验版.*提交审核.*人工发布/s)

  assert.match(guide, /上传失败.*Web.*(?:部署|发布).*(?:不受影响|不会受影响)/s)
  assert.doesNotMatch(guide, /把私钥(?:提交|粘贴)到仓库/)
})

test('roadmap records shared-rule mini-game support as implemented only', async () => {
  const roadmap = await readRepositoryFile('docs/ROADMAP.md')
  const implemented = markdownSection(roadmap, '已实现的功能')
  const research = markdownSection(roadmap, '待调研的功能')

  assert.match(implemented, /Web\/PWA/)
  assert.match(implemented, /微信小游戏/)
  assert.match(implemented, /共享.*玩法规则/)
  assert.doesNotMatch(research, /小程序化|微信小游戏/)
})

test('direct mini-game credential commands load the ignored local environment file', async () => {
  const packageJson = JSON.parse(await readRepositoryFile('package.json'))

  assert.equal(
    packageJson.scripts['write:minigame-config'],
    'node --env-file-if-exists=.env.local scripts/write-minigame-config.mjs dist/minigame',
  )
  assert.equal(
    packageJson.scripts['verify:minigame-build'],
    'node --env-file-if-exists=.env.local scripts/verify-minigame-build.mjs dist/minigame',
  )
  assert.equal(
    packageJson.scripts['upload:minigame'],
    'node --env-file-if-exists=.env.local scripts/upload-minigame.mjs dist/minigame',
  )
})

test('test:minigame aggregates every mini-game source and Node tool test', async () => {
  const packageJson = JSON.parse(await readRepositoryFile('package.json'))
  const script = packageJson.scripts['test:minigame']
  assert.equal(typeof script, 'string')
  assert.match(script, /^vitest run src\/minigame && node --test /)

  const nodeTests = [
    'scripts/write-minigame-config.test.mjs',
    'scripts/verify-minigame-build.test.mjs',
    'scripts/upload-minigame.test.mjs',
    'scripts/minigame-docs.test.mjs',
  ]
  let previousTest = -1
  for (const path of nodeTests) {
    const index = script.indexOf(path)
    assert.ok(index > previousTest, `${path} must be included once in tool-test order`)
    assert.equal(script.indexOf(path, index + 1), -1, `${path} must not be duplicated`)
    previousTest = index
  }
})

test('the WeChat SDK resolves patched Lodash without the legacy compiler and archive chain', async () => {
  const documents = loadAll(await readRepositoryFile('pnpm-lock.yaml'), { schema: CORE_SCHEMA })
  const lock = documents.find((document) => document.importers?.['.']?.devDependencies)
  const sdk = lock.importers['.'].devDependencies['miniprogram-ci']
  const { dependencies } = lock.snapshots[`miniprogram-ci@${sdk.version}`]
  const requireFromSdk = createRequire(import.meta.resolve('miniprogram-ci'))
  const lodash = requireFromSdk('lodash')
  assert.equal(lodash.VERSION, dependencies.lodash)
  assert.throws(
    () => lodash.template('test', { imports: { 'invalid name': 1 } }),
    /Invalid `imports` option/,
  )
  assert.equal(dependencies['babel-core'], undefined)
  assert.equal(dependencies.download, undefined)
  for (const name of ['babel-traverse', 'decompress']) {
    assert.ok(!Object.keys(lock.packages).some((key) => key.startsWith(`${name}@`)), name)
  }
})

test('declares the YAML parser directly with locked version and integrity', async () => {
  const packageJson = JSON.parse(await readRepositoryFile('package.json'))
  const documents = loadAll(await readRepositoryFile('pnpm-lock.yaml'), { schema: CORE_SCHEMA })
  const lock = documents.find((document) => document.importers?.['.']?.devDependencies)
  assert.ok(lock, 'the lockfile must include the project dependencies')
  const parser = lock.importers['.'].devDependencies['js-yaml']
  assert.equal(packageJson.devDependencies['js-yaml'], '5.5.1')
  assert.deepEqual(parser, { specifier: '5.5.1', version: '5.5.1' })
  assert.equal(
    lock.packages[`js-yaml@${parser.version}`].resolution.integrity,
    'sha512-yGfcrUmqLe9gF2XWYmoS05HHltnn8w+OW/F7EYBUXXTnqTRjOcliEcSQ/K4joI5ioKhwkAemxHAnxMNuwT5JLg==',
  )
})

test('pins the same pnpm for the launcher, project commands, install and lockfile', async () => {
  const manifest = JSON.parse(await readRepositoryFile('package.json'))
  const version = manifest.engines.pnpm
  assert.match(version, /^\d+\.\d+\.\d+$/)
  assert.equal(manifest.packageManager, `pnpm@${version}`)
  assert.deepEqual(manifest.devEngines.packageManager, { name: 'pnpm', version, onFail: 'error' })
  const documents = loadAll(await readRepositoryFile('pnpm-lock.yaml'), { schema: CORE_SCHEMA })
  const manager = documents.find((doc) => doc.importers?.['.']?.packageManagerDependencies)
  assert.equal(manager?.importers['.'].packageManagerDependencies.pnpm.version, version)
  for (const name of ['package-lock.json', 'npm-shrinkwrap.json']) {
    await assert.rejects(access(new URL(name, repositoryRoot)), { code: 'ENOENT' })
  }
})
