import Matter from 'matter-js'
import { describe, expect, it } from 'vitest'
import { MINIGAME_TILT_TARGET_RADIANS } from './threeStateTilt'
import { TILT_TARGET_RADIANS } from './fusedTilt'
import { BASE_GRAVITY, TiltGravityController } from './tiltGravity'

const { Bodies, Engine, World } = Matter
const FRAME_MS = 16.666

const createDenseStack = () => {
  const engine = Engine.create()
  World.add(engine.world, [
    Bodies.rectangle(210, 652, 420, 24, { isStatic: true }),
    Bodies.rectangle(-12, 320, 24, 1280, { isStatic: true }),
    Bodies.rectangle(432, 320, 24, 1280, { isStatic: true }),
  ])
  const bodies = Array.from({ length: 42 }, (_, index) => {
    const row = Math.floor(index / 7)
    const column = index % 7
    return Bodies.circle(43.5 + column * 55.5, 604 - row * 50, 24, {
      density: 0.0016,
      friction: 0.24,
      frictionAir: 0.008,
      restitution: 0.12,
    })
  })
  World.add(engine.world, bodies)
  return { engine, bodies }
}

const centroid = (bodies: readonly Matter.Body[]) =>
  bodies.reduce((sum, body) => sum + body.position.x, 0) / bodies.length

const maximumCircleOverlap = (bodies: readonly Matter.Body[], radius: number) => {
  let maximum = 0
  for (let first = 0; first < bodies.length; first += 1) {
    for (let second = first + 1; second < bodies.length; second += 1) {
      const dx = bodies[first].position.x - bodies[second].position.x
      const dy = bodies[first].position.y - bodies[second].position.y
      maximum = Math.max(maximum, radius * 2 - Math.hypot(dx, dy))
    }
  }
  return maximum
}

const runDenseStack = (angle: number) => {
  const { engine, bodies } = createDenseStack()
  const controller = new TiltGravityController()
  controller.advance(0)
  for (let frame = 1; frame <= 300; frame += 1) Engine.update(engine, FRAME_MS)
  const before = centroid(bodies)

  controller.setTarget(angle, 300 * FRAME_MS)
  for (let frame = 301; frame <= 600; frame += 1) {
    const vector = controller.advance(frame * FRAME_MS)
    engine.gravity.x = vector.x
    engine.gravity.y = vector.y
    Engine.update(engine, FRAME_MS)
  }
  const displacement = centroid(bodies) - before
  for (const body of bodies) {
    expect(Number.isFinite(body.position.x)).toBe(true)
    expect(Number.isFinite(body.position.y)).toBe(true)
  }
  return displacement
}

describe('three-state gravity with real Matter bodies', () => {
  it('moves the same 42-bubble stack left and right symmetrically at fixed ±20°', () => {
    const left = runDenseStack(-TILT_TARGET_RADIANS)
    const right = runDenseStack(TILT_TARGET_RADIANS)

    expect(left).toBeLessThanOrEqual(-10)
    expect(right).toBeGreaterThanOrEqual(10)
    expect(Math.abs(Math.abs(left) - Math.abs(right))).toBeLessThan(3)
  })

  it('moves a dense stack both ways at the shared phone tilt strength', () => {
    const left = runDenseStack(-MINIGAME_TILT_TARGET_RADIANS)
    const right = runDenseStack(MINIGAME_TILT_TARGET_RADIANS)
    expect(left).toBeLessThan(-4)
    expect(right).toBeGreaterThan(4)
    expect(Math.abs(left + right)).toBeLessThan(3)
  })

  it('does not materially drift when the discrete state remains upright', () => {
    expect(Math.abs(runDenseStack(0))).toBeLessThan(1)
  })

  it('keeps gravity magnitude bounded during rapidly alternating targets', () => {
    const controller = new TiltGravityController()
    controller.advance(0)

    for (let frame = 1; frame <= 180; frame += 1) {
      const at = frame * FRAME_MS
      controller.setTarget(frame % 2 === 0 ? TILT_TARGET_RADIANS : -TILT_TARGET_RADIANS, at)
      const vector = controller.advance(at)
      expect(Math.hypot(vector.x, vector.y)).toBeCloseTo(BASE_GRAVITY, 8)
    }
  })

  it('keeps a 60-bubble stack below two pixels of overlap with two fixed substeps', () => {
    const engine = Engine.create()
    engine.positionIterations = 8
    World.add(engine.world, [
      Bodies.rectangle(210, 652, 420, 24, { isStatic: true }),
      Bodies.rectangle(-12, 320, 24, 1280, { isStatic: true }),
      Bodies.rectangle(432, 320, 24, 1280, { isStatic: true }),
    ])
    const radius = 24
    const bodies = Array.from({ length: 60 }, (_, index) => {
      const row = Math.floor(index / 7)
      const column = index % 7
      return Bodies.circle(43.5 + column * 55.5, 604 - row * 48, radius, {
        density: 0.0016,
        friction: 0.24,
        frictionAir: 0.008,
        restitution: 0.12,
      })
    })
    World.add(engine.world, bodies)

    for (let hostFrame = 0; hostFrame < 360; hostFrame += 1) {
      Engine.update(engine, 1000 / 60)
      Engine.update(engine, 1000 / 60)
    }

    for (const body of bodies) {
      expect(Number.isFinite(body.position.x)).toBe(true)
      expect(Number.isFinite(body.position.y)).toBe(true)
      expect(Number.isFinite(body.velocity.x)).toBe(true)
      expect(Number.isFinite(body.velocity.y)).toBe(true)
    }
    expect(maximumCircleOverlap(bodies, radius)).toBeLessThanOrEqual(2)
  })
})
