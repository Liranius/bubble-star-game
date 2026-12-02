# Shake and Bubble Rendering Repair Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make normal phone shakes reliably produce a visible but controlled rearrangement on PWA and WeChat, while restoring the shared stars' translucent bubble-film appearance without a solid circular outline.

**Architecture:** Replace adjacent-sample shake detection with one shared dual-channel time-window detector, then isolate density-aware Matter.js force application in a small shared physics unit consumed by `BubbleStarEngine`. Keep bubble rendering host-neutral in `drawBubbleStar()`, using radial-gradient fills and partial reflections so both renderers receive identical behavior and visuals.

**Tech Stack:** TypeScript, React hooks, WeChat Mini Game accelerometer API, Matter.js, Canvas 2D, Vitest, Testing Library.

## Global Constraints

- Shake window is exactly `280ms`, trigger range is exactly `5m/s²`, and cooldown is exactly `1,000ms`.
- Shake strength maps linearly from `0.9` at `5m/s²` to `1.5` at `15m/s²`, clamped to `[0.9, 1.5]`.
- Direct acceleration and gravity-inclusive acceleration are evaluated independently; a finite zero direct value must not suppress gravity data.
- Density multiplier is exactly `clamp(10 / activeStarCount, 1, 6)`.
- Base force coefficients remain `0.0008` horizontally and `0.00018` upward.
- No shake label, icon, sound, vibration, setting, or host-specific tuning is added.
- Bubble collision radius and visible body radius remain unchanged.
- No complete white or pale circular stroke may be rendered around a bubble; the edge glow must be a filled radial gradient.
- The approved visual target is the fourth brainstorming mockup: translucent center, color gathered toward the edge, one upper-left reflection and one lower-right refraction, both partial and soft.
- Preserve unrelated dirty-worktree files and never stage `.gitignore`, `docs/debian-github-actions-deployment-standard.md`, screenshots, or `resume` as part of this plan.
- Do not run `upload:minigame`.

---

### Task 1: Shared time-window shake detector

**Files:**

- Modify: `src/game/shakeDetection.ts`
- Modify: `src/game/shakeDetection.test.ts`
- Modify: `src/hooks/useDeviceShake.test.tsx`
- Modify: `src/minigame/WxShakeInput.test.ts`

**Interfaces:**

- Consumes: existing `ShakeSample { accelerationX?: number | null; gravityX?: number | null }`.
- Produces: `SHAKE_WINDOW_MS = 280`, `SHAKE_THRESHOLD = 5`, `SHAKE_COOLDOWN_MS = 1_000`.
- Produces: unchanged `ShakeDetector.push(sample, now): ShakeCommand | null` and `reset(): void` APIs.
- Produces: `ShakeCommand.strength` in `[0.9, 1.5]` with direction derived from temporal order of the selected channel's extrema.

- [ ] **Step 1: Replace single-spike tests with realistic failing traces**

In `src/game/shakeDetection.test.ts`, add a small trace helper and tests that describe the new contract before changing production code:

```ts
const pushTrace = (
  detector: ShakeDetector,
  values: readonly number[],
  key: 'accelerationX' | 'gravityX' = 'gravityX',
  stepMs = 50,
) => values.map((value, index) =>
  detector.push({ [key]: value }, index * stepMs),
)

it('detects a normal rightward shake across a 280 ms window', () => {
  const detector = new ShakeDetector()
  const results = pushTrace(detector, [-1.2, -0.4, 1.1, 2.7, 4.1])

  expect(results.filter(Boolean)).toEqual([{
    direction: 1,
    strength: expect.closeTo(0.918, 3),
  }])
})

it('ignores stationary noise and a slow posture change', () => {
  const noisy = new ShakeDetector()
  expect(pushTrace(noisy, [0, 0.4, -0.5, 0.6, -0.2]).every(result => result === null)).toBe(true)

  const tilt = new ShakeDetector()
  const results = [0, 1, 2, 3, 4, 5.2].map((gravityX, index) =>
    tilt.push({ gravityX }, index * 100),
  )
  expect(results.every(result => result === null)).toBe(true)
})

it('uses gravity when direct acceleration remains zero', () => {
  const detector = new ShakeDetector()
  const results = [-2.5, -1, 1.5, 3].map((gravityX, index) =>
    detector.push({ accelerationX: 0, gravityX }, index * 60),
  )
  expect(results.filter(Boolean)).toHaveLength(1)
})
```

Also replace old 2,000ms cooldown expectations with an exact 1,000ms boundary test, add a simultaneous-channel single-command test, add a timestamp-regression test, and keep a reset test that proves both histories and cooldown are cleared.

- [ ] **Step 2: Run detector tests and verify RED**

Run:

```powershell
npm exec vitest run -- src/game/shakeDetection.test.ts
```

Expected: FAIL because the existing detector requires an adjacent `8m/s²` spike, uses only one channel, and enforces a 2,000ms cooldown.

- [ ] **Step 3: Implement the dual-channel rolling-window detector**

Replace the adjacent-delta state with timestamped channel histories. Use the following constants and mapping:

```ts
export const SHAKE_THRESHOLD = 5
export const SHAKE_WINDOW_MS = 280
export const SHAKE_COOLDOWN_MS = 1_000

const MIN_SHAKE_STRENGTH = 0.9
const MAX_SHAKE_STRENGTH = 1.5
const MAX_STRENGTH_RANGE = 15

interface TimedAxisSample {
  value: number
  at: number
}

const strengthForRange = (range: number): number => {
  const progress = (range - SHAKE_THRESHOLD) / (MAX_STRENGTH_RANGE - SHAKE_THRESHOLD)
  return Math.min(
    MAX_SHAKE_STRENGTH,
    Math.max(MIN_SHAKE_STRENGTH, MIN_SHAKE_STRENGTH + progress * 0.6),
  )
}
```

For each finite channel value, append `{ value, at: now }`, trim entries older than `now - SHAKE_WINDOW_MS`, and measure the remaining min/max values and their most recent timestamps. A channel becomes a candidate only when it contains at least two samples and its range is at least `SHAKE_THRESHOLD`. Choose the candidate with the larger range, derive direction from `max.at > min.at ? 1 : -1`, and emit one command when cooldown permits. After emission, clear both histories. If `now` is less than the previous timestamp, call `reset()` before adding the new sample.

Do not change the public `ShakeSample`, `ShakeCommand`, or host APIs.

- [ ] **Step 4: Run detector tests and verify GREEN**

Run:

```powershell
npm exec vitest run -- src/game/shakeDetection.test.ts
```

Expected: PASS with normal traces triggering once, slow/noisy traces ignored, exact 1,000ms cooldown behavior, dual-channel fallback, reset, and timestamp-regression coverage.

- [ ] **Step 5: Update PWA and WeChat host tests for multi-sample behavior**

In `src/hooks/useDeviceShake.test.tsx`, replace single-event shake assertions with a helper that advances fake time and dispatches a trace:

```ts
const dispatchMotionTrace = (
  samples: readonly { direct: number | null; gravity: number | null }[],
  stepMs = 60,
) => {
  for (const sample of samples) {
    act(() => {
      window.dispatchEvent(motionEvent(sample.direct, sample.gravity))
      vi.advanceTimersByTime(stepMs)
    })
  }
}
```

Add a PWA regression case with direct values `[0, 0, 0, 0]` and gravity values `[-2.5, -1, 1.5, 3]`, asserting one rightward command. Update disabled/unmount and isolated-hook tests to use two-or-more-point traces.

In `src/minigame/WxShakeInput.test.ts`, make the injected `now()` mutable and replay `x` values `[-0.25, -0.1, 0.15, 0.31]` at 60ms intervals. Assert one shared command, a rightward direction, and a strength within `[0.9, 1.5]`. Preserve subscription identity, reset, startup failure, and stale failure coverage.

- [ ] **Step 6: Run all shake input tests**

Run:

```powershell
npm exec vitest run -- src/game/shakeDetection.test.ts src/hooks/useDeviceShake.test.tsx src/minigame/WxShakeInput.test.ts src/App.test.tsx src/minigame/MiniGameApp.test.ts src/minigame/startMiniGame.test.ts
npm run typecheck:minigame
```

Expected: all focused tests and mini-game typecheck pass without changing permission or lifecycle behavior.

- [ ] **Step 7: Commit Task 1**

```powershell
git add -- src/game/shakeDetection.ts src/game/shakeDetection.test.ts src/hooks/useDeviceShake.test.tsx src/minigame/WxShakeInput.test.ts
git diff --cached --check
git commit -m "fix: detect normal phone shake traces"
```

---

### Task 2: Density-aware visible rearrangement

**Files:**

- Create: `src/game/shakePhysics.ts`
- Create: `src/game/shakePhysics.test.ts`
- Modify: `src/game/BubbleStarEngine.ts`
- Modify: `src/game/BubbleStarEngine.test.ts`

**Interfaces:**

- Produces: `applyShakeForce(bodies: readonly Matter.Body[], direction: ShakeDirection, strength: number): boolean`.
- Produces: `getShakeDensityMultiplier(activeStarCount: number): number` for exact boundary testing.
- Consumes: active, non-consumed Matter bodies selected by `BubbleStarEngine`.
- Preserves: `BubbleStarEngine.shake(direction, strength): boolean` public API.

- [ ] **Step 1: Write failing real-Matter force tests**

Create `src/game/shakePhysics.test.ts` without mocking `matter-js`. First lock the density formula:

```ts
it.each([
  [1, 6],
  [2, 5],
  [3, 10 / 3],
  [10, 1],
  [20, 1],
])('uses a controlled density multiplier for %s stars', (count, expected) => {
  expect(getShakeDensityMultiplier(count)).toBeCloseTo(expected)
})
```

Then build an actual Matter world using gravity `1.05`, a floor centered at `(210, 652)` sized `420 × 24`, side walls centered at `(-12, 320)` and `(432, 320)` sized `24 × 1,280`, and radius-24 circles configured with `{ density: 0.0016, friction: 0.24, frictionAir: 0.008, restitution: 0.12 }`. Settle bodies for 180 frames, record positions, call `applyShakeForce(bodies, 1, 0.9)`, and step 30 more frames. Assert:

```ts
expect(singleBody.position.x - startX).toBeGreaterThanOrEqual(3)

for (const body of denseBodies) {
  expect(Number.isFinite(body.position.x)).toBe(true)
  expect(Number.isFinite(body.position.y)).toBe(true)
  expect(Number.isFinite(body.velocity.x)).toBe(true)
  expect(body.position.x).toBeGreaterThanOrEqual(24)
  expect(body.position.x).toBeLessThanOrEqual(396)
}
```

Also assert `applyShakeForce([], 1, 1)` returns `false`.

- [ ] **Step 2: Run physics tests and verify RED**

Run:

```powershell
npm exec vitest run -- src/game/shakePhysics.test.ts
```

Expected: FAIL because `shakePhysics.ts` and its exports do not exist.

- [ ] **Step 3: Implement the shared Matter force unit**

Create `src/game/shakePhysics.ts`:

```ts
import Matter from 'matter-js'
import type { ShakeDirection } from './shakeDetection'

const { Body } = Matter
const HORIZONTAL_FORCE = 0.0008
const UPWARD_FORCE = 0.00018

export const getShakeDensityMultiplier = (activeStarCount: number): number => {
  if (activeStarCount <= 0) return 1
  return Math.min(6, Math.max(1, 10 / activeStarCount))
}

export const applyShakeForce = (
  bodies: readonly Matter.Body[],
  direction: ShakeDirection,
  strength: number,
): boolean => {
  if (bodies.length === 0) return false
  const safeStrength = Math.min(1.5, Math.max(0.9, strength))
  const densityMultiplier = getShakeDensityMultiplier(bodies.length)
  for (const body of bodies) {
    Body.applyForce(body, body.position, {
      x: direction * body.mass * HORIZONTAL_FORCE * safeStrength * densityMultiplier,
      y: -body.mass * UPWARD_FORCE * safeStrength * densityMultiplier,
    })
  }
  return true
}
```

This file owns only force calculation/application; it does not inspect game plugin data or lifecycle state.

- [ ] **Step 4: Run real-Matter physics tests and verify GREEN**

Run:

```powershell
npm exec vitest run -- src/game/shakePhysics.test.ts
```

Expected: PASS, with a single star moving at least 3 design pixels and dense bodies remaining finite and within walls.

- [ ] **Step 5: Write failing engine-integration tests**

Update `src/game/BubbleStarEngine.test.ts` so the shake case proves filtering, adaptive force, and empty behavior:

```ts
it('applies density-aware force only to active stars and reports empty worlds', () => {
  const { engine, matterEngine } = startEngine()
  expect(engine.shake(1, 1)).toBe(false)

  const consumed = starBody(101, 180, { color: 'sky', tier: 1 })
  consumed.plugin.game.consumed = true
  const active = starBody(102, 220, { color: 'gold', tier: 2 })
  matterEngine.world.bodies.push(consumed, active)

  expect(engine.shake(-1, 2)).toBe(true)
  expect(matter.api.Body.applyForce).toHaveBeenCalledOnce()
  expect(matter.api.Body.applyForce).toHaveBeenCalledWith(active, active.position, {
    x: expect.closeTo(-0.0144),
    y: expect.closeTo(-0.00324),
  })
})
```

Expected initial failure: the engine returns `true` for an empty world and uses the old non-adaptive force.

- [ ] **Step 6: Delegate active bodies to `applyShakeForce`**

In `BubbleStarEngine.shake()`, preserve the existing lifecycle guard, collect active bodies once, and delegate:

```ts
const activeBodies = Composite.allBodies(this.engine.world).filter(body => {
  const data = starData(body)
  return data !== null && !data.consumed
})
return applyShakeForce(activeBodies, direction, strength)
```

Remove the inline strength clamp and force constants from this method.

- [ ] **Step 7: Run engine and physics tests**

Run:

```powershell
npm exec vitest run -- src/game/shakePhysics.test.ts src/game/BubbleStarEngine.test.ts src/game/BubbleStarGame.test.ts src/components/GameCanvas.test.tsx
npm run typecheck:minigame
```

Expected: real-Matter displacement, engine filtering, lifecycle gates, and host forwarding all pass.

- [ ] **Step 8: Commit Task 2**

```powershell
git add -- src/game/shakePhysics.ts src/game/shakePhysics.test.ts src/game/BubbleStarEngine.ts src/game/BubbleStarEngine.test.ts
git diff --cached --check
git commit -m "fix: make shake rearrangement visible"
```

---

### Task 3: Translucent bubble-film rendering without an outline

**Files:**

- Modify: `src/game/starDrawing.ts`
- Modify: `src/game/starDrawing.test.ts`
- Modify: `src/game/BubbleStarBoardRenderer.test.ts`

**Interfaces:**

- Preserves: `drawBubbleStar(context, x, y, star, angle, alpha?, scale?): void`.
- Consumes: optional `Canvas2D.createRadialGradient()` and existing `CanvasGradient2D.addColorStop()`.
- Produces: one filled radial edge glow, one filled offset body gradient, one upper-left partial white reflection, one lower-right partial colored refraction, and the unchanged star body.

- [ ] **Step 1: Upgrade the recording context and write failing visual-contract tests**

In `src/game/starDrawing.test.ts`, make `createContext()` return the context plus a shared chronological paint log. Each `arc`, `fill`, and `stroke` mock appends an entry, and each gradient records its color stops.

Add tests with these assertions:

```ts
it('uses filled radial gradients without a complete circular outline', () => {
  const { context, log, radialGradients } = createContext()
  drawBubbleStar(context, 0, 0, { color: 'coral', tier: 1 }, 0)

  expect(context.createRadialGradient).toHaveBeenCalledTimes(2)
  expect(radialGradients[0].stops).toEqual(expect.arrayContaining([
    expect.objectContaining({ offset: 0, color: expect.stringContaining('0)') }),
    expect.objectContaining({ offset: expect.closeTo(0.88), color: expect.stringContaining('rgba') }),
    expect.objectContaining({ offset: 1, color: expect.stringContaining('0)') }),
  ]))

  for (const [index, entry] of log.entries()) {
    if (entry.kind !== 'arc' || entry.start !== 0 || entry.end !== Math.PI * 2) continue
    const nextPaint = log.slice(index + 1).find(item => item.kind === 'fill' || item.kind === 'stroke')
    expect(nextPaint?.kind).toBe('fill')
  }
})
```

Add another test that finds exactly two non-complete reflection arcs before `rotate(angle)`, asserts both use `stroke()`, and confirms their angle spans are less than `Math.PI`. Keep existing ten-point-star, tier highlight/sparkle, balanced save/restore, and merge-scale assertions.

Add a fallback case with `createRadialGradient: undefined`, asserting the body still fills, no complete circle is stroked, and drawing does not throw.

- [ ] **Step 2: Run star drawing tests and verify RED**

Run:

```powershell
npm exec vitest run -- src/game/starDrawing.test.ts src/game/BubbleStarBoardRenderer.test.ts
```

Expected: FAIL because the current bubble uses a uniform fill and a directly visible `rgba(255, 255, 255, 0.88)` complete-circle stroke.

- [ ] **Step 3: Implement color conversion and gradient helpers**

In `starDrawing.ts`, add an internal conversion helper for the repository's six-digit hex colors:

```ts
const withAlpha = (hex: string, alpha: number): string => {
  const value = Number.parseInt(hex.slice(1), 16)
  return `rgba(${value >> 16}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`
}
```

Add `fillBubbleGlow()` using a radial gradient whose radius is `radius * 1.12`. Its stops must be transparent at `0`, remain transparent through the inner area, peak softly near the physical edge, then return to transparent at `1`:

```ts
gradient.addColorStop(0, 'rgba(255, 255, 255, 0)')
gradient.addColorStop(0.72, 'rgba(255, 255, 255, 0)')
gradient.addColorStop(0.88, 'rgba(255, 255, 255, 0.10)')
gradient.addColorStop(0.94, 'rgba(255, 255, 255, 0.16)')
gradient.addColorStop(1, 'rgba(255, 255, 255, 0)')
```

Fill the glow circle; never stroke it.

Add `fillBubbleFilm()` using an offset radial gradient from `(-0.22 * radius, -0.26 * radius, 0.05 * radius)` to `(0, 0, radius)`. Use low-alpha white near the center, `color.fill` at `0.16` around the middle, `0.27` near the edge, and `color.accent` at `0.22` at the outer stop. Fall back to the current `color.fill` with `globalAlpha = alpha * 0.24` when the gradient factory is absent.

- [ ] **Step 4: Implement partial film reflections and preserve the star**

Before rotating the star, draw:

```ts
// Upper-left white reflection: partial arc only.
context.beginPath()
context.arc(0, 0, radius * 0.78, Math.PI * 1.05, Math.PI * 1.48)
context.strokeStyle = 'rgba(255, 255, 255, 0.34)'
context.lineWidth = Math.max(2, radius * 0.07)
context.shadowColor = 'rgba(255, 255, 255, 0.32)'
context.shadowBlur = radius * 0.12
context.stroke()

// Lower-right colored refraction: partial arc only.
context.beginPath()
context.arc(0, 0, radius * 0.8, Math.PI * 0.05, Math.PI * 0.38)
context.strokeStyle = withAlpha(color.highlight, 0.20)
context.lineWidth = Math.max(2, radius * 0.065)
context.shadowColor = withAlpha(color.fill, 0.18)
context.shadowBlur = radius * 0.10
context.stroke()
```

Keep the small upper-left ellipse, but lower its alpha to `0.30`. Reset shadow state with nested `save()`/`restore()` before the existing `rotate(angle)`, star fill/stroke, tier-two inner highlight, and tier-three sparkle path.

Delete the old complete white bubble `stroke()` entirely.

- [ ] **Step 5: Run drawing and shared-renderer tests**

Run:

```powershell
npm exec vitest run -- src/game/starDrawing.test.ts src/game/BubbleStarBoardRenderer.test.ts src/minigame/MiniGameRenderer.test.ts
npm run typecheck:minigame
```

Expected: all drawing tests pass; both hosts still consume the shared renderer; no complete bubble circle is stroked.

- [ ] **Step 6: Commit Task 3**

```powershell
git add -- src/game/starDrawing.ts src/game/starDrawing.test.ts src/game/BubbleStarBoardRenderer.test.ts
git diff --cached --check
git commit -m "fix: restore translucent bubble rendering"
```

---

### Task 4: Full verification and release artifacts

**Files:**

- Verify only; do not modify production files unless a reproducible regression is found and fixed with its own RED/GREEN test.

**Interfaces:**

- Consumes: completed Tasks 1–3.
- Produces: verified PWA and configured WeChat build artifacts; no upload.

- [ ] **Step 1: Run the complete automated suites**

```powershell
npm test
npm run test:minigame
```

Expected: every runnable test passes. The existing Windows symbolic-link test may remain conditionally skipped; no new skip is allowed.

- [ ] **Step 2: Build and verify both hosts**

```powershell
npm run build
npm run verify:web-build
npm run build:minigame
npm run verify:minigame-build
```

Expected: all commands exit `0`; the mini-game build reports `configured AppID`, never prints its value, and does not fall back to `touristappid` when the ignored `.env.local` is present.

- [ ] **Step 3: Check patch hygiene and scope**

```powershell
git diff --check
git status --short
git log --oneline --decorate -6
```

Expected: no whitespace errors; only the planned commits are added; the user's unrelated dirty files remain unstaged and unchanged.

- [ ] **Step 4: Record the real-device acceptance checklist**

Do not claim these checks passed from CLI. Hand the user this exact checklist for PWA and WeChat real devices:

1. One normal left/right shake triggers one visible rearrangement.
2. Holding still and slowly tilting the phone does not repeatedly trigger.
3. A sparse board visibly moves; a dense board stays controlled.
4. Touch dropping, settings, backgrounding, game over, and restart retain their existing behavior.
5. Bubble edges show only soft blending at contact points, never a solid white/pale circle.
6. Bubble material matches the approved fourth mockup on both hosts.

Do not run `npm run upload:minigame`.
