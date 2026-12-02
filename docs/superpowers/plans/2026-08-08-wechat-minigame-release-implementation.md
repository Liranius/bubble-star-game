# WeChat Mini Game Release Support Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a native WeChat Mini Game build, test, verification, and manual GitHub Actions upload path while preserving the existing Web/PWA product and sharing one physics/rules implementation.

**Architecture:** Extract a DOM-free Matter.js engine and structural Canvas 2D board renderer from `BubbleStarGame`, then keep the current React application as the Web host and add a separate all-Canvas WeChat host under `src/minigame`. Build the WeChat entry as one IIFE `game.js`, generate a strict project configuration, verify the package locally and in normal CI, and upload development versions only from a credential-gated manual workflow.

**Tech Stack:** TypeScript, React 19, Matter.js, Canvas 2D, Vite/Rollup, Vitest/jsdom, Node.js 24.17.0, `minigame-api-typings`, `miniprogram-ci`, GitHub Actions.

## Global Constraints

- Keep Web/PWA and WeChat Mini Game as separate hosts over one shared physics/rules engine; do not duplicate collision, scoring, combo, danger, generation, or shake rules.
- Keep the current Web production base `/bubble-star-game/`, PWA behavior, Debian/Nginx release flow, and React component interfaces unchanged unless a task explicitly names an interface change.
- The WeChat host must not import React, React DOM, CSS, `virtual:pwa-register`, or browser storage/PWA modules.
- The WeChat game is portrait-only and must avoid both the safe area and the menu-button rectangle.
- Preserve the existing storage keys and formats exactly: `bubble-star:has-started:v1`, `bubble-star:high-score:v3`, and `bubble-star:settings:v2`.
- Preserve shake threshold `8`, cooldown `2000ms`, direction rules, and strength clamp `0.75–1.5`.
- Preserve game design size `420 × 640`, danger threshold `1500ms`, danger grace `700ms`, drop cooldown `450ms`, and combo window `3000ms`.
- `dist/minigame` must contain exactly the required project files and remain at or below `4 × 1024 × 1024` bytes.
- When `WECHAT_MINIGAME_APP_ID` is absent, generate `project.config.json` with `appid: "touristappid"`; normal CI must not require WeChat credentials.
- Upload inputs are: version matching `^\d+\.\d+\.\d+$`, trimmed description length `1–100`, and integer robot number `1–30` with default `1`.
- Upload only a WeChat development version. Setting an experience version, submitting for review, and publishing remain manual platform operations.
- Never commit, print, or bundle the code-upload private key. GitHub Actions must use a temporary mode-`0600` file and remove it under `if: always()`.
- Use TDD for every behavior change: add one focused failing test, observe the expected failure, add the minimum implementation, and rerun the focused test before broader suites.
- Preserve the user's unrelated working-tree changes in `.gitignore`, `docs/debian-github-actions-deployment-standard.md`, and `resume`.

---

## Planned File Map

### Shared game/runtime files

- Create `src/platform/keyValueStorage.ts`: platform-neutral string storage contract and safe browser adapter lookup.
- Create `src/game/shakeDetection.ts`: pure, stateful acceleration-to-shake detector shared by Web and WeChat.
- Create `src/game/BubbleStarEngine.ts`: DOM-free Matter.js simulation, game time, commands, events, and render snapshots.
- Create `src/game/canvas2d.ts`: minimal structural Canvas 2D interface used by shared drawing code.
- Create `src/game/BubbleStarBoardRenderer.ts`: render one engine snapshot in `420 × 640` design coordinates.
- Modify `src/game/BubbleStarGame.ts`: reduce it to the Web canvas/input/frame/audio host over the engine and renderer.
- Modify `src/game/starDrawing.ts`: accept the structural shared Canvas 2D type.
- Modify `src/game/audio.ts`: consume shared sound-event parameters without changing browser behavior.
- Modify `src/game/gameSettings.ts`, `src/game/scoreStorage.ts`, `src/game/visitStorage.ts`: accept `KeyValueStorage` without depending on the DOM `Storage` type.
- Modify `src/hooks/useDeviceShake.ts`: adapt browser motion events to `ShakeDetector`.

### WeChat host files

- Create `src/minigame/wxApi.ts`: narrow injectable WeChat API contract used by runtime code and tests.
- Create `src/minigame/layout.ts`: safe-area/menu-aware portrait layout and coordinate transforms.
- Create `src/minigame/hitMap.ts`: deterministic UI and board hit resolution.
- Create `src/minigame/wxStorage.ts`: `wx` storage adapter.
- Create `src/minigame/MiniGameRenderer.ts`: all-Canvas home, HUD, settings, game-over, and error UI.
- Create `src/minigame/MiniGameApp.ts`: state controller, engine events, touch routing, persistence, and frame loop.
- Create `src/minigame/WxGameSurface.ts`: canvas creation, resize data, touch registration, and teardown.
- Create `src/minigame/WxToneAudio.ts`: procedural Web Audio adapter with silent fallback.
- Create `src/minigame/WxShakeInput.ts`: accelerometer lifecycle over `ShakeDetector`.
- Create `src/minigame/WxLifecycle.ts`: show/hide/window-resize registration and cleanup.
- Create `src/minigame/startMiniGame.ts`: testable composition function that receives an injected `WxApi`.
- Create `src/minigame/game.ts`: composition root only.

### Build, upload, and documentation files

- Create `tsconfig.minigame.json` and `vite.minigame.config.ts`: WeChat-only type check and IIFE bundle.
- Create `minigame/game.json` and `minigame/project.config.template.json`: checked-in source configuration.
- Create `scripts/write-minigame-config.mjs`: copy strict configuration and inject AppID.
- Create `scripts/verify-minigame-build.mjs` and `scripts/verify-minigame-build.test.mjs`: artifact security and size checks.
- Create `scripts/upload-minigame.mjs` and `scripts/upload-minigame.test.mjs`: validated `miniprogram-ci` wrapper.
- Create `scripts/minigame-docs.test.mjs`: documentation and normal-CI contract assertions.
- Create `.github/workflows/upload-minigame.yml`: manual credential-gated upload.
- Modify `.github/workflows/ci.yml`: add WeChat tests/build/verification without upload.
- Modify `package.json`, `package-lock.json`, `tsconfig.json`, and `tsconfig.node.json`: dependencies, scripts, and project references.
- Modify `README.md` and create `docs/wechat-minigame-release.md`: operator instructions and acceptance checklist.

---

### Task 1: Make Browser Persistence Platform-Neutral

**Files:**

- Create: `src/platform/keyValueStorage.ts`
- Create: `src/platform/keyValueStorage.test.ts`
- Modify: `src/game/gameSettings.ts`
- Modify: `src/game/scoreStorage.ts`
- Modify: `src/game/visitStorage.ts`
- Test: `src/game/gameSettings.test.ts`
- Test: `src/game/scoreStorage.test.ts`
- Test: `src/game/visitStorage.test.ts`

**Interfaces:**

- Produces: `export interface KeyValueStorage { getItem(key: string): string | null; setItem(key: string, value: string): void }`
- Produces: `export function getBrowserStorage(): KeyValueStorage | undefined`
- Consumes: existing storage keys and serialization behavior without changing their public read/write functions.

- [ ] **Step 1: Write the failing platform-storage test**

```ts
import { describe, expect, it, vi } from 'vitest'
import { getBrowserStorage, type KeyValueStorage } from './keyValueStorage'

describe('getBrowserStorage', () => {
  it('returns localStorage when it is readable', () => {
    expect(getBrowserStorage()).toBe(window.localStorage)
  })

  it('returns undefined when localStorage access throws', () => {
    const getter = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(getBrowserStorage()).toBeUndefined()
    getter.mockRestore()
  })

  it('accepts a non-DOM storage implementation structurally', () => {
    const memory: KeyValueStorage = {
      getItem: () => null,
      setItem: () => undefined,
    }
    expect(memory.getItem('key')).toBeNull()
  })
})
```

- [ ] **Step 2: Run the focused test and observe the missing module**

Run: `npx vitest run src/platform/keyValueStorage.test.ts`

Expected: FAIL because `src/platform/keyValueStorage.ts` does not exist.

- [ ] **Step 3: Add the storage contract and safe browser lookup**

```ts
export interface KeyValueStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export const getBrowserStorage = (): KeyValueStorage | undefined => {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}
```

In each of the three storage modules, replace the private `Pick<Storage, ...>` type and duplicated `fallbackStorage` function with imports of `KeyValueStorage` and `getBrowserStorage`. Preserve every key, fallback value, migration path, validation rule, and return value.

- [ ] **Step 4: Run focused and existing persistence tests**

Run: `npx vitest run src/platform/keyValueStorage.test.ts src/game/gameSettings.test.ts src/game/scoreStorage.test.ts src/game/visitStorage.test.ts`

Expected: PASS for all tests.

- [ ] **Step 5: Commit the persistence boundary**

```powershell
git add src/platform/keyValueStorage.ts src/platform/keyValueStorage.test.ts src/game/gameSettings.ts src/game/scoreStorage.ts src/game/visitStorage.ts
git commit -m "refactor: make game persistence platform neutral"
```

---

### Task 2: Share Shake Detection Between Platforms

**Files:**

- Create: `src/game/shakeDetection.ts`
- Create: `src/game/shakeDetection.test.ts`
- Modify: `src/hooks/useDeviceShake.ts`
- Modify: `src/hooks/useDeviceShake.test.tsx`

**Interfaces:**

- Produces: `SHAKE_THRESHOLD`, `SHAKE_COOLDOWN_MS`, `ShakeDirection`, `ShakeCommand`, `ShakeSample`, and `ShakeDetector` from `src/game/shakeDetection.ts`.
- Produces: `ShakeDetector.push(sample: ShakeSample, now: number): ShakeCommand | null` and `ShakeDetector.reset(): void`.
- Consumes: Web hook maps `DeviceMotionEvent` fields into `ShakeSample`; Task 7 maps WeChat accelerometer samples into the same detector.

- [ ] **Step 1: Write pure detector tests**

```ts
import { describe, expect, it } from 'vitest'
import { ShakeDetector } from './shakeDetection'

describe('ShakeDetector', () => {
  it('emits a clamped directional command above threshold', () => {
    const detector = new ShakeDetector()
    expect(detector.push({ accelerationX: -18 }, 1000)).toEqual({
      direction: -1,
      strength: 1.5,
    })
  })

  it('uses gravity deltas and enforces the two-second cooldown', () => {
    const detector = new ShakeDetector()
    expect(detector.push({ gravityX: 2 }, 0)).toBeNull()
    expect(detector.push({ gravityX: 11 }, 100)).toEqual({ direction: 1, strength: 0.75 })
    expect(detector.push({ accelerationX: -20 }, 1500)).toBeNull()
    expect(detector.push({ accelerationX: -12 }, 2100)).toEqual({ direction: -1, strength: 1 })
  })

  it('forgets gravity and cooldown state after reset', () => {
    const detector = new ShakeDetector()
    detector.push({ accelerationX: 12 }, 1000)
    detector.reset()
    expect(detector.push({ accelerationX: 12 }, 1001)).toEqual({ direction: 1, strength: 1 })
  })
})
```

- [ ] **Step 2: Run the detector test and observe the missing module**

Run: `npx vitest run src/game/shakeDetection.test.ts`

Expected: FAIL because `shakeDetection.ts` does not exist.

- [ ] **Step 3: Implement `ShakeDetector` and adapt the Web hook**

```ts
export const SHAKE_THRESHOLD = 8
export const SHAKE_COOLDOWN_MS = 2_000

export type ShakeDirection = -1 | 1
export interface ShakeCommand { direction: ShakeDirection; strength: number }
export interface ShakeSample { accelerationX?: number | null; gravityX?: number | null }

export class ShakeDetector {
  private previousGravityX: number | null = null
  private lastShakeAt: number | null = null

  push(sample: ShakeSample, now: number): ShakeCommand | null {
    let value: number | null = Number.isFinite(sample.accelerationX)
      ? Number(sample.accelerationX)
      : null
    if (value === null && Number.isFinite(sample.gravityX)) {
      const gravityX = Number(sample.gravityX)
      const previous = this.previousGravityX
      this.previousGravityX = gravityX
      if (previous === null) return null
      value = gravityX - previous
    }
    if (value === null || Math.abs(value) < SHAKE_THRESHOLD) return null
    if (this.lastShakeAt !== null && now - this.lastShakeAt < SHAKE_COOLDOWN_MS) return null
    this.lastShakeAt = now
    return {
      direction: value < 0 ? -1 : 1,
      strength: Math.min(1.5, Math.max(0.75, Math.abs(value) / 12)),
    }
  }

  reset(): void {
    this.previousGravityX = null
    this.lastShakeAt = null
  }
}
```

Update `useDeviceShake` to own one detector per mounted hook, call `push` with `Date.now()`, invoke `onShake` only for non-null commands, and call `reset` whenever the listener is disabled or removed. Re-export the public shake types from the hook so existing imports remain source-compatible.

- [ ] **Step 4: Run detector and Web motion tests**

Run: `npx vitest run src/game/shakeDetection.test.ts src/hooks/useDeviceShake.test.tsx src/App.test.tsx`

Expected: PASS; existing permission and enable/disable behavior remains unchanged.

- [ ] **Step 5: Commit the shared shake detector**

```powershell
git add src/game/shakeDetection.ts src/game/shakeDetection.test.ts src/hooks/useDeviceShake.ts src/hooks/useDeviceShake.test.tsx
git commit -m "refactor: share shake detection rules"
```

---

### Task 3: Extract the DOM-Free Physics Engine

**Files:**

- Create: `src/game/BubbleStarEngine.ts`
- Create: `src/game/BubbleStarEngine.test.ts`
- Modify: `src/game/BubbleStarGame.ts`
- Modify: `src/game/BubbleStarGame.test.ts`

**Interfaces:**

- Produces:

```ts
export type GameSoundEvent =
  | { kind: 'drop' }
  | { kind: 'merge'; tier: StarTier }
  | { kind: 'clear' }
  | { kind: 'combo'; count: number }
  | { kind: 'game-over' }

export type NextStarUpdateReason = 'initial' | 'generated' | 'swapped'

export interface BubbleStarEngineEvents {
  onScore(delta: number): void
  onNextStar(star: StarKind, reason: NextStarUpdateReason): void
  onGameOver(): void
  onSound(event: GameSoundEvent): void
}

export interface RenderStar {
  id: number
  x: number
  y: number
  angle: number
  star: StarKind
  scaleStartedAt?: number
}

export interface BubbleStarSnapshot {
  now: number
  currentStar: StarKind
  nextStar: StarKind
  previewX: number
  waitingStarY: number
  stars: readonly RenderStar[]
  particles: readonly EffectParticle[]
  rings: readonly EffectRing[]
  comboFeedback: readonly ComboFeedback[]
  hasDanger: boolean
  gameOver: boolean
}

export interface BubbleStarEnginePort {
  start(realNow: number): void
  step(realNow: number): void
  movePreview(designX: number): void
  dropAt(designX: number, realNow: number): boolean
  swapCurrentAndNext(): boolean
  shake(direction: ShakeDirection, strength: number): boolean
  setPreviewEnabled(enabled: boolean): void
  setPaused(paused: boolean, realNow: number): void
  getSnapshot(realNow: number): BubbleStarSnapshot
  destroy(): void
}
```

- Produces: `BubbleStarEngine implements BubbleStarEnginePort` with the exact methods shown above.
- Consumes: existing game rules, generation, effects, Matter.js, and shake direction type. It must not consume Canvas, DOM events, browser audio, animation frames, or browser clocks.
- Preserves: `BubbleStarGame` public options and methods for Web consumers.

- [ ] **Step 1: Add an engine test that cannot pass through the current Web class**

```ts
import { describe, expect, it, vi } from 'vitest'
import { BubbleStarEngine } from './BubbleStarEngine'

describe('BubbleStarEngine', () => {
  it('starts, drops, steps, and reports a render snapshot without DOM globals', () => {
    const onNextStar = vi.fn()
    const onSound = vi.fn()
    const engine = new BubbleStarEngine({
      onScore: vi.fn(),
      onNextStar,
      onGameOver: vi.fn(),
      onSound,
    })
    engine.start(1000)
    expect(engine.dropAt(210, 1000)).toBe(true)
    engine.step(1016)
    const snapshot = engine.getSnapshot(1016)
    expect(snapshot.stars).toHaveLength(1)
    expect(snapshot.previewX).toBe(210)
    expect(onNextStar).toHaveBeenCalledWith(expect.any(Object), 'initial')
    expect(onSound).toHaveBeenCalledWith({ kind: 'drop' })
    engine.destroy()
  })
})
```

- [ ] **Step 2: Run the focused engine test and observe the missing class**

Run: `npx vitest run src/game/BubbleStarEngine.test.ts`

Expected: FAIL because `BubbleStarEngine` is not defined.

- [ ] **Step 3: Move simulation state and commands into `BubbleStarEngine`**

Move the Matter engine setup, star body plugin data, active-board lookup, game clock, combo state, generation state, collision handler, spawn, danger tracking, pause accounting, swapping, shaking, and effect collections from `BubbleStarGame` into the new class. Replace each direct audio call with the matching `onSound` event. Replace `performance.now()` with the numeric `realNow` argument. Make `dropAt` return `false` for not-started, cooldown, paused, destroyed, or game-over attempts and `true` only after a body is added.

Move `NextStarUpdateReason` into `BubbleStarEngine.ts` beside the callback contract, then re-export that type from `BubbleStarGame.ts` so `App.tsx` and existing imports remain source-compatible without creating an engine-to-Web-host dependency.

Use these exact design constants in the engine:

```ts
export const BUBBLE_STAR_DESIGN_WIDTH = 420
export const BUBBLE_STAR_DESIGN_HEIGHT = 640
export const BUBBLE_STAR_DANGER_LINE_Y = 112
const DANGER_THRESHOLD_MS = 1500
const DANGER_GRACE_MS = 700
const DROP_COOLDOWN_MS = 450
const COMBO_WINDOW_MS = 3000
```

`step(realNow)` must prune expired particles, rings, and combo feedback using game time. `getSnapshot(realNow)` must convert active Matter bodies into plain `RenderStar` objects and return copied readonly arrays so renderers cannot mutate engine collections.

- [ ] **Step 4: Move simulation-focused test cases and keep host-only cases in place**

Move or recreate the current tests for generation protection, swap eligibility, shake forces, waiting-star position, merge/clear collision behavior, combo timing, effects, pause timing, and danger timing in `BubbleStarEngine.test.ts`. Keep first-drop permission, pointer capture, pointer coordinate mapping, Canvas resize, and animation scheduling in `BubbleStarGame.test.ts`.

Add a source-boundary assertion:

```ts
import { readFile } from 'node:fs/promises'

it('does not depend on browser or WeChat globals', async () => {
  const source = await readFile(new URL('./BubbleStarEngine.ts', import.meta.url), 'utf8')
  expect(source).not.toMatch(/\b(window|document|navigator|wx|HTMLCanvasElement|PointerEvent)\b/)
})
```

- [ ] **Step 5: Adapt `BubbleStarGame` to drive the engine without changing its public API**

`BubbleStarGame.start()` must create/start the engine with `performance.now()`, schedule frames, and forward engine sound events to the existing `GameAudio`. Keep the existing first-drop promise gate in the Web host. Convert browser client X to design X before calling `engine.movePreview` or `engine.dropAt`. `setPaused` passes `performance.now()` to the engine. `destroy` removes browser resources and then destroys the engine.

- [ ] **Step 6: Run engine, Web host, component, and app tests**

Run: `npx vitest run src/game/BubbleStarEngine.test.ts src/game/BubbleStarGame.test.ts src/components/GameCanvas.test.tsx src/App.test.tsx`

Expected: PASS with the existing Web behavior and callback order preserved.

- [ ] **Step 7: Commit the shared engine extraction**

```powershell
git add src/game/BubbleStarEngine.ts src/game/BubbleStarEngine.test.ts src/game/BubbleStarGame.ts src/game/BubbleStarGame.test.ts
git commit -m "refactor: extract shared bubble star engine"
```

---

### Task 4: Extract the Shared Board Renderer and Finish the Web Host

**Files:**

- Create: `src/game/canvas2d.ts`
- Create: `src/game/BubbleStarBoardRenderer.ts`
- Create: `src/game/BubbleStarBoardRenderer.test.ts`
- Modify: `src/game/starDrawing.ts`
- Modify: `src/game/starDrawing.test.ts`
- Modify: `src/game/BubbleStarGame.ts`
- Modify: `src/game/BubbleStarGame.test.ts`

**Interfaces:**

- Produces: structural `Canvas2D` with the drawing properties/methods used by `starDrawing` and the board renderer.
- Produces: `export function drawBubbleStarBoard(context: Canvas2D, snapshot: BubbleStarSnapshot): void`.
- Consumes: `BubbleStarSnapshot`, design constants, star configuration, and effect progress helpers.
- Web host remains responsible for backing-store resize, pixel ratio, clear, centering, and scale before calling the board renderer.

- [ ] **Step 1: Write a renderer test over a recording context**

```ts
it('draws the board entirely in design coordinates', () => {
  const context = createRecordingContext()
  drawBubbleStarBoard(context, {
    now: 1000,
    currentStar: { color: 'coral', tier: 1 },
    nextStar: { color: 'gold', tier: 1 },
    previewX: 210,
    waitingStarY: 70,
    stars: [], particles: [], rings: [], comboFeedback: [],
    hasDanger: false,
    gameOver: false,
  })
  expect(context.fillRect).toHaveBeenCalledWith(0, 0, 420, 640)
  expect(context.moveTo).toHaveBeenCalledWith(12, 112)
  expect(context.lineTo).toHaveBeenCalledWith(408, 112)
})
```

- [ ] **Step 2: Run the renderer test and observe the missing renderer**

Run: `npx vitest run src/game/BubbleStarBoardRenderer.test.ts`

Expected: FAIL because the renderer and structural context do not exist.

- [ ] **Step 3: Define the structural drawing interface and adapt star drawing**

Declare only the properties and methods currently used: state stack, transforms, paths, `arc`, `ellipse`, rect clearing/filling, stroke/fill, dash, text, alpha, shadows, line styles, font, and text alignment. Change `drawBubbleStar`, `traceStar`, and `drawSparkles` to accept `Canvas2D`; do not alter drawing math or colors.

- [ ] **Step 4: Move board, danger, guide, particles, rings, and combo text drawing into the shared renderer**

`drawBubbleStarBoard` fills the `420 × 640` background, draws the line/guide, draws snapshot stars using `getSuccessorScale`, draws the waiting star unless game over, and renders active effects using snapshot time. It must not resize a canvas, query a bounding rectangle, schedule a frame, or mutate snapshot arrays.

- [ ] **Step 5: Delegate Web drawing to the shared renderer**

Keep `BubbleStarGame.draw` responsible for obtaining the browser context, reading the CSS rectangle once, setting the pixel-ratio transform, clearing CSS pixels, translating/ scaling to design coordinates, and calling `drawBubbleStarBoard`. Delete the duplicated board drawing methods from the Web host.

- [ ] **Step 6: Run drawing and Web regression tests**

Run: `npx vitest run src/game/BubbleStarBoardRenderer.test.ts src/game/starDrawing.test.ts src/game/BubbleStarGame.test.ts src/components/GameCanvas.test.tsx`

Expected: PASS, including the existing “reads layout once per frame” and centered coordinate mapping tests.

- [ ] **Step 7: Commit the shared renderer**

```powershell
git add src/game/canvas2d.ts src/game/BubbleStarBoardRenderer.ts src/game/BubbleStarBoardRenderer.test.ts src/game/starDrawing.ts src/game/starDrawing.test.ts src/game/BubbleStarGame.ts src/game/BubbleStarGame.test.ts
git commit -m "refactor: share bubble star board rendering"
```

---

### Task 5: Add WeChat API, Storage, Layout, and Hit-Test Foundations

**Files:**

- Modify: `package.json`
- Modify: `package-lock.json`
- Create: `tsconfig.minigame.json`
- Create: `src/minigame/wxApi.ts`
- Create: `src/minigame/wxStorage.ts`
- Create: `src/minigame/wxStorage.test.ts`
- Create: `src/minigame/layout.ts`
- Create: `src/minigame/layout.test.ts`
- Create: `src/minigame/hitMap.ts`
- Create: `src/minigame/hitMap.test.ts`

**Interfaces:**

- Produces: injectable `WxApi` with only canvas, window/menu info, touch, storage, animation, lifecycle, accelerometer, Web Audio, and modal methods used by this project.
- Produces: `createWxStorage(wxApi): KeyValueStorage`.
- Produces: `Rect`, `Point`, `MiniGameLayout`, `calculateMiniGameLayout(input)`, `toBoardPoint(layout, point)`, and `contains(rect, point)`.
- Produces: `MiniGameScreen`, `MiniGameHitAction`, and `resolveMiniGameHit(layout, screen, point)`.

- [ ] **Step 1: Install official WeChat API typings**

Run: `npm install --save-dev minigame-api-typings`

Expected: `package.json` and `package-lock.json` add the official typings package.

- [ ] **Step 2: Write failing storage, layout, and hit-map tests**

```ts
it('round-trips string storage and converts missing values to null', () => {
  const values = new Map<string, unknown>()
  const storage = createWxStorage({
    getStorageSync: key => values.get(key),
    setStorageSync: (key, value) => values.set(key, value),
  } as WxApi)
  expect(storage.getItem('missing')).toBeNull()
  storage.setItem('score', '40')
  expect(storage.getItem('score')).toBe('40')
})

it('keeps the portrait board inside safe content and below the menu', () => {
  const layout = calculateMiniGameLayout({
    width: 390, height: 844, pixelRatio: 3,
    safeArea: { left: 0, top: 47, right: 390, bottom: 810 },
    menuButton: { left: 296, top: 52, right: 383, bottom: 84 },
  })
  expect(layout.board.x).toBeGreaterThanOrEqual(0)
  expect(layout.board.y).toBeGreaterThan(84)
  expect(layout.board.width / layout.board.height).toBeCloseTo(420 / 640)
})

it('prioritizes settings over the board and maps board touches', () => {
  const layout = fixtureLayout()
  expect(resolveMiniGameHit(layout, 'playing', center(layout.settingsButton))).toEqual({ kind: 'open-settings' })
  expect(resolveMiniGameHit(layout, 'playing', center(layout.board))).toEqual({ kind: 'board' })
})
```

- [ ] **Step 3: Run focused tests and observe missing modules**

Run: `npx vitest run src/minigame/wxStorage.test.ts src/minigame/layout.test.ts src/minigame/hitMap.test.ts`

Expected: FAIL because the WeChat foundation modules do not exist.

- [ ] **Step 4: Implement `WxApi` and storage semantics**

Keep `WxApi` narrow and injectable instead of passing the ambient global through all modules. `createWxStorage` must return `null` for `undefined`/`null`, stringify non-string legacy values, pass string writes unchanged, and allow existing storage modules to catch thrown `wx` calls.

- [ ] **Step 5: Implement one layout result shared by drawing and input**

```ts
export interface Rect { x: number; y: number; width: number; height: number }
export interface MiniGameLayout {
  viewport: Rect
  safeContent: Rect
  hud: Rect
  board: Rect
  score: Rect
  pipe: Rect
  swapButton: Rect
  settingsButton: Rect
  homeCard: Rect
  startButton: Rect
  dialog: Rect
  closeButton: Rect
  soundToggle: Rect
  previewToggle: Rect
  restartButton: Rect
}
```

Use a minimum `8px` edge inset, reserve through `max(safeArea.top, menuButton.bottom) + 8` for top controls, fit the board by `min(availableWidth / 420, availableHeight / 640)`, and center it. `toBoardPoint` maps the layout rectangle back into `420 × 640` and clamps X to `[0, 420]` and Y to `[0, 640]`.

- [ ] **Step 6: Implement deterministic hit actions**

```ts
export type MiniGameHitAction =
  | { kind: 'none' }
  | { kind: 'start' }
  | { kind: 'board' }
  | { kind: 'swap' }
  | { kind: 'open-settings' }
  | { kind: 'close-settings' }
  | { kind: 'toggle-sound' }
  | { kind: 'toggle-preview' }
  | { kind: 'restart' }
```

Resolve modal actions first, then HUD controls, then the board. Home only exposes start and settings. Game over only exposes restart. Points outside the current screen's active regions return `{ kind: 'none' }`.

- [ ] **Step 7: Run focused tests and the mini-game type check**

Run: `npx vitest run src/minigame/wxStorage.test.ts src/minigame/layout.test.ts src/minigame/hitMap.test.ts`

Run: `npx tsc -p tsconfig.minigame.json`

Expected: PASS. The WeChat config includes `types: ["minigame-api-typings"]`, `lib: ["ES2022"]`, `noEmit: true`, and includes shared game files plus `src/minigame` without React files.

- [ ] **Step 8: Commit WeChat foundations**

```powershell
git add package.json package-lock.json tsconfig.minigame.json src/minigame/wxApi.ts src/minigame/wxStorage.ts src/minigame/wxStorage.test.ts src/minigame/layout.ts src/minigame/layout.test.ts src/minigame/hitMap.ts src/minigame/hitMap.test.ts
git commit -m "feat: add WeChat mini game platform foundations"
```

---

### Task 6: Build the All-Canvas WeChat UI and App Controller

**Files:**

- Create: `src/minigame/MiniGameRenderer.ts`
- Create: `src/minigame/MiniGameRenderer.test.ts`
- Create: `src/minigame/MiniGameApp.ts`
- Create: `src/minigame/MiniGameApp.test.ts`

**Interfaces:**

- Produces: `MiniGameView` containing layout, screen, settings-open state, score, high score, next star/reveal id, settings, and engine snapshot.
- Produces: `MiniGameRenderer.render(context: Canvas2D, view: MiniGameView): void`.
- Produces: `MiniGameApp.start()`, `destroy()`, `resize(layout)`, `touchStart(touch)`, `touchMove(touch)`, `touchEnd(touch)`, `touchCancel(identifier)`, `setHidden(hidden)`, and `getView()`.
- Consumes: `BubbleStarEnginePort`, shared board renderer, storage functions, hit map, layout, frame clock, audio port, and render callback.

- [ ] **Step 1: Write a renderer state test**

```ts
it('draws home, playing HUD, settings, and game-over states from one view model', () => {
  const context = createRecordingContext()
  const renderer = new MiniGameRenderer()
  renderer.render(context, homeView())
  expect(context.fillText).toHaveBeenCalledWith('气泡星星', expect.any(Number), expect.any(Number))
  expect(context.fillText).toHaveBeenCalledWith('开始游戏', expect.any(Number), expect.any(Number))

  renderer.render(context, playingView({ settingsOpen: true }))
  expect(context.fillText).toHaveBeenCalledWith('设置', expect.any(Number), expect.any(Number))

  renderer.render(context, gameOverView())
  expect(context.fillText).toHaveBeenCalledWith('游戏结束', expect.any(Number), expect.any(Number))
  expect(context.fillText).toHaveBeenCalledWith('再玩一次', expect.any(Number), expect.any(Number))
})
```

- [ ] **Step 2: Write an app-controller state and touch test**

```ts
it('persists first start, routes one board touch, scores, and restarts', () => {
  const harness = createMiniGameHarness({ hasStarted: false })
  harness.app.start()
  expect(harness.app.getView().screen).toBe('home')

  harness.tap(harness.layout.startButton)
  expect(harness.storage.getItem(HAS_STARTED_KEY)).toBe('1')
  expect(harness.app.getView().screen).toBe('playing')

  harness.dragBoard(100, 180)
  expect(harness.engine.movePreview).toHaveBeenCalled()
  expect(harness.engine.dropAt).toHaveBeenCalledTimes(1)

  harness.engineEvents.onScore(30)
  harness.engineEvents.onGameOver()
  expect(harness.app.getView()).toMatchObject({ screen: 'playing', gameOver: true, score: 30, highScore: 30 })

  harness.tap(harness.layout.restartButton)
  expect(harness.engineFactory).toHaveBeenCalledTimes(2)
})
```

- [ ] **Step 3: Run UI/controller tests and observe missing classes**

Run: `npx vitest run src/minigame/MiniGameRenderer.test.ts src/minigame/MiniGameApp.test.ts`

Expected: FAIL because the renderer and controller do not exist.

- [ ] **Step 4: Implement the renderer from `MiniGameView` only**

```ts
export interface MiniGameView {
  layout: MiniGameLayout
  screen: 'home' | 'playing'
  settingsOpen: boolean
  gameOver: boolean
  score: number
  highScore: number
  nextStar: StarKind
  nextRevealId: number
  settings: GameSettings
  snapshot: BubbleStarSnapshot | null
  fatalError: string | null
}
```

Draw the same Chinese product copy as the Web components. Use the existing color palette from `styles.css`, rounded rectangles, the existing star drawing function, and the shared board renderer. Render order is background → home or HUD/board → game-over overlay → settings overlay → fatal-error overlay. Do not read storage, clocks, `wx`, or engine state inside the renderer.

- [ ] **Step 5: Implement state ownership and engine event handling**

`MiniGameApp.start()` reads visit/settings/high score, selects home or playing, creates an engine only for playing, and starts one frame loop. Engine events update score/high score synchronously, persist new records immediately, update next star/reveal id (`swapped` does not increment reveal id), play sound through an injected audio port, and mark game over while closing settings.

Use these injected dependencies:

```ts
export interface MiniGameAppDependencies {
  storage: KeyValueStorage
  engineFactory(events: BubbleStarEngineEvents): BubbleStarEnginePort
  now(): number
  requestFrame(callback: (now: number) => void): number
  cancelFrame(id: number): void
  audio: { play(event: GameSoundEvent): void; setMuted(muted: boolean): void; suspend(): void; destroy(): void }
  render(view: MiniGameView): void
}
```

- [ ] **Step 6: Implement single-touch routing and modal pause**

Track one `activeTouchId` and its initial `MiniGameHitAction`. UI actions activate on touch end only if the same identifier ends inside the same active region. Board touches call `movePreview` on start/move and `dropAt` exactly once on end. Opening settings cancels the active touch and calls `engine.setPaused(true, now())`; closing settings resumes only when not hidden and not game over. `setHidden(true)` pauses and suspends audio; `setHidden(false)` resumes from a fresh time baseline.

- [ ] **Step 7: Add focused edge-case tests**

Add explicit cases for HUD-over-board priority, ignored second finger, touch cancellation, settings toggles without engine recreation, disabled preview blocking swap, hidden/settings pause composition, storage write failure, and game-over restart preserving the high score. Use a table-driven touch test so every case asserts both the consumed action and the absence of an unintended drop:

```ts
it.each([
  ['settings', () => center(layout.settingsButton), 'open-settings'],
  ['swap', () => center(layout.swapButton), 'swap'],
] as const)('routes %s before the board', (_label, point, expected) => {
  const harness = createMiniGameHarness({ hasStarted: true })
  harness.touch(point())
  expect(harness.actions).toContain(expected)
  expect(harness.engine.dropAt).not.toHaveBeenCalled()
})

it('ignores a second finger and cancels the first without dropping', () => {
  const harness = createMiniGameHarness({ hasStarted: true })
  harness.app.touchStart(touch(1, center(layout.board)))
  harness.app.touchStart(touch(2, center(layout.board)))
  harness.app.touchCancel(1)
  harness.app.touchEnd(touch(2, center(layout.board)))
  expect(harness.engine.dropAt).not.toHaveBeenCalled()
})
```

- [ ] **Step 8: Run WeChat UI/controller and shared engine tests**

Run: `npx vitest run src/minigame/MiniGameRenderer.test.ts src/minigame/MiniGameApp.test.ts src/game/BubbleStarEngine.test.ts`

Expected: PASS.

- [ ] **Step 9: Commit the WeChat app and renderer**

```powershell
git add src/minigame/MiniGameRenderer.ts src/minigame/MiniGameRenderer.test.ts src/minigame/MiniGameApp.ts src/minigame/MiniGameApp.test.ts
git commit -m "feat: add WeChat mini game canvas application"
```

---

### Task 7: Connect WeChat Canvas, Audio, Motion, and Lifecycle

**Files:**

- Create: `src/game/toneConfig.ts`
- Create: `src/game/toneConfig.test.ts`
- Modify: `src/game/audio.ts`
- Modify: `src/game/audio.test.ts`
- Create: `src/minigame/WxGameSurface.ts`
- Create: `src/minigame/WxGameSurface.test.ts`
- Create: `src/minigame/WxToneAudio.ts`
- Create: `src/minigame/WxToneAudio.test.ts`
- Create: `src/minigame/WxShakeInput.ts`
- Create: `src/minigame/WxShakeInput.test.ts`
- Create: `src/minigame/WxLifecycle.ts`
- Create: `src/minigame/WxLifecycle.test.ts`
- Create: `src/minigame/startMiniGame.ts`
- Create: `src/minigame/startMiniGame.test.ts`
- Create: `src/minigame/game.ts`
- Create: `src/minigame/game.test.ts`

**Interfaces:**

- Produces: `toneFor(event: GameSoundEvent): ToneSpec | null` shared by browser and WeChat audio.
- Produces: `WxGameSurface` with `canvas`, `context`, `layout`, `resize`, touch subscription, `render(view)`, and `destroy`.
- Produces: `WxToneAudio`, `WxShakeInput`, and `WxLifecycle`, each with explicit start/enable/destroy semantics.
- Consumes: `MiniGameApp`, `WxApi`, layout calculator, `ShakeDetector`, and ambient `wx` only in `game.ts`.

- [ ] **Step 1: Write failing tone and adapter tests**

```ts
it('maps every engine sound event to the existing tone parameters', () => {
  expect(toneFor({ kind: 'drop' })).toEqual({ frequency: 185, duration: 0.08, wave: 'sine', volume: 0.07, endingFrequency: 185 })
  expect(toneFor({ kind: 'merge', tier: 2 })?.frequency).toBe(460)
  expect(toneFor({ kind: 'clear' })?.endingFrequency).toBe(980)
  expect(toneFor({ kind: 'combo', count: 9 })?.frequency).toBe(920)
  expect(toneFor({ kind: 'game-over' })?.endingFrequency).toBe(72)
})

it('sizes the backing canvas and registers removable touch listeners', () => {
  const wx = createWxMock({ width: 390, height: 844, pixelRatio: 3 })
  const surface = new WxGameSurface(wx)
  expect(surface.canvas).toMatchObject({ width: 1170, height: 2532 })
  surface.destroy()
  expect(wx.offTouchStart).toHaveBeenCalled()
  expect(wx.offTouchMove).toHaveBeenCalled()
  expect(wx.offTouchEnd).toHaveBeenCalled()
  expect(wx.offTouchCancel).toHaveBeenCalled()
})
```

- [ ] **Step 2: Run adapter tests and observe missing modules**

Run: `npx vitest run src/game/toneConfig.test.ts src/minigame/WxGameSurface.test.ts src/minigame/WxToneAudio.test.ts src/minigame/WxShakeInput.test.ts src/minigame/WxLifecycle.test.ts src/minigame/game.test.ts`

Expected: FAIL because the shared tone map and WeChat runtime adapters do not exist.

- [ ] **Step 3: Extract exact tone definitions and preserve Web audio tests**

```ts
export interface ToneSpec {
  frequency: number
  duration: number
  wave: 'sine' | 'triangle' | 'sawtooth'
  volume: number
  endingFrequency: number
}
```

Move the current frequency/duration/wave/volume formulas into `toneFor`. Change `GameAudio` public `playDrop`, `playMerge`, `playClear`, `playCombo`, and `playGameOver` methods to call one private `play(toneFor(...))`; keep the public methods so existing Web callers and tests remain compatible.

- [ ] **Step 4: Implement `WxGameSurface` and resize/render transforms**

Create the Canvas with `wx.createCanvas()`, obtain `2d`, read `wx.getWindowInfo()` and `wx.getMenuButtonBoundingClientRect()`, and set backing dimensions to logical size times clamped pixel ratio `1–3`. Before rendering, set the pixel-ratio transform, clear logical pixels, and call `MiniGameRenderer`. Register the exact touch callbacks passed by `MiniGameApp`; retain each function reference for `off*` cleanup.

If Canvas or its 2D context is unavailable, call `wx.showModal({ title: '无法启动游戏', content: '当前微信环境无法创建游戏画布。', showCancel: false })` once and throw a startup error caught by the composition root.

- [ ] **Step 5: Implement Web Audio and silent fallback**

`WxToneAudio` lazily calls `wx.createWebAudioContext` on the first unmuted sound. It creates oscillator/gain nodes from `ToneSpec`, resumes a suspended context, tracks active oscillators, stops/disconnects them on mute/destroy, and catches every platform/audio error. If the factory is absent or throws, `play` becomes a no-op without repeated modal/log spam.

- [ ] **Step 6: Implement accelerometer and lifecycle adapters**

`WxShakeInput.setEnabled(true)` registers one `onAccelerometerChange` callback and calls `startAccelerometer({ interval: 'game' })`; WeChat accelerometer values are expressed relative to gravity, so samples map `x` to `ShakeDetector.push({ gravityX: x * 9.80665 }, Date.now())`. Disabling calls `offAccelerometerChange` with the same callback, `stopAccelerometer`, and detector reset. Failures disable the adapter silently.

`WxLifecycle` registers `onHide`, `onShow`, and `onWindowResize`; it retains callback identity, forwards events to `MiniGameApp`, calls `surface.resize()` before `app.resize(surface.layout)`, and unregisters all supported callbacks on destroy.

- [ ] **Step 7: Compose the runtime in `game.ts`**

```ts
import { startMiniGame } from './startMiniGame'

try {
  startMiniGame(wx)
} catch (error) {
  console.error('WeChat Mini Game startup failed', error)
}
```

Do not import `minigame-api-typings` at runtime; `tsconfig.minigame.json` supplies it through `compilerOptions.types`. Put the required testable composition function in `src/minigame/startMiniGame.ts` so `game.ts` remains the only module that reads ambient `wx`. It creates surface, storage, audio, shake, app, and lifecycle; wires cleanup into a returned handle for tests; and starts the app after the first layout is available.

- [ ] **Step 8: Run all runtime adapter and Web audio tests**

Run: `npx vitest run src/game/toneConfig.test.ts src/game/audio.test.ts src/minigame/WxGameSurface.test.ts src/minigame/WxToneAudio.test.ts src/minigame/WxShakeInput.test.ts src/minigame/WxLifecycle.test.ts src/minigame/startMiniGame.test.ts src/minigame/game.test.ts`

Run: `npx tsc -p tsconfig.minigame.json`

Expected: PASS with no DOM typings required by the mini-game entry.

- [ ] **Step 9: Commit WeChat runtime adapters**

```powershell
git add src/game/toneConfig.ts src/game/toneConfig.test.ts src/game/audio.ts src/game/audio.test.ts src/minigame/WxGameSurface.ts src/minigame/WxGameSurface.test.ts src/minigame/WxToneAudio.ts src/minigame/WxToneAudio.test.ts src/minigame/WxShakeInput.ts src/minigame/WxShakeInput.test.ts src/minigame/WxLifecycle.ts src/minigame/WxLifecycle.test.ts src/minigame/startMiniGame.ts src/minigame/startMiniGame.test.ts src/minigame/game.ts src/minigame/game.test.ts
git commit -m "feat: connect WeChat mini game runtime APIs"
```

---

### Task 8: Build and Verify a Standalone WeChat Project

**Files:**

- Create: `vite.minigame.config.ts`
- Create: `minigame/game.json`
- Create: `minigame/project.config.template.json`
- Create: `scripts/write-minigame-config.mjs`
- Create: `scripts/write-minigame-config.test.mjs`
- Create: `scripts/verify-minigame-build.mjs`
- Create: `scripts/verify-minigame-build.test.mjs`
- Modify: `package.json`
- Modify: `tsconfig.json`
- Modify: `tsconfig.node.json`

**Interfaces:**

- Produces: `npm run build:minigame`, `npm run verify:minigame-build`, and `npm run test:minigame`.
- Produces: `writeMiniGameConfig(outputRoot, { appid })` and `verifyMiniGameBuild(outputRoot, { expectedAppid, maxBytes })` for direct Node tests.
- Produces exactly `dist/minigame/game.js`, `game.json`, and `project.config.json` for the first release.

- [ ] **Step 1: Write failing config-writer and verifier tests**

```js
test('writes touristappid by default and a real injected appid when supplied', async () => {
  await withTempDirectory(async root => {
    await writeMiniGameConfig(root, {})
    assert.equal(JSON.parse(await readFile(join(root, 'project.config.json'))).appid, 'touristappid')
    await writeMiniGameConfig(root, { appid: 'wx' + 'ab'.repeat(8) })
    assert.equal(JSON.parse(await readFile(join(root, 'project.config.json'))).appid, 'wx' + 'ab'.repeat(8))
  })
})

test('accepts only the three-file portrait game project under four MiB', async () => {
  await withMiniGameBuild(validMiniGameBuild(), async root => {
    await assert.doesNotReject(verifyMiniGameBuild(root, { expectedAppid: 'touristappid' }))
  })
})

test('rejects Web/PWA output and private keys', async () => {
  for (const forbidden of ['index.html', 'sw.js', 'manifest.webmanifest', 'private.wx.key']) {
    await withMiniGameBuild({ ...validMiniGameBuild(), [forbidden]: 'secret' }, async root => {
      await assert.rejects(verifyMiniGameBuild(root), /unexpected mini-game output/)
    })
  }
})
```

- [ ] **Step 2: Run Node tests and observe missing scripts**

Run: `node --test scripts/write-minigame-config.test.mjs scripts/verify-minigame-build.test.mjs`

Expected: FAIL because both scripts are missing.

- [ ] **Step 3: Add strict source configuration and config generation**

`minigame/game.json` must contain:

```json
{
  "deviceOrientation": "portrait",
  "showStatusBar": false,
  "networkTimeout": { "request": 10000 }
}
```

`project.config.template.json` must contain `compileType: "game"`, `projectname: "bubble-star-game"`, `miniprogramRoot: "./"`, `libVersion: "latest"`, and settings for ES6, minification, and source-map upload disabled. `writeMiniGameConfig` validates a supplied real AppID with `^wx[0-9a-fA-F]{16}$`; absent input becomes `touristappid`; malformed non-empty input throws without writing a partial project file.

- [ ] **Step 4: Implement the IIFE Vite build**

```ts
export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'dist/minigame',
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2018',
    lib: {
      entry: 'src/minigame/game.ts',
      name: 'BubbleStarMiniGame',
      formats: ['iife'],
      fileName: () => 'game.js',
    },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
})
```

Define `build:minigame` as a PowerShell/Linux-neutral command chain using npm scripts: first `tsc -p tsconfig.minigame.json`, then `vite build --config vite.minigame.config.ts`, then `node scripts/write-minigame-config.mjs dist/minigame`. Do not make the existing Web `build` script call it.

- [ ] **Step 5: Implement security and package-boundary verification**

The verifier uses `lstat`, resolved-path containment checks, and recursive enumeration without following symlinks. It requires the three named regular files, exact portrait and compile type, expected AppID, a non-empty `game.js`, no extra file in the first release, and total bytes `<= 4194304`. Reject `game.js` startup markers `react-dom`, `document.getElementById`, `virtual:pwa-register`, `navigator.serviceWorker`, and external/dynamic chunk imports. Export the verifier and make CLI failures set a nonzero exit code.

- [ ] **Step 6: Add malicious verifier fixtures**

Cover missing files, directories in place of files, symlinked files/directories when supported, `..`/drive-qualified paths, bad JSON, landscape config, non-game compile type, AppID mismatch, empty bundle, external import/chunk, forbidden startup markers, extra file, exactly-four-MiB acceptance, and one-byte-over rejection.

- [ ] **Step 7: Run Node tests, build, and verify the real artifact**

Run: `node --test scripts/write-minigame-config.test.mjs scripts/verify-minigame-build.test.mjs`

Run: `npm run build:minigame`

Run: `npm run verify:minigame-build`

Expected: PASS; `Get-ChildItem dist/minigame` shows only `game.js`, `game.json`, and `project.config.json`; project AppID is `touristappid`.

- [ ] **Step 8: Commit the build and verifier**

```powershell
git add vite.minigame.config.ts minigame/game.json minigame/project.config.template.json scripts/write-minigame-config.mjs scripts/write-minigame-config.test.mjs scripts/verify-minigame-build.mjs scripts/verify-minigame-build.test.mjs package.json tsconfig.json tsconfig.node.json
git commit -m "build: generate and verify WeChat mini game"
```

---

### Task 9: Add Validated `miniprogram-ci` Upload Automation

**Files:**

- Modify: `package.json`
- Modify: `package-lock.json`
- Create: `scripts/upload-minigame.mjs`
- Create: `scripts/upload-minigame.test.mjs`
- Create: `.github/workflows/upload-minigame.yml`

**Interfaces:**

- Produces: `validateUploadOptions(env)` and `uploadMiniGame({ ci, env, projectPath })`.
- Consumes environment variables `WECHAT_MINIGAME_APP_ID`, `WECHAT_MINIGAME_PRIVATE_KEY_PATH`, `WECHAT_MINIGAME_VERSION`, `WECHAT_MINIGAME_DESCRIPTION`, and `WECHAT_MINIGAME_ROBOT`.
- Calls `new ci.Project({ appid, type: 'miniGame', projectPath, privateKeyPath, ignores: [] })` and `ci.upload(...)`.

- [ ] **Step 1: Install the official CI package**

Run: `npm install --save-dev miniprogram-ci`

Expected: `package.json` and lockfile contain the official uploader.

- [ ] **Step 2: Write failing validation and uploader contract tests**

```js
test('validates and forwards a miniGame upload', async () => {
  const calls = []
  class Project { constructor(options) { calls.push(['project', options]) } }
  const ci = { Project, upload: async options => calls.push(['upload', options]) }
  await uploadMiniGame({
    ci,
    projectPath: '/artifact',
    env: {
      WECHAT_MINIGAME_APP_ID: 'wx' + 'ab'.repeat(8),
      WECHAT_MINIGAME_PRIVATE_KEY_PATH: '/tmp/key',
      WECHAT_MINIGAME_VERSION: '1.2.3',
      WECHAT_MINIGAME_DESCRIPTION: '微信首版',
      WECHAT_MINIGAME_ROBOT: '1',
    },
  })
  assert.equal(calls[0][1].type, 'miniGame')
  assert.equal(calls[1][1].version, '1.2.3')
  assert.equal(calls[1][1].desc, '微信首版')
  assert.equal(calls[1][1].robot, 1)
})

test('reports variable names, never secret values, for invalid input', () => {
  assert.throws(() => validateUploadOptions({}), /WECHAT_MINIGAME_APP_ID.*WECHAT_MINIGAME_PRIVATE_KEY_PATH/)
})
```

- [ ] **Step 3: Run upload tests and observe the missing wrapper**

Run: `node --test scripts/upload-minigame.test.mjs`

Expected: FAIL because `upload-minigame.mjs` does not exist.

- [ ] **Step 4: Implement strict option validation and upload**

Validate AppID, private-key path presence, version regex, trimmed description length, robot integer/range, and that project/key paths are regular non-symlinked files/directories in their expected roles. Call the artifact verifier before constructing `ci.Project`. Pass upload settings that enable ES6/minification and disable source-map upload. Progress logging may print percentages and filenames but the wrapper must never log the environment object or key content.

Define `upload:minigame` as `node scripts/upload-minigame.mjs dist/minigame`.

- [ ] **Step 5: Add a manual GitHub Actions workflow**

The workflow must declare only `workflow_dispatch` with required `version` and `description` strings plus robot choice/default `1`; `permissions: contents: read`; `concurrency.group: wechat-minigame-upload`; `cancel-in-progress: false`; Node `24.17.0`; and these steps in order:

1. checkout;
2. setup Node/npm cache;
3. `npm ci`;
4. validate both Secrets by name without printing values;
5. write the private key to `$RUNNER_TEMP/wechat-minigame-upload.key` with mode `0600`;
6. run source/release tests plus `build:minigame` and `verify:minigame-build` with the Secret AppID;
7. run `upload:minigame` with version, description, robot, AppID, and key path in environment variables;
8. remove the key under `if: always()`.

- [ ] **Step 6: Add workflow source assertions**

In `upload-minigame.test.mjs`, read the workflow and assert `workflow_dispatch`, `contents: read`, no push/pull_request trigger, Secret names, mode `0600`, `if: always()`, the exact temp filename, and absence of `echo "$WECHAT_MINIGAME_PRIVATE_KEY"` or runtime `ssh-keyscan`-style credential discovery.

- [ ] **Step 7: Run upload tests and a credential-free negative invocation**

Run: `node --test scripts/upload-minigame.test.mjs`

Run: `npm run upload:minigame`

Expected: tests PASS; direct upload command FAILS before network access with an error naming the missing environment variables and containing no credential value.

- [ ] **Step 8: Commit upload automation**

```powershell
git add package.json package-lock.json scripts/upload-minigame.mjs scripts/upload-minigame.test.mjs .github/workflows/upload-minigame.yml
git commit -m "ci: upload WeChat mini game development builds"
```

---

### Task 10: Integrate Normal CI and Write Operator Documentation

**Files:**

- Modify: `.github/workflows/ci.yml`
- Modify: `README.md`
- Create: `docs/wechat-minigame-release.md`
- Modify: `docs/ROADMAP.md`
- Modify: `package.json`
- Create: `scripts/minigame-docs.test.mjs`

**Interfaces:**

- Produces: normal CI gate for mini-game tests/build/verification without credentials or upload.
- Produces: operator path from account creation through local import, device acceptance, GitHub Secrets, development upload, experience-version selection, review, and release.
- Consumes: every npm command and Secret name established in Tasks 8–9.

- [ ] **Step 1: Write documentation/workflow assertions before editing docs**

Add a Node test file `scripts/minigame-docs.test.mjs` with exact assertions:

```js
test('documents the complete credential-safe release path', async () => {
  const readme = await readFile('README.md', 'utf8')
  const guide = await readFile('docs/wechat-minigame-release.md', 'utf8')
  for (const value of [
    'npm run build:minigame',
    'npm run verify:minigame-build',
    'WECHAT_MINIGAME_APP_ID',
    'WECHAT_MINIGAME_PRIVATE_KEY',
    'dist/minigame',
    '体验版',
    '提交审核',
  ]) assert.match(`${readme}\n${guide}`, new RegExp(value))
  assert.doesNotMatch(guide, /把私钥(提交|粘贴)到仓库/)
})
```

- [ ] **Step 2: Run the docs test and observe the missing guide/content**

Run: `node --test scripts/minigame-docs.test.mjs`

Expected: FAIL because the guide and README section do not exist.

- [ ] **Step 3: Add mini-game gates to normal CI**

In the existing verify job, run `npm run test:minigame` alongside release tooling, then run `npm run build:minigame` and `npm run verify:minigame-build` after Web build verification. Do not reference WeChat Secrets and do not invoke `upload:minigame` in `ci.yml`.

- [ ] **Step 4: Write the README quick-start section**

Document credential-free commands:

```powershell
npm ci
npm run test:minigame
npm run build:minigame
npm run verify:minigame-build
```

Explain that `touristappid` is a template, real preview/upload requires a registered WeChat Mini Game AppID, the generated directory is imported as a game project, and Web build/deploy commands remain unchanged. Link the dedicated guide.

- [ ] **Step 5: Write the complete release guide**

The guide must contain these ordered sections with exact commands and names:

1. register a WeChat Mini Game account and obtain AppID;
2. generate/download a code-upload private key and decide between fixed-egress self-hosted runner or disabling IP restriction with explicit risk warning;
3. set local `WECHAT_MINIGAME_APP_ID` and run build/verify;
4. import `dist/minigame` into WeChat Developer Tools;
5. execute simulator plus iOS/Android acceptance for touch, audio, shake, safe area, hide/show, and persistence;
6. configure GitHub Secrets `WECHAT_MINIGAME_APP_ID` and `WECHAT_MINIGAME_PRIVATE_KEY`;
7. trigger “Upload WeChat Mini Game” with semantic version, 1–100 character description, and robot 1–30;
8. select the uploaded development version as an experience version;
9. fill category/privacy/version information, submit review, and publish manually.

State that AppID is injected into output, the private key is never placed in the build directory, and failed upload does not affect the Web deployment.

- [ ] **Step 6: Update the roadmap and aggregate script**

Move “小程序化” from “待调研的功能” to the implemented list with wording that Web/PWA and native WeChat Mini Game share gameplay rules. Define `test:minigame` to run the WeChat Vitest files plus all mini-game Node tool tests, including the docs test.

- [ ] **Step 7: Run docs, workflow, and command verification**

Run: `node --test scripts/minigame-docs.test.mjs scripts/upload-minigame.test.mjs`

Run: `npm run test:minigame`

Expected: PASS. A source check of `.github/workflows/ci.yml` confirms there is no `WECHAT_MINIGAME_PRIVATE_KEY` and no `upload:minigame` invocation.

- [ ] **Step 8: Commit CI and documentation**

```powershell
git add .github/workflows/ci.yml README.md docs/wechat-minigame-release.md docs/ROADMAP.md package.json scripts/minigame-docs.test.mjs
git commit -m "docs: add WeChat mini game release runbook"
```

---

### Task 11: Run Full Verification and Prepare Account-Dependent Handoff

**Files:**

- Modify only if a verification failure exposes a defect in files from Tasks 1–10.
- Do not modify user-owned unrelated changes.

**Interfaces:**

- Consumes all source, build, verification, upload, CI, and documentation commands.
- Produces a verified credential-free artifact and an explicit list of the three account-dependent manual checks that remain: Developer Tools import, real-device acceptance, and real upload.

- [ ] **Step 1: Run whitespace and repository-scope checks**

Run: `git diff --check`

Run: `git status --short`

Expected: no whitespace errors; only task changes plus the pre-existing user changes are present.

- [ ] **Step 2: Run all source and release tests**

Run: `npm test`

Run: `npm run test:release`

Run: `npm run test:minigame`

Expected: all suites PASS.

- [ ] **Step 3: Build and verify both targets**

Run: `npm run build`

Run: `npm run verify:web-build`

Run: `npm run build:minigame`

Run: `npm run verify:minigame-build`

Expected: all commands exit `0`; Web files remain valid under `/bubble-star-game/`; mini-game output has exactly three files and is at most `4194304` bytes.

- [ ] **Step 4: Verify deployment tooling remains intact**

Run: `npm run verify:deploy`

If Bash is available, run:

```powershell
bash -n infra/deploy/deploy.sh
bash -n infra/deploy/server-bootstrap.sh
bash -n infra/deploy/remote-apply.sh
bash infra/deploy/remote-apply.test.sh
```

Expected: all available checks PASS.

- [ ] **Step 5: Exercise the safe upload failure path**

Run: `npm run upload:minigame`

Expected: nonzero exit before any network call, with missing variable names only. This expected failure is evidence that normal credential-free environments cannot upload accidentally.

- [ ] **Step 6: Review the final diff against the approved design**

Confirm one shared `BubbleStarEngine`, no React/CSS/PWA import reachable from `src/minigame/game.ts`, no private key or real AppID in tracked files, no automatic review/publish API, no changes to Web deployment semantics, and documentation for every account-dependent step.

- [ ] **Step 7: Commit only verification-driven fixes, if any**

Run `git status --short`, stage each file that changed specifically to fix a reproduced verification failure by its explicit path, then commit:

```powershell
git commit -m "fix: close WeChat mini game verification gaps"
```

Skip staging and the commit when verification required no fixes. Never use `git add -A`, never stage the user's pre-existing changes, and do not create an empty commit.

- [ ] **Step 8: Report the handoff boundary accurately**

Report automated evidence and the generated `dist/minigame` artifact. State explicitly that these checks remain pending until the user registers an account: importing with a real AppID in WeChat Developer Tools, iOS/Android device acceptance, and a real `miniprogram-ci` upload followed by experience-version selection. Do not claim those checks passed without evidence.
