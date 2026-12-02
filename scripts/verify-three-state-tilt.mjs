import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const EXPECTED_TRANSITIONS = ['left', 'upright', 'right', 'upright']

export const parseTiltReport = (text) => {
  const report = JSON.parse(text)
  if (!report || typeof report !== 'object' || Array.isArray(report)) {
    throw new Error('Tilt report must be a JSON object')
  }
  return report
}

export const assessTiltReport = (report) => {
  const failures = []
  if (JSON.stringify(report.transitions) !== JSON.stringify(EXPECTED_TRANSITIONS)) {
    failures.push(`state transitions were ${JSON.stringify(report.transitions)}`)
  }
  if (!(report.leftDelta <= -10)) failures.push(`left displacement was ${report.leftDelta}px`)
  if (!(report.rightDelta >= 10)) failures.push(`right displacement was ${report.rightDelta}px`)
  if (!(Math.abs(report.gravityMagnitude - 1.05) <= 1e-8)) {
    failures.push(`gravity magnitude was ${report.gravityMagnitude}`)
  }
  if (!(report.maxFrameInterval <= 34)) {
    failures.push(`maximum frame interval was ${report.maxFrameInterval}ms`)
  }
  if (!(report.maxOverlap <= 5)) failures.push(`maximum nominal overlap was ${report.maxOverlap}px`)
  if (!(report.bubbles >= 40)) failures.push(`bubble count was ${report.bubbles}`)
  return failures
}

const parseArguments = (argv) => {
  const portIndex = argv.indexOf('--port')
  const port = portIndex >= 0 ? Number(argv[portIndex + 1]) : 9222
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error('CDP port must be an integer from 1 to 65535')
  }
  const urlIndex = argv.indexOf('--url')
  return {
    port,
    pageUrl: urlIndex >= 0 ? argv[urlIndex + 1] : 'http://127.0.0.1:5174/',
  }
}

class CdpClient {
  constructor(socket) {
    this.socket = socket
    this.nextId = 1
    this.pending = new Map()
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data)
      if (!message.id) return
      const pending = this.pending.get(message.id)
      if (!pending) return
      this.pending.delete(message.id)
      if (message.error) pending.reject(new Error(message.error.message))
      else pending.resolve(message.result)
    })
  }

  command(method, params = {}) {
    return new Promise((resolvePromise, reject) => {
      const id = this.nextId++
      this.pending.set(id, { resolve: resolvePromise, reject })
      this.socket.send(JSON.stringify({ id, method, params }))
    })
  }
}

const connect = async (port) => {
  let pages
  try {
    const response = await fetch(`http://127.0.0.1:${port}/json`, {
      signal: AbortSignal.timeout(3_000),
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    pages = await response.json()
  } catch (error) {
    throw new Error(
      `Chrome DevTools endpoint is unavailable at 127.0.0.1:${port}: ${error.message}`,
    )
  }
  const page = pages.find((candidate) => candidate.type === 'page')
  if (!page?.webSocketDebuggerUrl) throw new Error('Chrome DevTools endpoint has no page target')

  const socket = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolvePromise, reject) => {
    socket.addEventListener('open', resolvePromise, { once: true })
    socket.addEventListener('error', reject, { once: true })
  })
  return { client: new CdpClient(socket), socket }
}

const waitForPage = async (client) => {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const result = await client.command('Runtime.evaluate', {
      expression: 'document.readyState',
      returnByValue: true,
    })
    if (result.result?.value === 'complete') return
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 100))
  }
  throw new Error('Timed out waiting for the Vite page to load')
}

const browserExpression = String.raw`
(async () => {
  const [{ BubbleStarEngine }, { BubbleStarGame }, { drawBubbleStarBoard }, { getStarTier }, fused, gravity] = await Promise.all([
    import('/src/game/BubbleStarEngine.ts'),
    import('/src/game/BubbleStarGame.ts'),
    import('/src/game/BubbleStarBoardRenderer.ts'),
    import('/src/game/starConfig.ts'),
    import('/src/game/fusedTilt.ts'),
    import('/src/game/tiltGravity.ts'),
  ])
  const frameMs = 16.666
  const colors = ['coral', 'gold', 'mint', 'sky', 'grape']
  const frameIntervals = []
  await new Promise(resolve => {
    let previous = null
    const collectFrame = now => {
      if (previous !== null) frameIntervals.push(now - previous)
      previous = now
      if (frameIntervals.length >= 8) resolve()
      else requestAnimationFrame(collectFrame)
    }
    requestAnimationFrame(collectFrame)
  })
  if (typeof window.DeviceMotionEvent === 'undefined') {
    window.DeviceMotionEvent = class DeviceMotionEvent extends Event {}
  }
  const adapterTargets = []
  const originalSetGravityTilt = BubbleStarGame.prototype.setGravityTilt
  BubbleStarGame.prototype.setGravityTilt = function(angle, at) {
    adapterTargets.push(angle)
    return originalSetGravityTilt.call(this, angle, at)
  }
  let startButton = null
  for (let attempt = 0; attempt < 50 && !startButton; attempt += 1) {
    startButton = document.querySelector('.intro-screen__start')
    if (!startButton) await new Promise(resolve => setTimeout(resolve, 50))
  }
  if (!startButton) throw new Error('PWA start button did not mount')
  startButton.click()
  await new Promise(resolve => setTimeout(resolve, 100))
  const dispatchMotion = (gravitySample, gamma = null) => {
    const event = new Event('devicemotion')
    Object.defineProperties(event, {
      accelerationIncludingGravity: { value: gravitySample },
      rotationRate: { value: gamma === null ? null : { alpha: 999, beta: -999, gamma } },
    })
    window.dispatchEvent(event)
  }
  dispatchMotion({ x: 0.12186934340514748, y: 0.992546151641322, z: 0 })
  dispatchMotion({ x: 0, y: 1, z: 0 })
  dispatchMotion({ x: -0.12186934340514748, y: 0.992546151641322, z: 0 })
  dispatchMotion({ x: 0, y: 1, z: 0 })
  BubbleStarGame.prototype.setGravityTilt = originalSetGravityTilt
  const adapterTransitions = adapterTargets.map(angle =>
    angle < 0 ? 'left' : angle > 0 ? 'right' : 'upright')

  const engine = new BubbleStarEngine({ onScore() {}, onNextStar() {}, onGameOver() {}, onSound() {} })
  const controller = new fused.FusedTiltController()
  let at = 0
  engine.start(at)
  for (let row = 0; row < 6; row += 1) {
    for (let column = 0; column < 7; column += 1) {
      engine.spawnStar(
        { color: colors[(column + row * 2) % colors.length], tier: 1 },
        43 + column * 55.5 + (row % 2) * 3,
        604 - row * 50,
        0,
      )
    }
  }
  const coreTransitions = []
  const gravitySample = degrees => {
    const angle = degrees * Math.PI / 180
    return { x: Math.sin(angle), y: Math.cos(angle), z: 0 }
  }
  const drive = (physicalDegrees, frames) => {
    for (let frame = 0; frame < frames; frame += 1) {
      at += frameMs
      controller.pushAcceleration(gravitySample(physicalDegrees), at)
      const target = controller.advance(at)
      if (target.changed) {
        coreTransitions.push(target.state)
        engine.setGravityTilt(target.angle, at)
      }
      engine.step(at)
    }
  }
  const centroid = stars => stars.reduce((sum, star) => sum + star.x, 0) / stars.length
  const maximumOverlap = stars => {
    let maximum = 0
    for (let left = 0; left < stars.length; left += 1) {
      for (let right = left + 1; right < stars.length; right += 1) {
        const a = stars[left]
        const b = stars[right]
        maximum = Math.max(maximum,
          getStarTier(a.star.tier).radius + getStarTier(b.star.tier).radius
            - Math.hypot(a.x - b.x, a.y - b.y))
      }
    }
    return Math.max(0, maximum)
  }

  drive(0, 300)
  const beforeLeft = centroid(engine.getSnapshot(at).stars)
  drive(-7, 480)
  const afterLeft = centroid(engine.getSnapshot(at).stars)
  drive(0, 120)
  const beforeRight = centroid(engine.getSnapshot(at).stars)
  drive(7, 900)
  const afterRight = centroid(engine.getSnapshot(at).stars)
  drive(0, 120)
  const snapshot = engine.getSnapshot(at)
  const gravityController = new gravity.TiltGravityController()
  gravityController.advance(0)
  gravityController.setTarget(fused.TILT_TARGET_RADIANS, 0)
  const gravityVector = gravityController.advance(10_000)
  const report = {
    transitions: adapterTransitions,
    coreTransitions,
    leftDelta: afterLeft - beforeLeft,
    rightDelta: afterRight - beforeRight,
    gravityMagnitude: Math.hypot(gravityVector.x, gravityVector.y),
    maxFrameInterval: Math.max(...frameIntervals),
    maxOverlap: maximumOverlap(snapshot.stars),
    bubbles: snapshot.stars.length,
  }

  document.body.innerHTML = '<main><h1>三态倾斜验收</h1><canvas width="420" height="640"></canvas><pre></pre></main>'
  const style = document.createElement('style')
  style.textContent = 'html,body{margin:0;background:#201d2c;color:#fff;font-family:system-ui}main{width:440px;margin:20px auto;text-align:center}canvas{width:420px;border-radius:16px}pre{text-align:left;background:#302b43;padding:16px;border-radius:12px}'
  document.head.appendChild(style)
  drawBubbleStarBoard(document.querySelector('canvas').getContext('2d'), snapshot)
  document.querySelector('pre').textContent = JSON.stringify(report, null, 2)
  engine.destroy()
  return report
})()
`

export const runBrowserVerification = async ({ port, pageUrl }) => {
  const { client, socket } = await connect(port)
  try {
    await client.command('Page.enable')
    await client.command('Runtime.evaluate', {
      expression: 'localStorage.clear()',
    })
    await client.command('Page.navigate', { url: pageUrl })
    await waitForPage(client)
    const evaluated = await client.command('Runtime.evaluate', {
      expression: browserExpression,
      awaitPromise: true,
      returnByValue: true,
    })
    if (evaluated.exceptionDetails) {
      throw new Error(
        evaluated.exceptionDetails.exception?.description ?? evaluated.exceptionDetails.text,
      )
    }
    const report = evaluated.result.value
    const failures = assessTiltReport(report)
    if (failures.length > 0) {
      throw new Error(
        `Tilt verification failed:\n- ${failures.join('\n- ')}\n${JSON.stringify(report, null, 2)}`,
      )
    }

    await client.command('Page.bringToFront')
    const screenshot = await client.command('Page.captureScreenshot', { format: 'png' })
    await mkdir('.artifacts', { recursive: true })
    await writeFile('.artifacts/three-state-tilt.png', Buffer.from(screenshot.data, 'base64'))
    return report
  } finally {
    socket.close()
  }
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()

if (isMain) {
  try {
    const report = await runBrowserVerification(parseArguments(process.argv.slice(2)))
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  }
}
