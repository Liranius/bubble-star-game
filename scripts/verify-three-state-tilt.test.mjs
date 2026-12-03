import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { assessTiltReport, parseTiltReport } from './verify-three-state-tilt.mjs'

const passingReport = {
  transitions: ['left', 'upright', 'right', 'upright'],
  phoneLeftDelta: -12,
  phoneRightDelta: 12,
  leftDelta: -11.8,
  rightDelta: 11.2,
  gravityMagnitude: 1.05,
  maxFrameInterval: 16.666,
  maxOverlap: 2.5,
  bubbles: 42,
}

test('parses a complete browser report and accepts the trajectory thresholds', () => {
  assert.deepEqual(parseTiltReport(JSON.stringify(passingReport)), passingReport)
  assert.deepEqual(assessTiltReport(passingReport), [])
})

test('checks actual phone motion independently from the stress case', () => {
  assert.deepEqual(assessTiltReport({ ...passingReport, phoneRightDelta: 0 }), [
    'phone tilt must move the stack in both directions',
  ])
})

test('reports each unsafe direction, overlap, timing, and gravity result', () => {
  const failures = assessTiltReport({
    ...passingReport,
    transitions: ['right'],
    leftDelta: 2,
    rightDelta: -2,
    gravityMagnitude: 0.8,
    maxFrameInterval: 40,
    maxOverlap: 8,
    bubbles: 3,
  })

  assert.equal(failures.length, 7)
  assert.match(failures.join('\n'), /state transitions/)
  assert.match(failures.join('\n'), /left displacement/)
  assert.match(failures.join('\n'), /right displacement/)
  assert.match(failures.join('\n'), /gravity magnitude/)
  assert.match(failures.join('\n'), /frame interval/)
  assert.match(failures.join('\n'), /overlap/)
  assert.match(failures.join('\n'), /bubble count/)
})

test('fails with a clear diagnostic when no CDP endpoint is available', () => {
  const result = spawnSync(
    process.execPath,
    [fileURLToPath(new URL('./verify-three-state-tilt.mjs', import.meta.url)), '--port', '1'],
    { encoding: 'utf8', timeout: 10_000 },
  )

  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /Chrome DevTools endpoint.*127\.0\.0\.1:1/i)
})
