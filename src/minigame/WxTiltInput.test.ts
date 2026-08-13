import { describe, expect, it, vi } from 'vitest'
import { WxTiltInput } from './WxTiltInput'
import type { WxApi } from './wxApi'

const createWxMock = () => {
  const raw = {
    onAccelerometerChange: vi.fn(),
    offAccelerometerChange: vi.fn(),
    startAccelerometer: vi.fn(),
    stopAccelerometer: vi.fn(),
  }
  return { raw, wxApi: raw as unknown as WxApi }
}

const physicalRoll = (degrees: number) => ({
  x: -Math.sin(degrees * Math.PI / 180),
  y: Math.cos(degrees * Math.PI / 180),
  z: 0,
})

describe('WxTiltInput', () => {
  it('maps physical right-edge-down and left-edge-down poses with raw units and the injected clock', () => {
    const { raw, wxApi } = createWxMock()
    let now = 123
    const onTilt = vi.fn()
    const onReset = vi.fn()
    const input = new WxTiltInput(wxApi, onTilt, onReset, () => now)

    input.setEnabled(true)
    const callback = raw.onAccelerometerChange.mock.calls[0][0]
    callback(physicalRoll(10))
    now = 456
    callback(physicalRoll(-10))

    expect(raw.startAccelerometer).toHaveBeenCalledWith(
      expect.objectContaining({ interval: 'game' }),
    )
    expect(onTilt.mock.calls[0][0]).toBeCloseTo(Math.PI / 30, 6)
    expect(onTilt.mock.calls[0][1]).toBe(123)
    expect(onTilt.mock.calls[1][0]).toBeCloseTo(-Math.PI / 30, 6)
    expect(onTilt.mock.calls[1][1]).toBe(456)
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
    const callback = raw.onAccelerometerChange.mock.calls[0][0]
    input.setEnabled(false)

    expect(raw.onAccelerometerChange).toHaveBeenCalledOnce()
    expect(raw.startAccelerometer).toHaveBeenCalledOnce()
    expect(raw.offAccelerometerChange).toHaveBeenCalledWith(callback)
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
    secondCallback({ x: 0.5, y: Math.sqrt(0.75), z: 0 })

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
    callback({ x: 0.5, y: Math.sqrt(0.75), z: 0 })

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
    callback({ x: 0.5, y: Math.sqrt(0.75), z: 0 })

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
