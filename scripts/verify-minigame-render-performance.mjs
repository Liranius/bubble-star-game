import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const parsePerformanceReport = (text) => {
  const report = JSON.parse(text)
  if (!report || typeof report !== 'object' || Array.isArray(report)) {
    throw new Error('Performance report must be a JSON object')
  }
  return report
}

export const assessPerformanceReport = (report) => {
  const failures = []
  if (!(report.improvement >= 0.4)) failures.push('cached total time did not improve by 40%')
  if (report.cachedMainRadialGradients !== 0) {
    failures.push(`cached main radial gradient count was ${report.cachedMainRadialGradients}`)
  }
  if (report.bubbles !== 60) failures.push(`benchmark did not render 60 bubbles: ${report.bubbles}`)
  if (report.pixelRatio !== 3)
    failures.push(`benchmark did not use pixel ratio 3: ${report.pixelRatio}`)
  if (report.cpuRate !== 8) failures.push(`benchmark did not use CPU rate 8: ${report.cpuRate}`)
  return failures
}

export const parseArguments = (argv) => {
  const portIndex = argv.indexOf('--port')
  const port = portIndex >= 0 ? Number(argv[portIndex + 1]) : 9222
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error('CDP port must be an integer from 1 to 65535')
  }

  const urlIndex = argv.indexOf('--url')
  const pageUrl = urlIndex >= 0 ? argv[urlIndex + 1] : 'http://127.0.0.1:5174/'
  if (!pageUrl) throw new Error('Vite URL must follow --url')

  return { port, pageUrl }
}

export class CdpClient {
  constructor(socket) {
    this.socket = socket
    this.nextId = 1
    this.pending = new Map()
    this.failure = null
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data)
      if (!Number.isInteger(message.id)) return
      const pending = this.pending.get(message.id)
      if (!pending) return
      this.pending.delete(message.id)
      clearTimeout(pending.timer)
      if (message.error) pending.reject(new Error(message.error.message))
      else pending.resolve(message.result)
    })
    const rejectPending = (reason) => {
      if (this.failure) return
      this.failure = new Error(reason)
      for (const pending of this.pending.values()) {
        clearTimeout(pending.timer)
        pending.reject(this.failure)
      }
      this.pending.clear()
    }
    socket.addEventListener('error', () => rejectPending('CDP WebSocket failed'))
    socket.addEventListener('close', () => rejectPending('CDP WebSocket closed'))
  }

  command(method, params = {}) {
    if (this.failure) return Promise.reject(this.failure)
    return new Promise((resolvePromise, reject) => {
      const id = this.nextId
      this.nextId += 1
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`CDP command timed out: ${method}`))
      }, 180_000)
      this.pending.set(id, { resolve: resolvePromise, reject, timer })
      try {
        this.socket.send(JSON.stringify({ id, method, params }))
      } catch (error) {
        clearTimeout(timer)
        this.pending.delete(id)
        reject(error)
      }
    })
  }
}

export const connect = async (
  port,
  { fetchImpl = fetch, WebSocketImpl = WebSocket, openTimeoutMs = 5_000 } = {},
) => {
  let targets
  try {
    const response = await fetchImpl(`http://127.0.0.1:${port}/json`, {
      signal: AbortSignal.timeout(3_000),
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    targets = await response.json()
  } catch (error) {
    throw new Error(
      `Chrome DevTools endpoint is unavailable at 127.0.0.1:${port}: ${error.message}`,
    )
  }

  const page = targets.find((target) => target.type === 'page')
  if (!page?.webSocketDebuggerUrl) {
    throw new Error('Chrome DevTools endpoint has no page target')
  }

  const socket = new WebSocketImpl(page.webSocketDebuggerUrl)
  await new Promise((resolvePromise, reject) => {
    const timeout = setTimeout(
      () => finish(new Error('Timed out opening CDP WebSocket')),
      openTimeoutMs,
    )
    const finish = (error) => {
      clearTimeout(timeout)
      socket.removeEventListener('open', handleOpen)
      socket.removeEventListener('error', handleError)
      socket.removeEventListener('close', handleClose)
      if (error) {
        try {
          socket.close()
        } catch {
          /* best effort */
        }
        reject(error)
      } else resolvePromise()
    }
    const handleOpen = () => finish()
    const handleError = () => finish(new Error('Failed to open CDP WebSocket'))
    const handleClose = () => finish(new Error('CDP WebSocket closed before opening'))
    socket.addEventListener('open', handleOpen)
    socket.addEventListener('error', handleError)
    socket.addEventListener('close', handleClose)
  })
  return { client: new CdpClient(socket), socket }
}

export const waitForPage = async (client, pageUrl) => {
  const expectedUrl = new URL(pageUrl).href
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      const evaluated = await client.command('Runtime.evaluate', {
        expression: '({ url: location.href, readyState: document.readyState })',
        returnByValue: true,
      })
      const page = evaluated.result?.value
      if (page?.url === expectedUrl && page.readyState === 'complete') return
    } catch {
      // Navigation can replace the execution context between polling attempts.
    }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 100))
  }
  throw new Error(`Timed out waiting for ${expectedUrl} to load`)
}

const browserExpression = String.raw`
(async () => {
  const [
    { BubbleStarEngine },
    { drawBubbleStarBoard },
    { directBubbleStarPainter },
    { CachedBubbleStarPainter },
  ] = await Promise.all([
    import('/src/game/BubbleStarEngine.ts'),
    import('/src/game/BubbleStarBoardRenderer.ts'),
    import('/src/game/BubbleStarPainter.ts'),
    import('/src/minigame/CachedBubbleStarPainter.ts'),
  ])

  const pixelRatio = 3
  const bubbles = 60
  const cpuRate = 8
  const frameMs = 1000 / 60
  const colors = ['coral', 'gold', 'mint', 'sky', 'grape']
  const canvas = document.createElement('canvas')
  canvas.width = 1260
  canvas.height = 1920
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Detached main canvas has no 2D context')
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)

  const atlasCanvas = document.createElement('canvas')
  const cachedPainter = new CachedBubbleStarPainter(atlasCanvas, pixelRatio)

  const createSettledScenario = () => {
    const engine = new BubbleStarEngine({
      onScore() {},
      onNextStar() {},
      onGameOver() {},
      onSound() {},
    })
    const scenario = { engine, at: 0, bubbles: 0 }
    engine.start(scenario.at)
    for (let row = 0; row < 10; row += 1) {
      for (let column = 0; column < 6; column += 1) {
        engine.spawnStar(
          { color: colors[(row + column) % 5], tier: 1 },
          47 + column * 65,
          604 - row * 50,
          scenario.at,
        )
      }
    }
    for (let frame = 0; frame < 360; frame += 1) {
      scenario.at += frameMs
      engine.step(scenario.at)
    }
    scenario.bubbles = engine.getSnapshot(scenario.at).stars.length
    return scenario
  }

  const measure = (painter, scenario, frames) => {
    const started = performance.now()
    for (let frame = 0; frame < frames; frame += 1) {
      scenario.at += 1000 / 60
      scenario.engine.step(scenario.at)
      const snapshot = {
        ...scenario.engine.getSnapshot(scenario.at),
        currentStar: { color: 'coral', tier: 1 },
      }
      context.setTransform(3, 0, 0, 3, 0, 0)
      context.clearRect(0, 0, 420, 640)
      drawBubbleStarBoard(context, snapshot, painter)
    }
    return (performance.now() - started) / frames
  }

  const directMeans = []
  const cachedMeans = []
  let cachedMainRadialGradients = 0
  let observedBubbles = bubbles

  const runMeasurement = kind => {
    const scenario = createSettledScenario()
    observedBubbles = Math.min(observedBubbles, scenario.bubbles)
    const painter = kind === 'direct' ? directBubbleStarPainter : cachedPainter
    try {
      measure(painter, scenario, 30)
      if (kind === 'direct') {
        directMeans.push(measure(painter, scenario, 180))
        return
      }

      const originalCreateRadialGradient = context.createRadialGradient
      context.createRadialGradient = function(...args) {
        cachedMainRadialGradients += 1
        return originalCreateRadialGradient.apply(this, args)
      }
      try {
        cachedMeans.push(measure(painter, scenario, 180))
      } finally {
        context.createRadialGradient = originalCreateRadialGradient
      }
    } finally {
      scenario.engine.destroy()
    }
  }

  for (let round = 0; round < 5; round += 1) {
    const order = round % 2 === 0 ? ['direct', 'cached'] : ['cached', 'direct']
    for (const kind of order) runMeasurement(kind)
  }

  const median = values => {
    const ordered = [...values].sort((left, right) => left - right)
    return ordered[Math.floor(ordered.length / 2)]
  }
  const directMs = median(directMeans)
  const cachedMs = median(cachedMeans)
  return {
    directMs,
    cachedMs,
    improvement: (directMs - cachedMs) / directMs,
    cachedMainRadialGradients,
    bubbles: observedBubbles,
    pixelRatio,
    cpuRate,
  }
})()
`

export const runBrowserBenchmark = async ({ port, pageUrl }, connectToBrowser = connect) => {
  const { client, socket } = await connectToBrowser(port)
  let cpuThrottled = false
  try {
    await client.command('Page.enable')
    await client.command('Emulation.setCPUThrottlingRate', { rate: 8 })
    cpuThrottled = true
    const navigation = await client.command('Page.navigate', { url: pageUrl })
    if (navigation.errorText) throw new Error(`Page navigation failed: ${navigation.errorText}`)
    await waitForPage(client, pageUrl)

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
    return evaluated.result.value
  } finally {
    try {
      if (cpuThrottled) {
        await client.command('Emulation.setCPUThrottlingRate', { rate: 1 })
      }
    } finally {
      socket.close()
    }
  }
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()

if (isMain) {
  try {
    const report = await runBrowserBenchmark(parseArguments(process.argv.slice(2)))
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
    const failures = assessPerformanceReport(report)
    if (failures.length > 0) {
      process.stderr.write(`Performance verification failed:\n- ${failures.join('\n- ')}\n`)
      process.exitCode = 1
    }
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  }
}
