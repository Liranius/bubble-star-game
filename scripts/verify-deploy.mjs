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
    bootstrap,
    'DEPLOY_USER must name an existing user',
    'explicit deploy user',
  ],
  [bootstrap, 'nginx -t', 'Nginx validation'],
  [bootstrap, 'id -u', 'root UID validation'],
  [bootstrap, 'VERSION_ID', 'Debian version validation'],
  [bootstrap, 'apt-get install', 'dependency installation'],
  [bootstrap, 'jq', 'manifest parser dependency'],
  [bootstrap, 'curl', 'HTTP probe dependency'],
  [bootstrap, 'coreutils', 'checksum dependency'],
  [bootstrap, '/srv/example/your-game/releases', 'release directory'],
  [bootstrap, '/etc/nginx/snippets/example-game.conf', 'snippet install'],
  [bootstrap, 'include /etc/nginx/snippets/apps/*.conf;', 'wildcard reminder'],
  [deploy, 'DEPLOY_HOST', 'deploy host input'],
  [deploy, 'DEPLOY_USER', 'deploy user input'],
  [deploy, 'DEPLOY_SSH_KEY', 'SSH key secret boundary'],
  [deploy, 'DEPLOY_KNOWN_HOSTS', 'known-hosts secret boundary'],
  [deploy, '^[0-9a-f]{40}$', 'canonical release SHA'],
  [deploy, 'BatchMode=yes', 'non-interactive SSH'],
  [deploy, 'IdentitiesOnly=yes', 'explicit SSH identity'],
  [deploy, 'StrictHostKeyChecking=yes', 'strict SSH host checking'],
  [deploy, 'infra/deploy/remote-apply.sh', 'remote activation upload'],
  [deploy, 'scripts/verify-release.mjs', 'release verification'],
  [deploy, 'mktemp -d', 'unique remote upload directory'],
  [deploy, 'trap cleanup EXIT', 'deployment cleanup trap'],
  [deploy, 'scp', 'release upload'],
  [deploy, 'rm -rf --', 'remote temporary cleanup'],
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
  for (const secret of [
    'DEPLOY_HOST',
    'DEPLOY_USER',
    'DEPLOY_SSH_KEY',
    'DEPLOY_KNOWN_HOSTS',
  ]) {
    if (!deployWorkflow.includes(`secrets.${secret}`)) {
      throw new Error(`deploy workflow is missing secret: ${secret}`)
    }
  }
  if (ci.length === 0 || deployWorkflow.length === 0) {
    throw new Error('deployment workflows may not be empty')
  }
}

console.log('deployment configuration is valid')
