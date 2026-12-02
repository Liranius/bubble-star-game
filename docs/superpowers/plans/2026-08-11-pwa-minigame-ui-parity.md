# PWA and WeChat Mini Game UI Parity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the native WeChat Mini Game home, HUD, game frame, settings, and game-over UI consume the current PWA visual contract and match it apart from approved platform safe-area, font, and blur differences.

**Architecture:** Add a platform-neutral UI design contract, view model, and responsive layout calculator under `src/ui`. React/CSS remains the Web renderer and the mini-game remains a Canvas renderer; both consume the same tokens and state semantics, while the mini-game hit map consumes the same rectangles it draws. Keep the existing shared gameplay engine and board renderer unchanged.

**Tech Stack:** TypeScript, React, CSS custom properties, Canvas 2D, Vitest, Testing Library, Vite, native WeChat Mini Game APIs.

## Global Constraints

- The current PWA is the only visual reference; do not intentionally redesign it.
- Allowed visual differences are limited to browser/WeChat safe areas, the WeChat menu capsule, minor system-font glyph differences, and a deterministic fallback when Canvas background blur is unavailable.
- Keep React/CSS for Web and one Canvas for the native WeChat Mini Game.
- Do not change gameplay, physics, scoring, persistence, audio, upload, review, or release semantics.
- Do not add a third-party UI framework or a new runtime dependency.
- Preserve the shared `BubbleStarEngine` and `drawBubbleStarBoard` design coordinate system of `420 × 640`.
- Every interactive hit region must be at least `44 × 44` logical pixels.
- Use test-first red-green-refactor for every production change.
- Do not claim WeChat real-device acceptance without evidence from a real device.

---

### Task 1: Add the shared visual contract and UI view model

**Files:**

- Create: `src/ui/bubbleStarUiDesign.ts`
- Create: `src/ui/bubbleStarUiDesign.test.ts`
- Create: `src/ui/bubbleStarUiView.ts`
- Create: `src/ui/bubbleStarUiView.test.ts`

**Interfaces:**

- Produces: `BUBBLE_STAR_UI_DESIGN`, `SETTINGS_ICON_PATH`, `GEAR_OUTLINE`, `BubbleStarUiView`, `BubbleStarUiViewInput`, and `createBubbleStarUiView(input)`.
- Consumes: existing `GameSettings`, `StarKind`, and `BubbleStarSnapshot` types.

- [ ] **Step 1: Write failing visual-contract tests**

Create `src/ui/bubbleStarUiDesign.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { BUBBLE_STAR_UI_DESIGN, GEAR_OUTLINE, SETTINGS_ICON_PATH } from './bubbleStarUiDesign'

describe('BUBBLE_STAR_UI_DESIGN', () => {
  it('preserves the current PWA palette and geometry', () => {
    expect(BUBBLE_STAR_UI_DESIGN.colors).toEqual(expect.objectContaining({
      cream: '#eef3ff',
      paper: '#fbfcff',
      ink: '#28335f',
      primary: '#7161d9',
      primaryDark: '#5747bd',
      warmYellow: '#ffd166',
      softBlue: '#7dd3fc',
      gameOverOverlay: 'rgba(49, 87, 44, 0.72)',
      modalOverlay: 'rgba(40, 51, 95, 0.76)',
    }))
    expect(BUBBLE_STAR_UI_DESIGN.control.minimumHitSize).toBe(44)
    expect(BUBBLE_STAR_UI_DESIGN.game.designWidth).toBe(420)
    expect(BUBBLE_STAR_UI_DESIGN.game.designHeight).toBe(640)
    expect(BUBBLE_STAR_UI_DESIGN.animation.pipeRevealMs).toBe(500)
  })

  it('defines one closed normalized gear outline for DOM and Canvas', () => {
    expect(SETTINGS_ICON_PATH).toBe('M12 3.5a2 2 0 0 1 1.9 1.38l.2.62a7 7 0 0 1 1.37.8l.64-.14a2 2 0 0 1 2.13.94l.5.86a2 2 0 0 1-.23 2.32l-.44.49a7 7 0 0 1 0 1.58l.44.49a2 2 0 0 1 .23 2.32l-.5.86a2 2 0 0 1-2.13.94l-.64-.14a7 7 0 0 1-1.37.8l-.2.62a2 2 0 0 1-1.9 1.38h-1a2 2 0 0 1-1.9-1.38l-.2-.62a7 7 0 0 1-1.37-.8l-.64.14a2 2 0 0 1-2.13-.94l-.5-.86a2 2 0 0 1 .23-2.32l.44-.49a7 7 0 0 1 0-1.58l-.44-.49a2 2 0 0 1-.23-2.32l.5-.86a2 2 0 0 1 2.13-.94l.64.14a7 7 0 0 1 1.37-.8l.2-.62A2 2 0 0 1 11 3.5h1Z')
    expect(GEAR_OUTLINE.length).toBeGreaterThanOrEqual(16)
    expect(GEAR_OUTLINE.every(point => point.x >= 0 && point.x <= 24)).toBe(true)
    expect(GEAR_OUTLINE.every(point => point.y >= 0 && point.y <= 24)).toBe(true)
  })
})
```

- [ ] **Step 2: Run the design test and verify RED**

Run: `npx vitest run src/ui/bubbleStarUiDesign.test.ts`

Expected: FAIL because `bubbleStarUiDesign.ts` does not exist.

- [ ] **Step 3: Implement the visual contract**

Create `src/ui/bubbleStarUiDesign.ts` with this public shape and values:

```ts
export interface UiPoint {
  x: number
  y: number
}

export const SETTINGS_ICON_PATH = 'M12 3.5a2 2 0 0 1 1.9 1.38l.2.62a7 7 0 0 1 1.37.8l.64-.14a2 2 0 0 1 2.13.94l.5.86a2 2 0 0 1-.23 2.32l-.44.49a7 7 0 0 1 0 1.58l.44.49a2 2 0 0 1 .23 2.32l-.5.86a2 2 0 0 1-2.13.94l-.64-.14a7 7 0 0 1-1.37.8l-.2.62a2 2 0 0 1-1.9 1.38h-1a2 2 0 0 1-1.9-1.38l-.2-.62a7 7 0 0 1-1.37-.8l-.64.14a2 2 0 0 1-2.13-.94l-.5-.86a2 2 0 0 1 .23-2.32l.44-.49a7 7 0 0 1 0-1.58l-.44-.49a2 2 0 0 1-.23-2.32l.5-.86a2 2 0 0 1 2.13-.94l.64.14a7 7 0 0 1 1.37-.8l.2-.62A2 2 0 0 1 11 3.5h1Z'

export const GEAR_OUTLINE: readonly UiPoint[] = [
  { x: 10, y: 2 }, { x: 14, y: 2 }, { x: 15, y: 5 }, { x: 18, y: 4 },
  { x: 20, y: 7 }, { x: 18, y: 10 }, { x: 22, y: 12 }, { x: 18, y: 14 },
  { x: 20, y: 17 }, { x: 18, y: 20 }, { x: 15, y: 19 }, { x: 14, y: 22 },
  { x: 10, y: 22 }, { x: 9, y: 19 }, { x: 6, y: 20 }, { x: 4, y: 17 },
  { x: 6, y: 14 }, { x: 2, y: 12 }, { x: 6, y: 10 }, { x: 4, y: 7 },
  { x: 6, y: 4 }, { x: 9, y: 5 },
]

export const BUBBLE_STAR_UI_DESIGN = {
  colors: {
    cream: '#eef3ff',
    paper: '#fbfcff',
    ink: '#28335f',
    primary: '#7161d9',
    primaryDark: '#5747bd',
    warmYellow: '#ffd166',
    softBlue: '#7dd3fc',
    mutedInk: 'rgba(40, 51, 95, 0.78)',
    paperTranslucent: 'rgba(251, 252, 255, 0.92)',
    gameOverOverlay: 'rgba(49, 87, 44, 0.72)',
    modalOverlay: 'rgba(40, 51, 95, 0.76)',
    pipeDark: '#176b3c',
    pipeStemStops: ['#31a95d', '#79e59a', '#3fbd69'],
    pipeMouthStops: ['#269b50', '#86eea5', '#47c872'],
    settingsStops: ['#ffe57f', '#ffc94f'],
    settingsShadow: '#d99c3f',
  },
  control: {
    minimumHitSize: 44,
    primaryHeight: 52,
    optionHeight: 52,
    hudSettingsVisualSize: 35,
  },
  radius: {
    homeCard: 32,
    gameCard: 30,
    mobileGameCard: 20,
    dialog: 28,
    option: 16,
    hudSettings: 14,
  },
  border: {
    homeCard: 5,
    gameCard: 8,
    mobileGameCard: 5,
    dialog: 5,
    pipe: 3,
  },
  layout: {
    edgeInset: 8,
    referenceWidth: 390,
    referenceHeight: 710,
    maxHomeWidth: 520,
    homeHeight: 390,
    maxGameCardWidth: 440,
    pipeWidth: 124,
    pipeStemHeight: 22,
    pipeMouthHeight: 19,
    hudHeight: 93,
    maxDialogWidth: 340,
    dialogHeight: 350,
  },
  game: { designWidth: 420, designHeight: 640 },
  animation: { buttonMs: 140, pipeRevealMs: 500 },
  fontFamily: '"Nunito", "Microsoft YaHei", system-ui, sans-serif',
} as const
```

- [ ] **Step 4: Run the visual-contract test and verify GREEN**

Run: `npx vitest run src/ui/bubbleStarUiDesign.test.ts`

Expected: PASS.

- [ ] **Step 5: Write failing shared-view tests**

Create `src/ui/bubbleStarUiView.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { createBubbleStarUiView } from './bubbleStarUiView'

describe('createBubbleStarUiView', () => {
  it('derives the displayed record without changing either score', () => {
    const view = createBubbleStarUiView({
      screen: 'playing', settingsOpen: false, gameOver: false,
      score: 30, highScore: 42,
      nextStar: { color: 'gold', tier: 1 }, nextRevealId: 2,
      nextRevealStartedAt: 100, now: 250,
      settings: { soundEnabled: true, showNext: true },
      snapshot: null, fatalError: null,
    })

    expect(view.displayedScore).toBe(42)
    expect(view.score).toBe(30)
    expect(view.highScore).toBe(42)
  })
})
```

- [ ] **Step 6: Run the shared-view test and verify RED**

Run: `npx vitest run src/ui/bubbleStarUiView.test.ts`

Expected: FAIL because `bubbleStarUiView.ts` does not exist.

- [ ] **Step 7: Implement the shared view model**

Create `src/ui/bubbleStarUiView.ts`. Define `BubbleStarUiViewInput` with the exact fields used by the test plus `snapshot: BubbleStarSnapshot | null` and `fatalError: string | null`. Define `BubbleStarUiView` as `BubbleStarUiViewInput & { displayedScore: number }`. Implement:

```ts
export const createBubbleStarUiView = (
  input: BubbleStarUiViewInput,
): BubbleStarUiView => ({
  ...input,
  displayedScore: Math.max(input.score, input.highScore),
})
```

- [ ] **Step 8: Run both new test files**

Run: `npx vitest run src/ui/bubbleStarUiDesign.test.ts src/ui/bubbleStarUiView.test.ts`

Expected: PASS.

- [ ] **Step 9: Commit the shared contract**

```bash
git add src/ui/bubbleStarUiDesign.ts src/ui/bubbleStarUiDesign.test.ts src/ui/bubbleStarUiView.ts src/ui/bubbleStarUiView.test.ts
git commit -m "feat: add shared bubble star UI contract"
```

---

### Task 2: Replace mini-game-only geometry with the shared responsive layout

**Files:**

- Create: `src/ui/bubbleStarUiLayout.ts`
- Create: `src/ui/bubbleStarUiLayout.test.ts`
- Modify: `src/minigame/layout.ts`
- Modify: `src/minigame/layout.test.ts`
- Modify: `src/minigame/hitMap.ts`
- Modify: `src/minigame/hitMap.test.ts`
- Modify fixture layouts in: `src/minigame/MiniGameApp.test.ts`, `src/minigame/MiniGameRenderer.test.ts`

**Interfaces:**

- Produces: `Rect`, `Point`, `BubbleStarUiLayoutInput`, `BubbleStarUiLayout`, `calculateBubbleStarUiLayout`, `contains`, and `toBoardPoint`.
- `BubbleStarUiLayout` keeps existing flat fields and adds `boardFrame`, `homeSettingsButton`, `gameOverScoreCard`, and `gameOverHighScoreCard` so migration does not disturb engine code unnecessarily.
- `calculateMiniGameLayout(input)` remains public and adapts WeChat safe-area/menu geometry into `calculateBubbleStarUiLayout`.

- [ ] **Step 1: Write failing shared layout tests**

Create `src/ui/bubbleStarUiLayout.test.ts` with these cases:

```ts
import { describe, expect, it } from 'vitest'
import { calculateBubbleStarUiLayout } from './bubbleStarUiLayout'

describe('calculateBubbleStarUiLayout', () => {
  it('matches the reference mobile structure at 390x844', () => {
    const layout = calculateBubbleStarUiLayout({
      width: 390,
      height: 844,
      safeInsets: { top: 47, right: 0, bottom: 34, left: 0 },
      topReserved: 84,
    })

    expect(layout.safeContent.y).toBe(92)
    expect(layout.board.width / layout.board.height).toBeCloseTo(420 / 640)
    expect(layout.board.y).toBeGreaterThanOrEqual(layout.pipe.y + layout.pipe.height + 8)
    expect(layout.homeSettingsButton.x).toBeGreaterThanOrEqual(layout.homeCard.x)
    expect(layout.homeSettingsButton.y).toBeGreaterThanOrEqual(layout.homeCard.y)
    expect(layout.homeSettingsButton.x + layout.homeSettingsButton.width)
      .toBeLessThanOrEqual(layout.homeCard.x + layout.homeCard.width)
    expect(layout.settingsButton.width).toBeGreaterThanOrEqual(44)
    expect(layout.settingsButton.height).toBeGreaterThanOrEqual(44)
  })

  it.each([
    [375, 667, 56],
    [320, 480, 56],
    [0, 0, 0],
  ])('keeps every rectangle non-negative at %sx%s', (width, height, topReserved) => {
    const layout = calculateBubbleStarUiLayout({
      width, height, topReserved,
      safeInsets: { top: 0, right: 0, bottom: 0, left: 0 },
    })
    for (const value of Object.values(layout)) {
      expect(value.width).toBeGreaterThanOrEqual(0)
      expect(value.height).toBeGreaterThanOrEqual(0)
    }
  })

  it('places two separate score cards inside the game-over dialog', () => {
    const layout = calculateBubbleStarUiLayout({
      width: 390, height: 844, topReserved: 84,
      safeInsets: { top: 47, right: 0, bottom: 34, left: 0 },
    })
    expect(layout.gameOverScoreCard.x + layout.gameOverScoreCard.width)
      .toBeLessThan(layout.gameOverHighScoreCard.x)
    expect(layout.gameOverScoreCard.y).toBe(layout.gameOverHighScoreCard.y)
  })
})
```

- [ ] **Step 2: Run the layout test and verify RED**

Run: `npx vitest run src/ui/bubbleStarUiLayout.test.ts`

Expected: FAIL because the shared layout module does not exist.

- [ ] **Step 3: Implement the pure shared layout**

Implement `calculateBubbleStarUiLayout` using `BUBBLE_STAR_UI_DESIGN` values. The algorithm must:

1. Clamp width, height, and insets to finite non-negative numbers.
2. Set the safe top to `max(safeInsets.top, topReserved) + edgeInset`.
3. Scale controls by `min(1, safeWidth / 390, safeHeight / 710)` without producing negative values.
4. Reserve the `93 × scale` HUD before fitting a centered `420:640` board.
5. Put a full-width `homeSettingsButton` inside `homeCard`, between the record line and start button, with room for both the gear and the visible “设置” label.
6. Represent the HUD settings control with a minimum `44 × 44` hit rectangle; the renderer centers the `35 × 35` visual inside it.
7. Put the two game-over score cards in equal columns with a `10 × scale` gap.
8. Return safe zero rectangles when the viewport has no usable area.

Export `contains` and a `toBoardPoint` implementation that maps `layout.board` to `420 × 640` and clamps both axes.

- [ ] **Step 4: Run the shared layout test and verify GREEN**

Run: `npx vitest run src/ui/bubbleStarUiLayout.test.ts`

Expected: PASS.

- [ ] **Step 5: Write failing mini-game adapter and hit-map assertions**

Update `src/minigame/layout.test.ts` to require the standard WeChat adapter to produce `homeSettingsButton`, `boardFrame`, and two score cards. Update `src/minigame/hitMap.test.ts` so the home settings action is resolved only from `homeSettingsButton`, while the playing settings action is resolved only from `settingsButton`.

Run: `npx vitest run src/minigame/layout.test.ts src/minigame/hitMap.test.ts`

Expected: FAIL because the adapter and hit map still reuse `settingsButton` on home.

- [ ] **Step 6: Make `src/minigame/layout.ts` a platform adapter**

Re-export shared `Rect`, `Point`, `BubbleStarUiLayout` as `MiniGameLayout`, `contains`, and `toBoardPoint`. Keep the existing `MiniGameLayoutInput`, but convert its safe-area bounds to insets:

```ts
safeInsets: {
  top: input.safeArea.top,
  right: Math.max(0, input.width - input.safeArea.right),
  bottom: Math.max(0, input.height - input.safeArea.bottom),
  left: input.safeArea.left,
},
topReserved: Math.max(input.safeArea.top, input.menuButton.bottom),
```

Update `resolveMiniGameHit` to use `layout.homeSettingsButton` on home and `layout.settingsButton` only on playing. Update every test fixture with the four added rectangles.

- [ ] **Step 7: Run shared and mini-game geometry tests**

Run: `npx vitest run src/ui/bubbleStarUiLayout.test.ts src/minigame/layout.test.ts src/minigame/hitMap.test.ts src/minigame/MiniGameApp.test.ts src/minigame/MiniGameRenderer.test.ts`

Expected: PASS.

- [ ] **Step 8: Commit shared layout migration**

```bash
git add src/ui/bubbleStarUiLayout.ts src/ui/bubbleStarUiLayout.test.ts src/minigame/layout.ts src/minigame/layout.test.ts src/minigame/hitMap.ts src/minigame/hitMap.test.ts src/minigame/MiniGameApp.test.ts src/minigame/MiniGameRenderer.test.ts
git commit -m "refactor: share responsive UI layout"
```

---

### Task 3: Add portable Canvas visual primitives

**Files:**

- Modify: `src/game/canvas2d.ts`
- Create: `src/ui/bubbleStarCanvasPrimitives.ts`
- Create: `src/ui/bubbleStarCanvasPrimitives.test.ts`
- Modify: `src/game/BubbleStarBoardRenderer.test.ts`
- Modify: `src/game/starDrawing.test.ts`
- Modify: `src/minigame/MiniGameRenderer.test.ts`
- Modify: `src/minigame/startMiniGame.test.ts`
- Modify: `src/minigame/WxGameSurface.test.ts`

**Interfaces:**

- Produces: `CanvasGradient2D`, optional gradient/shadow capabilities on `Canvas2D`, `fillRoundedPanel`, `drawRaisedButton`, `drawGearIcon`, `drawPipe`, `drawCheckbox`, and `drawPageBackground`.
- All primitives accept `Canvas2D`, geometry, and explicit state; they do not read DOM or `wx`.

- [ ] **Step 1: Write failing primitive behavior tests**

Create a recording context that implements `createLinearGradient` and `createRadialGradient` with `addColorStop` spies. Add tests that assert:

```ts
it('draws the pipe with the shared green gradient and dark border', () => {
  drawPipe(context, { x: 100, y: 0, width: 124, height: 93 })
  expect(context.createLinearGradient).toHaveBeenCalled()
  expect(linearGradient.addColorStop).toHaveBeenCalledWith(0, '#31a95d')
  expect(linearGradient.addColorStop).toHaveBeenCalledWith(1, '#3fbd69')
  expect(context.stroke).toHaveBeenCalled()
})

it('draws the portable normalized gear outline used by Canvas', () => {
  drawGearIcon(context, { x: 0, y: 0, width: 24, height: 24 }, '#28335f')
  expect(context.moveTo).toHaveBeenCalledWith(10, 2)
  expect(context.lineTo).toHaveBeenCalledWith(14, 2)
  expect(context.arc).toHaveBeenCalledWith(12, 12, 2.5, 0, Math.PI * 2)
})

it('draws a checked square only when enabled', () => {
  drawCheckbox(context, { x: 0, y: 0, width: 26, height: 26 }, true)
  expect(context.lineTo).toHaveBeenCalled()
})
```

- [ ] **Step 2: Run the primitive test and verify RED**

Run: `npx vitest run src/ui/bubbleStarCanvasPrimitives.test.ts`

Expected: FAIL because the primitive module and gradient-capable interface do not exist.

- [ ] **Step 3: Extend `Canvas2D` with optional portable capabilities**

Add:

```ts
export interface CanvasGradient2D {
  addColorStop(offset: number, color: string): void
}

createLinearGradient?(x0: number, y0: number, x1: number, y1: number): CanvasGradient2D
createRadialGradient?(
  x0: number, y0: number, r0: number,
  x1: number, y1: number, r1: number,
): CanvasGradient2D
quadraticCurveTo?(cpx: number, cpy: number, x: number, y: number): void
shadowOffsetX?: number
shadowOffsetY?: number
```

Keep these members optional so older WeChat environments use deterministic solid/offset-layer fallbacks.

- [ ] **Step 4: Implement primitives from the shared contract**

Use gradients when factory methods exist and use the middle/final shared color as fallback. Implement raised shadows by drawing a same-shape offset layer before the face, so the result does not depend on browser-only shadow filtering. `drawGearIcon` must iterate `GEAR_OUTLINE`, scale it from `24 × 24`, close/fill or stroke the outline, then draw the center circle. `drawCheckbox` must use a square outline and the existing PWA checkmark geometry.

- [ ] **Step 5: Update existing recording contexts**

Add optional gradient methods and shadow offsets only where a test needs to observe them. Do not weaken existing assertions or replace real rendering behavior with no-op production branches.

- [ ] **Step 6: Run primitive and shared board tests**

Run: `npx vitest run src/ui/bubbleStarCanvasPrimitives.test.ts src/game/BubbleStarBoardRenderer.test.ts src/game/starDrawing.test.ts src/minigame/MiniGameRenderer.test.ts`

Expected: PASS.

- [ ] **Step 7: Commit portable drawing primitives**

```bash
git add src/game/canvas2d.ts src/ui/bubbleStarCanvasPrimitives.ts src/ui/bubbleStarCanvasPrimitives.test.ts src/game/BubbleStarBoardRenderer.test.ts src/game/starDrawing.test.ts src/minigame/MiniGameRenderer.test.ts src/minigame/startMiniGame.test.ts src/minigame/WxGameSurface.test.ts
git commit -m "feat: add shared canvas UI primitives"
```

Before committing, confirm `git diff --cached --name-only` contains only Canvas interface/mock changes and the new primitive files; unstage unrelated paths if necessary.

---

### Task 4: Rebuild the mini-game visual renderer against the PWA contract

**Files:**

- Modify: `src/minigame/MiniGameRenderer.ts`
- Modify: `src/minigame/MiniGameRenderer.test.ts`
- Modify: `src/minigame/MiniGameApp.ts`
- Modify: `src/minigame/MiniGameApp.test.ts`
- Modify: `src/minigame/WxGameSurface.test.ts`

**Interfaces:**

- `MiniGameViewState` becomes an alias of `BubbleStarUiViewInput & { layout: MiniGameLayout }`; `MiniGameView` becomes an alias of `BubbleStarUiView & { layout: MiniGameLayout }`.
- `MiniGameApp` publishes `now` every frame and records `nextRevealStartedAt` only for initial/generated next-star changes.
- `MiniGameRenderer` uses shared tokens, layout, and primitives for all outer UI; board content still uses `drawBubbleStarBoard`.

- [ ] **Step 1: Replace text-only renderer tests with structural visual tests**

Extend the recording context to capture fill/stroke styles, gradients, rectangles, paths, and transforms. Add separate tests for:

- two radial background accents plus the cream base;
- home card raised shadow, purple eyebrow, in-card gear settings control, and raised start button;
- green pipe gradient, next-star drawing, yellow gear HUD button, and shared board transform;
- yellow-bordered settings dialog with two square checkboxes;
- green game-over overlay, two distinct score cards, and full-width restart button;
- fatal errors rendered last;
- solid-color fallback when gradient methods are absent.

Include explicit assertions that home renders both the gear path and visible “设置” label inside `layout.homeSettingsButton`, while playing renders the gear-only HUD control without a visible “设置” label:

```ts
renderer.render(context, view({ screen: 'home' }))
expect(context.fillText).toHaveBeenCalledWith('设置', expect.any(Number), expect.any(Number))

vi.mocked(context.fillText).mockClear()
renderer.render(context, view({ screen: 'playing', snapshot }))
expect(context.fillText).not.toHaveBeenCalledWith('设置', expect.any(Number), expect.any(Number))
```

The gear path, not the word “设置”, is the visible settings affordance.

- [ ] **Step 2: Run renderer tests and verify RED**

Run: `npx vitest run src/minigame/MiniGameRenderer.test.ts`

Expected: FAIL because the current renderer has a flat background, a blue rounded pipe, text settings buttons, switches, and text-only score rows.

- [ ] **Step 3: Add explicit next-preview timing to `MiniGameApp` tests**

Add assertions that a generated next star stores the current dependency clock as `nextRevealStartedAt`, a swapped star keeps the previous timestamp, and `publish(now)` exposes the supplied `now` in the view.

Run: `npx vitest run src/minigame/MiniGameApp.test.ts`

Expected: FAIL because the view has no explicit time fields yet.

- [ ] **Step 4: Publish the shared view fields from `MiniGameApp`**

Keep mutable application state as `MiniGameViewState`. Initialize `now` from `dependencies.now()` and `nextRevealStartedAt` to `null`. In `onNextStar`, when `reason !== 'swapped'`, increment `nextRevealId` and assign `nextRevealStartedAt = dependencies.now()`. In `publish(now)`, assign `view.now = now`, call `createBubbleStarUiView(view)`, attach the existing layout, and render the resulting `MiniGameView`. Make `getView()` return the same derived shape. The renderer must consume `displayedScore` instead of recomputing it.

- [ ] **Step 5: Rewrite `MiniGameRenderer` with shared primitives**

Implement each screen in this order:

1. shared page background;
2. home or playing base UI;
3. game-over overlay;
4. settings overlay;
5. fatal-error overlay.

For playing, draw the board frame before mapping `drawBubbleStarBoard` into `layout.board`. Draw the next star inside the shared pipe; during the first `500ms` after `nextRevealStartedAt`, translate it from one preview diameter above to its resting position using clamped linear progress. Do not animate swaps or preview re-enable events.

For settings and game over, draw separate nested cards and labels matching the PWA component structure. Use `layout.homeSettingsButton` only on home and `layout.settingsButton` only during play.

- [ ] **Step 6: Run mini renderer and app tests**

Run: `npx vitest run src/minigame/MiniGameRenderer.test.ts src/minigame/MiniGameApp.test.ts src/minigame/WxGameSurface.test.ts`

Expected: PASS.

- [ ] **Step 7: Run the complete mini-game suite**

Run: `npm run test:minigame`

Expected: PASS with no warnings or unexpected console output.

- [ ] **Step 8: Commit mini-game parity rendering**

```bash
git add src/minigame/MiniGameRenderer.ts src/minigame/MiniGameRenderer.test.ts src/minigame/MiniGameApp.ts src/minigame/MiniGameApp.test.ts src/minigame/WxGameSurface.test.ts
git commit -m "feat: align mini game UI with PWA"
```

---

### Task 5: Make the PWA consume the same visual contract without changing its behavior

**Files:**

- Create: `src/ui/bubbleStarCssVariables.ts`
- Create: `src/ui/bubbleStarCssVariables.test.ts`
- Modify: `src/App.tsx`
- Modify: `src/App.test.tsx`
- Modify: `src/components/SettingsIcon.tsx`
- Modify or create: `src/components/SettingsIcon.test.tsx`
- Modify: `src/styles.css`
- Modify: `src/styles.test.ts`
- Modify: `tests/styles.test.ts`

**Interfaces:**

- Produces: `bubbleStarCssVariables: Record<`--bubble-star-${string}`, string>` and the canonical `SETTINGS_ICON_PATH` DOM rendering.
- `App` builds one `BubbleStarUiView` and passes its derived fields to existing semantic components.

- [ ] **Step 1: Write failing CSS-variable mapping tests**

Create `src/ui/bubbleStarCssVariables.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { BUBBLE_STAR_UI_DESIGN } from './bubbleStarUiDesign'
import { bubbleStarCssVariables } from './bubbleStarCssVariables'

describe('bubbleStarCssVariables', () => {
  it('maps shared colors and geometry to stable CSS custom properties', () => {
    expect(bubbleStarCssVariables['--bubble-star-cream'])
      .toBe(BUBBLE_STAR_UI_DESIGN.colors.cream)
    expect(bubbleStarCssVariables['--bubble-star-primary'])
      .toBe(BUBBLE_STAR_UI_DESIGN.colors.primary)
    expect(bubbleStarCssVariables['--bubble-star-home-radius']).toBe('32px')
    expect(bubbleStarCssVariables['--bubble-star-pipe-width']).toBe('124px')
    expect(bubbleStarCssVariables['--bubble-star-pipe-reveal-ms']).toBe('500ms')
  })
})
```

- [ ] **Step 2: Run the variable test and verify RED**

Run: `npx vitest run src/ui/bubbleStarCssVariables.test.ts`

Expected: FAIL because the mapping module does not exist.

- [ ] **Step 3: Implement stable CSS variable mapping**

Map every UI color and key geometry value used by `styles.css`. Export a frozen record of string values; do not import React from this module. Include variables for the three pipe stem stops, three pipe mouth stops, two settings-button stops, card/dialog borders and radii, shadows, overlay colors, font family, animation durations, and max widths.

- [ ] **Step 4: Apply the variables and shared view in `App`**

Create one `uiView = createBubbleStarUiView(...)` from current React state, with `now: 0`, `nextRevealStartedAt: null`, and `snapshot: null`. Apply `style={bubbleStarCssVariables}` to both top-level `<main>` elements using a narrow cast to `CSSProperties`. Pass `uiView.displayedScore`, `uiView.nextStar`, and other existing props to components. Do not alter motion permission, PWA update, settings, restart, persistence, or focus behavior.

- [ ] **Step 5: Make the DOM gear consume the canonical path without changing its appearance**

Import `SETTINGS_ICON_PATH` and use it as the existing `<path d={SETTINGS_ICON_PATH}>` value. Preserve the existing center `<circle>`, `viewBox="0 0 24 24"`, stroke widths, line joins, `currentColor`, `aria-hidden`, and the public `size` prop so the PWA icon is visually unchanged. The normalized `GEAR_OUTLINE` remains a Canvas-compatible fallback only.

- [ ] **Step 6: Write failing raw-CSS contract assertions**

Update `src/styles.test.ts` and `tests/styles.test.ts` to assert that:

- the page shell owns the shared background and full viewport coverage;
- home, HUD pipe, HUD settings, game card, settings, and game-over selectors use `--bubble-star-*` variables;
- the old mini-game-only switch has no Web selector;
- literal shared palette values such as `#7161d9`, `#ffd166`, and `#eef3ff` do not remain in `styles.css`;
- existing safe-area, reduced-motion, container-query, and mobile rules remain present.

Run: `npx vitest run src/styles.test.ts tests/styles.test.ts src/App.test.tsx src/components/SettingsIcon.test.tsx`

Expected: FAIL until CSS and the icon consume the shared contract.

- [ ] **Step 7: Replace PWA magic values with shared variables**

Keep the existing selector structure and computed appearance. Move page background application from `:root` to `.page-shell` so inline custom properties inherit through the whole rendered application. Replace shared colors, gradients, borders, radii, shadows, pipe geometry, control sizes, max widths, font family, and animation duration with `var(--bubble-star-*)`. Keep star-specific dynamic custom properties and browser-only safe-area/container behavior in CSS.

- [ ] **Step 8: Run Web UI regression tests**

Run: `npx vitest run src/ui/bubbleStarCssVariables.test.ts src/App.test.tsx src/components src/styles.test.ts tests/styles.test.ts src/hooks/useGameCardFallbackSize.test.tsx`

Expected: PASS; all semantic roles, focus behavior, settings persistence, next-star animation IDs, and responsive CSS assertions remain intact.

- [ ] **Step 9: Commit PWA contract consumption**

```bash
git add src/ui/bubbleStarCssVariables.ts src/ui/bubbleStarCssVariables.test.ts src/App.tsx src/App.test.tsx src/components/SettingsIcon.tsx src/components/SettingsIcon.test.tsx src/styles.css src/styles.test.ts tests/styles.test.ts
git commit -m "refactor: share PWA visual tokens"
```

---

### Task 6: Add parity acceptance coverage and verify both release targets

**Files:**

- Create: `docs/wechat-minigame-ui-parity-acceptance.md`
- Modify: `README.md`

**Interfaces:**

- Produces: a reproducible screenshot/manual acceptance matrix for `390 × 844` and `375 × 667`.
- No production API changes.

- [ ] **Step 1: Write the acceptance matrix**

Document these rows for both reference sizes:

| State        | Required comparison                                                                       |
| ------------ | ----------------------------------------------------------------------------------------- |
| Home         | radial background, raised card, eyebrow, title, record, in-card gear, raised start button |
| Playing      | score, green pipe, next star, yellow gear, white framed `420:640` board                   |
| Settings     | modal overlay, yellow border, gear header, close button, two square checks                |
| Game over    | green overlay, yellow border, two score cards, full-width restart button                  |
| Short screen | no overlap, positive board size, minimum hit areas                                        |

State that the only accepted differences are platform top reserve, minor system-font glyph metrics, and missing Canvas backdrop blur. Include exact local commands `npm run dev`, `npm run build:minigame`, and `npm run verify:minigame-build`, plus WeChat Developer Tools import steps for `dist/minigame`.

- [ ] **Step 2: Add a README link and verify documentation**

Add the acceptance document next to the existing WeChat release guide link. Run:

`npx vitest run src/minigame/MiniGameRenderer.test.ts src/ui/bubbleStarUiLayout.test.ts`

Expected: PASS.

- [ ] **Step 3: Run all source tests**

Run: `npm test`

Expected: PASS with zero failures.

- [ ] **Step 4: Run all mini-game tests**

Run: `npm run test:minigame`

Expected: PASS with zero failures.

- [ ] **Step 5: Build and verify the PWA**

Run: `npm run build`

Run: `npm run verify:web-build`

Expected: both PASS; the PWA still contains its manifest, service worker, icons, and base-aware assets.

- [ ] **Step 6: Build and verify the WeChat Mini Game**

Run: `npm run build:minigame`

Run: `npm run verify:minigame-build`

Expected: both PASS; `.env.local` supplies the configured AppID without logging the private value, and `dist/minigame` contains only `game.js`, `game.json`, and `project.config.json`.

- [ ] **Step 7: Perform source and diff hygiene checks**

Run: `git diff --check`

Run: `rg -n "window|document|navigator|React|serviceWorker" src/ui src/minigame`

Expected: the second command may find Web adapter files under `src/ui`, but must find no DOM/PWA dependency reachable from shared design/layout/view modules or the mini-game entry graph.

- [ ] **Step 8: Perform available visual acceptance**

Capture the PWA states at `390 × 844` and `375 × 667`. Render/import the mini-game build at the same logical sizes in WeChat Developer Tools and compare every row in the acceptance matrix. Record any unavailable real-device checks as pending; do not convert them into passing results.

- [ ] **Step 9: Commit acceptance documentation**

```bash
git add docs/wechat-minigame-ui-parity-acceptance.md README.md
git commit -m "docs: add mini game UI parity acceptance"
```

---

## Final Verification Checklist

- [ ] Every production function added by this plan had a failing test before implementation.
- [ ] Shared design, view, layout, Canvas primitive, mini renderer, DOM component, and raw CSS tests pass.
- [ ] Home settings is inside the mini-game home card and does not reuse the HUD setting rectangle.
- [ ] Mini-game HUD uses the shared green pipe and yellow gear visuals.
- [ ] Mini-game settings uses square checks, not switches.
- [ ] Mini-game game-over state uses two score cards and a raised full-width restart button.
- [ ] `drawBubbleStarBoard` still renders the gameplay board in `420 × 640` design coordinates.
- [ ] `npm test` and `npm run test:minigame` pass.
- [ ] Web and mini-game builds and verifiers pass.
- [ ] No real AppID, private key, Web/PWA asset, or upload semantic leaked across release boundaries.
- [ ] WeChat Developer Tools results are recorded; real-device results are marked passed only if actually observed.
