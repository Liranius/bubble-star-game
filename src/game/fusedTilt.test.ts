import { describe, expect, it } from 'vitest'
import {
  FUSED_TILT_STALE_MS,
  GYROSCOPE_STALE_MS,
  FusedTiltController,
} from './fusedTilt'

const radians = (degrees: number) => degrees * Math.PI / 180

const gravityAt = (degrees: number) => ({
  x: Math.sin(radians(degrees)) * 9.80665,
  y: Math.cos(radians(degrees)) * 9.80665,
  z: 0,
})

const sample = (controller: FusedTiltController, degrees: number, at: number) => {
  expect(controller.pushAcceleration(gravityAt(degrees), at)).toBe(true)
  return controller.advance(at)
}

describe('FusedTiltController', () => {
  it.each([
    [-5, 'left', -20, true],
    [-4.999, 'upright', 0, false],
    [0, 'upright', 0, false],
    [4.999, 'upright', 0, false],
    [5, 'right', 20, true],
  ] as const)(
    'maps an initial %s° pose to %s with a fixed %s° target',
    (physicalAngle, state, targetAngle, changed) => {
      const controller = new FusedTiltController()

      expect(sample(controller, physicalAngle, 0)).toEqual({
        angle: radians(targetAngle),
        state,
        changed,
      })
    },
  )

  it('uses ±3° exit hysteresis without chattering near the ±5° entry threshold', () => {
    const controller = new FusedTiltController()

    expect(sample(controller, 5, 0).state).toBe('right')
    expect(sample(controller, 4.8, 10)).toMatchObject({ state: 'right', changed: false })
    expect(sample(controller, 3, 20)).toMatchObject({ state: 'right', changed: false })
    expect(sample(controller, 2.999, 30)).toMatchObject({ state: 'upright', changed: true })
    expect(sample(controller, -4.9, 40)).toMatchObject({ state: 'upright', changed: false })
    expect(sample(controller, -5, 50)).toMatchObject({ state: 'left', changed: true })
    expect(sample(controller, -3, 60)).toMatchObject({ state: 'left', changed: false })
    expect(sample(controller, -2.999, 70)).toMatchObject({ state: 'upright', changed: true })
  })

  it('switches directly between left and right when the opposite entry threshold is crossed', () => {
    const controller = new FusedTiltController()

    expect(sample(controller, -6, 0)).toMatchObject({ state: 'left', changed: true })
    expect(sample(controller, 6, 20)).toEqual({
      angle: radians(20),
      state: 'right',
      changed: true,
    })
  })

  it('rejects invalid samples without extending the accelerometer freshness window', () => {
    const controller = new FusedTiltController()
    expect(sample(controller, 6, 0).state).toBe('right')

    expect(controller.pushAcceleration({ x: Number.NaN, y: 1, z: 0 }, 490)).toBe(false)
    expect(controller.pushAcceleration({ x: 0, y: -1, z: 0 }, 490)).toBe(false)
    expect(controller.pushGyroscope(Number.POSITIVE_INFINITY, 490)).toBe(false)
    expect(controller.advance(FUSED_TILT_STALE_MS - 1).state).toBe('right')
    expect(controller.advance(FUSED_TILT_STALE_MS)).toEqual({
      angle: 0,
      state: 'upright',
      changed: true,
    })
  })

  it('uses gyro prediction only after accelerometer orientation is established', () => {
    const controller = new FusedTiltController()

    expect(controller.pushGyroscope(radians(60), 0)).toBe(true)
    expect(controller.advance(200)).toEqual({
      angle: 0,
      state: 'upright',
      changed: false,
    })

    expect(sample(controller, 0, 200).state).toBe('upright')
    for (const at of [200, 250, 300, 350]) {
      expect(controller.pushGyroscope(radians(40), at)).toBe(true)
    }
    expect(controller.advance(350)).toEqual({
      angle: radians(20),
      state: 'right',
      changed: true,
    })
  })

  it('corrects gyro prediction toward acceleration with a 250ms elapsed-time response', () => {
    const controller = new FusedTiltController()
    sample(controller, 0, 0)
    for (const at of [0, 50, 100, 150, 200, 250]) {
      controller.pushGyroscope(radians(40), at)
    }

    expect(controller.advance(250).state).toBe('right')
    controller.pushGyroscope(0, 250)
    expect(sample(controller, 0, 250)).toMatchObject({ state: 'right', changed: false })
    expect(sample(controller, 0, 500)).toMatchObject({ state: 'upright', changed: true })
  })

  it('re-anchors from acceleration instead of integrating gyro across a stale gap', () => {
    const controller = new FusedTiltController()
    sample(controller, 0, 0)
    controller.pushGyroscope(radians(120), 0)

    expect(sample(controller, 0, FUSED_TILT_STALE_MS + 100)).toEqual({
      angle: 0,
      state: 'upright',
      changed: false,
    })
  })

  it('drops gyro prediction cleanly when a host falls back to accelerometer-only input', () => {
    const controller = new FusedTiltController()
    sample(controller, 0, 0)
    controller.pushGyroscope(radians(60), 0)
    expect(controller.advance(100).state).toBe('right')

    expect(controller.disableGyroscope(100)).toBe(true)
    expect(sample(controller, 0, 300)).toEqual({
      angle: 0,
      state: 'upright',
      changed: true,
    })
  })

  it('expires a silent gyro stream while continuing with fresh acceleration samples', () => {
    const controller = new FusedTiltController()
    sample(controller, 0, 0)
    controller.pushGyroscope(radians(60), 0)

    expect(sample(controller, 0, GYROSCOPE_STALE_MS)).toEqual({
      angle: 0,
      state: 'upright',
      changed: false,
    })
    expect(sample(controller, 0, GYROSCOPE_STALE_MS + 200)).toEqual({
      angle: 0,
      state: 'upright',
      changed: false,
    })
  })

  it('resets safely when timestamps regress', () => {
    const controller = new FusedTiltController()
    expect(sample(controller, 6, 100).state).toBe('right')

    expect(controller.pushGyroscope(radians(10), 90)).toBe(false)
    expect(controller.advance(90)).toEqual({ angle: 0, state: 'upright', changed: true })
  })
})
