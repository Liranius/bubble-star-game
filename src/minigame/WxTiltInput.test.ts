import { afterEach, describe, expect, it, vi } from 'vitest'
import { WxTiltInput } from './WxTiltInput'
import type { WxApi } from './wxApi'

const createWxMock = () => {
  const raw = {
    onAccelerometerChange: vi.fn(),
    offAccelerometerChange: vi.fn(),
    startAccelerometer: vi.fn(),
    stopAccelerometer: vi.fn(),
    onGyroscopeChange: vi.fn(),
    offGyroscopeChange: vi.fn(),
    startGyroscope: vi.fn(),
    stopGyroscope: vi.fn(),
  }
  return { raw, wxApi: raw as unknown as WxApi }
}

// Raw WeChat coordinates observed by this host adapter: +X is right-edge-down.
const WX_GRAVITY = {
  upright: { x: 0, y: 1, z: 0 },
  right3: { x: 0.05233595624294383, y: 0.9986295347545738, z: 0 },
  right5: { x: 0.08715574274765817, y: 0.9961946980917455, z: 0 },
  right6: { x: 0.10452846326765346, y: 0.9945218953682733, z: 0 },
  right10: { x: 0.17364817766693033, y: 0.984807753012208, z: 0 },
  left6: { x: -0.10452846326765346, y: 0.9945218953682733, z: 0 },
} as const

const radians = (degrees: number) => degrees * Math.PI / 180

describe('WxTiltInput', () => {
  afterEach(() => vi.useRealTimers())

  it('maps raw WeChat right-edge-down and left-edge-down poses to fixed ±20° targets', () => {
    const { raw, wxApi } = createWxMock()
    let now = 123
    const onTilt = vi.fn()
    const onReset = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, onReset, () => now)

    input.setEnabled(true)
    const callback = raw.onAccelerometerChange.mock.calls[0][0]
    callback(WX_GRAVITY.right6)
    now = 456
    callback(WX_GRAVITY.left6)

    expect(raw.startAccelerometer).toHaveBeenCalledWith(
      expect.objectContaining({ interval: 'game' }),
    )
    expect(WX_GRAVITY.right6.x).toBeGreaterThan(0)
    expect(onTilt.mock.calls[0][0]).toBeCloseTo(Math.PI / 9, 10)
    expect(onTilt.mock.calls[0][1]).toBe(123)
    expect(onTilt.mock.calls[1][0]).toBeCloseTo(-Math.PI / 9, 10)
    expect(onTilt.mock.calls[1][1]).toBe(456)
  })

  it('emits only state changes at the ±5° entry and ±3° exit thresholds', () => {
    const { raw, wxApi } = createWxMock()
    const onTilt = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, vi.fn(), () => 100)
    input.setEnabled(true)
    const callback = raw.onAccelerometerChange.mock.calls[0][0]

    callback(WX_GRAVITY.right5)
    callback(WX_GRAVITY.right10)
    callback(WX_GRAVITY.right3)
    callback({ x: 0.05059294011157612, y: 0.9987190122338729, z: 0 })

    expect(onTilt.mock.calls.map(([angle]) => angle)).toEqual([Math.PI / 9, 0])
  })

  it('uses raw negative gyro Z for right-edge-down prediction after acceleration anchors orientation', () => {
    const { raw, wxApi } = createWxMock()
    let now = 0
    const onTilt = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, vi.fn(), () => now)
    input.setEnabled(true)
    const acceleration = raw.onAccelerometerChange.mock.calls[0][0]
    const gyroscope = raw.onGyroscopeChange.mock.calls[0][0]

    acceleration(WX_GRAVITY.upright)
    gyroscope({ x: 0, y: 0, z: -radians(60) })
    now = 100
    gyroscope({ x: 0, y: 0, z: -radians(60) })

    expect(onTilt).toHaveBeenCalledOnce()
    expect(onTilt).toHaveBeenCalledWith(Math.PI / 9, 100)
  })

  it('never permits gyro-only input to leave upright', () => {
    const { raw, wxApi } = createWxMock()
    let now = 0
    const onTilt = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, vi.fn(), () => now)
    input.setEnabled(true)
    const gyroscope = raw.onGyroscopeChange.mock.calls[0][0]

    gyroscope({ x: 0, y: 0, z: -radians(60) })
    now = 200
    gyroscope({ x: 0, y: 0, z: -radians(60) })

    expect(onTilt).not.toHaveBeenCalled()
  })

  it('keeps accelerometer control active when gyroscope startup fails', () => {
    const { raw, wxApi } = createWxMock()
    const onTilt = vi.fn()
    const onReset = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, onReset, () => 100)
    input.setEnabled(true)
    const gyroCallback = raw.onGyroscopeChange.mock.calls[0][0]

    raw.startGyroscope.mock.calls[0][0].fail()
    raw.onAccelerometerChange.mock.calls[0][0](WX_GRAVITY.right6)

    expect(raw.offGyroscopeChange).toHaveBeenCalledWith(gyroCallback)
    expect(raw.stopGyroscope).toHaveBeenCalledOnce()
    expect(raw.stopAccelerometer).not.toHaveBeenCalled()
    expect(onReset).not.toHaveBeenCalled()
    expect(onTilt.mock.calls[0][0]).toBeCloseTo(Math.PI / 9, 10)
  })

  it('does not start gyroscope after a synchronous accelerometer failure callback', () => {
    const { raw, wxApi } = createWxMock()
    raw.startAccelerometer.mockImplementationOnce(options => options.fail())
    const input = new WxTiltInput(wxApi, vi.fn(), vi.fn())

    input.setEnabled(true)

    expect(raw.onGyroscopeChange).not.toHaveBeenCalled()
    expect(raw.startGyroscope).not.toHaveBeenCalled()
  })

  it('clears the last gyro rate when startup failure switches to accelerometer fallback', () => {
    const { raw, wxApi } = createWxMock()
    let now = 0
    const onTilt = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, vi.fn(), () => now)
    input.setEnabled(true)
    const acceleration = raw.onAccelerometerChange.mock.calls[0][0]
    const gyroscope = raw.onGyroscopeChange.mock.calls[0][0]

    acceleration(WX_GRAVITY.upright)
    gyroscope({ x: 0, y: 0, z: -radians(60) })
    now = 100
    gyroscope({ x: 0, y: 0, z: -radians(60) })
    expect(onTilt.mock.calls.at(-1)?.[0]).toBeCloseTo(Math.PI / 9, 10)

    raw.startGyroscope.mock.calls[0][0].fail()
    now = 300
    acceleration(WX_GRAVITY.upright)

    expect(onTilt.mock.calls.at(-1)).toEqual([0, 300])
  })

  it('returns upright when acceleration is stale for 500ms', () => {
    vi.useFakeTimers()
    const { raw, wxApi } = createWxMock()
    let now = 0
    const onTilt = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, vi.fn(), () => now)
    input.setEnabled(true)
    raw.onAccelerometerChange.mock.calls[0][0](WX_GRAVITY.right6)

    now = 500
    vi.advanceTimersByTime(500)

    expect(onTilt.mock.calls.map(([angle, at]) => [angle, at])).toEqual([
      [Math.PI / 9, 0],
      [0, 500],
    ])
  })

  it('ignores invalid samples and resets exactly once when disabled', () => {
    const { raw, wxApi } = createWxMock()
    const onTilt = vi.fn()
    const onReset = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, onReset)

    input.setEnabled(true)
    raw.onAccelerometerChange.mock.calls[0][0]({ x: 0.5, y: Number.NaN, z: 0 })
    expect(onTilt).not.toHaveBeenCalled()

    input.setEnabled(false)
    input.setEnabled(false)

    expect(onReset).toHaveBeenCalledOnce()
    expect(raw.stopAccelerometer).toHaveBeenCalledOnce()
  })

  it('keeps one listener and removes the exact registered callback', () => {
    const { raw, wxApi } = createWxMock()
    const input = new WxTiltInput(wxApi, vi.fn(), vi.fn())

    input.setEnabled(true)
    input.setEnabled(true)
    const accelerationCallback = raw.onAccelerometerChange.mock.calls[0][0]
    const gyroscopeCallback = raw.onGyroscopeChange.mock.calls[0][0]
    input.setEnabled(false)

    expect(raw.onAccelerometerChange).toHaveBeenCalledOnce()
    expect(raw.startAccelerometer).toHaveBeenCalledOnce()
    expect(raw.offAccelerometerChange).toHaveBeenCalledWith(accelerationCallback)
    expect(raw.onGyroscopeChange).toHaveBeenCalledOnce()
    expect(raw.startGyroscope).toHaveBeenCalledWith(expect.objectContaining({ interval: 'game' }))
    expect(raw.offGyroscopeChange).toHaveBeenCalledWith(gyroscopeCallback)
    expect(raw.stopGyroscope).toHaveBeenCalledOnce()
  })

  it('ignores a stale gyroscope startup failure from an earlier enable session', () => {
    const { raw, wxApi } = createWxMock()
    const onTilt = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, vi.fn(), () => 100)

    input.setEnabled(true)
    const staleFailure = raw.startGyroscope.mock.calls[0][0].fail
    input.setEnabled(false)
    input.setEnabled(true)
    raw.offGyroscopeChange.mockClear()
    raw.stopGyroscope.mockClear()

    staleFailure()
    raw.onAccelerometerChange.mock.calls[1][0](WX_GRAVITY.right6)

    expect(raw.offGyroscopeChange).not.toHaveBeenCalled()
    expect(raw.stopGyroscope).not.toHaveBeenCalled()
    expect(onTilt.mock.calls.at(-1)?.[0]).toBeCloseTo(Math.PI / 9, 10)
  })

  it('ignores a stale startup failure without stopping, resetting, or disabling the new session', () => {
    const { raw, wxApi } = createWxMock()
    const onTilt = vi.fn()
    const onReset = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, onReset, () => 100)

    input.setEnabled(true)
    const firstFailure = raw.startAccelerometer.mock.calls[0][0].fail
    input.setEnabled(false)
    input.setEnabled(true)
    const secondCallback = raw.onAccelerometerChange.mock.calls[1][0]
    onReset.mockClear()
    raw.offAccelerometerChange.mockClear()
    raw.stopAccelerometer.mockClear()

    firstFailure()
    secondCallback(WX_GRAVITY.right6)

    expect(onTilt).toHaveBeenCalledOnce()
    expect(onReset).not.toHaveBeenCalled()
    expect(raw.offAccelerometerChange).not.toHaveBeenCalled()
    expect(raw.stopAccelerometer).not.toHaveBeenCalled()
  })

  it('cleans up and resets once when startup throws synchronously', () => {
    const { raw, wxApi } = createWxMock()
    raw.startAccelerometer.mockImplementationOnce(() => {
      throw new Error('denied')
    })
    const onTilt = vi.fn()
    const onReset = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, onReset)

    expect(() => input.setEnabled(true)).not.toThrow()
    const callback = raw.onAccelerometerChange.mock.calls[0][0]
    callback(WX_GRAVITY.right6)

    expect(raw.offAccelerometerChange).toHaveBeenCalledWith(callback)
    expect(raw.stopAccelerometer).toHaveBeenCalledOnce()
    expect(onReset).toHaveBeenCalledOnce()
    expect(onTilt).not.toHaveBeenCalled()
  })

  it('cleans up and resets once for the current asynchronous startup failure', () => {
    const { raw, wxApi } = createWxMock()
    const onTilt = vi.fn()
    const onReset = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, onReset)

    input.setEnabled(true)
    const callback = raw.onAccelerometerChange.mock.calls[0][0]
    const failure = raw.startAccelerometer.mock.calls[0][0].fail
    failure()
    failure()
    callback(WX_GRAVITY.right6)

    expect(raw.offAccelerometerChange).toHaveBeenCalledWith(callback)
    expect(raw.stopAccelerometer).toHaveBeenCalledOnce()
    expect(onReset).toHaveBeenCalledOnce()
    expect(onTilt).not.toHaveBeenCalled()
  })

  it('best-effort cleanup still resets once when listener removal and stop throw', () => {
    const { raw, wxApi } = createWxMock()
    raw.offAccelerometerChange.mockImplementationOnce(() => {
      throw new Error('listener already gone')
    })
    raw.stopAccelerometer.mockImplementationOnce(() => {
      throw new Error('accelerometer already stopped')
    })
    const onReset = vi.fn()
    const input = new WxTiltInput(wxApi, vi.fn(), onReset)

    input.setEnabled(true)

    expect(() => input.setEnabled(false)).not.toThrow()
    expect(onReset).toHaveBeenCalledOnce()
  })

  it('destroy resets a live input once and prevents re-enable', () => {
    const { raw, wxApi } = createWxMock()
    const onReset = vi.fn()
    const input = new WxTiltInput(wxApi, vi.fn(), onReset)

    input.setEnabled(true)
    const callback = raw.onAccelerometerChange.mock.calls[0][0]
    input.destroy()
    input.destroy()
    input.setEnabled(true)

    expect(raw.offAccelerometerChange).toHaveBeenCalledWith(callback)
    expect(raw.stopAccelerometer).toHaveBeenCalledOnce()
    expect(onReset).toHaveBeenCalledOnce()
    expect(raw.onAccelerometerChange).toHaveBeenCalledOnce()
  })
})
