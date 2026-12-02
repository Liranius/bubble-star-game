# Mini Game Gravity-Vector Tilt Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the WeChat Mini Game reliably return to upright by using the static gravity vector as its primary posture signal with an 8° neutral boundary and 12° side-entry boundary.

**Architecture:** Keep the existing pure `ThreeStateTiltMapper` and `GravityAngleFilter`, but widen their state thresholds and reverse `WxTiltInput` source priority: normalized accelerometer gravity is primary, while `deviceMotion.gamma` is a startup-failure fallback. Preserve generation-based listener isolation and emit only the fixed `-15°`, `0°`, and `+15°` targets on actual state changes.

**Tech Stack:** TypeScript, WeChat Mini Game sensor APIs, Vitest, Matter.js integration tests.

## Global Constraints

- `|angle| <= 8°` enters `upright` and outputs `0°`.
- `angle <= -12°` enters `left`; `angle >= +12°` enters `right`.
- `8° < |angle| < 12°` retains the current state.
- Side targets remain exactly `±15°`; gravity strength and all Matter material values remain unchanged.
- Raw WeChat accelerometer X is negated once at the adapter boundary; left-down raw `x > 0` must move bubbles left.
- Static gravity is valid input; no motion magnitude, shake, or sample-change requirement may be added.
- Accelerometer is primary. `deviceMotion` starts only after accelerometer startup throws or calls `fail`, and it starts at most once per generation.
- Preserve lifecycle reset, exact-listener cleanup, stale-generation rejection, browser/PWA behavior, rendering, and performance work.
- Do not add dependencies or upload the Mini Game.

---

### Task 1: Widen the Pure Three-State Boundaries

**Files:**

- Modify: `src/minigame/threeStateTilt.ts:1-48`
- Modify: `src/minigame/threeStateTilt.test.ts:9-53`

**Interfaces:**

- Preserves: `ThreeStateTiltMapper.pushAngle(angleRadians: number): MiniGameTiltResult`.
- Changes: `MINIGAME_TILT_ENTRY_RADIANS` from 5° to 12°.
- Changes: `MINIGAME_TILT_EXIT_RADIANS` from 3° to 8°.
- Preserves: `MINIGAME_TILT_TARGET_RADIANS` at 15°.

- [ ] **Step 1: Replace the mapper boundary tests with the required 8°/12° behavior**

Use literal expected states and targets:

```ts
it.each([
  [-12, 'left', -15, true],
  [-11.999, 'upright', 0, false],
  [11.999, 'upright', 0, false],
  [12, 'right', 15, true],
] as const)('maps %s° to %s at a fixed %s° target', (input, state, target, changed) => {
  const mapper = new ThreeStateTiltMapper()
  expect(mapper.pushAngle(radians(input))).toEqual({
    angle: radians(target),
    state,
    changed,
  })
})

it('returns to upright at inclusive ±8° and holds between 8° and 12°', () => {
  const mapper = new ThreeStateTiltMapper()
  expect(mapper.pushAngle(radians(-13)).state).toBe('left')
  expect(mapper.pushAngle(radians(-8.001))).toMatchObject({ state: 'left', changed: false })
  expect(mapper.pushAngle(radians(-8))).toMatchObject({ state: 'upright', changed: true })
  expect(mapper.pushAngle(radians(13))).toMatchObject({ state: 'right', changed: true })
  expect(mapper.pushAngle(radians(8.001))).toMatchObject({ state: 'right', changed: false })
  expect(mapper.pushAngle(radians(8))).toMatchObject({ state: 'upright', changed: true })
})
```

Keep the opposite-side switch and invalid-angle test, changing its inputs from `±6°` to `±13°`.

- [ ] **Step 2: Run the mapper test and verify the new contract fails**

Run:

```powershell
npx vitest run src/minigame/threeStateTilt.test.ts
```

Expected: FAIL because the production mapper still enters at 5° and does not return at inclusive 8°.

- [ ] **Step 3: Implement the exact thresholds and inclusive neutral boundary**

Change the constants and neutral branch:

```ts
export const MINIGAME_TILT_ENTRY_RADIANS = 12 * Math.PI / 180
export const MINIGAME_TILT_EXIT_RADIANS = 8 * Math.PI / 180
export const MINIGAME_TILT_TARGET_RADIANS = 15 * Math.PI / 180

// Inside pushAngle, after the two entry checks:
else if (
  angleRadians >= -MINIGAME_TILT_EXIT_RADIANS
  && angleRadians <= MINIGAME_TILT_EXIT_RADIANS
) next = 'upright'
```

Do not alter `GravityAngleFilter` or target generation.

- [ ] **Step 4: Run the mapper and gravity-filter tests**

Run:

```powershell
npx vitest run src/minigame/threeStateTilt.test.ts
```

Expected: all tests PASS, including the unchanged 120ms filter cases.

- [ ] **Step 5: Commit the pure state-machine change**

```powershell
git add src/minigame/threeStateTilt.ts src/minigame/threeStateTilt.test.ts
git commit -m "fix: widen minigame upright tilt range"
```

---

### Task 2: Make Static Gravity the Primary Mini Game Signal

**Files:**

- Modify: `src/minigame/WxTiltInput.ts:4-169`
- Modify: `src/minigame/WxTiltInput.test.ts:1-390`
- Modify: `src/minigame/startMiniGame.test.ts:107-205`

**Interfaces:**

- Preserves: `new WxTiltInput(wxApi, onTilt, onReset, now?)` and `setEnabled(enabled: boolean): void`.
- Primary source: `wx.startAccelerometer({ interval: 'game' })` plus the exact callback registered with `onAccelerometerChange`.
- Fallback source: `wx.startDeviceMotionListening({ interval: 'game' })` only after primary startup failure.
- Preserves callback output: `onTilt(tiltRadians: number, at: number)` only when the three-state mapper changes state.

- [ ] **Step 1: Rewrite source-priority and real-coordinate tests first**

Make the primary-path test fail against the old implementation:

```ts
it('uses static gravity as the primary source and returns to upright without shaking', () => {
  const { raw, wxApi } = createWxMock()
  let now = 100
  const onTilt = vi.fn()
  const input = new WxTiltInput(wxApi, onTilt, vi.fn(), () => now)

  input.setEnabled(true)
  const sample = raw.onAccelerometerChange.mock.calls[0][0]
  sample({ x: Math.sin(radians(13)), y: Math.cos(radians(13)), z: 0 })
  now = 1_100
  sample({ x: 0, y: 1, z: 0 })

  expect(onTilt.mock.calls).toEqual([
    [-radians(15), 100],
    [0, 1_100],
  ])
  expect(raw.startAccelerometer).toHaveBeenCalledWith(
    expect.objectContaining({ interval: 'game' }),
  )
  expect(raw.startDeviceMotionListening).not.toHaveBeenCalled()
})
```

The raw positive-X sample represents the left edge down; the adapter's existing X negation must produce `-15°`.

Add the symmetric right test with raw `x = -Math.sin(radians(13))`, expecting `+15°`. Keep the two-second static-hold case on the primary accelerometer callback.

Replace the old device-motion-primary fallback test with:

```ts
it('falls back to device motion exactly once after accelerometer startup failure', () => {
  const { raw, wxApi } = createWxMock()
  raw.startAccelerometer.mockImplementationOnce(options => options.fail())
  const onTilt = vi.fn()
  const input = new WxTiltInput(wxApi, onTilt, vi.fn(), () => 100)

  input.setEnabled(true)
  expect(raw.offAccelerometerChange).toHaveBeenCalledWith(
    raw.onAccelerometerChange.mock.calls[0][0],
  )
  expect(raw.startDeviceMotionListening).toHaveBeenCalledOnce()
  raw.onDeviceMotionChange.mock.calls[0][0]({ gamma: radians(-13) })
  expect(onTilt.mock.calls).toEqual([[-radians(15), 100]])
})
```

Update cleanup, synchronous throw, double-failure, exact listener, stale generation, disable/re-enable, and destroy tests so their primary/fallback names and expected APIs follow the new order. Tests must still prove an old callback cannot mutate a new mapper session.

In `startMiniGame.test.ts`, expect the gameplay start to call `startAccelerometer`, not `startDeviceMotionListening`, and route this sequence through the real composition:

```ts
raw.onAccelerometerChange.mock.calls[0][0]({
  x: Math.sin(13 * Math.PI / 180),
  y: Math.cos(13 * Math.PI / 180),
  z: 0,
})
expect(setGravityTilt).toHaveBeenNthCalledWith(1, -15 * Math.PI / 180, 123)
```

After advancing the mocked time by 1,000ms, send `{ x: 0, y: 1, z: 0 }` and assert the next call is `setGravityTilt(0, now)` on the same engine.

- [ ] **Step 2: Run adapter and composition tests and verify priority failures**

Run:

```powershell
npx vitest run src/minigame/WxTiltInput.test.ts src/minigame/startMiniGame.test.ts
```

Expected: FAIL because `WxTiltInput` still registers device motion as primary and no primary accelerometer callback exists.

- [ ] **Step 3: Reverse the source startup order without changing public APIs**

In `setEnabled(true)`, register the generation-captured acceleration listener and start the accelerometer first:

```ts
const listener = (sample: { x: number; y: number; z: number }): void => {
  this.handleAcceleration(sample, generation)
}
this.accelerationListener = listener
this.accelerometerListening = true
this.wxApi.onAccelerometerChange(listener)
this.wxApi.startAccelerometer({
  interval: 'game',
  fail: () => this.startFallback(generation),
})
```

The `catch` path must call `stopAccelerometer()` before `startFallback(generation)`.

Change `startFallback` to stop the accelerometer, capture/register `deviceMotionListener`, and start device motion. Its `fail` and `catch` paths call `failSession(generation)`. Retain the existing `fallbackStarted` guard.

Do not change `handleAcceleration` normalization:

```ts
const angle = this.gravityFilter.push({
  x: -sample.x,
  y: sample.y,
  z: sample.z,
}, at)
```

Keep both stop methods idempotent and keep `disable()`/`failSession()` stopping both sources, resetting mapper/filter state, and invoking `onReset()` exactly once per active session.

- [ ] **Step 4: Run focused Mini Game sensor tests**

Run:

```powershell
npx vitest run src/minigame/threeStateTilt.test.ts src/minigame/WxTiltInput.test.ts src/minigame/startMiniGame.test.ts src/game/tiltGravity.test.ts src/game/BubbleStarEngine.test.ts
```

Expected: PASS. The tests must show a stationary primary gravity sample is accepted, returning to neutral emits `0°`, and repeated neutral samples emit nothing.

- [ ] **Step 5: Run the real Matter direction and sleeping acceptance tests**

Run:

```powershell
npx vitest run src/game/BubbleStarSleepingMatter.test.ts src/game/tiltGravityMatter.test.ts
```

Expected: all tests PASS with correct negative/positive centroid direction and at most 2px nominal overlap.

- [ ] **Step 6: Commit the adapter change**

```powershell
git add src/minigame/WxTiltInput.ts src/minigame/WxTiltInput.test.ts src/minigame/startMiniGame.test.ts
git commit -m "fix: use static gravity for minigame tilt"
```

---

### Task 3: Full Regression and Handoff

**Files:**

- Verify: all files changed in Tasks 1-2
- Do not create: upload artifacts, credentials, or committed build output

**Interfaces:**

- Produces: a reviewed branch with automated evidence and a three-step physical-phone acceptance check.

- [ ] **Step 1: Run the complete Mini Game suite**

```powershell
npm run test:minigame
```

Expected: all Mini Game Vitest and Node tool tests PASS; the existing Windows symlink capability case may remain skipped.

- [ ] **Step 2: Run the complete Web/shared suite**

```powershell
npm test
```

Expected: all tests PASS, proving the browser/PWA tilt path remains unchanged.

- [ ] **Step 3: Run both production builds**

```powershell
npm run build
npm run build:minigame
```

Expected: both builds complete. Do not run `npm run upload:minigame`.

- [ ] **Step 4: Inspect the branch diff**

```powershell
git diff --check
git status --short
git diff --stat main...HEAD
git diff --name-only main...HEAD
```

Expected: only the approved spec/plan and Mini Game tilt implementation/tests changed; no dependency lock, game rules, rendering, credentials, or user-owned main-worktree files changed.

- [ ] **Step 5: Perform the physical-phone check without uploading**

Preview the local Mini Game build in WeChat Developer Tools, then verify on a phone:

1. Hold the phone naturally centered for two seconds; bubbles fall vertically.
2. Lower the left edge past 12° and hold still; bubbles continue left, then return to vertical after the phone enters ±8°.
3. Repeat on the right; no shake is required and the state does not jump directly from left to right while centered.

If natural center still cannot enter ±8°, record raw accelerometer `x/y/z` for centered, left, and right posture before changing thresholds again.
