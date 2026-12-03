import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'

const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
const deploymentsQuery = `query($owner: String!, $name: String!, $endCursor: String) {
  repository(owner: $owner, name: $name) {
    deployments(environments: ["wechat-upload"], first: 25, after: $endCursor,
                orderBy: {field: CREATED_AT, direction: DESC}) {
      nodes { id statuses(first: 10) { nodes { state environmentUrl } pageInfo { hasNextPage endCursor } } }
      pageInfo { hasNextPage endCursor }
    }
  }
}`

const statusesQuery = `query($id: ID!, $endCursor: String!) {
  node(id: $id) {
    ... on Deployment {
      statuses(first: 100, after: $endCursor) { nodes { state environmentUrl } pageInfo { hasNextPage endCursor } }
    }
  }
}`

function graphQuery(query, fields) {
  const args = ['api', 'graphql', '-f', 'query=' + query]
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) args.push('-f', key + '=' + value)
  }
  return JSON.parse(execFileSync('gh', args, { encoding: 'utf8' })).data
}

function readDeployments(repository, endCursor) {
  const [owner, name] = repository.split('/')
  return graphQuery(deploymentsQuery, { owner, name, endCursor }).repository.deployments
}

function readStatuses(id, endCursor) {
  return graphQuery(statusesQuery, { id, endCursor }).node.statuses
}

function* allNodes(page, readNext) {
  while (true) {
    yield* page.nodes
    if (!page.pageInfo.hasNextPage) return
    const cursor = page.pageInfo.endCursor
    if (!cursor) throw new Error('Missing cursor in deployment history')
    page = readNext(cursor)
  }
}

export function lastSuccessfulUpload(
  repository,
  serverUrl,
  readPage = readDeployments,
  readMoreStatuses = readStatuses,
) {
  const runPrefix = `${serverUrl}/${repository}/actions/runs/`
  const deployments = allNodes(readPage(repository), (cursor) => readPage(repository, cursor))
  for (const { id, statuses } of deployments) {
    // A later deployment can mark a previously successful upload inactive.
    for (const status of allNodes(statuses, (cursor) => readMoreStatuses(id, cursor))) {
      // Uploads before 1.0.1 did not have a version URL.
      if (status.state !== 'SUCCESS' || !status.environmentUrl) continue
      const url = new URL(status.environmentUrl)
      const runId = url.pathname.split('/').at(-1)
      const version = url.searchParams.get('wechat_version')
      if (
        url.origin + url.pathname !== runPrefix + runId ||
        !/^[0-9]+$/.test(runId) ||
        !VERSION.test(version ?? '')
      ) {
        throw new Error('Unexpected version receipt on wechat-upload deployment')
      }
      return { runId, version }
    }
  }
  return null
}

export function nextVersion(requested, previous, runId, initialVersion = '1.0.1') {
  const manual = requested.trim()
  if (manual && !VERSION.test(manual))
    throw new Error('Enter a numeric X.Y.Z version without leading zeroes')
  if (previous && BigInt(previous.runId) > BigInt(runId)) {
    throw new Error('A newer run has already uploaded. Start a new workflow run from main.')
  }
  if (previous?.runId === runId) return previous.version
  if (manual) return manual
  if (!previous) {
    if (!VERSION.test(initialVersion)) throw new Error('Invalid initial WeChat version')
    return initialVersion
  }
  const [major, minor, patch] = previous.version.split('.')
  return `${major}.${minor}.${BigInt(patch) + 1n}`
}

if (import.meta.main) {
  const previous = lastSuccessfulUpload(
    process.env.GITHUB_REPOSITORY,
    process.env.GITHUB_SERVER_URL,
  )
  const version = nextVersion(
    process.env.REQUESTED_VERSION ?? '',
    previous,
    process.env.GITHUB_RUN_ID,
    process.env.WECHAT_INITIAL_VERSION || '1.0.1',
  )
  if (process.env.EXPECTED_VERSION && version !== process.env.EXPECTED_VERSION) {
    throw new Error(
      'The previous upload changed. Start a new workflow run to recalculate the version.',
    )
  }
  appendFileSync(process.env.GITHUB_OUTPUT, `version=${version}\n`)
  console.log('WeChat development version ' + version)
}
