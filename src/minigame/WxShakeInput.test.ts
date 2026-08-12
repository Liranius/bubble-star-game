import { describe, expect, it, vi } from 'vitest'
import { WxShakeInput } from './WxShakeInput'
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

describe('WxShakeInput', () => {
  it('converts gravity-relative x values to m/s² and emits shared shake commands', () => {
    const { raw, wxApi } = createWxMock()
    let now = 100
    const onShake = vi.fn()
    const input = new WxShakeInput(wxApi, onShake, () => now)
    input.setEnabled(true)

    const callback = raw.onAccelerometerChange.mock.calls[0][0]
    for (const x of [-0.25, -0.1, 0.15, 0.31]) {
      callback({ x, y: 0, z: 0 })
      now += 60
    }

    expect(raw.startAccelerometer).toHaveBeenCalledWith(expect.objectContaining({ interval: 'game' }))
    expect(onShake).toHaveBeenCalledOnce()
    expect(onShake.mock.calls[0][0].direction).toBe(1)
    expect(onShake.mock.calls[0][0].strength).toBeGreaterThanOrEqual(0.9)
    expect(onShake.mock.calls[0][0].strength).toBeLessThanOrEqual(1.5)
  })

  it('uses callback identity for off and resets detector state when disabled', () => {
    const { raw, wxApi } = createWxMock()
    const onShake = vi.fn()
    const input = new WxShakeInput(wxApi, onShake, () => 100)
    input.setEnabled(true)
    const firstCallback = raw.onAccelerometerChange.mock.calls[0][0]
    firstCallback({ x: 0, y: 0, z: 0 })

    input.setEnabled(false)
    expect(raw.offAccelerometerChange).toHaveBeenCalledWith(firstCallback)
    expect(raw.stopAccelerometer).toHaveBeenCalledTimes(1)

    input.setEnabled(true)
    const secondCallback = raw.onAccelerometerChange.mock.calls[1][0]
    secondCallback({ x: 1, y: 0, z: 0 })
    expect(onShake).not.toHaveBeenCalled()

    input.destroy()
    expect(raw.offAccelerometerChange).toHaveBeenLastCalledWith(secondCallback)
  })

  it('accepts an immediate shake after settings disables and resets the detector', () => {
    const { raw, wxApi } = createWxMock()
    let now = 100
    const onShake = vi.fn()
    const input = new WxShakeInput(wxApi, onShake, () => now)
    input.setEnabled(true)

    const firstCallback = raw.onAccelerometerChange.mock.calls[0][0]
    firstCallback({ x: 0, y: 0, z: 0 })
    firstCallback({ x: 1, y: 0, z: 0 })
    expect(onShake).toHaveBeenCalledTimes(1)

    input.setEnabled(false)
    input.setEnabled(true)
    now = 101
    const secondCallback = raw.onAccelerometerChange.mock.calls[1][0]
    secondCallback({ x: 0, y: 0, z: 0 })
    secondCallback({ x: 1, y: 0, z: 0 })

    expect(onShake).toHaveBeenCalledTimes(2)
  })

  it('ignores a stale startup failure after a newer enable session begins', () => {
    const { raw, wxApi } = createWxMock()
    const onShake = vi.fn()
    const input = new WxShakeInput(wxApi, onShake, () => 100)
    input.setEnabled(true)
    const firstFailure = raw.startAccelerometer.mock.calls[0][0].fail

    input.setEnabled(false)
    input.setEnabled(true)
    const secondCallback = raw.onAccelerometerChange.mock.calls[1][0]
    firstFailure()
    secondCallback({ x: 0, y: 0, z: 0 })
    secondCallback({ x: 1, y: 0, z: 0 })

    expect(onShake).toHaveBeenCalledTimes(1)
    expect(raw.stopAccelerometer).toHaveBeenCalledTimes(1)
  })

  it('silently disables and cleans up after an accelerometer startup failure', () => {
    const { raw, wxApi } = createWxMock()
    raw.startAccelerometer.mockImplementationOnce(() => {
      throw new Error('denied')
    })
    const input = new WxShakeInput(wxApi, vi.fn(), () => 100)

    expect(() => input.setEnabled(true)).not.toThrow()
    const callback = raw.onAccelerometerChange.mock.calls[0][0]
    expect(raw.offAccelerometerChange).toHaveBeenCalledWith(callback)
    expect(raw.stopAccelerometer).toHaveBeenCalledTimes(1)
  })
})
