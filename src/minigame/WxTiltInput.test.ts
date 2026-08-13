import { afterEach, describe, expect, it, vi } from 'vitest'
import { WxTiltInput } from './WxTiltInput'
import type { WxApi } from './wxApi'

const createWxMock = () => {
  const raw = {
    onDeviceMotionChange: vi.fn(),
    offDeviceMotionChange: vi.fn(),
    startDeviceMotionListening: vi.fn(),
    stopDeviceMotionListening: vi.fn(),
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

const WX_GRAVITY = {
  upright: { x: 0, y: 1, z: 0 },
  // WeChat reports support acceleration: the raw X sign is opposite the
  // screen edge that points down.
  right6: { x: -0.10452846326765346, y: 0.9945218953682733, z: 0 },
  left6: { x: 0.10452846326765346, y: 0.9945218953682733, z: 0 },
} as const

const radians = (degrees: number) => degrees * Math.PI / 180

describe('WxTiltInput', () => {
  afterEach(() => vi.useRealTimers())

  it('uses gamma as an absolute pose and emits fixed ±15° state changes', () => {
    const { raw, wxApi } = createWxMock()
    let now = 123
    const onTilt = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, vi.fn(), () => now)
    input.setEnabled(true)
    const sample = raw.onDeviceMotionChange.mock.calls[0][0]
    sample({ alpha: 0, beta: 0, gamma: radians(-6) })
    now = 456
    sample({ alpha: 0, beta: 0, gamma: radians(6) })
    expect(onTilt.mock.calls).toEqual([
      [-radians(15), 123],
      [radians(15), 456],
    ])
    expect(raw.startDeviceMotionListening).toHaveBeenCalledWith(
      expect.objectContaining({ interval: 'game' }),
    )
    expect(raw.startAccelerometer).not.toHaveBeenCalled()
    expect(raw.startGyroscope).not.toHaveBeenCalled()
  })

  it('holds a single static side sample beyond two seconds', () => {
    vi.useFakeTimers()
    const { raw, wxApi } = createWxMock()
    const onTilt = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, vi.fn(), () => Date.now())
    input.setEnabled(true)
    raw.onDeviceMotionChange.mock.calls[0][0]({ gamma: radians(-6) })
    vi.advanceTimersByTime(2_100)
    expect(onTilt.mock.calls.map(([angle]) => angle)).toEqual([-radians(15)])
  })

  it('holds a single fallback side sample beyond two seconds', () => {
    vi.useFakeTimers()
    const { raw, wxApi } = createWxMock()
    raw.startDeviceMotionListening.mockImplementationOnce(options => options.fail())
    const onTilt = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, vi.fn(), () => Date.now())
    input.setEnabled(true)
    raw.onAccelerometerChange.mock.calls[0][0](WX_GRAVITY.right6)
    vi.advanceTimersByTime(2_100)
    expect(onTilt.mock.calls.map(([angle]) => angle)).toEqual([radians(15)])
  })

  it('falls back exactly once after device-motion startup failure', () => {
    const { raw, wxApi } = createWxMock()
    raw.startDeviceMotionListening.mockImplementationOnce(options => options.fail())
    const onTilt = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, vi.fn(), () => 100)
    input.setEnabled(true)
    expect(raw.offDeviceMotionChange).toHaveBeenCalledWith(
      raw.onDeviceMotionChange.mock.calls[0][0],
    )
    expect(raw.startAccelerometer).toHaveBeenCalledOnce()
    raw.onAccelerometerChange.mock.calls[0][0](WX_GRAVITY.left6)
    expect(onTilt.mock.calls[0][0]).toBeCloseTo(-radians(15), 10)
  })

  it('cleans both failed sources and resets once without failing game startup', () => {
    const { raw, wxApi } = createWxMock()
    raw.startDeviceMotionListening.mockImplementationOnce(options => options.fail())
    raw.startAccelerometer.mockImplementationOnce(options => options.fail())
    const onReset = vi.fn()
    const input = new WxTiltInput(wxApi, vi.fn(), onReset)
    expect(() => input.setEnabled(true)).not.toThrow()
    expect(raw.stopDeviceMotionListening).toHaveBeenCalledOnce()
    expect(raw.stopAccelerometer).toHaveBeenCalledOnce()
    expect(onReset).toHaveBeenCalledOnce()
  })

  it('does not start fallback twice when device-motion failure repeats', () => {
    const { raw, wxApi } = createWxMock()
    const input = new WxTiltInput(wxApi, vi.fn(), vi.fn())
    input.setEnabled(true)
    const failure = raw.startDeviceMotionListening.mock.calls[0][0].fail

    failure()
    failure()

    expect(raw.onAccelerometerChange).toHaveBeenCalledOnce()
    expect(raw.startAccelerometer).toHaveBeenCalledOnce()
    expect(raw.stopDeviceMotionListening).toHaveBeenCalledOnce()
  })

  it('ignores invalid device-motion samples and resets exactly once when disabled', () => {
    const { raw, wxApi } = createWxMock()
    const onTilt = vi.fn()
    const onReset = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, onReset)

    input.setEnabled(true)
    const sample = raw.onDeviceMotionChange.mock.calls[0][0]
    sample({ gamma: null })
    sample({ gamma: Number.NaN })
    expect(onTilt).not.toHaveBeenCalled()

    input.setEnabled(false)
    input.setEnabled(false)

    expect(onReset).toHaveBeenCalledOnce()
    expect(raw.stopDeviceMotionListening).toHaveBeenCalledOnce()
  })

  it('keeps one primary listener and removes the exact registered callback', () => {
    const { raw, wxApi } = createWxMock()
    const input = new WxTiltInput(wxApi, vi.fn(), vi.fn())

    input.setEnabled(true)
    input.setEnabled(true)
    const callback = raw.onDeviceMotionChange.mock.calls[0][0]
    input.setEnabled(false)

    expect(raw.onDeviceMotionChange).toHaveBeenCalledOnce()
    expect(raw.startDeviceMotionListening).toHaveBeenCalledOnce()
    expect(raw.offDeviceMotionChange).toHaveBeenCalledWith(callback)
    expect(raw.stopDeviceMotionListening).toHaveBeenCalledOnce()
    expect(raw.onAccelerometerChange).not.toHaveBeenCalled()
  })

  it('removes the exact fallback listener when disabled', () => {
    const { raw, wxApi } = createWxMock()
    raw.startDeviceMotionListening.mockImplementationOnce(options => options.fail())
    const input = new WxTiltInput(wxApi, vi.fn(), vi.fn())

    input.setEnabled(true)
    const callback = raw.onAccelerometerChange.mock.calls[0][0]
    input.setEnabled(false)

    expect(raw.offAccelerometerChange).toHaveBeenCalledWith(callback)
    expect(raw.stopAccelerometer).toHaveBeenCalledOnce()
  })

  it('falls back when device-motion startup throws synchronously', () => {
    const { raw, wxApi } = createWxMock()
    raw.startDeviceMotionListening.mockImplementationOnce(() => {
      throw new Error('denied')
    })
    const onTilt = vi.fn()
    const onReset = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, onReset, () => 100)

    expect(() => input.setEnabled(true)).not.toThrow()
    raw.onAccelerometerChange.mock.calls[0][0](WX_GRAVITY.right6)

    expect(raw.stopDeviceMotionListening).toHaveBeenCalledOnce()
    expect(raw.startAccelerometer).toHaveBeenCalledOnce()
    expect(onReset).not.toHaveBeenCalled()
    expect(onTilt.mock.calls[0][0]).toBeCloseTo(radians(15), 10)
  })

  it('cleans the exact device-motion listener when registration throws after capture', () => {
    const { raw, wxApi } = createWxMock()
    raw.onDeviceMotionChange.mockImplementationOnce(() => {
      throw new Error('registration interrupted')
    })
    const input = new WxTiltInput(wxApi, vi.fn(), vi.fn())

    expect(() => input.setEnabled(true)).not.toThrow()
    const callback = raw.onDeviceMotionChange.mock.calls[0][0]

    expect(raw.offDeviceMotionChange).toHaveBeenCalledWith(callback)
    expect(raw.stopDeviceMotionListening).toHaveBeenCalledOnce()
    expect(raw.startAccelerometer).toHaveBeenCalledOnce()
  })

  it('cleans up and resets once when fallback startup throws synchronously', () => {
    const { raw, wxApi } = createWxMock()
    raw.startDeviceMotionListening.mockImplementationOnce(options => options.fail())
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

  it('cleans the exact fallback listener when registration throws after capture', () => {
    const { raw, wxApi } = createWxMock()
    raw.startDeviceMotionListening.mockImplementationOnce(options => options.fail())
    raw.onAccelerometerChange.mockImplementationOnce(() => {
      throw new Error('registration interrupted')
    })
    const onReset = vi.fn()
    const input = new WxTiltInput(wxApi, vi.fn(), onReset)

    expect(() => input.setEnabled(true)).not.toThrow()
    const callback = raw.onAccelerometerChange.mock.calls[0][0]

    expect(raw.offAccelerometerChange).toHaveBeenCalledWith(callback)
    expect(raw.stopAccelerometer).toHaveBeenCalledOnce()
    expect(onReset).toHaveBeenCalledOnce()
  })

  it('best-effort cleanup still resets once when listener removal and stop throw', () => {
    const { raw, wxApi } = createWxMock()
    raw.offDeviceMotionChange.mockImplementationOnce(() => {
      throw new Error('listener already gone')
    })
    raw.stopDeviceMotionListening.mockImplementationOnce(() => {
      throw new Error('device motion already stopped')
    })
    const onReset = vi.fn()
    const input = new WxTiltInput(wxApi, vi.fn(), onReset)

    input.setEnabled(true)

    expect(() => input.setEnabled(false)).not.toThrow()
    expect(onReset).toHaveBeenCalledOnce()
  })

  it('ignores a stale device-motion failure from an earlier enable session', () => {
    const { raw, wxApi } = createWxMock()
    const onTilt = vi.fn()
    const onReset = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, onReset, () => 100)

    input.setEnabled(true)
    const staleFailure = raw.startDeviceMotionListening.mock.calls[0][0].fail
    input.setEnabled(false)
    input.setEnabled(true)
    const currentSample = raw.onDeviceMotionChange.mock.calls[1][0]
    onReset.mockClear()
    raw.onAccelerometerChange.mockClear()
    raw.startAccelerometer.mockClear()

    staleFailure()
    currentSample({ gamma: radians(6) })

    expect(raw.onAccelerometerChange).not.toHaveBeenCalled()
    expect(raw.startAccelerometer).not.toHaveBeenCalled()
    expect(onReset).not.toHaveBeenCalled()
    expect(onTilt).toHaveBeenCalledWith(radians(15), 100)
  })

  it('ignores a stale device-motion sample without changing the current mapper state', () => {
    const { raw, wxApi } = createWxMock()
    let now = 100
    const onTilt = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, vi.fn(), () => now)

    input.setEnabled(true)
    const staleSample = raw.onDeviceMotionChange.mock.calls[0][0]
    input.setEnabled(false)
    input.setEnabled(true)
    const currentSample = raw.onDeviceMotionChange.mock.calls[1][0]
    onTilt.mockClear()

    staleSample({ gamma: radians(6) })
    expect(onTilt).not.toHaveBeenCalled()
    now = 200
    currentSample({ gamma: radians(6) })

    expect(onTilt.mock.calls).toEqual([[radians(15), 200]])
  })

  it('ignores a stale fallback failure without disabling the new session', () => {
    const { raw, wxApi } = createWxMock()
    const onTilt = vi.fn()
    const onReset = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, onReset, () => 100)

    input.setEnabled(true)
    raw.startDeviceMotionListening.mock.calls[0][0].fail()
    const staleFailure = raw.startAccelerometer.mock.calls[0][0].fail
    input.setEnabled(false)
    input.setEnabled(true)
    const currentSample = raw.onDeviceMotionChange.mock.calls[1][0]
    onReset.mockClear()
    raw.stopDeviceMotionListening.mockClear()
    raw.stopAccelerometer.mockClear()

    staleFailure()
    currentSample({ gamma: radians(-6) })

    expect(raw.stopDeviceMotionListening).not.toHaveBeenCalled()
    expect(raw.stopAccelerometer).not.toHaveBeenCalled()
    expect(onReset).not.toHaveBeenCalled()
    expect(onTilt).toHaveBeenCalledWith(-radians(15), 100)
  })

  it('ignores a stale fallback sample without changing the current mapper state', () => {
    const { raw, wxApi } = createWxMock()
    let now = 100
    const onTilt = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, vi.fn(), () => now)

    input.setEnabled(true)
    raw.startDeviceMotionListening.mock.calls[0][0].fail()
    const staleSample = raw.onAccelerometerChange.mock.calls[0][0]
    input.setEnabled(false)
    input.setEnabled(true)
    raw.startDeviceMotionListening.mock.calls[1][0].fail()
    const currentSample = raw.onAccelerometerChange.mock.calls[1][0]
    onTilt.mockClear()

    staleSample(WX_GRAVITY.left6)
    expect(onTilt).not.toHaveBeenCalled()
    now = 200
    currentSample(WX_GRAVITY.left6)

    expect(onTilt.mock.calls).toEqual([[-radians(15), 200]])
  })

  it('destroy resets a live input once and prevents re-enable', () => {
    const { raw, wxApi } = createWxMock()
    const onReset = vi.fn()
    const input = new WxTiltInput(wxApi, vi.fn(), onReset)

    input.setEnabled(true)
    const callback = raw.onDeviceMotionChange.mock.calls[0][0]
    input.destroy()
    input.destroy()
    input.setEnabled(true)

    expect(raw.offDeviceMotionChange).toHaveBeenCalledWith(callback)
    expect(raw.stopDeviceMotionListening).toHaveBeenCalledOnce()
    expect(onReset).toHaveBeenCalledOnce()
    expect(raw.onDeviceMotionChange).toHaveBeenCalledOnce()
  })

  it('does not call any gyroscope lifecycle method', () => {
    const { raw, wxApi } = createWxMock()
    const input = new WxTiltInput(wxApi, vi.fn(), vi.fn())

    input.setEnabled(true)
    input.setEnabled(false)

    expect(raw.onGyroscopeChange).not.toHaveBeenCalled()
    expect(raw.offGyroscopeChange).not.toHaveBeenCalled()
    expect(raw.startGyroscope).not.toHaveBeenCalled()
    expect(raw.stopGyroscope).not.toHaveBeenCalled()
  })
})
