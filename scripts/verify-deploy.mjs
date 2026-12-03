import { readdir, readFile } from 'node:fs/promises'

const args = process.argv.slice(2)
const infraOnly = args.length === 1 && args[0] === '--infra-only'
if (args.length > (infraOnly ? 1 : 0)) {
  throw new Error('usage: node scripts/verify-deploy.mjs [--infra-only]')
}

async function readRequired(relativePath, label) {
  try {
    return await readFile(new URL(relativePath, import.meta.url), 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      throw new Error(`missing deployment file: ${label}`, { cause: error })
    }
    throw error
  }
}

function requireText(source, expected, label) {
  if (!source.includes(expected)) throw new Error(`missing ${label}`)
}

function withoutCommentLines(source) {
  return source
    .split('\n')
    .filter((line) => !/^\s*#/.test(line))
    .map((line) => line.replace(/\s+#.*$/, ''))
    .join('\n')
}

function locationBody(source, signature) {
  const start = source.indexOf(signature)
  if (start === -1) throw new Error(`missing Nginx location: ${signature}`)
  const bodyStart = source.indexOf('{', start)
  const bodyEnd = source.indexOf('\n}', bodyStart)
  if (bodyStart === -1 || bodyEnd === -1) {
    throw new Error(`invalid Nginx location: ${signature}`)
  }
  return source.slice(bodyStart + 1, bodyEnd)
}

function topLevelYamlBlock(source, key) {
  const match = source.match(new RegExp(`^${key}:\\n(?:^[ \\t].*(?:\\n|$))*`, 'm'))
  if (!match) throw new Error(`missing top-level YAML block: ${key}`)
  return match[0].trimEnd()
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function workflowJob(source, name) {
  const matches = [...source.matchAll(new RegExp(`^  ${escapeRegExp(name)}:\\s*$`, 'gm'))]
  if (matches.length !== 1) {
    throw new Error(`workflow job must appear exactly once: ${name}`)
  }
  const start = matches[0].index
  const afterMarker = start + matches[0][0].length
  const next = source.slice(afterMarker).match(/^  [A-Za-z0-9_-]+:\s*$/m)
  return source.slice(start, next?.index === undefined ? source.length : afterMarker + next.index)
}

function yamlPropertyBlock(source, indentation, key) {
  const prefix = ' '.repeat(indentation)
  const matches = [...source.matchAll(new RegExp(`^${prefix}${escapeRegExp(key)}:.*$`, 'gm'))]
  if (matches.length !== 1) {
    throw new Error(`YAML property must appear exactly once: ${key}`)
  }
  const start = matches[0].index
  const afterMarker = start + matches[0][0].length
  const next = source.slice(afterMarker).match(new RegExp(`^${prefix}[A-Za-z0-9_-]+:`, 'm'))
  return source.slice(start, next?.index === undefined ? source.length : afterMarker + next.index)
}

function namedWorkflowStep(source, name) {
  const matches = [
    ...source.matchAll(new RegExp(`^      - name: ${escapeRegExp(name)}\\s*$`, 'gm')),
  ]
  if (matches.length !== 1) {
    throw new Error(`workflow step must appear exactly once: ${name}`)
  }
  const start = matches[0].index
  const afterMarker = start + matches[0][0].length
  const next = source.slice(afterMarker).match(/^      - /m)
  return source.slice(start, next?.index === undefined ? source.length : afterMarker + next.index)
}

const [nginx, bootstrap, deploy] = await Promise.all([
  readRequired('../infra/nginx/bubble-star-game.conf', 'Nginx snippet'),
  readRequired('../infra/deploy/server-bootstrap.sh', 'server bootstrap'),
  readRequired('../infra/deploy/deploy.sh', 'runner deploy script'),
])
const bootstrapExecutable = withoutCommentLines(bootstrap)
const deployExecutable = withoutCommentLines(deploy)

const requirements = [
  [nginx, 'location ^~ /bubble-star-game/assets/', 'immutable asset location'],
  [nginx, 'location /bubble-star-game/', 'SPA location'],
  [nginx, '__APP_ROOT__/current/web/', 'isolated static root'],
  [nginx, 'try_files $uri $uri/ /bubble-star-game/index.html;', 'SPA fallback'],
  [nginx, 'Cache-Control "public, max-age=31536000, immutable"', 'immutable asset caching'],
  [nginx, 'Cache-Control "no-cache"', 'SPA no-cache policy'],
  [nginx, 'X-Content-Type-Options "nosniff" always', 'nosniff header'],
  [nginx, 'Referrer-Policy "strict-origin-when-cross-origin" always', 'referrer policy'],
  [bootstrapExecutable, 'DEPLOY_USER must name an existing user', 'explicit deploy user'],
  [bootstrapExecutable, 'nginx -t', 'Nginx validation'],
  [bootstrapExecutable, 'id -u', 'root UID validation'],
  [bootstrapExecutable, 'VERSION_ID', 'Debian version validation'],
  [bootstrapExecutable, 'apt-get install', 'dependency installation'],
  [bootstrapExecutable, 'jq', 'manifest parser dependency'],
  [bootstrapExecutable, 'curl', 'HTTP probe dependency'],
  [bootstrapExecutable, 'coreutils', 'checksum dependency'],
  [bootstrapExecutable, '$app_root/releases', 'release directory'],
  [bootstrapExecutable, '${NGINX_SNIPPET:?', 'snippet install'],
  [bootstrapExecutable, 'include $nginx_dir/*.conf;', 'wildcard reminder'],
  [bootstrapExecutable, 'trap cleanup_nginx_backup EXIT', 'Nginx backup cleanup trap'],
  [bootstrapExecutable, 'local status=$?', 'cleanup status preservation'],
  [bootstrapExecutable, 'trap - EXIT', 'cleanup trap recursion guard'],
  [
    bootstrapExecutable,
    'rm -f -- "$nginx_backup" >/dev/null 2>&1 || true',
    'best-effort Nginx backup cleanup',
  ],
  [deployExecutable, ': "${DEPLOY_HOST:?', 'deploy host requirement'],
  [deployExecutable, ': "${DEPLOY_USER:?', 'deploy user requirement'],
  [deployExecutable, ': "${DEPLOY_IDENTITY_FILE:?', 'SSH identity file requirement'],
  [deployExecutable, ': "${DEPLOY_KNOWN_HOSTS_FILE:?', 'known-hosts file requirement'],
  [deployExecutable, 'validate_ssh_file "$DEPLOY_IDENTITY_FILE"', 'SSH identity file validation'],
  [deployExecutable, 'validate_ssh_file "$DEPLOY_KNOWN_HOSTS_FILE"', 'known-hosts file validation'],
  [deployExecutable, "stat -c '%a'", 'SSH file mode validation'],
  [deployExecutable, '^[0-9a-f]{40}$', 'canonical release SHA'],
  [deployExecutable, 'BatchMode=yes', 'non-interactive SSH'],
  [deployExecutable, 'IdentitiesOnly=yes', 'explicit SSH identity'],
  [deployExecutable, 'StrictHostKeyChecking=yes', 'strict SSH host checking'],
  [deployExecutable, '-i "$DEPLOY_IDENTITY_FILE"', 'explicit SSH identity option'],
  [deployExecutable, '-F /dev/null', 'isolated SSH configuration'],
  [
    deployExecutable,
    '-o "UserKnownHostsFile=$DEPLOY_KNOWN_HOSTS_FILE"',
    'explicit known-hosts option',
  ],
  [
    deployExecutable,
    '-o GlobalKnownHostsFile=/dev/null',
    'isolated global known-hosts configuration',
  ],
  [
    deployExecutable,
    "APP_ROOT='$DEPLOY_APP_ROOT' PRODUCTION_URL='$PUBLIC_GAME_URL'",
    'deployment configuration',
  ],
  [bootstrapExecutable, 's|__APP_ROOT__|$app_root|g', 'rendered Nginx root'],
  [deployExecutable, 'infra/deploy/remote-apply.sh', 'remote activation upload'],
  [deployExecutable, 'scripts/verify-release.mjs', 'release verification'],
  [deployExecutable, 'mktemp -d', 'unique remote upload directory'],
  [deployExecutable, 'trap cleanup EXIT', 'deployment cleanup trap'],
  [deployExecutable, 'tail -n 1', 'banner-safe remote path extraction'],
  [deployExecutable, 'remote_dir=$remote_candidate', 'validated remote path'],
  [deployExecutable, 'scp', 'release upload'],
  [deployExecutable, 'rm -rf --', 'remote temporary cleanup'],
]

for (const [source, expected, label] of requirements) {
  requireText(source, expected, label)
}

for (const forbidden of ['ssh-keyscan', 'StrictHostKeyChecking=no', 'systemctl']) {
  if (`${deploy}\n${bootstrap}`.includes(forbidden)) {
    throw new Error(`forbidden deployment behavior: ${forbidden}`)
  }
}

for (const forbidden of ['proxy_pass', 'upstream ', 'listen ', 'server {']) {
  if (nginx.includes(forbidden)) {
    throw new Error(`forbidden Nginx behavior: ${forbidden.trim()}`)
  }
}

const assetLocation = locationBody(nginx, 'location ^~ /bubble-star-game/assets/')
const spaLocation = locationBody(nginx, 'location /bubble-star-game/')
requireText(
  assetLocation,
  'Cache-Control "public, max-age=31536000, immutable"',
  'asset immutable cache policy',
)
requireText(spaLocation, 'Cache-Control "no-cache"', 'SPA no-cache policy')
if (spaLocation.includes('max-age=31536000')) {
  throw new Error('SPA location may not use immutable caching')
}

if (!infraOnly) {
  const { CORE_SCHEMA, load } = await import('js-yaml')
  const workflowDirectory = new URL('../.github/workflows/', import.meta.url)
  for (const filename of await readdir(workflowDirectory)) {
    if (!/\.ya?ml$/.test(filename)) continue
    const workflow = load(await readFile(new URL(filename, workflowDirectory), 'utf8'), {
      schema: CORE_SCHEMA,
    })
    for (const [name, job] of Object.entries(workflow.jobs)) {
      for (const { uses } of [job, ...(job.steps ?? [])]) {
        if (!uses || uses.startsWith('./')) continue
        if (!/^[\w.-]+\/[\w./-]+@[a-f0-9]{40}$/.test(uses)) {
          throw new Error(
            `${filename} (${name}): external action must use a full commit SHA: ${uses}`,
          )
        }
      }
    }
  }
  const [ci, deployWorkflow] = await Promise.all([
    readRequired('../.github/workflows/ci.yml', 'CI workflow'),
    readRequired('../.github/workflows/deploy.yml', 'deploy workflow'),
  ])
  const ciExecutable = withoutCommentLines(ci)
  const deployWorkflowExecutable = withoutCommentLines(deployWorkflow)
  const workflowRequirements = [
    [ciExecutable, 'branches: [main]', 'main CI trigger'],
    [ciExecutable, 'pull_request:', 'pull request CI trigger'],
    [ciExecutable, 'group: ci-${{ github.ref }}', 'CI concurrency group'],
    [ciExecutable, 'cancel-in-progress: true', 'stale CI cancellation'],
    [ciExecutable, 'uses: actions/checkout@', 'CI checkout action'],
    [ciExecutable, 'uses: actions/setup-node@', 'CI Node setup action'],
    [ciExecutable, 'node-version-file: .node-version', 'pinned Node version'],
    [ciExecutable, 'uses: pnpm/action-setup@', 'pinned pnpm setup action'],
    [ciExecutable, 'cache: true', 'pnpm store cache'],
    [ciExecutable, 'pnpm install --frozen-lockfile', 'frozen dependency install'],
    [ciExecutable, 'pnpm test', 'Vitest verification'],
    [ciExecutable, 'pnpm run test:tools', 'release and mini game tool verification'],
    [ciExecutable, 'pnpm run bundle:web', 'production build'],
    [ciExecutable, 'pnpm run verify:web-build', 'web build verification'],
    [ciExecutable, 'pnpm run verify:deploy', 'deployment verification'],
    [ciExecutable, 'bash -n infra/deploy/deploy.sh', 'deploy shell syntax'],
    [ciExecutable, 'bash -n infra/deploy/server-bootstrap.sh', 'bootstrap shell syntax'],
    [ciExecutable, 'bash -n infra/deploy/remote-apply.sh', 'remote shell syntax'],
    [ciExecutable, 'bash infra/deploy/remote-apply.test.sh', 'remote lifecycle test'],
    [ciExecutable, "github.event_name == 'push'", 'push-only release gate'],
    [ciExecutable, "github.ref == 'refs/heads/main'", 'main-only release gate'],
    [
      ciExecutable,
      'github.event.repository.full_name == github.repository',
      'same-repository release gate',
    ],
    [ciExecutable, 'RELEASE_SHA: ${{ github.sha }}', 'release SHA input'],
    [ciExecutable, 'pnpm run build:release', 'release build'],
    [
      ciExecutable,
      'node scripts/verify-release.mjs .artifacts/release "$RELEASE_SHA"',
      'built release verification',
    ],
    [ciExecutable, 'uses: actions/upload-artifact@', 'release upload'],
    [
      ciExecutable,
      'name: bubble-star-game-release-${{ github.sha }}',
      'exact release artifact name',
    ],
    [ciExecutable, 'path: .artifacts/release', 'release artifact path'],
    [ciExecutable, 'retention-days: 7', 'bounded artifact retention'],
    [deployWorkflowExecutable, 'workflows: [CI]', 'CI workflow_run source'],
    [deployWorkflowExecutable, 'types: [completed]', 'completed workflow trigger'],
    [
      deployWorkflowExecutable,
      "github.event.workflow_run.conclusion == 'success'",
      'successful CI gate',
    ],
    [deployWorkflowExecutable, "github.event.workflow_run.event == 'push'", 'push gate'],
    [deployWorkflowExecutable, "github.event.workflow_run.head_branch == 'main'", 'main gate'],
    [
      deployWorkflowExecutable,
      'github.event.workflow_run.head_repository.full_name == github.repository',
      'same repository gate',
    ],
    [deployWorkflowExecutable, 'group: production', 'production concurrency group'],
    [
      deployWorkflowExecutable,
      'cancel-in-progress: false',
      'non-cancelling production concurrency',
    ],
    [deployWorkflowExecutable, 'uses: actions/checkout@', 'verified checkout'],
    [
      deployWorkflowExecutable,
      'ref: ${{ github.event.workflow_run.head_sha }}',
      'verified commit checkout',
    ],
    [deployWorkflowExecutable, 'uses: actions/download-artifact@', 'artifact download'],
    [
      deployWorkflowExecutable,
      'name: bubble-star-game-release-${{ github.event.workflow_run.head_sha }}',
      'exact downloaded artifact name',
    ],
    [deployWorkflowExecutable, 'run-id: ${{ github.event.workflow_run.id }}', 'exact CI run'],
    [deployWorkflowExecutable, 'github-token: ${{ github.token }}', 'artifact API token'],
  ]
  for (const [source, expected, label] of workflowRequirements) {
    requireText(source, expected, label)
  }

  if (
    topLevelYamlBlock(ciExecutable, 'on') !== 'on:\n  push:\n    branches: [main]\n  pull_request:'
  ) {
    throw new Error('CI triggers must be exactly main push and pull_request')
  }
  if (
    topLevelYamlBlock(deployWorkflowExecutable, 'on') !==
    'on:\n  workflow_run:\n    workflows: [CI]\n    types: [completed]'
  ) {
    throw new Error('deploy trigger must be only completed CI workflow_run')
  }
  if (topLevelYamlBlock(ciExecutable, 'permissions') !== 'permissions:\n  contents: read') {
    throw new Error('CI permissions must be exactly contents: read')
  }
  if (
    topLevelYamlBlock(deployWorkflowExecutable, 'permissions') !==
    'permissions:\n  contents: read\n  actions: read'
  ) {
    throw new Error('deploy permissions must be exactly contents: read and actions: read')
  }
  for (const [source, label] of [
    [ciExecutable, 'CI'],
    [deployWorkflowExecutable, 'deploy'],
  ]) {
    if ((source.match(/^\s*permissions:/gm) ?? []).length !== 1) {
      throw new Error(`${label} workflow may not override job permissions`)
    }
  }
  if (
    topLevelYamlBlock(ciExecutable, 'concurrency') !==
    'concurrency:\n  group: ci-${{ github.ref }}\n  cancel-in-progress: true'
  ) {
    throw new Error('CI concurrency must cancel stale work for the same ref')
  }
  if (
    topLevelYamlBlock(deployWorkflowExecutable, 'concurrency') !==
    'concurrency:\n  group: production\n  cancel-in-progress: false'
  ) {
    throw new Error('deploy concurrency must serialize without cancellation')
  }
  const deployJob = workflowJob(topLevelYamlBlock(deployWorkflowExecutable, 'jobs'), 'deploy')
  const deployJobCondition = yamlPropertyBlock(deployJob, 4, 'if')
  for (const gate of [
    "github.event.workflow_run.conclusion == 'success'",
    "github.event.workflow_run.event == 'push'",
    "github.event.workflow_run.head_branch == 'main'",
    'github.event.workflow_run.head_repository.full_name == github.repository',
  ]) {
    requireText(deployJobCondition, gate, `deploy job gate ${gate}`)
  }
  for (const stepName of ['Build verified release', 'Upload verified release']) {
    const releaseStep = namedWorkflowStep(ciExecutable, stepName)
    for (const gate of [
      "github.event_name == 'push'",
      "github.ref == 'refs/heads/main'",
      'github.event.repository.full_name == github.repository',
    ]) {
      requireText(releaseStep, gate, `${stepName} gate ${gate}`)
    }
  }
  const uploadStep = namedWorkflowStep(ciExecutable, 'Upload verified release')
  for (const expected of [
    'uses: actions/upload-artifact@',
    'name: bubble-star-game-release-${{ github.sha }}',
    'path: .artifacts/release',
    'if-no-files-found: error',
    'retention-days: 7',
    'include-hidden-files: true',
  ]) {
    requireText(uploadStep, expected, `release upload contract ${expected}`)
  }

  for (const secret of [
    'DEPLOY_HOST',
    'DEPLOY_USER',
    'DEPLOY_SSH_KEY',
    'DEPLOY_KNOWN_HOSTS',
    'DEPLOY_APP_ROOT',
  ]) {
    if (!deployWorkflowExecutable.includes(`secrets.${secret}`)) {
      throw new Error(`deploy workflow is missing secret: ${secret}`)
    }
  }
  const preflight = namedWorkflowStep(deployWorkflowExecutable, 'Validate deployment secrets')
  for (const secret of [
    'DEPLOY_HOST',
    'DEPLOY_USER',
    'DEPLOY_SSH_KEY',
    'DEPLOY_KNOWN_HOSTS',
    'DEPLOY_APP_ROOT',
  ]) {
    requireText(
      preflight,
      `${secret}: \${{ secrets.${secret} }}`,
      `preflight secret environment ${secret}`,
    )
  }
  for (const expected of ['${!variable:-}', 'missing=1', 'exit "$missing"']) {
    requireText(preflight, expected, `preflight failure contract ${expected}`)
  }
  const checkoutStep = namedWorkflowStep(deployWorkflowExecutable, 'Check out verified commit')
  for (const expected of [
    'uses: actions/checkout@',
    'ref: ${{ github.event.workflow_run.head_sha }}',
  ]) {
    requireText(checkoutStep, expected, `verified checkout contract ${expected}`)
  }
  const downloadStep = namedWorkflowStep(deployWorkflowExecutable, 'Download verified release')
  for (const expected of [
    'uses: actions/download-artifact@',
    'name: bubble-star-game-release-${{ github.event.workflow_run.head_sha }}',
    'run-id: ${{ github.event.workflow_run.id }}',
    'github-token: ${{ github.token }}',
  ]) {
    requireText(downloadStep, expected, `artifact download contract ${expected}`)
  }
  const sshSetup = namedWorkflowStep(deployWorkflowExecutable, 'Configure SSH credentials')
  for (const expected of [
    'secrets.DEPLOY_SSH_KEY',
    'secrets.DEPLOY_KNOWN_HOSTS',
    '$RUNNER_TEMP/bubble-star-game-deploy-key',
    '$RUNNER_TEMP/bubble-star-game-known-hosts',
    'chmod 600',
    'identity_file=',
    'known_hosts_file=',
  ]) {
    requireText(sshSetup, expected, `SSH setup contract ${expected}`)
  }
  const deployStep = namedWorkflowStep(deployWorkflowExecutable, 'Deploy verified release')
  for (const expected of [
    'DEPLOY_HOST: ${{ secrets.DEPLOY_HOST }}',
    'DEPLOY_USER: ${{ secrets.DEPLOY_USER }}',
    'DEPLOY_APP_ROOT: ${{ secrets.DEPLOY_APP_ROOT }}',
    'PUBLIC_GAME_URL: ${{ vars.PUBLIC_GAME_URL }}',
    'DEPLOY_IDENTITY_FILE: ${{ steps.ssh.outputs.identity_file }}',
    'DEPLOY_KNOWN_HOSTS_FILE: ${{ steps.ssh.outputs.known_hosts_file }}',
    'bash infra/deploy/deploy.sh',
    '.artifacts/download',
    '"${{ github.event.workflow_run.head_sha }}"',
  ]) {
    requireText(deployStep, expected, `runtime deploy contract ${expected}`)
  }
  for (const rawSecret of ['DEPLOY_SSH_KEY', 'DEPLOY_KNOWN_HOSTS']) {
    if (deployStep.includes(`secrets.${rawSecret}`)) {
      throw new Error(`deploy step may not receive raw secret: ${rawSecret}`)
    }
  }
  const cleanupStep = namedWorkflowStep(deployWorkflowExecutable, 'Remove SSH credentials')
  for (const expected of [
    'if: always()',
    '$RUNNER_TEMP/bubble-star-game-deploy-key',
    '$RUNNER_TEMP/bubble-star-game-known-hosts',
  ]) {
    requireText(cleanupStep, expected, `SSH cleanup contract ${expected}`)
  }

  for (const forbidden of ['ssh-keyscan', 'StrictHostKeyChecking=no']) {
    if (`${ciExecutable}\n${deployWorkflowExecutable}`.includes(forbidden)) {
      throw new Error(`forbidden workflow SSH behavior: ${forbidden}`)
    }
  }
  if (ci.length === 0 || deployWorkflow.length === 0) {
    throw new Error('deployment workflows may not be empty')
  }
}

console.log('deployment configuration is valid')
