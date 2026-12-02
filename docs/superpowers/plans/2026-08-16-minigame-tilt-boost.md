# Mini-Game Tilt Boost Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give each accepted mini-game tilt direction a 20° initial push for 500ms before returning to the existing sustained 15° tilt.

**Architecture:** Extend `TiltGravityController` with an optional initial target that expires into its sustained target using frame-rate-independent segmented smoothing. Pass that optional target through `BubbleStarEngine`, and configure it only at the WeChat Mini Game composition boundary; PWA callers retain the existing two-argument behavior.

**Tech Stack:** TypeScript, Vitest, Matter.js, Vite WeChat Mini Game build

## Global Constraints

- Mini-game entry and exit thresholds remain exactly `±12°` and `±8°`.
- Initial boost is exactly `±20°` for 500ms; sustained tilt remains exactly `±15°`.
- Existing 80ms gravity smoothing and 20° shared clamp remain unchanged.
- The boost never retriggers for repeated samples in the same three-state direction.
- Upright, pause, hide, game over, destroy, timestamp regression, and explicit reset clear the boost.
- PWA behavior, friction, air resistance, sleeping, collision iterations, rendering, and vertical drop compensation remain unchanged.

---

### Task 1: Add an expiring initial target to the gravity controller

**Files:**

- Modify: `src/game/tiltGravity.ts`
- Test: `src/game/tiltGravity.test.ts`

**Interfaces:**

- Consumes: existing `TiltGravityController.setTarget(tiltRadians: number, now: number): boolean`
- Produces: `TiltGravityController.setTarget(tiltRadians: number, now: number, initialTiltRadians?: number): boolean`
- Produces: exported `TILT_BOOST_MS = 500`

- [ ] **Step 1: Write failing controller tests**

Add tests using literal 15° and20° fixtures:

```ts
it('uses an optional 20 degree initial target for 500ms then settles to 15 degrees', () => {
  const controller = new TiltGravityController()
  controller.advance(0)
  expect(controller.setTarget(radians(15), 0, radians(20))).toBe(true)

  const atBoundary = controller.advance(TILT_BOOST_MS)
  expect(atBoundary.x).toBeCloseTo(
    BASE_GRAVITY * Math.sin(radians(20) * (1 - Math.exp(-TILT_BOOST_MS / TILT_SMOOTHING_MS))),
    8,
  )
  const settled = controller.advance(5_000)
  expect(settled.x).toBeCloseTo(BASE_GRAVITY * Math.sin(radians(15)), 8)
})

it('integrates across the boost boundary independently of frame intervals', () => {
  const run = (steps: readonly number[]) => {
    const controller = new TiltGravityController()
    controller.advance(0)
    controller.setTarget(radians(15), 0, radians(20))
    let vector = controller.advance(0)
    for (const at of steps) vector = controller.advance(at)
    return vector
  }
  const incremental = run([250, 500, 750])
  const singleStep = run([750])
  expect(incremental.x).toBeCloseTo(singleStep.x, 8)
  expect(incremental.y).toBeCloseTo(singleStep.y, 8)
})

it('replaces and clears an active initial target', () => {
  const controller = new TiltGravityController()
  controller.advance(0)
  controller.setTarget(radians(15), 0, radians(20))
  controller.advance(200)
  controller.setTarget(radians(-15), 200, radians(-20))
  expect(controller.advance(700).x).toBeLessThan(0)
  expect(controller.reset()).toEqual({ x: 0, y: BASE_GRAVITY })
  expect(controller.advance(5_000)).toEqual({ x: 0, y: BASE_GRAVITY })
})

it('rejects an invalid optional initial target without changing the current target', () => {
  const controller = new TiltGravityController()
  controller.advance(0)
  controller.setTarget(radians(15), 0)
  expect(controller.setTarget(radians(-15), 10, Number.NaN)).toBe(false)
  expect(controller.advance(5_000).x).toBeGreaterThan(0)
})
```

- [ ] **Step 2: Run the focused test and confirm RED**

Run: `npx vitest run src/game/tiltGravity.test.ts --maxWorkers=1`

Expected: FAIL because `TILT_BOOST_MS` and the third `setTarget` argument do not exist and the controller cannot expire an initial target.

- [ ] **Step 3: Implement segmented smoothing**

In `tiltGravity.ts`:

```ts
export const TILT_BOOST_MS = 500

private sustainedAngle = 0
private initialAngle: number | null = null
private initialUntil: number | null = null

setTarget(tiltRadians: number, now: number, initialTiltRadians?: number): boolean {
  if (
    !Number.isFinite(tiltRadians)
    || !Number.isFinite(now)
    || (initialTiltRadians !== undefined && !Number.isFinite(initialTiltRadians))
  ) return false
  if (
    (this.lastAdvancedAt !== null && now < this.lastAdvancedAt)
    || (this.lastSampleAt !== null && now < this.lastSampleAt)
  ) this.reset()
  this.sustainedAngle = clampAngle(tiltRadians)
  this.initialAngle = initialTiltRadians === undefined ? null : clampAngle(initialTiltRadians)
  this.initialUntil = this.initialAngle === null ? null : now + TILT_BOOST_MS
  this.lastSampleAt = now
  return true
}
```

Refactor `advance(now)` to integrate from `lastAdvancedAt` to `min(now, initialUntil)` toward `initialAngle`, then integrate the remainder toward `sustainedAngle`. Use the existing exponential formula in a private `advanceAngle(targetAngle, elapsed)` method. Clear `initialAngle` and `initialUntil` after crossing the boundary. `reset()` clears all three target fields.

- [ ] **Step 4: Run focused controller tests and confirm GREEN**

Run: `npx vitest run src/game/tiltGravity.test.ts --maxWorkers=1`

Expected: all controller tests pass.

---

### Task 2: Pass the optional boost through the engine without extra wakes

**Files:**

- Modify: `src/game/BubbleStarEngine.ts`
- Test: `src/game/BubbleStarEngine.test.ts`
- Test: `src/game/BubbleStarSleepingMatter.test.ts`

**Interfaces:**

- Consumes: `TiltGravityController.setTarget(tiltRadians, now, initialTiltRadians?)`
- Produces: `BubbleStarEnginePort.setGravityTilt(tiltRadians: number, realNow: number, initialTiltRadians?: number): boolean`

- [ ] **Step 1: Write failing engine and Matter tests**

Update the port signature and add an engine test that calls:

```ts
expect(engine.setGravityTilt(radians(15), 0, radians(20))).toBe(true)
engine.step(500)
expect(Math.atan2(matterEngine.gravity.x, matterEngine.gravity.y)).toBeGreaterThan(radians(19))
engine.step(5_000)
expect(Math.atan2(matterEngine.gravity.x, matterEngine.gravity.y)).toBeCloseTo(radians(15), 2)
```

Extend the production-material Matter helper to compare a steady15° run with a15° sustained/20° initial run at500ms. Assert that the boosted stack moves at least four design pixels farther in the intended direction at500ms, later has zero awake bodies, and retains the existing overlap ceiling of three pixels.

- [ ] **Step 2: Run focused engine tests and confirm RED**

Run: `npx vitest run src/game/BubbleStarEngine.test.ts src/game/BubbleStarSleepingMatter.test.ts --maxWorkers=1`

Expected: FAIL because `BubbleStarEngine` does not forward the optional initial target.

- [ ] **Step 3: Forward the optional target**

Change both the port and implementation signature:

```ts
setGravityTilt(
  tiltRadians: number,
  realNow: number,
  initialTiltRadians?: number,
): boolean
```

Forward all three values to `this.tiltGravity.setTarget(...)`. Continue deriving `gravityTiltState` from the sustained `tiltRadians`, so expiry from20° to15° does not wake bodies a second time. Do not add timers or body iteration.

- [ ] **Step 4: Run focused engine tests and confirm GREEN**

Run: `npx vitest run src/game/BubbleStarEngine.test.ts src/game/BubbleStarSleepingMatter.test.ts --maxWorkers=1`

Expected: all focused engine and real-Matter tests pass.

---

### Task 3: Configure the boost only for the WeChat Mini Game

**Files:**

- Modify: `src/minigame/threeStateTilt.ts`
- Modify: `src/minigame/startMiniGame.ts`
- Test: `src/minigame/startMiniGame.test.ts`
- Verify: `src/game/BubbleStarGame.test.ts`

**Interfaces:**

- Consumes: `BubbleStarEnginePort.setGravityTilt(tiltRadians, realNow, initialTiltRadians?)`
- Produces: `MINIGAME_TILT_INITIAL_RADIANS = 20 * Math.PI / 180`

- [ ] **Step 1: Write failing mini-game composition assertions**

Keep mapper expectations at sustained15°. Change the start composition expectations to require:

```ts
expect(setGravityTilt).toHaveBeenNthCalledWith(
  1,
  15 * Math.PI / 180,
  123,
  20 * Math.PI / 180,
)
expect(setGravityTilt).toHaveBeenNthCalledWith(2, 0, 1_123, undefined)
expect(setGravityTilt).toHaveBeenNthCalledWith(
  3,
  -15 * Math.PI / 180,
  456,
  -20 * Math.PI / 180,
)
```

- [ ] **Step 2: Run the composition test and confirm RED**

Run: `npx vitest run src/minigame/startMiniGame.test.ts --maxWorkers=1`

Expected: FAIL because the composition currently forwards only the sustained target and timestamp.

- [ ] **Step 3: Add the mini-game-only initial target**

Export the20° constant from `threeStateTilt.ts`. In `startMiniGame.ts`, compute an initial target only for nonzero tilt:

```ts
const initialTilt = tiltRadians === 0
  ? undefined
  : Math.sign(tiltRadians) * MINIGAME_TILT_INITIAL_RADIANS
return currentEngine?.setGravityTilt(tiltRadians, at, initialTilt)
```

Do not change `ThreeStateTiltMapper`, `WxTiltInput`, PWA hooks, or sensor thresholds.

- [ ] **Step 4: Run mini-game and PWA forwarding tests**

Run: `npx vitest run src/minigame/startMiniGame.test.ts src/minigame/threeStateTilt.test.ts src/game/BubbleStarGame.test.ts --maxWorkers=1`

Expected: all tests pass; PWA/shared game expectations remain two-argument calls.

---

### Task 4: Verify and prepare the true-device build

**Files:**

- Verify only; do not commit implementation until true-device acceptance.

**Interfaces:**

- Consumes: all behavior from Tasks1–3
- Produces: `dist/minigame` true-device test artifact

- [ ] **Step 1: Run the complete automated verification**

Run:

```powershell
npm run test:minigame
npm test
npm run build:minigame
git diff --check
```

Expected: all tests and type checks pass, the mini-game bundle is produced, and the diff has no whitespace errors.

- [ ] **Step 2: Inspect scope**

Run: `git status --short` and `git diff --stat`.

Expected: only the approved controller, engine, mini-game composition, and their tests are changed; no debug overlay or unrelated files are present.

- [ ] **Step 3: Hand off true-device acceptance**

Ask the user to test `dist/minigame` with sparse and dense boards, checking initial movement, held-side speed, direction changes, upright return, vertical drops, pause/resume, restart, and iOS/Android direction. Leave implementation uncommitted until the user approves the feel.
