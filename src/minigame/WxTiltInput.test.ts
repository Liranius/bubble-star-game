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

const radians = (degrees: number) => degrees * Math.PI / 180

describe('WxTiltInput', () => {
  afterEach(() => vi.useRealTimers())

  it('uses static gravity as the primary source and returns to upright without shaking', () => {
    const { raw, wxApi } = createWxMock()
    let now = 100
    const onTilt = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, vi.fn(), () => now)

    input.setEnabled(true)
    const sample = raw.onAccelerometerChange.mock.calls[0][0]
    sample({ x: -Math.sin(radians(13)), y: -Math.cos(radians(13)), z: 0 })
    now = 1_100
    sample({ x: 0, y: -1, z: 0 })
    now = 2_100
    sample({ x: 0, y: -1, z: 0 })

    expect(onTilt.mock.calls).toEqual([
      [-radians(15), 100],
      [0, 1_100],
    ])
    expect(raw.startAccelerometer).toHaveBeenCalledWith(
      expect.objectContaining({ interval: 'game' }),
    )
    expect(raw.startDeviceMotionListening).not.toHaveBeenCalled()
  })

  it('maps the raw right edge down to positive tilt', () => {
    const { raw, wxApi } = createWxMock()
    const onTilt = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, vi.fn(), () => 100)

    input.setEnabled(true)
    raw.onAccelerometerChange.mock.calls[0][0]({
      x: Math.sin(radians(13)),
      y: -Math.cos(radians(13)),
      z: 0,
    })

    expect(onTilt.mock.calls).toEqual([[radians(15), 100]])
  })

  it('uses raw negative y as the upright reference on a real device', () => {
    const { raw, wxApi } = createWxMock()
    let now = 100
    const onTilt = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, vi.fn(), () => now)

    input.setEnabled(true)
    const sample = raw.onAccelerometerChange.mock.calls[0][0]
    sample({ x: Math.sin(radians(13)), y: -Math.cos(radians(13)), z: 0 })
    now = 1_100
    sample({ x: 0, y: -1, z: 0 })

    expect(onTilt.mock.calls).toEqual([
      [radians(15), 100],
      [0, 1_100],
    ])
  })

  it('holds a single primary static side sample beyond two seconds', () => {
    vi.useFakeTimers()
    const { raw, wxApi } = createWxMock()
    const onTilt = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, vi.fn(), () => Date.now())
    input.setEnabled(true)
    raw.onAccelerometerChange.mock.calls[0][0]({
      x: -Math.sin(radians(13)),
      y: -Math.cos(radians(13)),
      z: 0,
    })
    vi.advanceTimersByTime(2_100)
    expect(onTilt.mock.calls.map(([angle]) => angle)).toEqual([-radians(15)])
  })

  it('falls back to device motion exactly once after accelerometer startup failure', () => {
    const { raw, wxApi } = createWxMock()
    raw.startAccelerometer.mockImplementationOnce(options => options.fail())
    const onTilt = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, vi.fn(), () => 100)

    input.setEnabled(true)
    expect(raw.offAccelerometerChange).toHaveBeenCalledWith(
      raw.onAccelerometerChange.mock.calls[0][0],
    )
    expect(raw.startDeviceMotionListening).toHaveBeenCalledOnce()
    raw.onDeviceMotionChange.mock.calls[0][0]({ gamma: radians(-13) })
    expect(onTilt.mock.calls).toEqual([[-radians(15), 100]])
  })

  it('cleans both failed sources and resets once without failing game startup', () => {
    const { raw, wxApi } = createWxMock()
    raw.startAccelerometer.mockImplementationOnce(options => options.fail())
    raw.startDeviceMotionListening.mockImplementationOnce(options => options.fail())
    const onReset = vi.fn()
    const input = new WxTiltInput(wxApi, vi.fn(), onReset)
    expect(() => input.setEnabled(true)).not.toThrow()
    expect(raw.stopAccelerometer).toHaveBeenCalledOnce()
    expect(raw.stopDeviceMotionListening).toHaveBeenCalledOnce()
    expect(onReset).toHaveBeenCalledOnce()
  })

  it('does not start fallback twice when accelerometer failure repeats', () => {
    const { raw, wxApi } = createWxMock()
    const input = new WxTiltInput(wxApi, vi.fn(), vi.fn())
    input.setEnabled(true)
    const failure = raw.startAccelerometer.mock.calls[0][0].fail

    failure()
    failure()

    expect(raw.onDeviceMotionChange).toHaveBeenCalledOnce()
    expect(raw.startDeviceMotionListening).toHaveBeenCalledOnce()
    expect(raw.stopAccelerometer).toHaveBeenCalledOnce()
  })

  it('ignores invalid fallback device-motion samples and resets exactly once when disabled', () => {
    const { raw, wxApi } = createWxMock()
    raw.startAccelerometer.mockImplementationOnce(options => options.fail())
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
    const callback = raw.onAccelerometerChange.mock.calls[0][0]
    input.setEnabled(false)

    expect(raw.onAccelerometerChange).toHaveBeenCalledOnce()
    expect(raw.startAccelerometer).toHaveBeenCalledOnce()
    expect(raw.offAccelerometerChange).toHaveBeenCalledWith(callback)
    expect(raw.stopAccelerometer).toHaveBeenCalledOnce()
    expect(raw.onDeviceMotionChange).not.toHaveBeenCalled()
  })

  it('removes the exact fallback listener when disabled', () => {
    const { raw, wxApi } = createWxMock()
    raw.startAccelerometer.mockImplementationOnce(options => options.fail())
    const input = new WxTiltInput(wxApi, vi.fn(), vi.fn())

    input.setEnabled(true)
    const callback = raw.onDeviceMotionChange.mock.calls[0][0]
    input.setEnabled(false)

    expect(raw.offDeviceMotionChange).toHaveBeenCalledWith(callback)
    expect(raw.stopDeviceMotionListening).toHaveBeenCalledOnce()
  })

  it('falls back when accelerometer startup throws synchronously', () => {
    const { raw, wxApi } = createWxMock()
    raw.startAccelerometer.mockImplementationOnce(() => {
      throw new Error('denied')
    })
    const onTilt = vi.fn()
    const onReset = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, onReset, () => 100)

    expect(() => input.setEnabled(true)).not.toThrow()
    raw.onDeviceMotionChange.mock.calls[0][0]({ gamma: radians(-13) })

    expect(raw.stopAccelerometer).toHaveBeenCalledOnce()
    expect(raw.startDeviceMotionListening).toHaveBeenCalledOnce()
    expect(onReset).not.toHaveBeenCalled()
    expect(onTilt.mock.calls).toEqual([[-radians(15), 100]])
  })

  it('cleans the exact accelerometer listener when registration throws after capture', () => {
    const { raw, wxApi } = createWxMock()
    raw.onAccelerometerChange.mockImplementationOnce(() => {
      throw new Error('registration interrupted')
    })
    const input = new WxTiltInput(wxApi, vi.fn(), vi.fn())

    expect(() => input.setEnabled(true)).not.toThrow()
    const callback = raw.onAccelerometerChange.mock.calls[0][0]

    expect(raw.offAccelerometerChange).toHaveBeenCalledWith(callback)
    expect(raw.stopAccelerometer).toHaveBeenCalledOnce()
    expect(raw.startDeviceMotionListening).toHaveBeenCalledOnce()
  })

  it('cleans up and resets once when fallback startup throws synchronously', () => {
    const { raw, wxApi } = createWxMock()
    raw.startAccelerometer.mockImplementationOnce(options => options.fail())
    raw.startDeviceMotionListening.mockImplementationOnce(() => {
      throw new Error('denied')
    })
    const onTilt = vi.fn()
    const onReset = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, onReset)

    expect(() => input.setEnabled(true)).not.toThrow()
    const callback = raw.onDeviceMotionChange.mock.calls[0][0]
    callback({ gamma: radians(-13) })

    expect(raw.offDeviceMotionChange).toHaveBeenCalledWith(callback)
    expect(raw.stopDeviceMotionListening).toHaveBeenCalledOnce()
    expect(onReset).toHaveBeenCalledOnce()
    expect(onTilt).not.toHaveBeenCalled()
  })

  it('cleans the exact fallback listener when registration throws after capture', () => {
    const { raw, wxApi } = createWxMock()
    raw.startAccelerometer.mockImplementationOnce(options => options.fail())
    raw.onDeviceMotionChange.mockImplementationOnce(() => {
      throw new Error('registration interrupted')
    })
    const onReset = vi.fn()
    const input = new WxTiltInput(wxApi, vi.fn(), onReset)

    expect(() => input.setEnabled(true)).not.toThrow()
    const callback = raw.onDeviceMotionChange.mock.calls[0][0]

    expect(raw.offDeviceMotionChange).toHaveBeenCalledWith(callback)
    expect(raw.stopDeviceMotionListening).toHaveBeenCalledOnce()
    expect(onReset).toHaveBeenCalledOnce()
  })

  it('best-effort cleanup still resets once when primary listener removal and stop throw', () => {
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

  it('best-effort fallback cleanup remains idempotent when listener removal and stop throw', () => {
    const { raw, wxApi } = createWxMock()
    raw.startAccelerometer.mockImplementationOnce(options => options.fail())
    raw.offDeviceMotionChange.mockImplementationOnce(() => {
      throw new Error('listener already gone')
    })
    raw.stopDeviceMotionListening.mockImplementationOnce(() => {
      throw new Error('device motion already stopped')
    })
    const onReset = vi.fn()
    const input = new WxTiltInput(wxApi, vi.fn(), onReset)

    input.setEnabled(true)
    const callback = raw.onDeviceMotionChange.mock.calls[0][0]

    expect(() => input.setEnabled(false)).not.toThrow()
    expect(() => input.setEnabled(false)).not.toThrow()

    expect(raw.offDeviceMotionChange).toHaveBeenCalledWith(callback)
    expect(raw.stopDeviceMotionListening).toHaveBeenCalledOnce()
    expect(onReset).toHaveBeenCalledOnce()
  })

  it('ignores a stale accelerometer failure from an earlier enable session', () => {
    const { raw, wxApi } = createWxMock()
    const onTilt = vi.fn()
    const onReset = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, onReset, () => 100)

    input.setEnabled(true)
    const staleFailure = raw.startAccelerometer.mock.calls[0][0].fail
    input.setEnabled(false)
    input.setEnabled(true)
    const currentSample = raw.onAccelerometerChange.mock.calls[1][0]
    onReset.mockClear()
    raw.onDeviceMotionChange.mockClear()
    raw.startDeviceMotionListening.mockClear()

    staleFailure()
    currentSample({
      x: -Math.sin(radians(13)),
      y: -Math.cos(radians(13)),
      z: 0,
    })

    expect(raw.onDeviceMotionChange).not.toHaveBeenCalled()
    expect(raw.startDeviceMotionListening).not.toHaveBeenCalled()
    expect(onReset).not.toHaveBeenCalled()
    expect(onTilt).toHaveBeenCalledWith(-radians(15), 100)
  })

  it('ignores a stale accelerometer sample without changing the current mapper state', () => {
    const { raw, wxApi } = createWxMock()
    let now = 100
    const onTilt = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, vi.fn(), () => now)

    input.setEnabled(true)
    const staleSample = raw.onAccelerometerChange.mock.calls[0][0]
    input.setEnabled(false)
    input.setEnabled(true)
    const currentSample = raw.onAccelerometerChange.mock.calls[1][0]
    onTilt.mockClear()

    staleSample({
      x: -Math.sin(radians(13)),
      y: -Math.cos(radians(13)),
      z: 0,
    })
    expect(onTilt).not.toHaveBeenCalled()
    now = 200
    currentSample({
      x: -Math.sin(radians(13)),
      y: -Math.cos(radians(13)),
      z: 0,
    })

    expect(onTilt.mock.calls).toEqual([[-radians(15), 200]])
  })

  it('ignores a stale fallback failure without disabling the new session', () => {
    const { raw, wxApi } = createWxMock()
    const onTilt = vi.fn()
    const onReset = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, onReset, () => 100)

    raw.startAccelerometer.mockImplementationOnce(options => options.fail())
    input.setEnabled(true)
    const staleFailure = raw.startDeviceMotionListening.mock.calls[0][0].fail
    input.setEnabled(false)
    input.setEnabled(true)
    const currentSample = raw.onAccelerometerChange.mock.calls[1][0]
    onReset.mockClear()
    raw.stopDeviceMotionListening.mockClear()
    raw.stopAccelerometer.mockClear()

    staleFailure()
    currentSample({
      x: Math.sin(radians(13)),
      y: -Math.cos(radians(13)),
      z: 0,
    })

    expect(raw.stopDeviceMotionListening).not.toHaveBeenCalled()
    expect(raw.stopAccelerometer).not.toHaveBeenCalled()
    expect(onReset).not.toHaveBeenCalled()
    expect(onTilt).toHaveBeenCalledWith(radians(15), 100)
  })

  it('ignores a stale fallback sample without changing the current mapper state', () => {
    const { raw, wxApi } = createWxMock()
    let now = 100
    const onTilt = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, vi.fn(), () => now)

    raw.startAccelerometer.mockImplementationOnce(options => options.fail())
    input.setEnabled(true)
    const staleSample = raw.onDeviceMotionChange.mock.calls[0][0]
    input.setEnabled(false)
    raw.startAccelerometer.mockImplementationOnce(options => options.fail())
    input.setEnabled(true)
    const currentSample = raw.onDeviceMotionChange.mock.calls[1][0]
    onTilt.mockClear()

    staleSample({ gamma: radians(-13) })
    expect(onTilt).not.toHaveBeenCalled()
    now = 200
    currentSample({ gamma: radians(-13) })

    expect(onTilt.mock.calls).toEqual([[-radians(15), 200]])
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
