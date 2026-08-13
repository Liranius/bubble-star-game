# WeChat Mini Game Static Three-State Tilt Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the WeChat Mini Game hold a correct left/upright/right gravity state from static device posture without requiring motion, shaking, or a live gyroscope stream.

**Architecture:** Add a Mini Game-only absolute-angle mapper and a 120ms gravity-vector fallback filter. `WxTiltInput` uses WeChat device-motion `gamma` first, falls back once to the accelerometer only when startup fails, and retains the last state until lifecycle teardown; the shared PWA fusion code remains untouched.

**Tech Stack:** TypeScript, Vitest, WeChat Mini Game device-motion and accelerometer APIs, existing `BubbleStarEngine` tilt port.

## Global Constraints

- Device-motion entry thresholds are exactly `gamma <= -5°` and `gamma >= +5°`.
- An active left/right state exits only when `-3° < gamma < +3°`.
- Mini Game outputs are exactly `-15°`, `0°`, and `+15°` in radians.
- Accelerometer fallback uses a first-order, timestamp-based low-pass filter with a `120ms` time constant; its first valid sample initializes the filter directly.
- Absence of later sensor events must never force upright; reset only on hide, settings pause, game over, restart/session teardown, disable, destroy, or failure of both signal paths.
- Do not start or consume the gyroscope in the Mini Game tilt path.
- Do not change `src/game/fusedTilt.ts`, `src/hooks/useDeviceTilt.ts`, browser/PWA behavior, Matter material values, game rules, dependencies, or upload state.

## File Structure

- Create `src/minigame/threeStateTilt.ts`: pure three-state angle mapping and filtered accelerometer-to-angle conversion.
- Create `src/minigame/threeStateTilt.test.ts`: exact threshold, hysteresis, filtering, invalid-input, and reset coverage.
- Modify `src/minigame/wxApi.ts`: expose device-motion APIs and remove unused Mini Game gyroscope methods.
- Modify `src/minigame/WxTiltInput.ts`: device-motion-first lifecycle adapter with one accelerometer fallback.
- Modify `src/minigame/WxTiltInput.test.ts`: adapter startup, state retention, fallback, cleanup, and generation-race coverage.
- Modify `src/minigame/startMiniGame.test.ts`: composition-level direction and lifecycle assertions using `gamma`.

---

### Task 1: Pure Mini Game Three-State Mapper and Gravity Fallback Filter

**Files:**
- Create: `src/minigame/threeStateTilt.ts`
- Create: `src/minigame/threeStateTilt.test.ts`

**Interfaces:**
- Produces: `MINIGAME_TILT_ENTRY_RADIANS`, `MINIGAME_TILT_EXIT_RADIANS`, `MINIGAME_TILT_TARGET_RADIANS`, `GRAVITY_FILTER_TIME_CONSTANT_MS`.
- Produces: `type MiniGameTiltState = 'left' | 'upright' | 'right'`.
- Produces: `interface MiniGameTiltResult { angle: number; state: MiniGameTiltState; changed: boolean }`.
- Produces: `ThreeStateTiltMapper.pushAngle(angleRadians: number): MiniGameTiltResult` and `reset(): void`.
- Produces: `GravityAngleFilter.push(sample: GravitySample, at: number): number | null` and `reset(): void`.

- [ ] **Step 1: Write failing exact-threshold and hysteresis tests**

Create `src/minigame/threeStateTilt.test.ts` with the following cases:

```ts
import { describe, expect, it } from 'vitest'
import {
  GRAVITY_FILTER_TIME_CONSTANT_MS,
  MINIGAME_TILT_TARGET_RADIANS,
  GravityAngleFilter,
  ThreeStateTiltMapper,
} from './threeStateTilt'

const radians = (degrees: number) => degrees * Math.PI / 180

describe('ThreeStateTiltMapper', () => {
  it.each([
    [-5, 'left', -15, true],
    [-4.999, 'upright', 0, false],
    [4.999, 'upright', 0, false],
    [5, 'right', 15, true],
  ] as const)('maps %s° to %s at a fixed %s° target', (input, state, target, changed) => {
    const mapper = new ThreeStateTiltMapper()
    expect(mapper.pushAngle(radians(input))).toEqual({
      angle: radians(target),
      state,
      changed,
    })
  })

  it('holds a side through the dead band and exits only strictly inside ±3°', () => {
    const mapper = new ThreeStateTiltMapper()
    expect(mapper.pushAngle(radians(-6)).state).toBe('left')
    expect(mapper.pushAngle(radians(-3))).toMatchObject({ state: 'left', changed: false })
    expect(mapper.pushAngle(radians(0))).toMatchObject({ state: 'upright', changed: true })
    expect(mapper.pushAngle(radians(6))).toMatchObject({ state: 'right', changed: true })
    expect(mapper.pushAngle(radians(3))).toMatchObject({ state: 'right', changed: false })
    expect(mapper.pushAngle(radians(2.999))).toMatchObject({ state: 'upright', changed: true })
  })

  it('switches directly to the opposite side and ignores invalid angles', () => {
    const mapper = new ThreeStateTiltMapper()
    expect(mapper.pushAngle(radians(-6)).angle).toBe(-MINIGAME_TILT_TARGET_RADIANS)
    expect(mapper.pushAngle(radians(6))).toEqual({
      angle: MINIGAME_TILT_TARGET_RADIANS,
      state: 'right',
      changed: true,
    })
    expect(mapper.pushAngle(Number.NaN)).toMatchObject({ state: 'right', changed: false })
  })
})

describe('GravityAngleFilter', () => {
  const gravity = (degrees: number) => ({
    x: Math.sin(radians(degrees)),
    y: Math.cos(radians(degrees)),
    z: 0,
  })

  it('uses the first valid gravity vector directly', () => {
    const filter = new GravityAngleFilter()
    expect(filter.push(gravity(-6), 100)).toBeCloseTo(radians(-6), 10)
  })

  it('applies the 120ms elapsed-time response to later vectors', () => {
    const filter = new GravityAngleFilter()
    filter.push(gravity(6), 0)
    expect(GRAVITY_FILTER_TIME_CONSTANT_MS).toBe(120)
    const alpha = 1 - Math.exp(-120 / GRAVITY_FILTER_TIME_CONSTANT_MS)
    const expectedX = gravity(6).x + (gravity(0).x - gravity(6).x) * alpha
    const expectedY = gravity(6).y + (gravity(0).y - gravity(6).y) * alpha
    expect(filter.push(gravity(0), 120)).toBeCloseTo(Math.atan2(expectedX, expectedY), 10)
  })

  it('rejects non-finite and near-zero vectors without moving filter time', () => {
    const filter = new GravityAngleFilter()
    expect(filter.push({ x: 0, y: 0, z: 0 }, 0)).toBeNull()
    expect(filter.push({ x: Number.NaN, y: 1, z: 0 }, 10)).toBeNull()
    expect(filter.push(gravity(6), 20)).toBeCloseTo(radians(6), 10)
  })

  it('reinitializes from a valid sample after timestamp regression or reset', () => {
    const filter = new GravityAngleFilter()
    filter.push(gravity(6), 100)
    expect(filter.push(gravity(-6), 90)).toBeCloseTo(radians(-6), 10)
    filter.reset()
    expect(filter.push(gravity(4), 200)).toBeCloseTo(radians(4), 10)
  })
})
```

- [ ] **Step 2: Run the new test and verify the module is missing**

Run:

```powershell
npx vitest run src/minigame/threeStateTilt.test.ts
```

Expected: FAIL because `./threeStateTilt` does not exist.

- [ ] **Step 3: Implement the pure mapper and filter**

Create `src/minigame/threeStateTilt.ts` with these constants and state transitions:

```ts
export const MINIGAME_TILT_ENTRY_RADIANS = 5 * Math.PI / 180
export const MINIGAME_TILT_EXIT_RADIANS = 3 * Math.PI / 180
export const MINIGAME_TILT_TARGET_RADIANS = 15 * Math.PI / 180
export const GRAVITY_FILTER_TIME_CONSTANT_MS = 120

const ANGLE_EPSILON = 1e-12
const MIN_VECTOR_LENGTH = 1e-6

export type MiniGameTiltState = 'left' | 'upright' | 'right'

export interface MiniGameTiltResult {
  angle: number
  state: MiniGameTiltState
  changed: boolean
}

export interface GravitySample {
  x?: number | null
  y?: number | null
  z?: number | null
}

const targetFor = (state: MiniGameTiltState): number => {
  if (state === 'left') return -MINIGAME_TILT_TARGET_RADIANS
  if (state === 'right') return MINIGAME_TILT_TARGET_RADIANS
  return 0
}

export class ThreeStateTiltMapper {
  private state: MiniGameTiltState = 'upright'

  pushAngle(angleRadians: number): MiniGameTiltResult {
    if (!Number.isFinite(angleRadians)) return this.result(false)
    let next = this.state
    if (angleRadians <= -MINIGAME_TILT_ENTRY_RADIANS + ANGLE_EPSILON) next = 'left'
    else if (angleRadians >= MINIGAME_TILT_ENTRY_RADIANS - ANGLE_EPSILON) next = 'right'
    else if (
      angleRadians > -MINIGAME_TILT_EXIT_RADIANS
      && angleRadians < MINIGAME_TILT_EXIT_RADIANS
    ) next = 'upright'
    const changed = next !== this.state
    this.state = next
    return this.result(changed)
  }

  reset(): void {
    this.state = 'upright'
  }

  private result(changed: boolean): MiniGameTiltResult {
    return { angle: targetFor(this.state), state: this.state, changed }
  }
}

export class GravityAngleFilter {
  private x = 0
  private y = 0
  private z = 0
  private lastAt: number | null = null

  push(sample: GravitySample, at: number): number | null {
    const values = [sample.x, sample.y, sample.z]
    if (!Number.isFinite(at) || !values.every(value => (
      typeof value === 'number' && Number.isFinite(value)
    ))) return null
    const x = Number(sample.x)
    const y = Number(sample.y)
    const z = Number(sample.z)
    if (Math.hypot(x, y, z) < MIN_VECTOR_LENGTH || Math.hypot(x, y) < MIN_VECTOR_LENGTH) {
      return null
    }
    if (this.lastAt === null || at < this.lastAt) {
      this.x = x
      this.y = y
      this.z = z
    } else {
      const alpha = 1 - Math.exp(-(at - this.lastAt) / GRAVITY_FILTER_TIME_CONSTANT_MS)
      this.x += (x - this.x) * alpha
      this.y += (y - this.y) * alpha
      this.z += (z - this.z) * alpha
    }
    this.lastAt = at
    return Math.atan2(this.x, this.y)
  }

  reset(): void {
    this.x = 0
    this.y = 0
    this.z = 0
    this.lastAt = null
  }
}
```

- [ ] **Step 4: Run the focused tests**

Run:

```powershell
npx vitest run src/minigame/threeStateTilt.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit the pure mapping unit**

```powershell
git add src/minigame/threeStateTilt.ts src/minigame/threeStateTilt.test.ts
git commit -m "feat: add static minigame tilt mapping"
```

---

### Task 2: Device-Motion-First WeChat Adapter

**Files:**
- Modify: `src/minigame/wxApi.ts:3-31`
- Modify: `src/minigame/WxTiltInput.ts:1-137`
- Modify: `src/minigame/WxTiltInput.test.ts:1-311`

**Interfaces:**
- Consumes: `ThreeStateTiltMapper` and `GravityAngleFilter` from Task 1.
- Produces: unchanged public constructor `new WxTiltInput(wxApi, onTilt, onReset, now?)` and unchanged `setEnabled(enabled)` / `destroy()` methods.
- Consumes from WeChat: `startDeviceMotionListening`, `stopDeviceMotionListening`, `onDeviceMotionChange`, `offDeviceMotionChange`; accelerometer methods are fallback-only.

- [ ] **Step 1: Replace adapter tests with device-motion-first failures**

Change the mock to expose device motion and fallback accelerometer methods, while retaining four gyro spies only to prove they are unused:

```ts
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
```

Add focused tests with these assertions:

```ts
it('uses gamma as an absolute pose and emits fixed ±15° state changes', () => {
  const { raw, wxApi } = createWxMock()
  let now = 123
  const onTilt = vi.fn()
  const input = new WxTiltInput(wxApi, onTilt, vi.fn(), () => now)
  input.setEnabled(true)
  const sample = raw.onDeviceMotionChange.mock.calls[0][0]
  sample({ alpha: 0, beta: 0, gamma: radians(-6) })
  now = 456
  sample({ alpha: 0, beta: 0, gamma: radians(6) })
  expect(onTilt.mock.calls).toEqual([
    [-radians(15), 123],
    [radians(15), 456],
  ])
  expect(raw.startDeviceMotionListening).toHaveBeenCalledWith(
    expect.objectContaining({ interval: 'game' }),
  )
  expect(raw.startAccelerometer).not.toHaveBeenCalled()
  expect(raw.startGyroscope).not.toHaveBeenCalled()
})

it('holds a single static side sample beyond two seconds', () => {
  vi.useFakeTimers()
  const { raw, wxApi } = createWxMock()
  const onTilt = vi.fn()
  const input = new WxTiltInput(wxApi, onTilt, vi.fn(), () => Date.now())
  input.setEnabled(true)
  raw.onDeviceMotionChange.mock.calls[0][0]({ gamma: radians(-6) })
  vi.advanceTimersByTime(2_100)
  expect(onTilt.mock.calls.map(([angle]) => angle)).toEqual([-radians(15)])
})

it('falls back exactly once after device-motion startup failure', () => {
  const { raw, wxApi } = createWxMock()
  raw.startDeviceMotionListening.mockImplementationOnce(options => options.fail())
  const onTilt = vi.fn()
  const input = new WxTiltInput(wxApi, onTilt, vi.fn(), () => 100)
  input.setEnabled(true)
  expect(raw.offDeviceMotionChange).toHaveBeenCalledWith(
    raw.onDeviceMotionChange.mock.calls[0][0],
  )
  expect(raw.startAccelerometer).toHaveBeenCalledOnce()
  raw.onAccelerometerChange.mock.calls[0][0](WX_GRAVITY.left6)
  expect(onTilt.mock.calls[0][0]).toBeCloseTo(-radians(15), 10)
})

it('cleans both failed sources and resets once without failing game startup', () => {
  const { raw, wxApi } = createWxMock()
  raw.startDeviceMotionListening.mockImplementationOnce(options => options.fail())
  raw.startAccelerometer.mockImplementationOnce(options => options.fail())
  const onReset = vi.fn()
  const input = new WxTiltInput(wxApi, vi.fn(), onReset)
  expect(() => input.setEnabled(true)).not.toThrow()
  expect(raw.stopDeviceMotionListening).toHaveBeenCalledOnce()
  expect(raw.stopAccelerometer).toHaveBeenCalledOnce()
  expect(onReset).toHaveBeenCalledOnce()
})
```

Retain and update the existing idempotence, exact-listener, synchronous-throw, cleanup-throw, destroy, and stale-generation tests. Delete tests that assert gyro prediction or the 500ms stale reset. Add an explicit check that repeated `fail` callbacks do not start fallback twice.

- [ ] **Step 2: Run adapter tests and verify the old accelerometer/gyro path fails**

Run:

```powershell
npx vitest run src/minigame/WxTiltInput.test.ts
```

Expected: FAIL because device-motion APIs are absent from `WxApi` and the old adapter starts accelerometer plus gyroscope.

- [ ] **Step 3: Update the WeChat API surface**

In `src/minigame/wxApi.ts`, add these methods to `WxApiMethod`:

```ts
  | 'startDeviceMotionListening'
  | 'stopDeviceMotionListening'
  | 'onDeviceMotionChange'
  | 'offDeviceMotionChange'
```

Remove these four members from `WxApiMethod`:

```ts
  | 'startGyroscope'
  | 'stopGyroscope'
  | 'onGyroscopeChange'
  | 'offGyroscopeChange'
```

- [ ] **Step 4: Rewrite `WxTiltInput` around one primary source and one fallback**

Use these exact state fields and handlers; there must be no timeout field and no gyro field:

```ts
private enabled = false
private destroyed = false
private enableGeneration = 0
private deviceMotionListening = false
private accelerometerListening = false
private fallbackStarted = false
private readonly mapper = new ThreeStateTiltMapper()
private readonly gravityFilter = new GravityAngleFilter()

private readonly handleDeviceMotion = (sample: { gamma?: number | null }): void => {
  if (!this.enabled || this.destroyed || !this.deviceMotionListening) return
  if (typeof sample.gamma !== 'number' || !Number.isFinite(sample.gamma)) return
  this.emitAngle(sample.gamma, this.now())
}

private readonly handleAcceleration = (sample: { x: number; y: number; z: number }): void => {
  if (!this.enabled || this.destroyed || !this.accelerometerListening) return
  const at = this.now()
  const angle = this.gravityFilter.push(sample, at)
  if (angle !== null) this.emitAngle(angle, at)
}

private emitAngle(angle: number, at: number): void {
  const result = this.mapper.pushAngle(angle)
  if (result.changed) this.onTilt(result.angle, at)
}
```

Implement `setEnabled(true)` in this order:

1. Increment `enableGeneration`, mark enabled, reset `fallbackStarted`, mapper, and filter.
2. Register the exact `handleDeviceMotion` object and set `deviceMotionListening = true`.
3. Call `startDeviceMotionListening({ interval: 'game', fail: () => startFallback(generation) })`.
4. A synchronous registration/start exception calls `startFallback(generation)` after best-effort primary cleanup.

Implement `startFallback(generation)` so it returns unless the generation is current, input is enabled, input is not destroyed, and `fallbackStarted` is false. It then marks fallback started, removes/stops device motion, registers `handleAcceleration`, and calls `startAccelerometer({ interval: 'game', fail: () => failSession(generation) })`. Synchronous accelerometer exceptions call the same `failSession`.

Implement `disable()` and `failSession()` with this exact cleanup contract:

```ts
private resetState(): void {
  this.mapper.reset()
  this.gravityFilter.reset()
}
```

- Increment generation before cleanup so delayed callbacks are inert.
- Remove a listener only when its corresponding listening flag is true, passing the exact registered callback.
- Stop each source best-effort and clear its flag before invoking external callbacks.
- `disable()` and current-session dual failure call `onReset()` exactly once for a live enabled session.
- `setEnabled(false)` and `destroy()` remain idempotent.
- No code path schedules `setTimeout`, calls `advance()` without a sensor event, or mentions gyroscope APIs.

- [ ] **Step 5: Run the focused adapter and mapper tests**

Run:

```powershell
npx vitest run src/minigame/threeStateTilt.test.ts src/minigame/WxTiltInput.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit the adapter replacement**

```powershell
git add src/minigame/wxApi.ts src/minigame/WxTiltInput.ts src/minigame/WxTiltInput.test.ts
git commit -m "fix: hold static minigame tilt posture"
```

---

### Task 3: Runtime Composition and Lifecycle Regression

**Files:**
- Modify: `src/minigame/startMiniGame.test.ts:13-205`
- Verify unchanged: `src/minigame/startMiniGame.ts:14-68`
- Verify unchanged: `src/minigame/MiniGameApp.ts:153-160, 265-272, 315-326`

**Interfaces:**
- Consumes: unchanged `WxTiltInput` public API from Task 2.
- Verifies: the existing `MiniGameApp.setTiltEnabled` lifecycle disables input on hide, settings, game over, restart teardown, and destroy.

- [ ] **Step 1: Change the runtime harness and direction expectations**

Replace gyro methods in `createWxHarness()` with device-motion methods:

```ts
startDeviceMotionListening: vi.fn(),
stopDeviceMotionListening: vi.fn(),
onDeviceMotionChange: vi.fn(),
offDeviceMotionChange: vi.fn(),
```

Change the startup assertion to:

```ts
expect(raw.startDeviceMotionListening).toHaveBeenCalledWith(
  expect.objectContaining({ interval: 'game' }),
)
expect(raw.startAccelerometer).not.toHaveBeenCalled()
```

Change the restart routing samples and expectations to:

```ts
raw.onDeviceMotionChange.mock.calls[0][0]({ gamma: -6 * Math.PI / 180 })
expect(setGravityTilt).toHaveBeenNthCalledWith(1, -15 * Math.PI / 180, 123)

raw.onDeviceMotionChange.mock.calls.at(-1)![0]({ gamma: 6 * Math.PI / 180 })
expect(setGravityTilt).toHaveBeenNthCalledWith(2, 15 * Math.PI / 180, 456)
```

Update destroy assertions to require exact device-motion listener cleanup and one `stopDeviceMotionListening()` call. Keep the existing assertion that `resetGravityTilt()` occurs before engine destruction.

- [ ] **Step 2: Run composition tests**

Run:

```powershell
npx vitest run src/minigame/startMiniGame.test.ts src/minigame/MiniGameApp.test.ts
```

Expected: PASS without modifying `startMiniGame.ts` or `MiniGameApp.ts`; if either production file must change, stop and reconcile the lifecycle change against the approved design before proceeding.

- [ ] **Step 3: Prove the PWA fusion path did not change**

Run:

```powershell
npx vitest run src/game/fusedTilt.test.ts src/hooks/useDeviceTilt.test.tsx
```

Expected: PASS with `src/game/fusedTilt.ts` and `src/hooks/useDeviceTilt.ts` absent from `git diff --name-only`.

- [ ] **Step 4: Commit the runtime coverage**

```powershell
git add src/minigame/startMiniGame.test.ts
git commit -m "test: verify minigame static tilt lifecycle"
```

---

### Task 4: Tilt Verification Gate

**Files:**
- Verify: all files changed in Tasks 1-3

**Interfaces:**
- Produces: a clean, buildable Mini Game tilt change ready for the independent performance plan.

- [ ] **Step 1: Run Mini Game source tests**

```powershell
npx vitest run src/minigame
```

Expected: all Mini Game source tests PASS.

- [ ] **Step 2: Run all Web tests**

```powershell
npm test
```

Expected: all tests PASS, including unchanged browser tilt tests.

- [ ] **Step 3: Run both production builds**

```powershell
npm run build
npm run build:minigame
```

Expected: both builds complete successfully; do not run `npm run upload:minigame`.

- [ ] **Step 4: Inspect scope and whitespace**

```powershell
git diff --check
git status --short
git diff --name-only 915572e..HEAD
```

Expected: only the design amendment, this plan, and the six tilt implementation/test files listed above appear; no PWA source, game material, credentials, release configuration, or user main-worktree files appear.

- [ ] **Step 5: Commit any verification-only test adjustment, if one was required**

Only when a test fixture—not production behavior—needed a final correction:

```powershell
git add src/minigame
git commit -m "test: complete minigame tilt verification"
```

If no file changed during verification, do not create an empty commit.
