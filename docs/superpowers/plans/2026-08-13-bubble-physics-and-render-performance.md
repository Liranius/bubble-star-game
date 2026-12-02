# Bubble Physics and Render Performance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminate multi-pixel penetration in tall bubble stacks and remove redundant full-screen WeChat mini-game renders during drops and merge chains.

**Architecture:** `BubbleStarEngine` changes only its Matter scheduling: elapsed host time feeds a bounded accumulator that runs fixed 60Hz substeps, with Matter position iterations set to 8. `MiniGameApp` keeps event state updates synchronous but defers game-driven presentation to the existing animation frame, so one logical frame produces at most one snapshot and one full-canvas render.

**Tech Stack:** TypeScript, Matter.js, Vitest, WeChat Mini Game Canvas, Vite.

## Global Constraints

- Fixed physics step is exactly `1000 / 60ms`.
- A host frame executes at most two physics substeps and carries fractional remainder forward.
- Matter `positionIterations` is exactly 8; velocity and constraint iterations remain unchanged.
- Pause, resume, start, game over, and destroy never replay elapsed inactive time.
- Body radius, density, friction, static friction, air friction, restitution, scoring, merging, and generation stay unchanged.
- Engine event state is synchronous; game-driven mini-game rendering is coalesced into the existing frame callback.
- Home, settings, resize, hide/show, and fatal-state UI remain immediately publishable.
- No new runtime dependency and no WeChat upload.

---

### Task 1: Fixed-step Matter scheduling

**Files:**

- Modify: `src/game/BubbleStarEngine.ts`
- Modify: `src/game/BubbleStarEngine.test.ts`
- Modify: `src/game/tiltGravityMatter.test.ts`

**Interfaces:**

- Consumes: `step(realNow: number)` host-frame timestamps.
- Produces: internal `PHYSICS_STEP_MS = 1000 / 60`, `MAX_PHYSICS_SUBSTEPS = 2`, and a per-engine accumulator; public engine interfaces remain unchanged.

- [ ] **Step 1: Write failing fixed-step unit tests**

Add tests using the existing Matter mock:

```ts
it('splits a 34ms host frame into two fixed Matter updates', () => {
  const { engine, matterEngine } = startEngine({ now: 0 })
  matter.api.Engine.update.mockClear()

  engine.step(34)

  expect(matterEngine.positionIterations).toBe(8)
  expect(matter.api.Engine.update.mock.calls).toEqual([
    [matterEngine, 1000 / 60],
    [matterEngine, 1000 / 60],
  ])
})

it('carries substep remainder forward without exceeding two updates per frame', () => {
  const { engine } = startEngine({ now: 0 })
  matter.api.Engine.update.mockClear()
  engine.step(10)
  expect(matter.api.Engine.update).not.toHaveBeenCalled()
  engine.step(20)
  expect(matter.api.Engine.update).toHaveBeenCalledTimes(1)
  engine.step(1_000)
  expect(matter.api.Engine.update).toHaveBeenCalledTimes(3)
})
```

Extend the mock engine shape with `positionIterations` so the test asserts the real configuration boundary.

- [ ] **Step 2: Run unit tests and verify RED**

Run: `npm exec vitest run -- src/game/BubbleStarEngine.test.ts`

Expected: FAIL because the current engine sends one variable `34ms` update and keeps the default iteration count.

- [ ] **Step 3: Implement the bounded accumulator**

In `BubbleStarEngine.ts`:

```ts
const PHYSICS_STEP_MS = 1000 / 60
const MAX_PHYSICS_SUBSTEPS = 2
const MAX_ACCUMULATED_PHYSICS_MS = PHYSICS_STEP_MS * MAX_PHYSICS_SUBSTEPS

private physicsAccumulatorMs = 0
```

Set `engine.positionIterations = 8` in `start()`. In `step()`, clamp incoming elapsed time into the accumulator, update gravity once, and call `Engine.update(engine, PHYSICS_STEP_MS)` while a full step remains, stopping after two iterations. Reset the accumulator in `start()`, pause/resume transitions, game-over reset, and `destroy()`.

- [ ] **Step 4: Add a real-Matter penetration regression test**

Create a 60-body stack with the production body settings, replay 360 host frames at `34ms` through the same fixed-step helper/schedule, then derive overlap independently:

```ts
const nominalOverlap = radius * 2 - Math.hypot(dx, dy)
expect(maximumOverlap(bodies)).toBeLessThanOrEqual(2)
```

Also verify positions and velocities remain finite.

- [ ] **Step 5: Run focused tests and verify GREEN**

Run: `npm exec vitest run -- src/game/BubbleStarEngine.test.ts src/game/tiltGravityMatter.test.ts`

Expected: PASS; no Matter warning for a delta above `16.667ms`.

- [ ] **Step 6: Commit the physics fix**

```powershell
git add src/game/BubbleStarEngine.ts src/game/BubbleStarEngine.test.ts src/game/tiltGravityMatter.test.ts
git commit -m "fix: stabilize dense bubble physics"
```

### Task 2: Coalesce mini-game full-screen renders

**Files:**

- Modify: `src/minigame/MiniGameApp.ts`
- Modify: `src/minigame/MiniGameApp.test.ts`

**Interfaces:**

- Consumes: synchronous `BubbleStarEngineEvents` and the existing `requestFrame` callback.
- Produces: one full `render(view)` per animation frame for game-driven changes; `getView()` continues to expose state synchronously.

- [ ] **Step 1: Write failing render-count tests**

Add tests around the real `MiniGameApp` harness:

```ts
it('coalesces drop and generated-next updates into the next frame render', () => {
  const harness = createHarness({ hasStarted: true })
  harness.app.start()
  harness.render.mockClear()

  harness.engineEvents[0].onNextStar({ color: 'sky', tier: 1 }, 'generated')
  harness.app.touchStart(touch(1, center(layout.board)))
  harness.app.touchEnd(touch(1, center(layout.board)))
  expect(harness.render).not.toHaveBeenCalled()

  ;[...harness.frameCallbacks.values()][0]()
  expect(harness.render).toHaveBeenCalledOnce()
})

it('coalesces a merge chain into one frame render without losing score', () => {
  const harness = createHarness({ hasStarted: true })
  harness.app.start()
  harness.render.mockClear()
  harness.engineEvents[0].onScore(10)
  harness.engineEvents[0].onScore(20)
  harness.engineEvents[0].onNextStar({ color: 'mint', tier: 2 }, 'generated')
  expect(harness.app.getView()).toMatchObject({ score: 30, nextStar: { color: 'mint', tier: 2 } })
  expect(harness.render).not.toHaveBeenCalled()

  ;[...harness.frameCallbacks.values()][0]()
  expect(harness.render).toHaveBeenCalledOnce()
})
```

Add explicit checks that `resize()`, settings actions, and `setHidden()` still render synchronously.

- [ ] **Step 2: Run mini-game app tests and verify RED**

Run: `npm exec vitest run -- src/minigame/MiniGameApp.test.ts`

Expected: FAIL because callbacks and touch end currently call `publish()` immediately.

- [ ] **Step 3: Implement event coalescing**

Add a dirty flag owned by `MiniGameApp`:

```ts
private gameViewDirty = false

private markGameViewDirty(): void {
  this.gameViewDirty = true
}
```

Replace `publish()` in `onScore`, `onNextStar`, and successful board `touchEnd` with `markGameViewDirty()`. `onGameOver` updates state and marks dirty. The existing `handleFrame()` calls `engine.step(now)` first, then performs exactly one `publish(now)` and clears the dirty flag. Keep synchronous `publish()` calls for start/restart/settings/resize/hide/show because those actions are outside a hot physics transaction and require immediate UI response.

- [ ] **Step 4: Run mini-game tests and verify GREEN**

Run: `npm exec vitest run -- src/minigame/MiniGameApp.test.ts src/minigame/startMiniGame.test.ts src/minigame/game.test.ts`

Expected: PASS with render counts proving no same-frame duplication.

- [ ] **Step 5: Commit the render fix**

```powershell
git add src/minigame/MiniGameApp.ts src/minigame/MiniGameApp.test.ts
git commit -m "perf: coalesce mini game frame rendering"
```

### Task 3: Full verification and handoff

**Files:** Verify only unless a failing regression justifies a focused change.

**Interfaces:** No new production interface.

- [ ] **Step 1: Run complete tests and builds**

Run:

```powershell
npm test
npm run test:minigame
npm run build
npm run build:minigame
node --test scripts/verify-three-state-tilt.test.mjs
```

Expected: every command exits 0; the only allowed skipped check is the pre-existing Windows symlink test.

- [ ] **Step 2: Inspect implementation scope**

Run:

```powershell
git diff --check 61c7d42..HEAD
git status --short --branch
git diff --stat 61c7d42..HEAD
```

Confirm no body material constant, radius, scoring rule, generation rule, credential, or user-owned main-worktree file changed.

- [ ] **Step 3: Run review and report measurements**

Review the implementation range against the design. Report fixed-step count, position iterations, real-Matter overlap threshold, render-coalescing count, full test counts, and both build results. Keep the feature branch/worktree until the user chooses merge, PR, or preservation.
