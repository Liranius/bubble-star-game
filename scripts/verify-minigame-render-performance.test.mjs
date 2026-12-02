import assert from 'node:assert/strict'
import test from 'node:test'
import {
  CdpClient,
  assessPerformanceReport,
  connect,
  parseArguments,
  parsePerformanceReport,
  runBrowserBenchmark,
  waitForPage,
} from './verify-minigame-render-performance.mjs'

const passing = {
  directMs: 16,
  cachedMs: 8,
  improvement: 0.5,
  cachedMainRadialGradients: 0,
  bubbles: 60,
  pixelRatio: 3,
  cpuRate: 8,
}

test('accepts a 60-bubble cached frame at least 40% faster than direct drawing', () => {
  assert.deepEqual(parsePerformanceReport(JSON.stringify(passing)), passing)
  assert.deepEqual(assessPerformanceReport(passing), [])
})

test('reports every benchmark contract violation', () => {
  const failures = assessPerformanceReport({
    ...passing,
    improvement: 0.39,
    cachedMainRadialGradients: 1,
    bubbles: 59,
    pixelRatio: 2,
    cpuRate: 4,
  })
  assert.equal(failures.length, 5)
  assert.match(failures.join('\n'), /40%/)
  assert.match(failures.join('\n'), /radial gradient/i)
  assert.match(failures.join('\n'), /60 bubbles/i)
  assert.match(failures.join('\n'), /pixel ratio 3/i)
  assert.match(failures.join('\n'), /CPU rate 8/i)
})

test('parses the CDP endpoint boundaries and rejects invalid ports', () => {
  assert.deepEqual(parseArguments([]), {
    port: 9222,
    pageUrl: 'http://127.0.0.1:5174/',
  })
  assert.deepEqual(parseArguments(['--port', '65535', '--url', 'http://127.0.0.1:6000/']), {
    port: 65535,
    pageUrl: 'http://127.0.0.1:6000/',
  })
  assert.throws(() => parseArguments(['--port', '0']), /1 to 65535/)
  assert.throws(() => parseArguments(['--port', '65536']), /1 to 65535/)
})

test('waits for both the requested URL and a complete document', async () => {
  const pages = [
    { url: 'about:blank', readyState: 'complete' },
    { url: 'http://127.0.0.1:5174/', readyState: 'loading' },
    { url: 'http://127.0.0.1:5174/', readyState: 'complete' },
  ]
  const client = {
    calls: 0,
    async command() {
      const value = pages[this.calls]
      this.calls += 1
      return { result: { value } }
    },
  }

  await waitForPage(client, 'http://127.0.0.1:5174/')

  assert.equal(client.calls, 3)
})

test('rejects pending CDP commands when the socket closes', async () => {
  class TestSocket extends EventTarget {
    sent = []

    send(message) {
      this.sent.push(JSON.parse(message))
    }
  }
  const socket = new TestSocket()
  const client = new CdpClient(socket)
  const pending = client.command('Runtime.evaluate')

  socket.dispatchEvent(new Event('close'))

  await assert.rejects(pending, /WebSocket closed/)
  assert.deepEqual(socket.sent, [{ id: 1, method: 'Runtime.evaluate', params: {} }])
})

test('closes a WebSocket that times out during the CDP handshake', async () => {
  let socket
  class TimedOutSocket extends EventTarget {
    closed = 0

    constructor() {
      super()
      socket = this
    }

    close() {
      this.closed += 1
    }
  }

  await assert.rejects(
    connect(9222, {
      fetchImpl: async () => ({
        ok: true,
        async json() {
          return [{ type: 'page', webSocketDebuggerUrl: 'ws://example.test/devtools/page/1' }]
        },
      }),
      WebSocketImpl: TimedOutSocket,
      openTimeoutMs: 1,
    }),
    /Timed out opening CDP WebSocket/,
  )
  assert.equal(socket.closed, 1)
})

test('restores CPU throttling and closes the socket after browser evaluation fails', async () => {
  const cpuRates = []
  let runtimeCalls = 0
  let closed = false
  const client = {
    async command(method, params = {}) {
      if (method === 'Emulation.setCPUThrottlingRate') cpuRates.push(params.rate)
      if (method !== 'Runtime.evaluate') return {}
      runtimeCalls += 1
      if (runtimeCalls === 1) {
        return {
          result: {
            value: { url: 'http://127.0.0.1:5174/', readyState: 'complete' },
          },
        }
      }
      return { exceptionDetails: { text: 'benchmark exploded' } }
    },
  }

  await assert.rejects(
    runBrowserBenchmark({ port: 9222, pageUrl: 'http://127.0.0.1:5174/' }, async () => ({
      client,
      socket: {
        close: () => {
          closed = true
        },
      },
    })),
    /benchmark exploded/,
  )

  assert.deepEqual(cpuRates, [8, 1])
  assert.equal(closed, true)
})
