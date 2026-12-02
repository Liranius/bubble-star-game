import { describe, expect, it } from 'vitest'
import {
  BASE_GRAVITY,
  TILT_MAX_RADIANS,
  TILT_SMOOTHING_MS,
  TiltGravityController,
} from './tiltGravity'

const radians = (degrees: number) => (degrees * Math.PI) / 180

const expectMagnitude = (vector: { x: number; y: number }) => {
  expect(Math.hypot(vector.x, vector.y)).toBeCloseTo(BASE_GRAVITY, 8)
}

describe('TiltGravityController', () => {
  it('keeps the declared base gravity unchanged and clamps targets to 20°', () => {
    const controller = new TiltGravityController()
    controller.advance(0)
    controller.setTarget(radians(90), 0)
    const vector = controller.advance(10_000)

    expect(BASE_GRAVITY).toBe(1.05)
    expect(TILT_MAX_RADIANS).toBeCloseTo(radians(20), 10)
    expect(vector.x).toBeCloseTo(BASE_GRAVITY * Math.sin(radians(20)), 8)
  })

  it('smooths by elapsed time and preserves gravity magnitude', () => {
    const controller = new TiltGravityController()
    controller.advance(0)
    expect(controller.setTarget(TILT_MAX_RADIANS, 0)).toBe(true)
    const afterOneTimeConstant = controller.advance(TILT_SMOOTHING_MS)
    const expectedAngle = TILT_MAX_RADIANS * (1 - Math.exp(-1))
    expect(afterOneTimeConstant.x).toBeCloseTo(BASE_GRAVITY * Math.sin(expectedAngle), 8)
    expect(afterOneTimeConstant.y).toBeCloseTo(BASE_GRAVITY * Math.cos(expectedAngle), 8)
    expectMagnitude(afterOneTimeConstant)
  })

  it('produces nearly equal results for different frame intervals', () => {
    const run = (steps: readonly number[]) => {
      const controller = new TiltGravityController()
      controller.advance(0)
      controller.setTarget(TILT_MAX_RADIANS, 0)
      let result = controller.advance(0)
      for (const at of steps) result = controller.advance(at)
      return result
    }
    expect(run([30, 60, 90, 120]).x).toBeCloseTo(run([120]).x, 8)
  })

  it('holds a discrete target until another state or reset is supplied', () => {
    const controller = new TiltGravityController()
    controller.advance(0)
    controller.setTarget(TILT_MAX_RADIANS, 0)
    const settled = controller.advance(10_000)
    const stillTilted = controller.advance(20_000)

    expect(stillTilted.x).toBeCloseTo(settled.x, 8)
    expect(stillTilted.y).toBeCloseTo(settled.y, 8)
    expectMagnitude(stillTilted)
  })

  it('resets immediately to upright and resets on timestamp regression', () => {
    const controller = new TiltGravityController()
    controller.advance(100)
    controller.setTarget(TILT_MAX_RADIANS, 100)
    controller.advance(220)
    expect(controller.reset()).toEqual({ x: 0, y: BASE_GRAVITY })
    controller.advance(300)
    controller.setTarget(TILT_MAX_RADIANS, 300)
    expect(controller.advance(200)).toEqual({ x: 0, y: BASE_GRAVITY })
  })
})
