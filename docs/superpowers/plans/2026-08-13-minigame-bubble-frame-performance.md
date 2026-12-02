# WeChat Mini Game Bubble Frame Performance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the per-bubble gradient/shadow rebuild cost and reduce stable-stack physics work so a 60-bubble WeChat Mini Game board remains responsive during continuous play.

**Architecture:** Split shared bubble drawing into static shell and rotating glyph units behind a `BubbleStarPainter` port. The Mini Game supplies an offscreen atlas-backed painter while the Web keeps the direct painter; the shared Matter engine enables sleeping and wakes active bubbles only when a new left/upright/right gravity state is accepted.

**Tech Stack:** TypeScript, Canvas 2D, WeChat offscreen canvases, Matter.js sleeping, Vitest, Node test runner, Chrome DevTools Protocol benchmark.

## Global Constraints

- Preserve the existing all-glows-first, then all-entities board layering.
- Cache exactly `5 colors × 3 tiers` for both glow and static shell at the current clamped DPR.
- Keep the rotating inner star glyph live; cache bubble film, reflection ellipse, highlight arcs, static sparkles, and glow.
- After warmup, bubble drawing on the main context must create zero per-bubble radial gradients.
- Cache creation, context acquisition, cache drawing, or `drawImage` failure must fall back to the direct painter without failing game startup.
- Enable Matter sleeping; new and merged bubbles are awake, collision wake remains Matter-managed, and a changed left/upright/right state wakes every active non-static bubble exactly once.
- Preserve fixed `1000 / 60ms` physics steps, at most two substeps per host frame, `positionIterations = 8`, gravity magnitude `1.05`, and all existing radius/density/friction/frictionAir/restitution values.
- Do not reduce DPR, remove effects, cap rendering at 30FPS, reduce physics quality, add a dependency, alter game rules, or upload the Mini Game.
- Browser/PWA rendering continues through the direct painter and must remain visually and behaviorally compatible.

## File Structure

- Modify `src/game/canvas2d.ts`: add the optional nine-argument `drawImage` capability used by cached rendering.
- Modify `src/game/starDrawing.ts`: expose static shell and rotating glyph functions without changing drawing constants.
- Modify `src/game/starDrawing.test.ts`: verify split composition and direct-painter equivalence.
- Create `src/game/BubbleStarPainter.ts`: painter interface and default direct implementation.
- Modify `src/game/BubbleStarBoardRenderer.ts` and test: consume a painter while retaining direct default behavior and layer order.
- Create `src/minigame/CachedBubbleStarPainter.ts` and test: build/rebuild the DPR-aware atlas and provide safe direct fallback.
- Modify `src/minigame/MiniGameRenderer.ts` and test: inject one painter into board, waiting, and next-star drawing.
- Modify `src/minigame/WxGameSurface.ts` and test: create the second canvas after the screen canvas, rebuild on DPR changes, and degrade safely.
- Modify `src/game/BubbleStarEngine.ts` and test: enable sleeping and state-change waking.
- Create `src/game/BubbleStarSleepingMatter.test.ts`: real Matter sleep/wake, direction, finite-value, and overlap coverage.
- Create `scripts/verify-minigame-render-performance.mjs` and its Node test: repeatable 3× DPR, 8× CPU-throttled A/B benchmark.
- Modify `package.json`: add the benchmark command and Node assessor test to `test:minigame`.

---

### Task 1: Split Bubble Drawing Behind a Painter Port

**Files:**

- Modify: `src/game/canvas2d.ts:1-57`
- Modify: `src/game/starDrawing.ts:1-226`
- Modify: `src/game/starDrawing.test.ts:1-185`
- Create: `src/game/BubbleStarPainter.ts`
- Modify: `src/game/BubbleStarBoardRenderer.ts:1-164`
- Modify: `src/game/BubbleStarBoardRenderer.test.ts`

**Interfaces:**

- Produces: `drawBubbleStarShell(context, x, y, star, alpha?, scale?): void`.
- Produces: `drawBubbleStarGlyph(context, x, y, star, angle, alpha?, scale?): void`.
- Preserves: `drawBubbleStarGlow`, `drawBubbleStarEntity`, and `drawBubbleStar` signatures.
- Produces: `BubbleStarPainter.drawGlow`, `drawEntity`, and `drawComplete` with the existing argument shapes.
- Changes: `drawBubbleStarBoard(context, snapshot, painter = directBubbleStarPainter): void`.

- [ ] **Step 1: Write failing split-drawing and painter-order tests**

Extend `starDrawing.test.ts` imports and add:

```ts
import {
  drawBubbleStar,
  drawBubbleStarEntity,
  drawBubbleStarGlow,
  drawBubbleStarGlyph,
  drawBubbleStarShell,
} from './starDrawing'

it('keeps gradients and static reflections in the shell but rotation in the glyph', () => {
  const shell = createContext()
  drawBubbleStarShell(shell.context, 12, 34, { color: 'grape', tier: 3 }, 0.8, 0.7)
  expect(shell.context.createRadialGradient).toHaveBeenCalledOnce()
  expect(shell.context.ellipse).toHaveBeenCalledOnce()
  expect(shell.context.rotate).not.toHaveBeenCalled()

  const glyph = createContext()
  drawBubbleStarGlyph(glyph.context, 12, 34, { color: 'grape', tier: 3 }, 0.4, 0.8, 0.7)
  expect(glyph.context.createRadialGradient).not.toHaveBeenCalled()
  expect(glyph.context.ellipse).not.toHaveBeenCalled()
  expect(glyph.context.rotate).toHaveBeenCalledWith(0.4)
})

it('composes direct entity as shell followed by rotating glyph', () => {
  const { context, log } = createContext()
  drawBubbleStarEntity(context, 0, 0, { color: 'coral', tier: 1 }, 0.5)
  const rotateIndex = log.findIndex(entry => entry.kind === 'rotate')
  const firstFillIndex = log.findIndex(entry => entry.kind === 'fill')
  expect(firstFillIndex).toBeGreaterThanOrEqual(0)
  expect(rotateIndex).toBeGreaterThan(firstFillIndex)
})
```

In `BubbleStarBoardRenderer.test.ts`, inject a painter spy and assert semantic ordering:

```ts
const calls: string[] = []
const painter = {
  drawGlow: vi.fn(() => calls.push('glow')),
  drawEntity: vi.fn(() => calls.push('entity')),
  drawComplete: vi.fn(() => calls.push('complete')),
}
drawBubbleStarBoard(context, {
  ...snapshot(),
  stars: [
    { id: 1, x: 100, y: 200, angle: 0, star: { color: 'coral', tier: 1 } },
    { id: 2, x: 160, y: 200, angle: 0, star: { color: 'mint', tier: 1 } },
  ],
}, painter)
expect(calls).toEqual(['glow', 'glow', 'entity', 'entity', 'complete'])
```

- [ ] **Step 2: Run focused tests and verify missing exports/interfaces**

```powershell
npx vitest run src/game/starDrawing.test.ts src/game/BubbleStarBoardRenderer.test.ts
```

Expected: FAIL because shell/glyph exports and painter injection do not exist.

- [ ] **Step 3: Add the optional cached-image canvas operation**

Add this method to `Canvas2D`:

```ts
drawImage?(
  image: unknown,
  sourceX: number,
  sourceY: number,
  sourceWidth: number,
  sourceHeight: number,
  destinationX: number,
  destinationY: number,
  destinationWidth: number,
  destinationHeight: number,
): void
```

- [ ] **Step 4: Split shell and glyph while preserving direct entry points**

Move film fill, reflection ellipse, both partial highlight arcs, and tier-three sparkles into `drawBubbleStarShell`. Move only the rotating filled/stroked star paths and tier highlight path into `drawBubbleStarGlyph`. Each exported function owns a balanced save/translate/scale/restore scope.

Compose the existing entry points exactly as follows:

```ts
export const drawBubbleStarEntity = (
  context: Canvas2D,
  x: number,
  y: number,
  star: StarKind,
  angle: number,
  alpha = 1,
  scale = 1,
): void => {
  drawBubbleStarShell(context, x, y, star, alpha, scale)
  drawBubbleStarGlyph(context, x, y, star, angle, alpha, scale)
}

export const drawBubbleStar = (
  context: Canvas2D,
  x: number,
  y: number,
  star: StarKind,
  angle: number,
  alpha = 1,
  scale = 1,
): void => {
  drawBubbleStarGlow(context, x, y, star, alpha, scale)
  drawBubbleStarEntity(context, x, y, star, angle, alpha, scale)
}
```

Do not change any color, radius ratio, alpha, gradient stop, arc angle, blur, or line width.

- [ ] **Step 5: Create the host-neutral painter port**

Create `src/game/BubbleStarPainter.ts`:

```ts
import type { Canvas2D } from './canvas2d'
import type { StarKind } from './starConfig'
import { drawBubbleStar, drawBubbleStarEntity, drawBubbleStarGlow } from './starDrawing'

export interface BubbleStarPainter {
  drawGlow(
    context: Canvas2D, x: number, y: number, star: StarKind, alpha?: number, scale?: number,
  ): void
  drawEntity(
    context: Canvas2D, x: number, y: number, star: StarKind, angle: number,
    alpha?: number, scale?: number,
  ): void
  drawComplete(
    context: Canvas2D, x: number, y: number, star: StarKind, angle: number,
    alpha?: number, scale?: number,
  ): void
}

export const directBubbleStarPainter: BubbleStarPainter = {
  drawGlow: drawBubbleStarGlow,
  drawEntity: drawBubbleStarEntity,
  drawComplete: drawBubbleStar,
}
```

- [ ] **Step 6: Inject the painter into the shared board renderer**

Change the board signature and three call sites:

```ts
export const drawBubbleStarBoard = (
  context: Canvas2D,
  snapshot: BubbleStarSnapshot,
  painter: BubbleStarPainter = directBubbleStarPainter,
): void => {
```

Use `painter.drawGlow` in the first star loop, `painter.drawEntity` in the second loop, and `painter.drawComplete` for the waiting star. Keep danger line, guide, effects, and combo ordering unchanged.

- [ ] **Step 7: Run shared drawing tests and full Web tests**

```powershell
npx vitest run src/game/starDrawing.test.ts src/game/BubbleStarBoardRenderer.test.ts
npm test
```

Expected: PASS; existing callers that omit the painter still use direct drawing.

- [ ] **Step 8: Commit the painter boundary**

```powershell
git add src/game/canvas2d.ts src/game/starDrawing.ts src/game/starDrawing.test.ts src/game/BubbleStarPainter.ts src/game/BubbleStarBoardRenderer.ts src/game/BubbleStarBoardRenderer.test.ts
git commit -m "refactor: add bubble painter boundary"
```

---

### Task 2: DPR-Aware Mini Game Bubble Atlas

**Files:**

- Create: `src/minigame/CachedBubbleStarPainter.ts`
- Create: `src/minigame/CachedBubbleStarPainter.test.ts`

**Interfaces:**

- Consumes: `BubbleStarPainter`, direct painter, shell, glyph, glow, `STAR_COLORS`, and `STAR_TIERS` from Task 1.
- Produces: `interface BubbleAtlasCanvas { width: number; height: number; getContext('2d'): Canvas2D | null }`.
- Produces: `CachedBubbleStarPainter implements BubbleStarPainter` with `rebuild(pixelRatio: number): boolean` and `isUsable(): boolean`.

- [ ] **Step 1: Write failing atlas warmup and fallback tests**

Create tests using separate atlas and main recording contexts. The main context includes a nine-argument `drawImage` spy. Add these cases:

```ts
it('warms 5×3 glow and shell entries once and draws no main-context radial gradients', () => {
  const atlas = createCanvasHarness()
  const main = createCanvasHarness()
  const painter = new CachedBubbleStarPainter(atlas.canvas, 3)
  expect(atlas.context.createRadialGradient).toHaveBeenCalledTimes(30)

  for (let index = 0; index < 60; index += 1) {
    const star = {
      color: STAR_COLORS[index % STAR_COLORS.length].id,
      tier: STAR_TIERS[index % STAR_TIERS.length].tier,
    }
    painter.drawGlow(main.context, 100, 100, star)
    painter.drawEntity(main.context, 100, 100, star, index / 10)
  }

  expect(main.context.createRadialGradient).not.toHaveBeenCalled()
  expect(main.context.drawImage).toHaveBeenCalledTimes(120)
  expect(main.context.rotate).toHaveBeenCalledTimes(60)
})

it('rebuilds only when the clamped DPR changes', () => {
  const atlas = createCanvasHarness()
  const painter = new CachedBubbleStarPainter(atlas.canvas, 3)
  atlas.context.createRadialGradient.mockClear()
  expect(painter.rebuild(3)).toBe(true)
  expect(atlas.context.createRadialGradient).not.toHaveBeenCalled()
  expect(painter.rebuild(2)).toBe(true)
  expect(atlas.context.createRadialGradient).toHaveBeenCalledTimes(30)
})

it.each(['missing-draw-image', 'draw-image-throws'] as const)(
  'disables cache and uses direct drawing when %s', failure => {
    const atlas = createCanvasHarness()
    const main = createCanvasHarness()
    if (failure === 'missing-draw-image') main.context.drawImage = undefined
    else main.context.drawImage.mockImplementationOnce(() => { throw new Error('draw failed') })
    const painter = new CachedBubbleStarPainter(atlas.canvas, 3)
    expect(() => painter.drawComplete(
      main.context, 100, 100, { color: 'coral', tier: 1 }, 0.4,
    )).not.toThrow()
    expect(main.context.createRadialGradient).toHaveBeenCalled()
    expect(painter.isUsable()).toBe(false)
  },
)
```

Also test atlas `getContext` returning null, warmup throwing, invalid DPR clamping to 1, and balanced save/restore after a runtime `drawImage` exception.

- [ ] **Step 2: Run the new tests and verify the implementation is missing**

```powershell
npx vitest run src/minigame/CachedBubbleStarPainter.test.ts
```

Expected: FAIL because `CachedBubbleStarPainter.ts` does not exist.

- [ ] **Step 3: Implement deterministic atlas layout and warmup**

Use these layout constants and calculations:

```ts
const CACHE_PADDING = 8
const clampPixelRatio = (value: number): number =>
  Number.isFinite(value) ? Math.min(3, Math.max(1, value)) : 1

const evenCellSize = (radius: number): number =>
  Math.ceil((2 * (radius * 1.12 + CACHE_PADDING)) / 2) * 2
```

For tiers 1, 2, and 3, this yields rows of `70`, `102`, and `138` logical pixels. Set logical atlas width to `5 * 138 = 690`. Set one layer height to `70 + 102 + 138 = 310`, total logical height to `620`; glow rows occupy the first 310 pixels and shell rows the second 310 pixels.

On every actual rebuild:

1. Clamp DPR to 1–3 and resize backing dimensions to `round(690 * dpr)` by `round(620 * dpr)`.
2. Set atlas context transform to DPR.
3. For every color and tier, clear its cell and render at the cell center with alpha 1 and scale 1.
4. Render glow into the first-layer cell and shell into the second-layer cell.
5. Store source rectangles in backing pixels and destination cell size in logical pixels under a `${color}:${tier}` key.
6. Mark the painter usable only after all 30 entries finish.

The atlas context—not the onscreen context—must be the only context on which warmup calls `createRadialGradient`.

- [ ] **Step 4: Implement cached drawing with permanent safe fallback**

For each cached layer, use this state pattern:

```ts
private drawLayer(
  context: Canvas2D,
  entry: CacheEntry,
  layer: 'glow' | 'shell',
  x: number,
  y: number,
  alpha: number,
  scale: number,
): boolean {
  if (!this.usable || !context.drawImage) return false
  const source = layer === 'glow' ? entry.glow : entry.shell
  context.save()
  try {
    context.globalAlpha = alpha
    context.translate(x, y)
    context.scale(scale, scale)
    context.drawImage(
      this.canvas,
      source.x,
      source.y,
      source.width,
      source.height,
      -entry.size / 2,
      -entry.size / 2,
      entry.size,
      entry.size,
    )
    return true
  } catch {
    this.usable = false
    return false
  } finally {
    context.restore()
  }
}
```

- `drawGlow` uses cached glow or `directBubbleStarPainter.drawGlow`.
- `drawEntity` uses cached shell; on success it calls `drawBubbleStarGlyph` live, and on failure it calls the complete direct entity exactly once.
- `drawComplete` calls the painter's own `drawGlow` and `drawEntity` so waiting and next stars also avoid bubble gradients.
- A rebuild failure clears entries, marks unusable, and returns false; later draw calls remain direct until a successful explicit rebuild.

- [ ] **Step 5: Run atlas and shared drawing tests**

```powershell
npx vitest run src/minigame/CachedBubbleStarPainter.test.ts src/game/starDrawing.test.ts src/game/BubbleStarBoardRenderer.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit the atlas painter**

```powershell
git add src/minigame/CachedBubbleStarPainter.ts src/minigame/CachedBubbleStarPainter.test.ts
git commit -m "feat: cache minigame bubble appearance"
```

---

### Task 3: Wire the Cached Painter into the Mini Game Host

**Files:**

- Modify: `src/minigame/MiniGameRenderer.ts:1-323`
- Modify: `src/minigame/MiniGameRenderer.test.ts`
- Modify: `src/minigame/WxGameSurface.ts:1-187`
- Modify: `src/minigame/WxGameSurface.test.ts:1-132`
- Modify: `src/minigame/startMiniGame.test.ts` canvas harness only

**Interfaces:**

- Consumes: `BubbleStarPainter` and `directBubbleStarPainter` from Task 1.
- Consumes: `CachedBubbleStarPainter` from Task 2.
- Preserves: `MiniGameRenderer.render(context, view)` and `WxGameSurface.render(view)` public signatures.

- [ ] **Step 1: Write failing renderer injection and second-canvas tests**

Add a renderer test that injects a painter and verifies both board and pipe preview use it:

```ts
const painter = {
  drawGlow: vi.fn(),
  drawEntity: vi.fn(),
  drawComplete: vi.fn(),
}
new MiniGameRenderer(painter).render(context, view({
  screen: 'playing',
  snapshot,
  settings: { soundEnabled: true, showNext: true },
}))
expect(painter.drawGlow).toHaveBeenCalled()
expect(painter.drawEntity).toHaveBeenCalled()
expect(painter.drawComplete).toHaveBeenCalledWith(
  expect.anything(),
  layout.pipe.x + layout.pipe.width / 2,
  expect.any(Number),
  expect.any(Object),
  0,
  1,
  expect.any(Number),
)
```

Update `WxGameSurface.test.ts` harness to return a screen canvas first and a distinct atlas canvas second. Add:

```ts
it('creates the atlas after the screen canvas and rebuilds it when DPR changes', () => {
  const { raw, screenCanvas, atlasCanvas, wxApi } = createWxMock(3)
  const surface = new WxGameSurface(wxApi)
  expect(raw.createCanvas.mock.results.map(result => result.value)).toEqual([
    screenCanvas,
    atlasCanvas,
  ])
  expect(atlasCanvas.width).toBe(690 * 3)
  expect(atlasCanvas.height).toBe(620 * 3)
  raw.getWindowInfo.mockReturnValue({
    windowWidth: 390,
    windowHeight: 844,
    pixelRatio: 2,
    safeArea: { left: 0, top: 47, right: 390, bottom: 810 },
  })
  surface.resize()
  expect(atlasCanvas.width).toBe(690 * 2)
  expect(atlasCanvas.height).toBe(620 * 2)
})
```

Add table cases where the second `createCanvas` throws/returns null, atlas context is null/throws, or the screen context lacks `drawImage`. Each case must still construct and render via the direct painter; only failure of the first screen canvas/context remains fatal.

- [ ] **Step 2: Run host tests and verify no painter injection exists**

```powershell
npx vitest run src/minigame/MiniGameRenderer.test.ts src/minigame/WxGameSurface.test.ts src/minigame/startMiniGame.test.ts
```

Expected: FAIL on constructor injection and second-canvas assertions.

- [ ] **Step 3: Inject one painter through `MiniGameRenderer`**

Add the constructor:

```ts
constructor(
  private readonly bubblePainter: BubbleStarPainter = directBubbleStarPainter,
) {}
```

Pass `this.bubblePainter` as the third argument to `drawBubbleStarBoard`, and replace the pipe preview's direct `drawBubbleStar` call with `this.bubblePainter.drawComplete`. Do not change transforms, reveal animation, clipping, or UI gradients.

- [ ] **Step 4: Build the default renderer after the screen canvas and first resize**

Change `WxGameSurface` from a parameter-property default renderer to an explicit field:

```ts
private readonly renderer: RendererPort
private cachedPainter: CachedBubbleStarPainter | null = null
```

After the first screen canvas/context has been assigned and `resize()` has established the clamped DPR:

1. If a renderer was injected, assign it and do not create an atlas.
2. Otherwise call `wxApi.createCanvas()` exactly once more.
3. Try to construct `CachedBubbleStarPainter` with the second canvas and current DPR.
4. Use it only when `isUsable()` is true; otherwise instantiate `MiniGameRenderer(directBubbleStarPainter)`.
5. Catch all second-canvas/cache errors and use the direct renderer without `showModal`.

At the end of future `resize()` calls, call `cachedPainter?.rebuild(this.pixelRatio)`. A failed rebuild leaves direct fallback active inside the cached painter. Never pass or store the onscreen context in atlas entries.

- [ ] **Step 5: Update runtime test canvases**

In `startMiniGame.test.ts`, make the screen context include `drawImage`, and make `createCanvas` return a separate atlas context after its first call. Keep all sensor assertions from the tilt plan intact.

- [ ] **Step 6: Run host and Mini Game renderer tests**

```powershell
npx vitest run src/minigame/CachedBubbleStarPainter.test.ts src/minigame/MiniGameRenderer.test.ts src/minigame/WxGameSurface.test.ts src/minigame/startMiniGame.test.ts
```

Expected: PASS, including all fallback cases.

- [ ] **Step 7: Commit host wiring**

```powershell
git add src/minigame/MiniGameRenderer.ts src/minigame/MiniGameRenderer.test.ts src/minigame/WxGameSurface.ts src/minigame/WxGameSurface.test.ts src/minigame/startMiniGame.test.ts
git commit -m "feat: use cached bubbles in minigame renderer"
```

---

### Task 4: Matter Sleeping and State-Change Waking

**Files:**

- Modify: `src/game/BubbleStarEngine.ts:32, 116-470`
- Modify: `src/game/BubbleStarEngine.test.ts:9-570`
- Create: `src/game/BubbleStarSleepingMatter.test.ts`

**Interfaces:**

- Preserves: `BubbleStarEnginePort` public API.
- Adds internally: `type GravityTiltState = -1 | 0 | 1`, `gravityTiltState`, `lastGravityTiltAt`, and `wakeActiveStars()`.
- Consumes: Matter `Sleeping.set(body, false)`.

- [ ] **Step 1: Add failing unit tests for engine sleeping and wake deduplication**

Extend the Matter mock body with `isStatic: false` and `isSleeping: false`, its fake engine with `enableSleeping: false`, and its API with:

```ts
Sleeping: {
  set: vi.fn((body: { isSleeping: boolean }, sleeping: boolean) => {
    body.isSleeping = sleeping
  }),
},
```

Add tests:

```ts
it('enables sleeping and creates dropped stars awake', () => {
  const { engine, matterEngine } = startEngine({ now: 0 })
  expect(matterEngine.enableSleeping).toBe(true)
  expect(engine.dropAt(210, 1_000)).toBe(true)
  const star = matterEngine.world.bodies.find(body => (
    (body as TestStarBody).plugin.game?.kind === 'star'
  )) as TestStarBody
  expect(matter.api.Sleeping.set).toHaveBeenCalledWith(star, false)
})

it('wakes active stars once per accepted left/upright/right state change', () => {
  const { engine, matterEngine } = startEngine({ now: 0 })
  expect(engine.dropAt(210, 1_000)).toBe(true)
  const star = matterEngine.world.bodies.find(body => (
    (body as TestStarBody).plugin.game?.kind === 'star'
  )) as TestStarBody
  matter.api.Sleeping.set.mockClear()

  engine.setGravityTilt(15 * Math.PI / 180, 1_001)
  expect(matter.api.Sleeping.set).toHaveBeenCalledWith(star, false)
  matter.api.Sleeping.set.mockClear()
  engine.setGravityTilt(15 * Math.PI / 180, 1_002)
  expect(matter.api.Sleeping.set).not.toHaveBeenCalled()
  engine.resetGravityTilt()
  expect(matter.api.Sleeping.set).toHaveBeenCalledWith(star, false)
})

it('does not wake walls or consumed stars during a gravity state change', () => {
  const { engine, matterEngine } = startEngine({ now: 0 })
  const consumed = starBody(900, 200, { color: 'coral', tier: 1 })
  consumed.plugin.game.consumed = true
  matterEngine.world.bodies.push(consumed)
  matter.api.Sleeping.set.mockClear()
  engine.setGravityTilt(-15 * Math.PI / 180, 1)
  expect(matter.api.Sleeping.set).not.toHaveBeenCalledWith(consumed, false)
  expect(matter.api.Sleeping.set.mock.calls.every(([body]) => !body.isStatic)).toBe(true)
})
```

- [ ] **Step 2: Run engine tests and verify sleeping is absent**

```powershell
npx vitest run src/game/BubbleStarEngine.test.ts
```

Expected: FAIL because `enableSleeping` and `Sleeping.set` are not used.

- [ ] **Step 3: Enable sleeping and wake only on discrete state changes**

Destructure `Sleeping` from Matter, set `engine.enableSleeping = true` immediately after `Engine.create()`, and explicitly call `Sleeping.set(body, false)` in `spawnStar()` before `World.add`.

Track accepted gravity state without changing the angle given to the existing controller:

```ts
type GravityTiltState = -1 | 0 | 1

const gravityTiltStateFor = (angle: number): GravityTiltState =>
  angle < 0 ? -1 : angle > 0 ? 1 : 0
```

Implement `setGravityTilt` as:

```ts
setGravityTilt(tiltRadians: number, realNow: number): boolean {
  if (!this.engine || this.destroyed || this.gameOver || this.paused) return false
  const accepted = this.tiltGravity.setTarget(tiltRadians, realNow)
  if (!accepted) return false
  const nextState = gravityTiltStateFor(tiltRadians)
  const timestampRegressed = this.lastGravityTiltAt !== null && realNow < this.lastGravityTiltAt
  this.lastGravityTiltAt = realNow
  if (nextState !== this.gravityTiltState || timestampRegressed) {
    this.gravityTiltState = nextState
    this.wakeActiveStars()
  }
  return true
}
```

Implement reset and wake as:

```ts
resetGravityTilt(): void {
  const shouldWake = this.gravityTiltState !== 0
  this.gravityTiltState = 0
  this.lastGravityTiltAt = null
  this.applyGravity(this.tiltGravity.reset())
  if (shouldWake) this.wakeActiveStars()
}

private wakeActiveStars(): void {
  if (!this.engine) return
  for (const body of Composite.allBodies(this.engine.world)) {
    const data = starData(body)
    if (body.isStatic || !data || data.consumed) continue
    Sleeping.set(body, false)
  }
}
```

This preserves PWA input angles: Mini Game sends ±15°, while browser callers may continue sending their existing ±20° targets. Matter collision handling is not replaced; awake collisions wake sleeping neighbors through Matter's own engine.

- [ ] **Step 4: Add real Matter stability and wake tests**

Create `BubbleStarSleepingMatter.test.ts` using the real `matter-js` import. Include three cases:

1. Start `BubbleStarEngine`, inspect its internal Matter engine through a test-only type assertion, drop one bubble, force it asleep, change to +15°, verify awake; force asleep again, repeat +15°, verify it stays asleep; reset upright, verify awake.
2. Build a 60-circle tier-one stack with the production material and `positionIterations = 8`, `enableSleeping = true`; run two `1000 / 60ms` updates per host frame for 360 host frames; assert finite position/velocity, at least one sleeping body, and maximum nominal overlap `<= 2px`.
3. After the stack stabilizes, wake all bodies and apply fixed -15° and +15° gravity in separate runs; assert centroid displacement is left-negative/right-positive and absolute displacement differs by less than 3px.

Use these exact production values in the test body options:

```ts
{
  density: 0.0016,
  friction: 0.24,
  frictionAir: 0.008,
  restitution: 0.12,
}
```

- [ ] **Step 5: Run mock and real Matter tests**

```powershell
npx vitest run src/game/BubbleStarEngine.test.ts src/game/BubbleStarSleepingMatter.test.ts src/game/tiltGravityMatter.test.ts
```

Expected: PASS with overlap at or below 2px and correct left/right centroid signs.

- [ ] **Step 6: Commit sleeping support**

```powershell
git add src/game/BubbleStarEngine.ts src/game/BubbleStarEngine.test.ts src/game/BubbleStarSleepingMatter.test.ts
git commit -m "perf: sleep stable bubble bodies"
```

---

### Task 5: Repeatable Browser A/B Performance Gate

**Files:**

- Create: `scripts/verify-minigame-render-performance.mjs`
- Create: `scripts/verify-minigame-render-performance.test.mjs`
- Modify: `package.json:5-29`

**Interfaces:**

- Produces: `parsePerformanceReport(text)` and `assessPerformanceReport(report)`.
- Produces CLI: `node scripts/verify-minigame-render-performance.mjs --port 9222 --url http://127.0.0.1:5174/`.
- Report shape: `{ directMs, cachedMs, improvement, cachedMainRadialGradients, bubbles, pixelRatio, cpuRate }`.

- [ ] **Step 1: Write the failing report-assessor Node tests**

Create `scripts/verify-minigame-render-performance.test.mjs`:

```js
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  assessPerformanceReport,
  parsePerformanceReport,
} from './verify-minigame-render-performance.mjs'

const passing = {
  directMs: 16,
  cachedMs: 8,
  improvement: 0.5,
  cachedMainRadialGradients: 0,
  bubbles: 60,
  pixelRatio: 3,
  cpuRate: 8,
}

test('accepts a 60-bubble cached frame at least 40% faster than direct drawing', () => {
  assert.deepEqual(parsePerformanceReport(JSON.stringify(passing)), passing)
  assert.deepEqual(assessPerformanceReport(passing), [])
})

test('reports every benchmark contract violation', () => {
  const failures = assessPerformanceReport({
    ...passing,
    improvement: 0.39,
    cachedMainRadialGradients: 1,
    bubbles: 59,
    pixelRatio: 2,
    cpuRate: 4,
  })
  assert.equal(failures.length, 5)
  assert.match(failures.join('\n'), /40%/)
  assert.match(failures.join('\n'), /radial gradient/i)
  assert.match(failures.join('\n'), /60 bubbles/i)
  assert.match(failures.join('\n'), /pixel ratio 3/i)
  assert.match(failures.join('\n'), /CPU rate 8/i)
})
```

- [ ] **Step 2: Run the Node test and verify the script is missing**

```powershell
node --test scripts/verify-minigame-render-performance.test.mjs
```

Expected: FAIL because the benchmark module does not exist.

- [ ] **Step 3: Implement report parsing and assessment**

Start `verify-minigame-render-performance.mjs` with:

```js
export const parsePerformanceReport = text => {
  const report = JSON.parse(text)
  if (!report || typeof report !== 'object' || Array.isArray(report)) {
    throw new Error('Performance report must be a JSON object')
  }
  return report
}

export const assessPerformanceReport = report => {
  const failures = []
  if (!(report.improvement >= 0.4)) failures.push('cached total time did not improve by 40%')
  if (report.cachedMainRadialGradients !== 0) {
    failures.push(`cached main radial gradient count was ${report.cachedMainRadialGradients}`)
  }
  if (report.bubbles !== 60) failures.push(`benchmark did not render 60 bubbles: ${report.bubbles}`)
  if (report.pixelRatio !== 3) failures.push(`benchmark did not use pixel ratio 3: ${report.pixelRatio}`)
  if (report.cpuRate !== 8) failures.push(`benchmark did not use CPU rate 8: ${report.cpuRate}`)
  return failures
}
```

- [ ] **Step 4: Implement the CDP benchmark runner**

The CLI must perform these exact operations:

1. Parse `--port` as an integer 1–65535 and `--url` with default `http://127.0.0.1:5174/`.
2. Fetch `http://127.0.0.1:<port>/json`, connect the first page target's `webSocketDebuggerUrl`, and correlate CDP commands by numeric id.
3. Enable `Page`, call `Emulation.setCPUThrottlingRate({ rate: 8 })`, navigate to the Vite URL, and wait until `document.readyState === 'complete'`.
4. Evaluate an async browser expression that imports `BubbleStarEngine`, `drawBubbleStarBoard`, `directBubbleStarPainter`, and `CachedBubbleStarPainter` through Vite module URLs.
5. Build a detached 1260×1920 main canvas, scale it to DPR 3, and create a separate atlas canvas.
6. For each measured run, start a fresh `BubbleStarEngine`, call its runtime-accessible `spawnStar` method to add exactly 60 tier-one bodies in ten rows and six columns, and cycle colors with `(row + column) % 5` so adjacent bodies do not merge. Use `x = 47 + column * 65` and `y = 604 - row * 50`, then run 360 host frames to settle and allow sleeping before timing.
7. Warm each painter for 30 frames. During each of 180 measured frames, advance the scenario clock by `1000 / 60`, call `engine.step(at)`, obtain `engine.getSnapshot(at)`, and render it. This makes the reported number total steady-frame time—fixed-step physics, snapshot, and drawing—not drawing alone. Clear and reset the DPR transform for every frame.
8. Wrap only the main context's `createRadialGradient` during cached measurement and count calls attributable to board rendering; atlas warmup is finished before the count starts.
9. Return means and `improvement = (directMs - cachedMs) / directMs` with `bubbles: 60`, `pixelRatio: 3`, and `cpuRate: 8`.
10. Call `assessPerformanceReport`; print JSON and exit nonzero with every failure when the result is not empty. Restore CPU throttling to 1 and close the socket in `finally`.

Use this measurement helper inside the browser expression:

```js
const measure = (painter, scenario, frames) => {
  const started = performance.now()
  for (let frame = 0; frame < frames; frame += 1) {
    scenario.at += 1000 / 60
    scenario.engine.step(scenario.at)
    const snapshot = scenario.engine.getSnapshot(scenario.at)
    context.setTransform(3, 0, 0, 3, 0, 0)
    context.clearRect(0, 0, 420, 640)
    drawBubbleStarBoard(context, snapshot, painter)
  }
  return (performance.now() - started) / frames
}
```

Run direct and cached measurements with separate freshly settled scenarios, alternate their order for five rounds, destroy each scenario after timing, and use the median direct mean and median cached mean. This prevents physics history and one warmup/order effect from deciding the 40% gate.

- [ ] **Step 5: Add package commands and run assessor tests**

Add:

```json
"verify:minigame-performance": "node scripts/verify-minigame-render-performance.mjs",
```

Append `scripts/verify-minigame-render-performance.test.mjs` to the explicit `node --test` list in `test:minigame`.

Run:

```powershell
node --test scripts/verify-minigame-render-performance.test.mjs
```

Expected: PASS.

- [ ] **Step 6: Run the 3× DPR, 8× CPU browser benchmark**

Start Vite:

```powershell
npm run dev -- --host 127.0.0.1
```

Start an isolated headless Chrome instance with remote debugging on port 9222, then run:

```powershell
node scripts/verify-minigame-render-performance.mjs --port 9222 --url http://127.0.0.1:5174/
```

Expected JSON: `bubbles` 60, `pixelRatio` 3, `cpuRate` 8, `cachedMainRadialGradients` 0, and `improvement >= 0.4`. Stop the temporary Vite and Chrome processes after collecting the report.

- [ ] **Step 7: Commit the benchmark gate**

```powershell
git add package.json scripts/verify-minigame-render-performance.mjs scripts/verify-minigame-render-performance.test.mjs
git commit -m "test: add minigame render performance gate"
```

---

### Task 6: Full Regression and Device Acceptance Handoff

**Files:**

- Verify: every file changed in Tasks 1-5
- Do not create: upload artifacts, credentials, or committed benchmark screenshots

**Interfaces:**

- Produces: a verified implementation ready for review and a precise WeChat device check.

- [ ] **Step 1: Run all Mini Game tests, including Node tools**

```powershell
npm run test:minigame
```

Expected: all Vitest Mini Game files and all listed Node tests PASS.

- [ ] **Step 2: Run all Web tests**

```powershell
npm test
```

Expected: all Web/shared tests PASS, including direct-painter rendering.

- [ ] **Step 3: Run both production builds**

```powershell
npm run build
npm run build:minigame
```

Expected: both builds complete successfully. Do not run `npm run upload:minigame`.

- [ ] **Step 4: Re-run the performance gate and Matter acceptance tests from clean processes**

```powershell
npx vitest run src/game/BubbleStarSleepingMatter.test.ts src/game/tiltGravityMatter.test.ts
node scripts/verify-minigame-render-performance.mjs --port 9222 --url http://127.0.0.1:5174/
```

Expected: maximum overlap `<= 2px`, finite state, correct left/right direction, no cached main bubble gradients, and at least 40% total render improvement.

- [ ] **Step 5: Inspect the final diff**

```powershell
git diff --check
git status --short
git diff --stat 915572e..HEAD
git diff --name-only 915572e..HEAD
```

Expected: no material constants, game rules, dependency versions, credentials, release files, or user main-worktree files changed. `package-lock.json` remains unchanged because no dependency is added.

- [ ] **Step 6: Perform the WeChat real-device acceptance check**

In WeChat Developer Tools, preview the local Mini Game build without uploading. On a physical phone:

1. Continuously drop until the board contains 60 bubbles, then wait for visible motion to settle.
2. Sample `requestAnimationFrame` timestamps for 10 seconds.
3. Verify every complete rolling one-second window contains at least 50 callbacks; exclude app hide/show and debugger pauses.
4. Hold the phone at -6° for more than 2 seconds and verify bubbles continue rolling left without shaking.
5. Hold +6° and verify rightward motion; return strictly inside ±3° and verify upright gravity.
6. Confirm visual parity for glow, film, reflection arcs, tier-three sparkles, rotating star glyphs, merge scaling, waiting bubble, and next-bubble reveal.

If the frame target fails, record separate draw and physics timings and stop. Do not lower DPR or physics quality in this implementation without a new design decision.
