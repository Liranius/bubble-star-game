import { readFile } from 'node:fs/promises'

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
  const match = source.match(
    new RegExp(`^${key}:\\n(?:^[ \\t].*(?:\\n|$))*`, 'm'),
  )
  if (!match) throw new Error(`missing top-level YAML block: ${key}`)
  return match[0].trimEnd()
}

function namedWorkflowStep(source, name) {
  const marker = `      - name: ${name}`
  const start = source.indexOf(marker)
  if (start === -1) throw new Error(`missing workflow step: ${name}`)
  const next = source.indexOf('\n      - name:', start + marker.length)
  return source.slice(start, next === -1 ? source.length : next)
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
  [nginx, '/srv/example/your-game/current/web/', 'isolated static root'],
  [
    nginx,
    'try_files $uri $uri/ /bubble-star-game/index.html;',
    'SPA fallback',
  ],
  [
    nginx,
    'Cache-Control "public, max-age=31536000, immutable"',
    'immutable asset caching',
  ],
  [nginx, 'Cache-Control "no-cache"', 'SPA no-cache policy'],
  [nginx, 'X-Content-Type-Options "nosniff" always', 'nosniff header'],
  [
    nginx,
    'Referrer-Policy "strict-origin-when-cross-origin" always',
    'referrer policy',
  ],
  [
    bootstrapExecutable,
    'DEPLOY_USER must name an existing user',
    'explicit deploy user',
  ],
  [bootstrapExecutable, 'nginx -t', 'Nginx validation'],
  [bootstrapExecutable, 'id -u', 'root UID validation'],
  [bootstrapExecutable, 'VERSION_ID', 'Debian version validation'],
  [bootstrapExecutable, 'apt-get install', 'dependency installation'],
  [bootstrapExecutable, 'jq', 'manifest parser dependency'],
  [bootstrapExecutable, 'curl', 'HTTP probe dependency'],
  [bootstrapExecutable, 'coreutils', 'checksum dependency'],
  [bootstrapExecutable, '/srv/example/your-game/releases', 'release directory'],
  [
    bootstrapExecutable,
    '/etc/nginx/snippets/example-game.conf',
    'snippet install',
  ],
  [
    bootstrapExecutable,
    'include /etc/nginx/snippets/apps/*.conf;',
    'wildcard reminder',
  ],
  [
    bootstrapExecutable,
    'trap cleanup_nginx_backup EXIT',
    'Nginx backup cleanup trap',
  ],
  [bootstrapExecutable, 'local status=$?', 'cleanup status preservation'],
  [bootstrapExecutable, 'trap - EXIT', 'cleanup trap recursion guard'],
  [
    bootstrapExecutable,
    'rm -f -- "$nginx_backup" >/dev/null 2>&1 || true',
    'best-effort Nginx backup cleanup',
  ],
  [deployExecutable, ': "${DEPLOY_HOST:?', 'deploy host requirement'],
  [deployExecutable, ': "${DEPLOY_USER:?', 'deploy user requirement'],
  [
    deployExecutable,
    ': "${DEPLOY_IDENTITY_FILE:?',
    'SSH identity file requirement',
  ],
  [
    deployExecutable,
    ': "${DEPLOY_KNOWN_HOSTS_FILE:?',
    'known-hosts file requirement',
  ],
  [
    deployExecutable,
    'validate_ssh_file "$DEPLOY_IDENTITY_FILE"',
    'SSH identity file validation',
  ],
  [
    deployExecutable,
    'validate_ssh_file "$DEPLOY_KNOWN_HOSTS_FILE"',
    'known-hosts file validation',
  ],
  [deployExecutable, 'stat -c \'%a\'', 'SSH file mode validation'],
  [deployExecutable, '^[0-9a-f]{40}$', 'canonical release SHA'],
  [deployExecutable, 'BatchMode=yes', 'non-interactive SSH'],
  [deployExecutable, 'IdentitiesOnly=yes', 'explicit SSH identity'],
  [deployExecutable, 'StrictHostKeyChecking=yes', 'strict SSH host checking'],
  [
    deployExecutable,
    '-i "$DEPLOY_IDENTITY_FILE"',
    'explicit SSH identity option',
  ],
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
    'infra/deploy/remote-apply.sh',
    'remote activation upload',
  ],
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

for (const forbidden of [
  'ssh-keyscan',
  'StrictHostKeyChecking=no',
  'systemctl',
]) {
  if (`${deploy}\n${bootstrap}`.includes(forbidden)) {
    throw new Error(`forbidden deployment behavior: ${forbidden}`)
  }
}

for (const forbidden of [
  'proxy_pass',
  'upstream ',
  'listen ',
  'server {',
]) {
  if (nginx.includes(forbidden)) {
    throw new Error(`forbidden Nginx behavior: ${forbidden.trim()}`)
  }
}

const assetLocation = locationBody(
  nginx,
  'location ^~ /bubble-star-game/assets/',
)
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
    [ciExecutable, 'actions/checkout@v6', 'CI checkout action'],
    [ciExecutable, 'actions/setup-node@v6', 'CI Node setup action'],
    [ciExecutable, 'node-version: 24.17.0', 'pinned Node version'],
    [ciExecutable, 'cache: npm', 'npm cache'],
    [ciExecutable, 'npm ci', 'frozen dependency install'],
    [ciExecutable, 'npm test', 'Vitest verification'],
    [ciExecutable, 'npm run test:release', 'release test verification'],
    [ciExecutable, 'npm run build', 'production build'],
    [ciExecutable, 'npm run verify:web-build', 'web build verification'],
    [ciExecutable, 'npm run verify:deploy', 'deployment verification'],
    [ciExecutable, 'bash -n infra/deploy/deploy.sh', 'deploy shell syntax'],
    [
      ciExecutable,
      'bash -n infra/deploy/server-bootstrap.sh',
      'bootstrap shell syntax',
    ],
    [
      ciExecutable,
      'bash -n infra/deploy/remote-apply.sh',
      'remote shell syntax',
    ],
    [
      ciExecutable,
      'bash infra/deploy/remote-apply.test.sh',
      'remote lifecycle test',
    ],
    [
      ciExecutable,
      "github.event_name == 'push'",
      'push-only release gate',
    ],
    [
      ciExecutable,
      "github.ref == 'refs/heads/main'",
      'main-only release gate',
    ],
    [
      ciExecutable,
      'github.event.repository.full_name == github.repository',
      'same-repository release gate',
    ],
    [ciExecutable, 'RELEASE_SHA: ${{ github.sha }}', 'release SHA input'],
    [ciExecutable, 'npm run build:release', 'release build'],
    [
      ciExecutable,
      'node scripts/verify-release.mjs .artifacts/release "$RELEASE_SHA"',
      'built release verification',
    ],
    [ciExecutable, 'actions/upload-artifact@v7', 'release upload'],
    [
      ciExecutable,
      'name: bubble-star-game-release-${{ github.sha }}',
      'exact release artifact name',
    ],
    [ciExecutable, 'path: .artifacts/release', 'release artifact path'],
    [ciExecutable, 'retention-days: 7', 'bounded artifact retention'],
    [
      deployWorkflowExecutable,
      'workflows: [CI]',
      'CI workflow_run source',
    ],
    [
      deployWorkflowExecutable,
      'types: [completed]',
      'completed workflow trigger',
    ],
    [
      deployWorkflowExecutable,
      "github.event.workflow_run.conclusion == 'success'",
      'successful CI gate',
    ],
    [
      deployWorkflowExecutable,
      "github.event.workflow_run.event == 'push'",
      'push gate',
    ],
    [
      deployWorkflowExecutable,
      "github.event.workflow_run.head_branch == 'main'",
      'main gate',
    ],
    [
      deployWorkflowExecutable,
      'github.event.workflow_run.head_repository.full_name == github.repository',
      'same repository gate',
    ],
    [
      deployWorkflowExecutable,
      'group: production',
      'production concurrency group',
    ],
    [
      deployWorkflowExecutable,
      'cancel-in-progress: false',
      'non-cancelling production concurrency',
    ],
    [deployWorkflowExecutable, 'actions/checkout@v6', 'verified checkout'],
    [
      deployWorkflowExecutable,
      'ref: ${{ github.event.workflow_run.head_sha }}',
      'verified commit checkout',
    ],
    [
      deployWorkflowExecutable,
      'actions/download-artifact@v8',
      'artifact download',
    ],
    [
      deployWorkflowExecutable,
      'name: bubble-star-game-release-${{ github.event.workflow_run.head_sha }}',
      'exact downloaded artifact name',
    ],
    [
      deployWorkflowExecutable,
      'run-id: ${{ github.event.workflow_run.id }}',
      'exact CI run',
    ],
    [
      deployWorkflowExecutable,
      'github-token: ${{ github.token }}',
      'artifact API token',
    ],
  ]
  for (const [source, expected, label] of workflowRequirements) {
    requireText(source, expected, label)
  }

  if (
    topLevelYamlBlock(ciExecutable, 'on') !==
    'on:\n  push:\n    branches: [main]\n  pull_request:'
  ) {
    throw new Error('CI triggers must be exactly main push and pull_request')
  }
  if (
    topLevelYamlBlock(deployWorkflowExecutable, 'on') !==
    'on:\n  workflow_run:\n    workflows: [CI]\n    types: [completed]'
  ) {
    throw new Error('deploy trigger must be only completed CI workflow_run')
  }
  if (
    topLevelYamlBlock(ciExecutable, 'permissions') !==
    'permissions:\n  contents: read'
  ) {
    throw new Error('CI permissions must be exactly contents: read')
  }
  if (
    topLevelYamlBlock(deployWorkflowExecutable, 'permissions') !==
    'permissions:\n  contents: read\n  actions: read'
  ) {
    throw new Error(
      'deploy permissions must be exactly contents: read and actions: read',
    )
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
  for (const stepName of [
    'Build verified release',
    'Upload verified release',
  ]) {
    const releaseStep = namedWorkflowStep(ciExecutable, stepName)
    for (const gate of [
      "github.event_name == 'push'",
      "github.ref == 'refs/heads/main'",
      'github.event.repository.full_name == github.repository',
    ]) {
      requireText(releaseStep, gate, `${stepName} gate ${gate}`)
    }
  }

  for (const secret of [
    'DEPLOY_HOST',
    'DEPLOY_USER',
    'DEPLOY_SSH_KEY',
    'DEPLOY_KNOWN_HOSTS',
  ]) {
    if (!deployWorkflowExecutable.includes(`secrets.${secret}`)) {
      throw new Error(`deploy workflow is missing secret: ${secret}`)
    }
  }
  const preflight = namedWorkflowStep(
    deployWorkflowExecutable,
    'Validate deployment secrets',
  )
  for (const secret of [
    'DEPLOY_HOST',
    'DEPLOY_USER',
    'DEPLOY_SSH_KEY',
    'DEPLOY_KNOWN_HOSTS',
  ]) {
    requireText(preflight, `secrets.${secret}`, `preflight secret ${secret}`)
  }
  const sshSetup = namedWorkflowStep(
    deployWorkflowExecutable,
    'Configure SSH credentials',
  )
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
  const deployStep = namedWorkflowStep(
    deployWorkflowExecutable,
    'Deploy verified release',
  )
  for (const expected of [
    'DEPLOY_HOST: ${{ secrets.DEPLOY_HOST }}',
    'DEPLOY_USER: ${{ secrets.DEPLOY_USER }}',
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
  const cleanupStep = namedWorkflowStep(
    deployWorkflowExecutable,
    'Remove SSH credentials',
  )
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
