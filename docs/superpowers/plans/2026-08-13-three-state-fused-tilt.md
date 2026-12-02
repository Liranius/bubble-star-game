# Three-State Fused Tilt Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace continuous accelerometer gravity with a cross-platform fused three-state controller that switches at ±5°/±3° hysteresis and applies fixed 0°/±20° board gravity.

**Architecture:** A host-neutral fusion module combines accelerometer absolute roll with gyro-Z prediction and owns the left/upright/right state machine. Web and WeChat adapters normalize raw axes and lifecycle, while the existing engine smooths only the discrete gravity target. Browser automation replays deterministic synthetic sensor paths against the actual board.

**Tech Stack:** TypeScript, React, WeChat Mini Game APIs, Matter.js, Vitest, Chrome DevTools Protocol.

## Global Constraints

- State entry threshold is exactly `±5°`; return-to-upright threshold is exactly `±3°`.
- State outputs are only `-20°`, `0°`, and `+20°`.
- Fusion correction time constant is `250ms`; gravity transition time constant is `80ms`;
  gyroscope staleness is `100ms`; acceleration staleness is `500ms`.
- Preserve base gravity `1.05` and all current body friction, density, restitution, size, scoring, and generation settings.
- Left edge down must move bubbles left; right edge down must move bubbles right in both hosts.
- Never run a gyro-only mode when no valid accelerometer establishes absolute orientation.
- No production debug controls and no new runtime dependency.

---

### Task 1: Shared fusion and three-state controller

**Files:**

- Create: `src/game/fusedTilt.ts`
- Create: `src/game/fusedTilt.test.ts`
- Modify: `src/game/tiltGravity.ts`
- Modify: `src/game/tiltGravity.test.ts`

**Interfaces:**

- Produces `TiltState = 'left' | 'upright' | 'right'`.
- Produces `FusedTiltController.pushAcceleration(sample, at)`, `pushGyroscope(zRadiansPerSecond, at)`, `advance(at)`, and `reset()`.
- `advance()` returns `{ angle: number, state: TiltState, changed: boolean }` with angle restricted to `-20° | 0° | 20°`.

- [ ] Write tests for the exact state priority: `<=-5° -> left`, `>=+5° -> right`, left retained below `-3°`, right retained above `+3°`, otherwise upright.
- [ ] Test threshold noise, direct left-to-right crossing, non-finite samples, timestamp regression, and 500ms acceleration staleness.
- [ ] Test gyro prediction followed by 250ms accelerometer correction, and prove gyro input alone cannot leave upright before a valid acceleration sample.
- [ ] Run `npm exec vitest run -- src/game/fusedTilt.test.ts src/game/tiltGravity.test.ts` and verify RED for missing APIs.
- [ ] Implement the minimal complementary filter and state machine; use elapsed-time exponential coefficients, never frame-count coefficients.
- [ ] Change gravity smoothing to fixed `80ms` while retaining `gravity = 1.05 * { sin(angle), cos(angle) }`.
- [ ] Re-run the focused tests and verify GREEN.
- [ ] Commit only these four files with `feat: add fused three-state tilt control`.

### Task 2: PWA sensor adapter

**Files:**

- Modify: `src/hooks/useDeviceTilt.ts`
- Modify: `src/hooks/useDeviceTilt.test.tsx`
- Modify: `src/App.tsx`
- Modify: `src/App.test.tsx`
- Modify: `src/components/GameCanvas.tsx`
- Modify: `src/components/GameCanvas.test.tsx`

**Interfaces:**

- The hook consumes `accelerationIncludingGravity`, the current W3C-standard
  Z-axis rate at `rotationRate.gamma`, and `performance.now()`. Host gyro signs
  remain explicit adapter policy so legacy engines can be verified separately.
- It emits a new discrete target only when `TiltState` changes and calls reset on disable, failure, or cleanup.

- [ ] Replace self-fulfilling `physicalRoll()` tests with raw Web-coordinate fixtures: device X positive points right and Web acceleration-with-gravity signs are asserted before host normalization.
- [ ] Add tests for upright/left/right, ±5° entry, ±3° exit, no duplicate emission inside one state, gyro-assisted transition, and accelerometer-only fallback.
- [ ] Run the hook/App/Canvas tests and verify RED.
- [ ] Wire one `FusedTiltController` per mounted hook, normalize Web acceleration and gyro signs independently, and forward only changed 0°/±20° targets.
- [ ] Preserve permission timing and existing pause/settings/game-over lifecycle.
- [ ] Run `npm exec vitest run -- src/hooks/useDeviceTilt.test.tsx src/App.test.tsx src/components/GameCanvas.test.tsx src/game/BubbleStarGame.test.ts` and `npm run build`.
- [ ] Commit with `feat: use fused three-state tilt in PWA`.

### Task 3: WeChat accelerometer and gyroscope adapter

**Files:**

- Modify: `src/minigame/wxApi.ts`
- Modify: `src/minigame/WxTiltInput.ts`
- Modify: `src/minigame/WxTiltInput.test.ts`
- Modify: `src/minigame/startMiniGame.ts`
- Modify: `src/minigame/startMiniGame.test.ts`
- Modify: `src/minigame/game.test.ts`

**Interfaces:**

- Add typed wrappers for `on/off/start/stopGyroscope` without weakening existing `WxApi` types.
- `WxTiltInput` owns the shared fusion controller and supports accelerometer-only fallback when gyro startup fails.

- [ ] Add raw WeChat-coordinate fixtures based on platform samples, separately asserting acceleration X and gyro Z host signs.
- [ ] Test exact listener identity, start failure, stale failure generation, disable/re-enable, destroy, gyro fallback, and refusal of gyro-only control.
- [ ] Run `npm exec vitest run -- src/minigame/WxTiltInput.test.ts src/minigame/startMiniGame.test.ts` and verify RED.
- [ ] Register both sensors at `interval: 'game'`, normalize into the shared controller, emit only state changes, and clean up each live listener exactly once.
- [ ] Run all affected mini-game tests plus `npm run typecheck:minigame`.
- [ ] Commit with `feat: use fused three-state tilt in mini game`.

### Task 4: Physics and browser acceptance

**Files:**

- Modify: `src/game/tiltGravityMatter.test.ts`
- Create: `scripts/verify-three-state-tilt.mjs`
- Create: `scripts/verify-three-state-tilt.test.mjs`
- Modify: `package.json`

**Interfaces:**

- `verify-three-state-tilt.mjs` drives the existing page through CDP with synthetic upright → left 7° → upright → right 7° → upright samples.
- It reports state transitions, centroid displacement, gravity magnitude, frame intervals, and maximum nominal overlap.

- [ ] Add a real Matter test proving fixed -20° moves the same 42-ball dense stack left by at least 10px in 5 simulated seconds, +20° is symmetric, and 0° does not drift materially.
- [ ] Run the Matter test and verify RED before production integration makes the discrete targets available.
- [ ] Implement the reusable CDP verifier without production UI hooks; inject samples through browser events and capture a screenshot under `.artifacts/` only.
- [ ] Add Node tests for report parsing, failure thresholds, and absent-CDP diagnostics.
- [ ] Run the focused Matter and script tests, then run `npm test`, `npm run test:minigame`, `npm run build`, and `npm run build:minigame`.
- [ ] Run the visible-browser trajectory and verify left/right direction manually; record that this does not replace WeChat real-device sign acceptance.
- [ ] Commit with `test: verify three-state tilt behavior`.

### Task 5: Final review and handoff

**Files:** Verify only unless a failing regression test justifies a focused fix.

- [ ] Confirm no production code contains the old continuous `5°..30°` remapping path or a shared hard-coded `xDirection = -1` for both hosts.
- [ ] Run `git diff --check`, inspect the full implementation range against the design, and verify no user-owned files are staged.
- [ ] Run fresh full test/build verification and report exact pass counts and build results.
- [ ] Hand off a two-host real-device checklist: ±5° entry, ±3° return, fixed ±20° strength, stopped-rotation hold, sensor-loss reset, and correct left/right direction.
