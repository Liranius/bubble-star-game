import Matter from 'matter-js'
import { describe, expect, it } from 'vitest'
import { BASE_GRAVITY, TILT_MAX_RADIANS, TiltGravityController } from './tiltGravity'

const { Bodies, Engine, World } = Matter

it('moves a dense stack toward the low side without escaping or changing gravity magnitude', () => {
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
  for (let frame = 0; frame < 240; frame += 1) Engine.update(engine, 1000 / 60)
  const before = bodies.reduce((sum, body) => sum + body.position.x, 0) / bodies.length

  const controller = new TiltGravityController()
  controller.advance(0)
  for (let frame = 1; frame <= 120; frame += 1) {
    const at = frame * 1000 / 60
    controller.setTarget(TILT_MAX_RADIANS, at) // Simulate continuing sensor samples.
    const vector = controller.advance(at)
    engine.gravity.x = vector.x
    engine.gravity.y = vector.y
    Engine.update(engine, 1000 / 60)
  }

  const after = bodies.reduce((sum, body) => sum + body.position.x, 0) / bodies.length
  expect(after - before).toBeGreaterThanOrEqual(10)
  expect(Math.hypot(engine.gravity.x, engine.gravity.y)).toBeCloseTo(BASE_GRAVITY, 8)
  for (const body of bodies) {
    expect(Number.isFinite(body.position.x)).toBe(true)
    expect(Number.isFinite(body.position.y)).toBe(true)
    expect(Number.isFinite(body.velocity.x)).toBe(true)
    expect(body.position.x).toBeGreaterThanOrEqual(23)
    expect(body.position.x).toBeLessThanOrEqual(397)
  }
})
