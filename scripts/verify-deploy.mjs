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
  const deployWorkflowExecutable = withoutCommentLines(deployWorkflow)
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
  if (ci.length === 0 || deployWorkflow.length === 0) {
    throw new Error('deployment workflows may not be empty')
  }
}

console.log('deployment configuration is valid')
