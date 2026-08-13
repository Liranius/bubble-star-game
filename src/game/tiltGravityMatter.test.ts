import Matter from 'matter-js'
import { expect, it } from 'vitest'
import { BASE_GRAVITY, TILT_MAX_RADIANS, TiltGravityController } from './tiltGravity'

const { Bodies, Engine, World } = Matter
const FRAME_MS = 1000 / 60

const createDenseStack = () => {
  const engine = Engine.create()
  engine.gravity.y = BASE_GRAVITY
  World.add(engine.world, [
    Bodies.rectangle(210, 652, 420, 24, { isStatic: true }),
    Bodies.rectangle(-12, 320, 24, 1280, { isStatic: true }),
    Bodies.rectangle(432, 320, 24, 1280, { isStatic: true }),
  ])
  const bodies = Array.from({ length: 20 }, (_, index) => Bodies.circle(
    80 + (index % 5) * 65,
    300 + Math.floor(index / 5) * 52,
    24,
    { density: 0.0016, friction: 0.24, frictionAir: 0.008, restitution: 0.12 },
  ))
  World.add(engine.world, bodies)
  return { engine, bodies }
}

const expectFiniteAndContained = (
  bodies: readonly Matter.Body[],
): void => {
  for (const body of bodies) {
    expect(Number.isFinite(body.position.x)).toBe(true)
    expect(Number.isFinite(body.position.y)).toBe(true)
    expect(Number.isFinite(body.velocity.x)).toBe(true)
    expect(Number.isFinite(body.velocity.y)).toBe(true)
    expect(body.position.x).toBeGreaterThanOrEqual(23)
    expect(body.position.x).toBeLessThanOrEqual(397)
  }
}

it('moves a dense stack toward the low side, then returns upright after sensor loss', () => {
  const { engine, bodies } = createDenseStack()
  for (let frame = 0; frame < 240; frame += 1) Engine.update(engine, FRAME_MS)
  const before = bodies.reduce((sum, body) => sum + body.position.x, 0) / bodies.length

  const controller = new TiltGravityController()
  controller.advance(0)
  for (let frame = 1; frame <= 120; frame += 1) {
    const at = frame * FRAME_MS
    controller.setTarget(TILT_MAX_RADIANS, at) // Simulate continuing sensor samples.
    const vector = controller.advance(at)
    engine.gravity.x = vector.x
    engine.gravity.y = vector.y
    Engine.update(engine, FRAME_MS)
  }

  const after = bodies.reduce((sum, body) => sum + body.position.x, 0) / bodies.length
  expect(after - before).toBeGreaterThanOrEqual(10)
  expect(Math.hypot(engine.gravity.x, engine.gravity.y)).toBeCloseTo(BASE_GRAVITY, 8)
  expectFiniteAndContained(bodies)

  // Stop delivering samples, cross the 500ms stale boundary, and allow the
  // same smoothing path plus real Matter bodies to settle upright.
  for (let frame = 121; frame <= 360; frame += 1) {
    const vector = controller.advance(frame * FRAME_MS)
    engine.gravity.x = vector.x
    engine.gravity.y = vector.y
    Engine.update(engine, FRAME_MS)
  }

  expect(engine.gravity.x).toBeCloseTo(0, 8)
  expect(engine.gravity.y).toBeCloseTo(BASE_GRAVITY, 8)
  expectFiniteAndContained(bodies)
})

it('keeps real Matter gravity bounded during rapidly alternating targets', () => {
  const { engine, bodies } = createDenseStack()
  const controller = new TiltGravityController()
  controller.advance(0)

  for (let frame = 1; frame <= 180; frame += 1) {
    const at = frame * FRAME_MS
    controller.setTarget(frame % 2 === 0 ? TILT_MAX_RADIANS : -TILT_MAX_RADIANS, at)
    const vector = controller.advance(at)
    engine.gravity.x = vector.x
    engine.gravity.y = vector.y
    expect(Math.hypot(engine.gravity.x, engine.gravity.y)).toBeCloseTo(BASE_GRAVITY, 8)
    Engine.update(engine, FRAME_MS)
  }

  expectFiniteAndContained(bodies)
})
