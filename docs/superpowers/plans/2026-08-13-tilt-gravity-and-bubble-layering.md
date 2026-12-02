# Tilt Gravity and Bubble Layering Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace one-shot shake impulses with continuous, cross-platform tilt gravity and render every bubble glow behind every bubble entity without changing entity or collision radii.

**Architecture:** A shared `tiltGravity.ts` module converts device-gravity samples into a dead-zoned, capped tilt angle and advances a time-based smoothed gravity vector. `BubbleStarEngine` owns that controller so stale-input recovery happens on the existing physics frame loop, while PWA and WeChat adapters only handle permission, lifecycle, coordinate direction, and the correct clock. Bubble rendering is split into reusable glow and entity passes; the board renders all glows first and all entities second.

**Tech Stack:** TypeScript, React, Matter.js, Canvas 2D, WeChat Mini Game APIs, Vitest, Node test runner, Vite.

## Global Constraints

- Fixed physical zero: portrait screen top pointing vertically upward; never calibrate from the player's current grip.
- Dead zone: exactly `5°` on each side.
- Maximum control angle: exactly `30°` on each side; larger tilts must not increase gravity.
- Base Matter gravity magnitude remains exactly `1.05`.
- Map `5°..30°` continuously to effective `0°..30°`; no force jump at the dead-zone boundary.
- Low-pass time constant: exactly `120ms`, using `alpha = 1 - exp(-elapsedMs / 120)`.
- Valid-sample timeout: exactly `500ms`; after that, target zero tilt and use the same smoothing path to return upright.
- PWA tilt timestamps must use `performance.now()` because `BubbleStarGame.step()` uses the performance clock. WeChat tilt timestamps must use the existing injected `Date.now`-style dependency because `MiniGameApp.step()` uses that clock.
- Right edge down means positive game gravity X; left edge down means negative game gravity X on both hosts.
- Tilt gravity completely replaces shake detection and `Body.applyForce()` rearrangement. Do not keep a hidden shake fallback.
- No new calibration UI, setting, label, icon, sound, vibration, telemetry, or raw sensor logging.
- Matter collision radius and bubble entity-film radius both remain exactly `getStarTier(star.tier).radius`.
- Bubble glow radius remains exactly `radius * 1.12`; do not clip it to the entity and do not shrink the entity or collision body.
- For board stars, every glow paint must occur before the first entity-film paint. Preview/pipe stars may continue using the composed single-star entry point.
- PWA and WeChat must share tilt math, engine gravity behavior, board physics, and bubble drawing code.
- Preserve current motion-permission timing, WeChat listener identity, startup-failure cleanup, settings/background/game-over/restart lifecycle behavior, touch controls, scoring, merging, generation, and audio.
- Do not read or print `.env.local`, `WECHAT_MINIGAME_APP_ID`, private keys, or any credential value. Do not run `npm run upload:minigame`.

---

## File Structure

- `src/game/tiltGravity.ts`: shared sample-to-angle mapping and time-based gravity controller; no browser or WeChat dependencies.
- `src/game/tiltGravity.test.ts`: exact math, boundary, smoothing, timeout, invalid-input, and time-regression tests.
- `src/game/tiltGravityMatter.test.ts`: real Matter.js dense-stack response and containment tests.
- `src/game/BubbleStarEngine.ts`: owns the shared controller and writes `engine.gravity.x/y` before physics updates.
- `src/game/BubbleStarGame.ts` and `src/components/GameCanvas.tsx`: forward tilt targets/reset calls using the PWA performance clock.
- `src/hooks/useDeviceTilt.ts`: PWA permission and `devicemotion` adapter using only `accelerationIncludingGravity`.
- `src/minigame/WxTiltInput.ts`: WeChat accelerometer adapter with current enable/disable/failure semantics.
- `src/game/starDrawing.ts`: separate glow and entity drawing entry points plus the existing composed entry point.
- `src/game/BubbleStarBoardRenderer.ts`: global two-pass drawing for physical board stars.
- Old `shakeDetection`, `shakePhysics`, `useDeviceShake`, and `WxShakeInput` files are deleted after both hosts migrate.

---

### Task 1: Shared tilt mapping, smoothing, and real-Matter behavior

**Files:**

- Create: `src/game/tiltGravity.ts`
- Create: `src/game/tiltGravity.test.ts`
- Create: `src/game/tiltGravityMatter.test.ts`

**Interfaces:**

- Produces:

```ts
export interface DeviceGravitySample {
  x?: number | null
  y?: number | null
  z?: number | null
}

export interface GravityVector {
  x: number
  y: number
}

export type TiltXDirection = -1 | 1

export const BASE_GRAVITY = 1.05
export const TILT_DEAD_ZONE_RADIANS = 5 * Math.PI / 180
export const TILT_MAX_RADIANS = 30 * Math.PI / 180
export const TILT_SMOOTHING_MS = 120
export const TILT_STALE_MS = 500

export const mapGravitySampleToTilt: (
  sample: DeviceGravitySample,
  xDirection?: TiltXDirection,
) => number | null

export class TiltGravityController {
  setTarget(tiltRadians: number, now: number): boolean
  advance(now: number): GravityVector
  reset(): GravityVector
}
```

- `mapGravitySampleToTilt()` returns an effective angle in `[-TILT_MAX_RADIANS, TILT_MAX_RADIANS]`, after applying the continuous dead-zone mapping.
- `TiltGravityController` accepts only finite angles and timestamps, clamps angles defensively, ignores invalid targets without refreshing staleness, resets on timestamp regression, and always returns a vector with magnitude `BASE_GRAVITY`.
- Later tasks consume these exact names and signatures.

- [ ] **Step 1: Write failing mapping tests**

Create `src/game/tiltGravity.test.ts` with helpers and exact boundary cases:

```ts
import { describe, expect, it } from 'vitest'
import {
  BASE_GRAVITY,
  TILT_MAX_RADIANS,
  mapGravitySampleToTilt,
} from './tiltGravity'

const radians = (degrees: number) => degrees * Math.PI / 180
const gravitySample = (degrees: number) => ({
  x: Math.sin(radians(degrees)) * 9.80665,
  y: Math.cos(radians(degrees)) * 9.80665,
  z: 0,
})

describe('mapGravitySampleToTilt', () => {
  it.each([
    [0, 0],
    [5, 0],
    [-5, 0],
    [17.5, 15],
    [-17.5, -15],
    [30, 30],
    [-30, -30],
    [45, 30],
    [-45, -30],
  ])('maps %s° to an effective %s°', (input, expected) => {
    expect(mapGravitySampleToTilt(gravitySample(input)))
      .toBeCloseTo(radians(expected), 6)
  })

  it('supports an explicit host x-axis direction adapter', () => {
    expect(mapGravitySampleToTilt(gravitySample(30), -1))
      .toBeCloseTo(-TILT_MAX_RADIANS, 6)
  })

  it.each([
    [{ x: null, y: 1, z: 0 }],
    [{ x: 0, y: Number.NaN, z: 0 }],
    [{ x: 0, y: 1, z: undefined }],
    [{ x: 0, y: -1, z: 0 }],
    [{ x: 0.01, y: 0.01, z: 9.8 }],
  ])('rejects unreliable sample %#', sample => {
    expect(mapGravitySampleToTilt(sample)).toBeNull()
  })

  it('keeps the declared base gravity unchanged', () => {
    expect(BASE_GRAVITY).toBe(1.05)
  })
})
```

The screen-plane reliability check must reject samples when `hypot(x, y) / hypot(x, y, z) < 0.2`, and reject `y <= 0` so an upside-down device cannot be interpreted as a full right tilt.

- [ ] **Step 2: Run mapping tests and verify RED**

Run:

```powershell
npm exec vitest run -- src/game/tiltGravity.test.ts
```

Expected: FAIL because `src/game/tiltGravity.ts` does not exist.

- [ ] **Step 3: Implement exact sample mapping**

Create `src/game/tiltGravity.ts` with these constants and mapping logic:

```ts
export const BASE_GRAVITY = 1.05
export const TILT_DEAD_ZONE_RADIANS = 5 * Math.PI / 180
export const TILT_MAX_RADIANS = 30 * Math.PI / 180
export const TILT_SMOOTHING_MS = 120
export const TILT_STALE_MS = 500

const MIN_SCREEN_PLANE_RATIO = 0.2

export interface DeviceGravitySample {
  x?: number | null
  y?: number | null
  z?: number | null
}

export interface GravityVector {
  x: number
  y: number
}

export type TiltXDirection = -1 | 1

export const mapGravitySampleToTilt = (
  sample: DeviceGravitySample,
  xDirection: TiltXDirection = 1,
): number | null => {
  const values = [sample.x, sample.y, sample.z]
  if (!values.every(value => typeof value === 'number' && Number.isFinite(value))) return null
  const x = Number(sample.x) * xDirection
  const y = Number(sample.y)
  const z = Number(sample.z)
  const magnitude = Math.hypot(x, y, z)
  const screenPlane = Math.hypot(x, y)
  if (magnitude === 0 || y <= 0 || screenPlane / magnitude < MIN_SCREEN_PLANE_RATIO) return null

  const raw = Math.atan2(x, y)
  const progress = Math.min(
    1,
    Math.max(
      0,
      (Math.abs(raw) - TILT_DEAD_ZONE_RADIANS)
        / (TILT_MAX_RADIANS - TILT_DEAD_ZONE_RADIANS),
    ),
  )
  return Math.sign(raw) * progress * TILT_MAX_RADIANS
}
```

- [ ] **Step 4: Write failing controller tests**

Extend `src/game/tiltGravity.test.ts`:

```ts
import {
  TILT_SMOOTHING_MS,
  TILT_STALE_MS,
  TiltGravityController,
} from './tiltGravity'

const expectMagnitude = (vector: { x: number; y: number }) => {
  expect(Math.hypot(vector.x, vector.y)).toBeCloseTo(BASE_GRAVITY, 8)
}

describe('TiltGravityController', () => {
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

  it('smoothly returns upright after exactly 500ms without a valid target', () => {
    const controller = new TiltGravityController()
    controller.advance(0)
    controller.setTarget(TILT_MAX_RADIANS, 0)
    const tilted = controller.advance(499)
    const returning = controller.advance(TILT_STALE_MS + TILT_SMOOTHING_MS)
    expect(tilted.x).toBeGreaterThan(0)
    expect(returning.x).toBeGreaterThanOrEqual(0)
    expect(returning.x).toBeLessThan(tilted.x)
    expectMagnitude(returning)
  })

  it('ignores invalid targets without refreshing the 500ms deadline', () => {
    const controller = new TiltGravityController()
    controller.advance(0)
    controller.setTarget(TILT_MAX_RADIANS, 0)
    expect(controller.setTarget(Number.NaN, 490)).toBe(false)
    const beforeReturn = controller.advance(499)
    const afterReturn = controller.advance(620)
    expect(afterReturn.x).toBeLessThan(beforeReturn.x)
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
```

- [ ] **Step 5: Run controller tests and verify RED**

Run the same focused command. Expected: mapping tests pass; controller tests FAIL because the class is missing.

- [ ] **Step 6: Implement the controller**

Add a stateful class to `tiltGravity.ts`:

```ts
const vectorFor = (angle: number): GravityVector => ({
  x: BASE_GRAVITY * Math.sin(angle),
  y: BASE_GRAVITY * Math.cos(angle),
})

export class TiltGravityController {
  private currentAngle = 0
  private targetAngle = 0
  private lastAdvancedAt: number | null = null
  private lastSampleAt: number | null = null

  setTarget(tiltRadians: number, now: number): boolean {
    if (!Number.isFinite(tiltRadians) || !Number.isFinite(now)) return false
    if (
      (this.lastAdvancedAt !== null && now < this.lastAdvancedAt)
      || (this.lastSampleAt !== null && now < this.lastSampleAt)
    ) this.reset()
    this.targetAngle = Math.min(TILT_MAX_RADIANS, Math.max(-TILT_MAX_RADIANS, tiltRadians))
    this.lastSampleAt = now
    return true
  }

  advance(now: number): GravityVector {
    if (!Number.isFinite(now)) return vectorFor(this.currentAngle)
    if (this.lastAdvancedAt !== null && now < this.lastAdvancedAt) return this.reset()
    if (this.lastAdvancedAt === null) {
      this.lastAdvancedAt = now
      return vectorFor(this.currentAngle)
    }
    const elapsed = now - this.lastAdvancedAt
    this.lastAdvancedAt = now
    const target = this.lastSampleAt !== null && now - this.lastSampleAt < TILT_STALE_MS
      ? this.targetAngle
      : 0
    const alpha = 1 - Math.exp(-elapsed / TILT_SMOOTHING_MS)
    this.currentAngle += (target - this.currentAngle) * alpha
    return vectorFor(this.currentAngle)
  }

  reset(): GravityVector {
    this.currentAngle = 0
    this.targetAngle = 0
    this.lastAdvancedAt = null
    this.lastSampleAt = null
    return vectorFor(0)
  }
}
```

- [ ] **Step 7: Run unit tests and verify GREEN**

Run:

```powershell
npm exec vitest run -- src/game/tiltGravity.test.ts
```

Expected: all mapping/controller tests PASS.

- [ ] **Step 8: Add a failing real-Matter dense-stack test**

Create `src/game/tiltGravityMatter.test.ts` without mocking `matter-js`. Use the existing board geometry and star material:

```ts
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
```

- [ ] **Step 9: Run the real-Matter test and verify GREEN**

Run:

```powershell
npm exec vitest run -- src/game/tiltGravity.test.ts src/game/tiltGravityMatter.test.ts
```

Expected: both files PASS; the dense stack centroid moves at least 10 design pixels while body state remains finite and wall-contained within Matter's one-pixel contact tolerance.

- [ ] **Step 10: Commit Task 1**

```powershell
git add -- src/game/tiltGravity.ts src/game/tiltGravity.test.ts src/game/tiltGravityMatter.test.ts
git diff --cached --check
git commit -m "feat: add shared tilt gravity controller"
```

---

### Task 2: Integrate continuous gravity into the shared engine and PWA game surface

**Files:**

- Modify: `src/game/BubbleStarEngine.ts`
- Modify: `src/game/BubbleStarEngine.test.ts`
- Modify: `src/game/BubbleStarGame.ts`
- Modify: `src/game/BubbleStarGame.test.ts`
- Modify: `src/components/GameCanvas.tsx`
- Modify: `src/components/GameCanvas.test.tsx`

**Interfaces:**

- Consumes: `TiltGravityController`, `GravityVector`, and `BASE_GRAVITY` from Task 1.
- Produces these additions while temporarily preserving the old `shake()` API until both hosts migrate:

```ts
// BubbleStarEnginePort and BubbleStarEngine
setGravityTilt(tiltRadians: number, realNow: number): boolean
resetGravityTilt(): void

// BubbleStarGame and GameCanvasHandle
setGravityTilt(tiltRadians: number, realNow?: number): boolean
resetGravityTilt(): void
```

- `BubbleStarGame.setGravityTilt()` defaults `realNow` to `performance.now()`; tests may inject an explicit value.

- [ ] **Step 1: Write failing engine gravity tests**

In `src/game/BubbleStarEngine.test.ts`, add tests that use the existing Matter mock and expose the mock engine's `gravity` object:

```ts
it('smooths a tilt target into the Matter world gravity before updating', () => {
  const { engine, matterEngine } = startEngine({ now: 0 })
  expect(engine.setGravityTilt(Math.PI / 6, 0)).toBe(true)
  engine.step(120)
  expect(matterEngine.gravity.x).toBeGreaterThan(0)
  expect(matterEngine.gravity.y).toBeLessThan(1.05)
  expect(Math.hypot(matterEngine.gravity.x, matterEngine.gravity.y)).toBeCloseTo(1.05)
  expect(matter.api.Engine.update).toHaveBeenCalled()
})

it('rejects tilt updates outside the active lifecycle', () => {
  const engine = createEngine()
  expect(engine.setGravityTilt(Math.PI / 6, 0)).toBe(false)
  engine.start(0)
  engine.setPaused(true, 1)
  expect(engine.setGravityTilt(Math.PI / 6, 2)).toBe(false)
  engine.setPaused(false, 3)
  engine.destroy()
  expect(engine.setGravityTilt(Math.PI / 6, 4)).toBe(false)
})

it('resets horizontal gravity immediately on pause and explicit reset', () => {
  const { engine, matterEngine } = startEngine({ now: 0 })
  engine.setGravityTilt(Math.PI / 6, 0)
  engine.step(120)
  expect(matterEngine.gravity.x).toBeGreaterThan(0)
  engine.setPaused(true, 121)
  expect(matterEngine.gravity).toMatchObject({ x: 0, y: 1.05 })
  engine.setPaused(false, 122)
  engine.setGravityTilt(-Math.PI / 6, 122)
  engine.step(242)
  engine.resetGravityTilt()
  expect(matterEngine.gravity).toMatchObject({ x: 0, y: 1.05 })
})
```

Extend the existing game-over test to assert the mock gravity is `{ x: 0, y: 1.05 }` immediately after danger triggers game over.

- [ ] **Step 2: Run engine tests and verify RED**

```powershell
npm exec vitest run -- src/game/BubbleStarEngine.test.ts
```

Expected: FAIL because the tilt methods and controller integration do not exist.

- [ ] **Step 3: Add the controller to `BubbleStarEngine`**

Make these changes:

```ts
import {
  BASE_GRAVITY,
  TiltGravityController,
  type GravityVector,
} from './tiltGravity'

private readonly tiltGravity = new TiltGravityController()

private applyGravity(vector: GravityVector): void {
  if (!this.engine) return
  this.engine.gravity.x = vector.x
  this.engine.gravity.y = vector.y
}

setGravityTilt(tiltRadians: number, realNow: number): boolean {
  if (!this.engine || this.destroyed || this.gameOver || this.paused) return false
  return this.tiltGravity.setTarget(tiltRadians, realNow)
}

resetGravityTilt(): void {
  this.applyGravity(this.tiltGravity.reset())
}
```

In `start()`, initialize both axes explicitly:

```ts
engine.gravity.x = 0
engine.gravity.y = BASE_GRAVITY
this.tiltGravity.reset()
this.tiltGravity.advance(realNow)
```

In `step(realNow)`, immediately before `Engine.update`, call:

```ts
this.applyGravity(this.tiltGravity.advance(realNow))
```

Call `resetGravityTilt()` immediately when pausing, when game over is set, and before clearing the engine during destroy. Unpausing starts upright until a new valid sample arrives.

- [ ] **Step 4: Run engine tests and verify GREEN**

```powershell
npm exec vitest run -- src/game/tiltGravity.test.ts src/game/tiltGravityMatter.test.ts src/game/BubbleStarEngine.test.ts
```

Expected: all PASS.

- [ ] **Step 5: Write failing forwarding tests for game and canvas**

Add to `src/game/BubbleStarGame.test.ts`:

```ts
it('forwards tilt targets and reset to the shared engine', () => {
  const game = startGame()
  expect(game.setGravityTilt(Math.PI / 6, 123)).toBe(true)
  expect(engine.setGravityTilt).toHaveBeenCalledWith(Math.PI / 6, 123)
  game.resetGravityTilt()
  expect(engine.resetGravityTilt).toHaveBeenCalledOnce()
})
```

Add to `src/components/GameCanvas.test.tsx`:

```ts
expect(ref.current?.setGravityTilt(Math.PI / 6, 123)).toBe(true)
expect(game.setGravityTilt).toHaveBeenCalledWith(Math.PI / 6, 123)
ref.current?.resetGravityTilt()
expect(game.resetGravityTilt).toHaveBeenCalledOnce()
```

Update local engine/game mocks with `setGravityTilt: vi.fn(() => true)` and `resetGravityTilt: vi.fn()`.

- [ ] **Step 6: Run forwarding tests and verify RED**

```powershell
npm exec vitest run -- src/game/BubbleStarGame.test.ts src/components/GameCanvas.test.tsx
```

Expected: FAIL because the forwarding methods do not exist.

- [ ] **Step 7: Implement game and canvas forwarding**

Add exact methods:

```ts
// BubbleStarGame
setGravityTilt(tiltRadians: number, realNow = performance.now()): boolean {
  return this.engine?.setGravityTilt(tiltRadians, realNow) ?? false
}

resetGravityTilt(): void {
  this.engine?.resetGravityTilt()
}

// GameCanvas useImperativeHandle
setGravityTilt: (tiltRadians, realNow) =>
  gameRef.current?.setGravityTilt(tiltRadians, realNow) ?? false,
resetGravityTilt: () => gameRef.current?.resetGravityTilt(),
```

Keep `shake()` only as a temporary compatibility method for Task 4 cleanup; do not call it from new code.

- [ ] **Step 8: Run shared engine/game/canvas tests and typecheck**

```powershell
npm exec vitest run -- src/game/tiltGravity.test.ts src/game/tiltGravityMatter.test.ts src/game/BubbleStarEngine.test.ts src/game/BubbleStarGame.test.ts src/components/GameCanvas.test.tsx
npm run typecheck:minigame
```

Expected: all PASS.

- [ ] **Step 9: Commit Task 2**

```powershell
git add -- src/game/BubbleStarEngine.ts src/game/BubbleStarEngine.test.ts src/game/BubbleStarGame.ts src/game/BubbleStarGame.test.ts src/components/GameCanvas.tsx src/components/GameCanvas.test.tsx
git diff --cached --check
git commit -m "feat: drive board physics with tilt gravity"
```

---

### Task 3: Migrate the PWA motion adapter from shake to tilt

**Files:**

- Create: `src/hooks/useDeviceTilt.ts`
- Create: `src/hooks/useDeviceTilt.test.tsx`
- Modify: `src/App.tsx`
- Modify: `src/App.test.tsx`
- Delete: `src/hooks/useDeviceShake.ts`
- Delete: `src/hooks/useDeviceShake.test.tsx`

**Interfaces:**

- Consumes: `mapGravitySampleToTilt()` and `DeviceGravitySample` from Task 1; `GameCanvasHandle.setGravityTilt/resetGravityTilt` from Task 2.
- Produces:

```ts
export type MotionPermissionStatus = 'idle' | 'granted' | 'denied' | 'unsupported'
export function requestDeviceMotionPermission(): Promise<MotionPermissionStatus>

interface UseDeviceTiltOptions {
  enabled: boolean
  onTilt: (tiltRadians: number, at: number) => void
  onReset: () => void
  onUnavailable?: () => void
}

export function useDeviceTilt(options: UseDeviceTiltOptions): void
```

- The hook must call `performance.now()` for every emitted tilt timestamp.

- [ ] **Step 1: Write the new PWA adapter tests before production code**

Create `src/hooks/useDeviceTilt.test.tsx` by retaining the existing permission/listener setup tests and replacing waveform cases with these contracts:

```ts
const motionEvent = (gravity: { x: number | null; y: number | null; z: number | null }) => {
  const event = new Event('devicemotion')
  Object.defineProperties(event, {
    acceleration: { value: { x: 99, y: 99, z: 99 } },
    accelerationIncludingGravity: { value: gravity },
  })
  return event
}

it('emits right and left tilt from accelerationIncludingGravity using the performance clock', () => {
  const onTilt = vi.fn()
  const onReset = vi.fn()
  const now = vi.spyOn(performance, 'now')
  renderHook(() => useDeviceTilt({ enabled: true, onTilt, onReset }))
  now.mockReturnValue(123)
  window.dispatchEvent(motionEvent({ x: 4.903325, y: 8.492809, z: 0 }))
  now.mockReturnValue(456)
  window.dispatchEvent(motionEvent({ x: -4.903325, y: 8.492809, z: 0 }))
  expect(onTilt.mock.calls[0][0]).toBeCloseTo(Math.PI / 6, 5)
  expect(onTilt.mock.calls[0][1]).toBe(123)
  expect(onTilt.mock.calls[1][0]).toBeCloseTo(-Math.PI / 6, 5)
  expect(onTilt.mock.calls[1][1]).toBe(456)
})

it('ignores direct acceleration and invalid gravity samples', () => {
  const onTilt = vi.fn()
  renderHook(() => useDeviceTilt({ enabled: true, onTilt, onReset: vi.fn() }))
  window.dispatchEvent(motionEvent({ x: null, y: 9.8, z: 0 }))
  expect(onTilt).not.toHaveBeenCalled()
})

it('resets on disable, cleanup, and synchronous listener failure', () => {
  const onReset = vi.fn()
  const view = renderHook(
    ({ enabled }) => useDeviceTilt({ enabled, onTilt: vi.fn(), onReset }),
    { initialProps: { enabled: true } },
  )
  view.rerender({ enabled: false })
  expect(onReset).toHaveBeenCalledOnce()
  view.rerender({ enabled: true })
  view.unmount()
  expect(onReset).toHaveBeenCalledTimes(2)
})

it('resets and reports unavailable when listener registration throws', () => {
  const onReset = vi.fn()
  const onUnavailable = vi.fn()
  const originalAdd = window.addEventListener.bind(window)
  vi.spyOn(window, 'addEventListener').mockImplementation((type, listener, options) => {
    if (type === 'devicemotion') throw new Error('motion registration blocked')
    return originalAdd(type, listener, options)
  })
  const remove = vi.spyOn(window, 'removeEventListener')
  expect(() => renderHook(() => useDeviceTilt({
    enabled: true,
    onTilt: vi.fn(),
    onReset,
    onUnavailable,
  }))).not.toThrow()
  expect(onReset).toHaveBeenCalledOnce()
  expect(onUnavailable).toHaveBeenCalledOnce()
  expect(remove).not.toHaveBeenCalledWith('devicemotion', expect.any(Function))
})
```

Copy the five current `requestDeviceMotionPermission` cases verbatim, changing only the import path. Add callback-freshness coverage by rerendering from a first `onTilt` mock to a second, dispatching one valid sample, and asserting only the second receives it. Mount two hook instances, dispatch one valid sample, and assert each receives exactly one callback. In the disable/unmount test above, also spy on `removeEventListener` and assert it receives the same function object previously passed to the `addEventListener('devicemotion', ...)` call.

- [ ] **Step 2: Run the new hook test and verify RED**

```powershell
npm exec vitest run -- src/hooks/useDeviceTilt.test.tsx
```

Expected: FAIL because `useDeviceTilt.ts` does not exist.

- [ ] **Step 3: Implement `useDeviceTilt`**

Copy only the permission and listener lifecycle structure from `useDeviceShake.ts`; replace detection with:

```ts
const handleMotion = (event: DeviceMotionEvent) => {
  const gravity = event.accelerationIncludingGravity
  const tilt = mapGravitySampleToTilt({
    x: gravity?.x,
    y: gravity?.y,
    z: gravity?.z,
  }, 1)
  if (tilt !== null) onTiltRef.current(tilt, performance.now())
}
```

On every enabled-to-disabled transition, effect cleanup, or listener-registration failure, call `onResetRef.current()` after removing/resetting local state. Do not set a timer; the shared engine owns 500ms staleness.

- [ ] **Step 4: Run hook tests and verify GREEN**

```powershell
npm exec vitest run -- src/hooks/useDeviceTilt.test.tsx
```

Expected: all permission, direction, invalid-data, callback, isolation, and cleanup tests PASS.

- [ ] **Step 5: Write failing App integration tests**

Update the hook mock in `src/App.test.tsx` to expose `useDeviceTilt`. Add a test that captures hook options and asserts:

```ts
act(() => options.onTilt(Math.PI / 6, 123))
expect(gameCanvas.setGravityTilt).toHaveBeenCalledWith(Math.PI / 6, 123)
act(() => options.onReset())
expect(gameCanvas.resetGravityTilt).toHaveBeenCalledOnce()
```

Keep the existing tests proving permission is requested from the start/first-drop user gesture and that settings, landscape, game over, and update dialogs disable motion input.

- [ ] **Step 6: Run App tests and verify RED**

```powershell
npm exec vitest run -- src/App.test.tsx
```

Expected: FAIL until `App.tsx` consumes the new hook and callbacks.

- [ ] **Step 7: Migrate `App.tsx` and remove the old PWA hook**

Replace the import and call:

```ts
useDeviceTilt({
  enabled: motionActive,
  onTilt: (tiltRadians, at) =>
    gameCanvasRef.current?.setGravityTilt(tiltRadians, at),
  onReset: () => gameCanvasRef.current?.resetGravityTilt(),
  onUnavailable: () => {
    motionStatusRef.current = 'unsupported'
    setMotionStatus('unsupported')
  },
})
```

Move `requestDeviceMotionPermission` and `MotionPermissionStatus` imports to `useDeviceTilt`. Delete `useDeviceShake.ts` and its old tests; do not retain aliases named shake.

- [ ] **Step 8: Run PWA-focused tests and Web type/build check**

```powershell
npm exec vitest run -- src/game/tiltGravity.test.ts src/hooks/useDeviceTilt.test.tsx src/App.test.tsx src/components/GameCanvas.test.tsx src/game/BubbleStarGame.test.ts
npm run build
```

Expected: all tests and Web build PASS.

- [ ] **Step 9: Commit Task 3**

```powershell
git add -- src/hooks/useDeviceTilt.ts src/hooks/useDeviceTilt.test.tsx src/hooks/useDeviceShake.ts src/hooks/useDeviceShake.test.tsx src/App.tsx src/App.test.tsx
git diff --cached --check
git commit -m "feat: control PWA gravity with phone tilt"
```

---

### Task 4: Migrate WeChat input and remove the shake system

**Files:**

- Create: `src/minigame/WxTiltInput.ts`
- Create: `src/minigame/WxTiltInput.test.ts`
- Modify: `src/minigame/startMiniGame.ts`
- Modify: `src/minigame/startMiniGame.test.ts`
- Modify: `src/minigame/MiniGameApp.ts`
- Modify: `src/minigame/MiniGameApp.test.ts`
- Modify: `src/minigame/game.test.ts`
- Modify: `src/game/BubbleStarEngine.ts`
- Modify: `src/game/BubbleStarEngine.test.ts`
- Modify: `src/game/BubbleStarGame.ts`
- Modify: `src/game/BubbleStarGame.test.ts`
- Modify: `src/components/GameCanvas.tsx`
- Modify: `src/components/GameCanvas.test.tsx`
- Delete: `src/minigame/WxShakeInput.ts`
- Delete: `src/minigame/WxShakeInput.test.ts`
- Delete: `src/game/shakeDetection.ts`
- Delete: `src/game/shakeDetection.test.ts`
- Delete: `src/game/shakePhysics.ts`
- Delete: `src/game/shakePhysics.test.ts`

**Interfaces:**

- Consumes: `mapGravitySampleToTilt()` from Task 1 and engine tilt methods from Task 2.
- Produces:

```ts
export class WxTiltInput {
  constructor(
    wxApi: Pick<WxApi,
      'onAccelerometerChange' | 'offAccelerometerChange'
      | 'startAccelerometer' | 'stopAccelerometer'>,
    onTilt: (tiltRadians: number, at: number) => void,
    onReset: () => void,
    now?: () => number,
  )
  setEnabled(enabled: boolean): void
  destroy(): void
}
```

- `MiniGameAppDependencies.setTiltEnabled(enabled: boolean): void` replaces `setShakeEnabled`.
- After this task, no production or test source may contain `ShakeDetector`, `ShakeCommand`, `applyShakeForce`, `.shake(`, `useDeviceShake`, `WxShakeInput`, or `setShakeEnabled`.

- [ ] **Step 1: Write failing `WxTiltInput` tests**

Create `src/minigame/WxTiltInput.test.ts` using the existing Wx mock harness:

```ts
it('emits shared right and left tilt with the injected WeChat clock', () => {
  let now = 123
  const onTilt = vi.fn()
  const onReset = vi.fn()
  const input = new WxTiltInput(wxApi, onTilt, onReset, () => now)
  input.setEnabled(true)
  const callback = raw.onAccelerometerChange.mock.calls[0][0]
  callback({ x: 0.5, y: Math.sqrt(0.75), z: 0 })
  now = 456
  callback({ x: -0.5, y: Math.sqrt(0.75), z: 0 })
  expect(onTilt.mock.calls[0][0]).toBeCloseTo(Math.PI / 6, 6)
  expect(onTilt.mock.calls[0][1]).toBe(123)
  expect(onTilt.mock.calls[1][0]).toBeCloseTo(-Math.PI / 6, 6)
  expect(onTilt.mock.calls[1][1]).toBe(456)
})

it('ignores invalid samples and resets when disabled', () => {
  const onTilt = vi.fn()
  const onReset = vi.fn()
  const input = new WxTiltInput(wxApi, onTilt, onReset)
  input.setEnabled(true)
  raw.onAccelerometerChange.mock.calls[0][0]({ x: 0.5, y: Number.NaN, z: 0 })
  expect(onTilt).not.toHaveBeenCalled()
  input.setEnabled(false)
  expect(onReset).toHaveBeenCalledOnce()
})
```

Port the existing tests for one active listener, same callback identity on `offAccelerometerChange`, re-enable generation, synchronous start errors, stale asynchronous failure callbacks, disable, and destroy. Every path that disables a live input must call `onReset`; a stale failure callback must do neither.

- [ ] **Step 2: Run the new adapter test and verify RED**

```powershell
npm exec vitest run -- src/minigame/WxTiltInput.test.ts
```

Expected: FAIL because `WxTiltInput.ts` does not exist.

- [ ] **Step 3: Implement `WxTiltInput`**

Start from the lifecycle structure of `WxShakeInput`, but replace detector ownership with direct shared mapping:

```ts
private readonly handleSample = (sample: { x: number; y: number; z: number }): void => {
  if (!this.enabled || this.destroyed) return
  const tilt = mapGravitySampleToTilt(sample, 1)
  if (tilt !== null) this.onTilt(tilt, this.now())
}
```

The `disable()` method must remove the exact registered callback, stop the accelerometer best-effort, and call `onReset()` once when transitioning from enabled to disabled. A startup failure for the current generation calls `disable()`; a stale failure does nothing.

- [ ] **Step 4: Run adapter tests and verify GREEN**

```powershell
npm exec vitest run -- src/minigame/WxTiltInput.test.ts
```

Expected: all PASS.

- [ ] **Step 5: Write failing mini-game wiring/lifecycle tests**

Update `src/minigame/startMiniGame.test.ts` to emit `{ x, y, z }` and assert `currentEngine.setGravityTilt(angle, timestamp)` receives the shared result. Assert disable/destroy calls `currentEngine.resetGravityTilt()` through the adapter reset callback.

Rename dependency expectations in `MiniGameApp.test.ts`:

```ts
expect(harness.setTiltEnabled.mock.calls).toEqual([
  [false],
  [true],
  [false],
])
```

Preserve the exact existing screen/settings/background/game-over/restart enable sequence; only the method name and semantic target change. Update `game.test.ts` raw-source checks to reference `WxTiltInput.ts` and reject old shake imports.

- [ ] **Step 6: Run mini-game wiring tests and verify RED**

```powershell
npm exec vitest run -- src/minigame/WxTiltInput.test.ts src/minigame/startMiniGame.test.ts src/minigame/MiniGameApp.test.ts src/minigame/game.test.ts
```

Expected: adapter tests pass; wiring tests FAIL until production names/callbacks migrate.

- [ ] **Step 7: Migrate mini-game wiring**

In `startMiniGame.ts`:

```ts
tilt = new WxTiltInput(
  wxApi,
  (tiltRadians, at) => currentEngine?.setGravityTilt(tiltRadians, at),
  () => currentEngine?.resetGravityTilt(),
)
```

Rename local fields and dependency methods from `shake`/`setShakeEnabled` to `tilt`/`setTiltEnabled` throughout `startMiniGame.ts` and `MiniGameApp.ts`. Keep all enable conditions unchanged.

- [ ] **Step 8: Remove the obsolete shake APIs and modules**

Delete `shakeDetection.ts`, `shakeDetection.test.ts`, `shakePhysics.ts`, and `shakePhysics.test.ts`. Remove from engine/game/canvas:

```ts
shake(direction: ShakeDirection, strength: number): boolean
```

Remove all `ShakeDirection`, `applyShakeForce`, and shake imports. Delete `WxShakeInput.ts` and its tests. Then run:

```powershell
rg -n "ShakeDetector|ShakeCommand|applyShakeForce|\.shake\(|useDeviceShake|WxShakeInput|setShakeEnabled" src tests
```

Expected: exit code `1` with no matches.

- [ ] **Step 9: Run all shared and mini-game focused tests**

```powershell
npm exec vitest run -- src/game/tiltGravity.test.ts src/game/tiltGravityMatter.test.ts src/game/BubbleStarEngine.test.ts src/game/BubbleStarGame.test.ts src/components/GameCanvas.test.tsx src/minigame/WxTiltInput.test.ts src/minigame/startMiniGame.test.ts src/minigame/MiniGameApp.test.ts src/minigame/game.test.ts
npm run typecheck:minigame
```

Expected: all PASS; no old shake symbol remains.

- [ ] **Step 10: Commit Task 4**

```powershell
git add -- src/game src/components/GameCanvas.tsx src/components/GameCanvas.test.tsx src/minigame
git diff --cached --check
git commit -m "feat: control mini game gravity with phone tilt"
```

Before committing, inspect `git diff --cached --name-only` and unstage any unrelated file. The commit must contain only the files listed in this task.

---

### Task 5: Render all bubble glows behind all bubble entities

**Files:**

- Modify: `src/game/starDrawing.ts`
- Modify: `src/game/starDrawing.test.ts`
- Modify: `src/game/BubbleStarBoardRenderer.ts`
- Modify: `src/game/BubbleStarBoardRenderer.test.ts`
- Modify: `src/minigame/MiniGameRenderer.test.ts`

**Interfaces:**

- Produces:

```ts
export function drawBubbleStarGlow(
  context: Canvas2D,
  x: number,
  y: number,
  star: StarKind,
  alpha?: number,
  scale?: number,
): void

export function drawBubbleStarEntity(
  context: Canvas2D,
  x: number,
  y: number,
  star: StarKind,
  angle: number,
  alpha?: number,
  scale?: number,
): void

export function drawBubbleStar(/* existing signature */): void
```

- `drawBubbleStar()` composes `drawBubbleStarGlow()` followed by `drawBubbleStarEntity()` for isolated preview/pipe use.
- The board renderer calls the two lower-level functions in global passes.

- [ ] **Step 1: Write failing single-star separation tests**

Extend `src/game/starDrawing.test.ts`:

```ts
it('keeps collision/entity radius unchanged and glow at 1.12 times radius', () => {
  const glow = createContext()
  drawBubbleStarGlow(glow.context, 10, 20, { color: 'coral', tier: 2 })
  expect(glow.context.arc).toHaveBeenCalledWith(0, 0, 38 * 1.12, 0, Math.PI * 2)

  const entity = createContext()
  drawBubbleStarEntity(entity.context, 10, 20, { color: 'coral', tier: 2 }, 0)
  expect(entity.context.arc).toHaveBeenCalledWith(0, 0, 38, 0, Math.PI * 2)
})

it('composes glow before entity for isolated stars', () => {
  const { context, log } = createContext()
  drawBubbleStar(context, 0, 0, { color: 'mint', tier: 1 }, 0)
  const fullCircles = log.filter(entry => entry.kind === 'arc' && entry.start === 0 && entry.end === Math.PI * 2)
  expect(fullCircles[0]).toMatchObject({ radius: 24 * 1.12 })
  expect(fullCircles[1]).toMatchObject({ radius: 24 })
})
```

Upgrade the recorded `arc` entry to include `x`, `y`, and `radius`. Preserve all current tests proving no full-circle stroke, two short reflection arcs, tier decoration, alpha/scale, and balanced save/restore.

- [ ] **Step 2: Run star drawing tests and verify RED**

```powershell
npm exec vitest run -- src/game/starDrawing.test.ts
```

Expected: FAIL because the two separated exports do not exist.

- [ ] **Step 3: Split glow and entity rendering without changing dimensions**

Refactor `starDrawing.ts` so each exported pass owns a balanced transform:

```ts
export const drawBubbleStarGlow = (
  context: Canvas2D,
  x: number,
  y: number,
  star: StarKind,
  alpha = 1,
  scale = 1,
): void => {
  const { radius } = getStarTier(star.tier)
  context.save()
  context.translate(x, y)
  context.scale(scale, scale)
  fillBubbleGlow(context, radius, alpha) // unchanged radius * 1.12
  context.restore()
}

export const drawBubbleStar = (...existingArguments): void => {
  drawBubbleStarGlow(context, x, y, star, alpha, scale)
  drawBubbleStarEntity(context, x, y, star, angle, alpha, scale)
}
```

Move `fillBubbleFilm`, ellipse, partial arcs, star body, tier highlight, and sparkles into `drawBubbleStarEntity`, with the same transform and visual constants they have now. Do not move `fillBubbleGlow` into the entity pass; do not add clipping; do not change either radius.

- [ ] **Step 4: Run star drawing tests and verify GREEN**

```powershell
npm exec vitest run -- src/game/starDrawing.test.ts
```

Expected: all old visual-contract tests and new radius/separation tests PASS.

- [ ] **Step 5: Write a failing board-wide paint-order test**

Extend `src/game/BubbleStarBoardRenderer.test.ts` with a game-over snapshot containing exactly two stars, tier 1 and tier 2, so no waiting preview is drawn. Make the context return tagged radial gradients and record the tag at each `fill()`:

```ts
interface TaggedGradient {
  kind: 'glow' | 'entity'
  outerRadius: number
  addColorStop(offset: number, color: string): void
}

const createLayerRecordingContext = () => {
  const radialPaints: Array<{ kind: 'glow' | 'entity'; outerRadius: number }> = []
  let currentFillStyle: string | object = ''
  const context = createRecordingContext()
  Object.defineProperty(context, 'fillStyle', {
    get: () => currentFillStyle,
    set: value => { currentFillStyle = value },
  })
  context.createRadialGradient = vi.fn((x0, y0, r0, _x1, _y1, r1) => ({
    kind: x0 === 0 && y0 === 0 && r0 === 0 ? 'glow' : 'entity',
    outerRadius: r1,
    addColorStop: vi.fn(),
  }) satisfies TaggedGradient)
  context.fill = vi.fn(() => {
    if (
      typeof currentFillStyle === 'object'
      && currentFillStyle !== null
      && 'kind' in currentFillStyle
      && 'outerRadius' in currentFillStyle
    ) {
      const gradient = currentFillStyle as TaggedGradient
      radialPaints.push({ kind: gradient.kind, outerRadius: gradient.outerRadius })
    }
  })
  return { context, radialPaints }
}

it('paints every board glow before the first bubble entity', () => {
  const { context, radialPaints } = createLayerRecordingContext()
  const state: BubbleStarSnapshot = {
    ...snapshot(),
    gameOver: true,
    stars: [
      { id: 1, x: 80, y: 400, angle: 0, star: { color: 'coral', tier: 1 } },
      { id: 2, x: 140, y: 400, angle: 0, star: { color: 'mint', tier: 2 } },
    ],
  }
  drawBubbleStarBoard(context, state)
  expect(radialPaints.slice(0, 4)).toEqual([
    { kind: 'glow', outerRadius: 24 * 1.12 },
    { kind: 'glow', outerRadius: 38 * 1.12 },
    { kind: 'entity', outerRadius: 24 },
    { kind: 'entity', outerRadius: 38 },
  ])
})
```

Classify a radial gradient as `glow` when its inner center/radius arguments are `(0, 0, 0)` and as `entity` when the inner center is offset. Store the gradient object assigned to `fillStyle`; when `fill()` occurs, append its tag and outer radius to `radialPaints`.

- [ ] **Step 6: Run board tests and verify RED**

```powershell
npm exec vitest run -- src/game/BubbleStarBoardRenderer.test.ts
```

Expected: FAIL with interleaved order `glow, entity, glow, entity`.

- [ ] **Step 7: Implement the board's global two-pass loop**

Precompute scaling once so both passes use identical state:

```ts
const renderStars = snapshot.stars.map(star => ({
  ...star,
  renderScale: star.scaleStartedAt === undefined
    ? 1
    : getSuccessorScale(star.scaleStartedAt, snapshot.now),
}))

for (const star of renderStars) {
  drawBubbleStarGlow(context, star.x, star.y, star.star, 1, star.renderScale)
}
for (const star of renderStars) {
  drawBubbleStarEntity(
    context,
    star.x,
    star.y,
    star.star,
    star.angle,
    1,
    star.renderScale,
  )
}
```

Keep the waiting preview's existing composed `drawBubbleStar()` call after the physical board entities. Keep effects and combo feedback ordering unchanged.

- [ ] **Step 8: Run shared and mini-game renderer tests**

```powershell
npm exec vitest run -- src/game/starDrawing.test.ts src/game/BubbleStarBoardRenderer.test.ts src/game/BubbleStarGame.test.ts src/minigame/MiniGameRenderer.test.ts
npm run typecheck:minigame
```

Expected: all PASS; both hosts still consume the shared board renderer.

- [ ] **Step 9: Commit Task 5**

```powershell
git add -- src/game/starDrawing.ts src/game/starDrawing.test.ts src/game/BubbleStarBoardRenderer.ts src/game/BubbleStarBoardRenderer.test.ts src/minigame/MiniGameRenderer.test.ts
git diff --cached --check
git commit -m "fix: layer bubble glows behind bubble entities"
```

---

### Task 6: Full verification and release artifacts

**Files:**

- Verify only. Modify production files only if a reproducible regression is first captured by a failing test and fixed in a separate commit.

**Interfaces:**

- Consumes all completed tasks.
- Produces verified PWA and configured WeChat build artifacts; never uploads.

- [ ] **Step 1: Confirm obsolete shake code is gone and scope is clean**

```powershell
rg -n "ShakeDetector|ShakeCommand|applyShakeForce|\.shake\(|useDeviceShake|WxShakeInput|setShakeEnabled" src tests
git diff --check
git status --short
git log --oneline --decorate -8
```

Expected: `rg` has no matches; diff check has no output; only planned commits/files are present. Preserve the user's existing `.gitignore`, deployment-document, screenshot, and `resume` changes without staging or modifying them.

- [ ] **Step 2: Run complete automated suites**

```powershell
npm test
npm run test:minigame
```

Expected: every runnable test passes. The existing Windows symbolic-link test may remain conditionally skipped; no new skip is allowed.

- [ ] **Step 3: Build and verify both hosts**

```powershell
npm run build
npm run verify:web-build
npm run build:minigame
npm run verify:minigame-build
```

Expected: all commands exit `0`. The mini-game commands report only `configured AppID`, never print its value, and do not report `touristappid` when the ignored `.env.local` is present.

- [ ] **Step 4: Record, but do not claim, real-device acceptance**

Hand the user this exact checklist for both PWA and WeChat real devices:

1. With the phone top physically upright, the stack does not continuously drift sideways.
2. Right edge down continuously moves the stack right; left edge down continuously moves it left; both hosts agree.
3. Hand jitter within about 5° causes no obvious movement; force stops increasing after about 30°.
4. A dense stack visibly changes shape, returns naturally upright, and never explodes or crosses a wall.
5. After 500ms sensor loss, settings, backgrounding, game over, or restart, no old sideways gravity remains.
6. Bubble entity edges remain tangent and never visually enter each other; external glows may blend across contact points.
7. Entity-film and collision sizes remain unchanged, and PWA/WeChat visuals match.

Do not run `npm run upload:minigame`. Do not claim these seven checks passed from CLI evidence.

- [ ] **Step 5: Request final whole-branch review**

Review the complete implementation range against:

- `docs/superpowers/specs/2026-08-13-tilt-gravity-and-bubble-layering-design.md`
- this plan
- the seven real-device acceptance items

Critical/Important findings must be fixed with RED/GREEN evidence and re-reviewed. Minor findings may be recorded for follow-up if they do not violate the approved specification.
