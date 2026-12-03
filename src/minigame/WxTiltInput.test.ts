import { afterEach, describe, expect, it, vi } from 'vitest'
import { WxTiltInput } from './WxTiltInput'
import type { WxApi } from './wxApi'

interface StopOptions {
  complete?: () => void
}

const createWxMock = (platform = 'ios') => {
  const raw = {
    getDeviceInfo: vi.fn(() => ({ platform })),
    onDeviceMotionChange: vi.fn(),
    offDeviceMotionChange: vi.fn(),
    startDeviceMotionListening: vi.fn(),
    stopDeviceMotionListening: vi.fn((options?: StopOptions) => options?.complete?.()),
    onAccelerometerChange: vi.fn(),
    offAccelerometerChange: vi.fn(),
    startAccelerometer: vi.fn(),
    stopAccelerometer: vi.fn((options?: StopOptions) => options?.complete?.()),
    onGyroscopeChange: vi.fn(),
    offGyroscopeChange: vi.fn(),
    startGyroscope: vi.fn(),
    stopGyroscope: vi.fn(),
  }
  return { raw, wxApi: raw as unknown as WxApi }
}

const radians = (degrees: number) => (degrees * Math.PI) / 180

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

  it('uses iOS motion when the accelerometer reports no usable samples, then prefers recovered gravity', () => {
    vi.useFakeTimers()
    const { raw, wxApi } = createWxMock('ios')
    const onTilt = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, vi.fn())
    input.setEnabled(true)
    const sample = raw.onAccelerometerChange.mock.calls[0][0]
    sample({ x: 0, y: 0, z: 0 })
    vi.advanceTimersByTime(800)
    sample({ x: NaN, y: -1, z: 0 })
    vi.advanceTimersByTime(700)
    expect(raw.startDeviceMotionListening).toHaveBeenCalledOnce()
    const motion = raw.onDeviceMotionChange.mock.calls[0][0]
    motion({ gamma: radians(-18) })
    motion({ gamma: radians(18) })
    expect(onTilt.mock.calls.map(([angle]) => angle)).toEqual([-radians(15), radians(15)])
    sample({ x: 0, y: -1, z: 0 })
    motion({ gamma: radians(20) })
    expect(onTilt.mock.calls.map(([angle]) => angle)).toEqual([-radians(15), radians(15), 0])
    input.destroy()
    expect(raw.offDeviceMotionChange).toHaveBeenCalledWith(motion)
    expect(raw.offAccelerometerChange).toHaveBeenCalledWith(sample)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('monitors fresh upright samples, pausing the check while hidden and rearming on resume', () => {
    vi.useFakeTimers()
    const { raw, wxApi } = createWxMock()
    const input = new WxTiltInput(wxApi, vi.fn(), vi.fn())
    input.setEnabled(true)
    const sample = raw.onAccelerometerChange.mock.calls[0][0]
    for (let i = 0; i < 8; i++) {
      sample({ x: 0, y: -1, z: 0 })
      vi.advanceTimersByTime(400)
    }
    input.setEnabled(false)
    vi.advanceTimersByTime(5000)
    expect(raw.startDeviceMotionListening).not.toHaveBeenCalled()
    input.setEnabled(true)
    vi.advanceTimersByTime(1500)
    expect(raw.startDeviceMotionListening).toHaveBeenCalledOnce()
    expect(raw.startAccelerometer).toHaveBeenCalledOnce()
    input.destroy()
  })

  it('keeps delayed primary samples usable when the silent-start fallback fails', () => {
    vi.useFakeTimers()
    const { raw, wxApi } = createWxMock()
    raw.startDeviceMotionListening.mockImplementationOnce((options) => options.fail())
    const onTilt = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, vi.fn())
    input.setEnabled(true)
    vi.advanceTimersByTime(5000)
    expect(raw.startDeviceMotionListening).toHaveBeenCalledOnce()
    raw.onAccelerometerChange.mock.calls[0][0]({ x: 0.4, y: -0.9, z: 0 })
    expect(onTilt).toHaveBeenCalledWith(radians(15), Date.now())
    input.destroy()
  })

  it('allows motion to recover even when the failed accelerometer never acknowledges stop', () => {
    vi.useFakeTimers()
    const { raw, wxApi } = createWxMock()
    raw.startAccelerometer.mockImplementationOnce((options) => options.fail())
    raw.stopAccelerometer.mockImplementationOnce(() => undefined)
    const input = new WxTiltInput(wxApi, vi.fn(), vi.fn())
    input.setEnabled(true)
    expect(raw.startDeviceMotionListening).toHaveBeenCalledOnce()
    vi.advanceTimersByTime(2999)
    expect(input.signalMissing(Date.now())).toBe(false)
    vi.advanceTimersByTime(1)
    expect(input.signalMissing(Date.now())).toBe(true)
    raw.onDeviceMotionChange.mock.calls[0][0]({ gamma: 0 })
    expect(input.signalMissing(Date.now())).toBe(false)
    input.destroy()
  })

  it('falls back to device motion exactly once after accelerometer startup failure', () => {
    const { raw, wxApi } = createWxMock()
    raw.startAccelerometer.mockImplementationOnce((options) => options.fail())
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

  it('normalizes Android degree-valued device motion before applying thresholds', () => {
    const { raw, wxApi } = createWxMock('android')
    raw.startAccelerometer.mockImplementationOnce((options) => options.fail())
    const onTilt = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, vi.fn(), () => 100)

    input.setEnabled(true)
    const sample = raw.onDeviceMotionChange.mock.calls[0][0]
    sample({ gamma: 2 })
    expect(onTilt).not.toHaveBeenCalled()
  })

  it('maps Android device-motion host directions to physical tilt directions', () => {
    const { raw, wxApi } = createWxMock('android')
    raw.startAccelerometer.mockImplementationOnce((options) => options.fail())
    const onTilt = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, vi.fn(), () => 100)

    input.setEnabled(true)
    const sample = raw.onDeviceMotionChange.mock.calls[0][0]
    sample({ gamma: 13 })
    expect(onTilt.mock.calls).toEqual([[-radians(15), 100]])

    sample({ gamma: -13 })
    expect(onTilt.mock.calls).toEqual([
      [-radians(15), 100],
      [radians(15), 100],
    ])
  })

  it('cleans both failed sources and resets once without failing game startup', () => {
    const { raw, wxApi } = createWxMock()
    raw.startAccelerometer.mockImplementationOnce((options) => options.fail())
    raw.startDeviceMotionListening.mockImplementationOnce((options) => options.fail())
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
    raw.startAccelerometer.mockImplementationOnce((options) => options.fail())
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
    expect(raw.stopDeviceMotionListening).not.toHaveBeenCalled()
  })

  it('keeps one primary listener across repeated enable and temporary disable', () => {
    const { raw, wxApi } = createWxMock()
    const input = new WxTiltInput(wxApi, vi.fn(), vi.fn())

    input.setEnabled(true)
    input.setEnabled(true)
    input.setEnabled(false)

    expect(raw.onAccelerometerChange).toHaveBeenCalledOnce()
    expect(raw.startAccelerometer).toHaveBeenCalledOnce()
    expect(raw.offAccelerometerChange).not.toHaveBeenCalled()
    expect(raw.stopAccelerometer).not.toHaveBeenCalled()
    expect(raw.onDeviceMotionChange).not.toHaveBeenCalled()
  })

  it('keeps the primary subscription across a temporary disable', () => {
    const { raw, wxApi } = createWxMock()
    let now = 100
    const onTilt = vi.fn()
    const onReset = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, onReset, () => now)

    input.setEnabled(true)
    const sample = raw.onAccelerometerChange.mock.calls[0][0]
    input.setEnabled(false)

    sample({
      x: Math.sin(radians(13)),
      y: -Math.cos(radians(13)),
      z: 0,
    })
    expect(onTilt).not.toHaveBeenCalled()
    expect(raw.offAccelerometerChange).not.toHaveBeenCalled()
    expect(raw.stopAccelerometer).not.toHaveBeenCalled()

    now = 200
    input.setEnabled(true)
    sample({
      x: -Math.sin(radians(13)),
      y: -Math.cos(radians(13)),
      z: 0,
    })

    expect(raw.onAccelerometerChange).toHaveBeenCalledOnce()
    expect(raw.startAccelerometer).toHaveBeenCalledOnce()
    expect(onReset).toHaveBeenCalledOnce()
    expect(onTilt).toHaveBeenCalledWith(-radians(15), 200)
  })

  it('keeps the fallback subscription across a temporary disable', () => {
    const { raw, wxApi } = createWxMock()
    raw.startAccelerometer.mockImplementationOnce((options) => options.fail())
    const onTilt = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, vi.fn(), () => 300)

    input.setEnabled(true)
    const sample = raw.onDeviceMotionChange.mock.calls[0][0]
    input.setEnabled(false)
    sample({ gamma: radians(-13) })
    expect(onTilt).not.toHaveBeenCalled()
    expect(raw.offDeviceMotionChange).not.toHaveBeenCalled()
    expect(raw.stopDeviceMotionListening).not.toHaveBeenCalled()

    input.setEnabled(true)
    sample({ gamma: radians(-13) })

    expect(raw.onDeviceMotionChange).toHaveBeenCalledOnce()
    expect(raw.startDeviceMotionListening).toHaveBeenCalledOnce()
    expect(onTilt).toHaveBeenCalledWith(-radians(15), 300)
  })

  it('destroys a persistent primary subscription while logically disabled', () => {
    const { raw, wxApi } = createWxMock()
    const input = new WxTiltInput(wxApi, vi.fn(), vi.fn())

    input.setEnabled(true)
    const sample = raw.onAccelerometerChange.mock.calls[0][0]
    input.setEnabled(false)
    expect(raw.stopAccelerometer).not.toHaveBeenCalled()

    input.destroy()
    input.setEnabled(true)

    expect(raw.offAccelerometerChange).toHaveBeenCalledOnce()
    expect(raw.offAccelerometerChange).toHaveBeenCalledWith(sample)
    expect(raw.stopAccelerometer).toHaveBeenCalledOnce()
    expect(raw.startAccelerometer).toHaveBeenCalledOnce()
  })

  it('removes the exact fallback listener only when destroyed', () => {
    const { raw, wxApi } = createWxMock()
    raw.startAccelerometer.mockImplementationOnce((options) => options.fail())
    const input = new WxTiltInput(wxApi, vi.fn(), vi.fn())

    input.setEnabled(true)
    const callback = raw.onDeviceMotionChange.mock.calls[0][0]
    input.setEnabled(false)
    expect(raw.offDeviceMotionChange).not.toHaveBeenCalled()
    expect(raw.stopDeviceMotionListening).not.toHaveBeenCalled()

    input.destroy()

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
    raw.startAccelerometer.mockImplementationOnce((options) => options.fail())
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
    raw.startAccelerometer.mockImplementationOnce((options) => options.fail())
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

    expect(() => input.destroy()).not.toThrow()
    expect(onReset).toHaveBeenCalledOnce()
  })

  it('best-effort fallback cleanup remains idempotent when listener removal and stop throw', () => {
    const { raw, wxApi } = createWxMock()
    raw.startAccelerometer.mockImplementationOnce((options) => options.fail())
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
    expect(() => input.destroy()).not.toThrow()
    expect(() => input.destroy()).not.toThrow()

    expect(raw.offDeviceMotionChange).toHaveBeenCalledWith(callback)
    expect(raw.stopDeviceMotionListening).toHaveBeenCalledOnce()
    expect(onReset).toHaveBeenCalledOnce()
  })

  it('cleans a primary start failure received while temporarily disabled', () => {
    const { raw, wxApi } = createWxMock()
    const onTilt = vi.fn()
    const onReset = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, onReset, () => 100)

    input.setEnabled(true)
    const failure = raw.startAccelerometer.mock.calls[0][0].fail
    input.setEnabled(false)
    onReset.mockClear()
    raw.onDeviceMotionChange.mockClear()
    raw.startDeviceMotionListening.mockClear()

    failure()
    expect(raw.stopAccelerometer).toHaveBeenCalledOnce()
    expect(raw.startDeviceMotionListening).not.toHaveBeenCalled()

    input.setEnabled(true)
    raw.onAccelerometerChange.mock.calls[1][0]({
      x: -Math.sin(radians(13)),
      y: -Math.cos(radians(13)),
      z: 0,
    })

    expect(raw.onDeviceMotionChange).not.toHaveBeenCalled()
    expect(raw.startDeviceMotionListening).not.toHaveBeenCalled()
    expect(raw.onAccelerometerChange).toHaveBeenCalledTimes(2)
    expect(raw.startAccelerometer).toHaveBeenCalledTimes(2)
    expect(onReset).not.toHaveBeenCalled()
    expect(onTilt).toHaveBeenCalledWith(-radians(15), 100)
  })

  it('resets mapper state while retaining the primary listener', () => {
    const { raw, wxApi } = createWxMock()
    let now = 100
    const onTilt = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, vi.fn(), () => now)

    input.setEnabled(true)
    const sample = raw.onAccelerometerChange.mock.calls[0][0]
    sample({
      x: -Math.sin(radians(13)),
      y: -Math.cos(radians(13)),
      z: 0,
    })
    input.setEnabled(false)
    input.setEnabled(true)
    onTilt.mockClear()

    now = 200
    sample({
      x: -Math.sin(radians(13)),
      y: -Math.cos(radians(13)),
      z: 0,
    })

    expect(raw.onAccelerometerChange).toHaveBeenCalledOnce()
    expect(onTilt.mock.calls).toEqual([[-radians(15), 200]])
  })

  it('cleans a fallback start failure received while temporarily disabled', () => {
    const { raw, wxApi } = createWxMock()
    const onTilt = vi.fn()
    const onReset = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, onReset, () => 100)

    raw.startAccelerometer.mockImplementationOnce((options) => options.fail())
    input.setEnabled(true)
    const failure = raw.startDeviceMotionListening.mock.calls[0][0].fail
    input.setEnabled(false)
    onReset.mockClear()
    raw.stopDeviceMotionListening.mockClear()
    raw.stopAccelerometer.mockClear()

    failure()
    expect(raw.stopDeviceMotionListening).toHaveBeenCalledOnce()

    input.setEnabled(true)
    raw.onAccelerometerChange.mock.calls[1][0]({
      x: Math.sin(radians(13)),
      y: -Math.cos(radians(13)),
      z: 0,
    })

    expect(raw.stopAccelerometer).not.toHaveBeenCalled()
    expect(raw.onDeviceMotionChange).toHaveBeenCalledOnce()
    expect(raw.startDeviceMotionListening).toHaveBeenCalledOnce()
    expect(raw.onAccelerometerChange).toHaveBeenCalledTimes(2)
    expect(raw.startAccelerometer).toHaveBeenCalledTimes(2)
    expect(onReset).not.toHaveBeenCalled()
    expect(onTilt).toHaveBeenCalledWith(radians(15), 100)
  })

  it('resets mapper state while retaining the fallback listener', () => {
    const { raw, wxApi } = createWxMock()
    let now = 100
    const onTilt = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, vi.fn(), () => now)

    raw.startAccelerometer.mockImplementationOnce((options) => options.fail())
    input.setEnabled(true)
    const sample = raw.onDeviceMotionChange.mock.calls[0][0]
    sample({ gamma: radians(-13) })
    input.setEnabled(false)
    input.setEnabled(true)
    onTilt.mockClear()

    now = 200
    sample({ gamma: radians(-13) })

    expect(raw.onDeviceMotionChange).toHaveBeenCalledOnce()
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
