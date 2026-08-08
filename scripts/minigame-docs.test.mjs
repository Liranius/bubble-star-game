import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { CORE_SCHEMA, load } from 'js-yaml'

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
    .map(line => line.trim())
    .filter(Boolean)
}

function collectStrings(value, strings = []) {
  if (typeof value === 'string') strings.push(value)
  else if (Array.isArray(value)) value.forEach(item => collectStrings(item, strings))
  else if (value && typeof value === 'object') {
    Object.entries(value).forEach(([key, item]) => {
      strings.push(key)
      collectStrings(item, strings)
    })
  }
  return strings
}

test('normal CI runs the credential-free mini-game gate after Web verification', async () => {
  const source = await readRepositoryFile('.github/workflows/ci.yml')
  const workflow = load(source, { schema: CORE_SCHEMA })

  assert.equal(workflow.name, 'CI')
  assert.deepEqual(Object.keys(workflow.on).sort(), ['pull_request', 'push'])
  assert.deepEqual(workflow.permissions, { contents: 'read' })

  const steps = workflow.jobs.verify.steps
  const stepByName = new Map(steps.map(step => [step.name, step]))
  assert.deepEqual(steps.map(step => step.name), [
    'Check out repository',
    'Set up Node.js',
    'Install dependencies',
    'Test source and release tooling',
    'Build and verify web output',
    'Build and verify mini game output',
    'Verify deployment infrastructure',
    'Build verified release',
    'Upload verified release',
  ])
  assert.deepEqual(
    shellCommands(stepByName.get('Test source and release tooling')?.run),
    ['npm test', 'npm run test:release', 'npm run test:minigame'],
  )
  assert.deepEqual(
    shellCommands(stepByName.get('Build and verify web output')?.run),
    ['npm run build', 'npm run verify:web-build'],
  )
  assert.deepEqual(
    shellCommands(stepByName.get('Build and verify mini game output')?.run),
    ['npm run build:minigame', 'npm run verify:minigame-build'],
  )
  assert.equal(stepByName.get('Build and verify mini game output')?.env, undefined)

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

test('README provides a credential-free mini-game quick start without changing Web commands', async () => {
  const readme = await readRepositoryFile('README.md')
  const quickStart = markdownSection(readme, 'WeChat Mini Game quick start')

  for (const command of [
    'npm ci',
    'npm run test:minigame',
    'npm run build:minigame',
    'npm run verify:minigame-build',
  ]) {
    assert.match(quickStart, new RegExp(`^${command.replaceAll(':', '\\:')}$`, 'm'))
  }
  assert.match(quickStart, /`touristappid`/)
  assert.match(quickStart, /`dist\/minigame`/)
  assert.match(quickStart, /WeChat Mini Game AppID/)
  assert.match(quickStart, /game project/i)
  assert.match(quickStart, /\[.*release guide.*\]\(docs\/wechat-minigame-release\.md\)/i)

  const localDevelopment = markdownSection(readme, 'Local development')
  assert.match(localDevelopment, /^npm run build$/m)
  assert.match(localDevelopment, /^npm run verify:web-build$/m)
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
  assert.match(localSection, /^npm run build:minigame$/m)
  assert.match(localSection, /^npm run verify:minigame-build$/m)
  assert.match(localSection, /AppID.*`dist\/minigame\/project\.config\.json`/s)

  const importSection = markdownSection(guide, headings[3])
  assert.match(importSection, /`dist\/minigame`/)
  assert.match(importSection, /游戏项目/)

  const acceptanceSection = markdownSection(guide, headings[4])
  for (const item of ['模拟器', 'iOS', 'Android', '触摸', '音效', '摇晃', '安全区', '隐藏', '恢复', '持久化']) {
    assert.match(acceptanceSection, new RegExp(item))
  }

  const secretsSection = markdownSection(guide, headings[5])
  assert.match(secretsSection, /`WECHAT_MINIGAME_APP_ID`/)
  assert.match(secretsSection, /`WECHAT_MINIGAME_PRIVATE_KEY`/)
  assert.match(secretsSection, /完整.*私钥内容/s)
  assert.match(secretsSection, /`\$RUNNER_TEMP\/wechat-minigame-upload\.key`/)
  assert.match(secretsSection, /`0600`/)
  assert.match(secretsSection, /不.*(?:仓库|构建目录)/s)
  assert.match(secretsSection, /`dist\/minigame`/)

  const uploadSection = markdownSection(guide, headings[6])
  assert.match(uploadSection, /“Upload WeChat Mini Game”/)
  assert.match(uploadSection, /`X\.Y\.Z`/)
  assert.match(uploadSection, /1–100/)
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
