# WeChat Mini Game UI Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the true-device WeChat Mini Game HUD, board corners, pipe occlusion, and settings spacing while leaving PWA visuals and game behavior unchanged.

**Architecture:** Preserve the complete WeChat menu-button rectangle in the Mini Game adapter and expose it to the shared layout as a platform-neutral top-right exclusion rectangle. Keep geometry in the shared layout, keep Canvas appearance in portable primitives/renderer code, and give settings a separate compact dialog rectangle so the game-over geometry remains untouched.

**Tech Stack:** TypeScript, Vitest, Node test runner, Canvas 2D, Vite, WeChat Mini Game APIs

## Global Constraints

- The WeChat system capsule remains client-controlled; code only reads `wx.getMenuButtonBoundingClientRect()` and never attempts to move, hide, resize, or replace it.
- PWA layout and visuals must not change.
- Gameplay, physics, scoring, persistence, audio, upload behavior, and release boundaries must not change.
- Every interactive hit rectangle remains at least `44 x 44` logical pixels.
- At normal scale, the settings control is `8px` left of the capsule and the settings option gap is exactly `10px`.
- The pipe stem begins at physical viewport `y = 0`.
- The normal settings dialog height is `224px`; game-over and fatal dialogs retain their existing geometry.
- No new runtime dependencies.
- The supplied true-device screenshot is evidence only and must not be committed.

---

## File map

- `src/ui/bubbleStarUiDesign.ts`: shared numeric tokens for capsule/HUD spacing and the compact settings dialog.
- `src/ui/bubbleStarUiLayout.ts`: platform-neutral exclusion-zone layout, playing HUD geometry, board placement, and separate settings dialog geometry.
- `src/minigame/layout.ts`: validates and converts the WeChat menu-button bounds into the shared exclusion rectangle.
- `src/game/canvas2d.ts`: portable `clip()` capability required for board rounding.
- `src/ui/bubbleStarCanvasPrimitives.ts`: reusable rounded-rectangle clipping primitive.
- `src/minigame/MiniGameRenderer.ts`: rounded board clipping and compact settings rendering.
- Adjacent `*.test.ts` files: RED/GREEN contract and integration coverage.
- `docs/wechat-minigame-ui-parity-acceptance.md`: repeatable true-device checks for the four reported defects.

---

### Task 1: Preserve the capsule rectangle and produce a capsule-aware playing HUD

**Files:**

- Modify: `src/ui/bubbleStarUiDesign.ts`
- Modify: `src/ui/bubbleStarUiDesign.test.ts`
- Modify: `src/ui/bubbleStarUiLayout.ts`
- Modify: `src/ui/bubbleStarUiLayout.test.ts`
- Modify: `src/minigame/layout.ts`
- Modify: `src/minigame/layout.test.ts`

**Interfaces:**

- Produces: `BubbleStarUiLayoutInput.topRightReserved?: Rect`.
- Produces tokens: `layout.capsuleGap = 8`, `layout.minimumScoreWidth = 44`.
- Preserves: `calculateMiniGameLayout(input: MiniGameLayoutInput): MiniGameLayout`.
- Preserves: `BubbleStarUiLayout.pipe`, `score`, `settingsButton`, `swapButton`, `board`, and `boardFrame` consumers.

- [ ] **Step 1: Add failing shared-token tests**

Add to `src/ui/bubbleStarUiDesign.test.ts`:

```ts
it('publishes capsule-aware HUD spacing', () => {
  expect(BUBBLE_STAR_UI_DESIGN.layout.capsuleGap).toBe(8)
  expect(BUBBLE_STAR_UI_DESIGN.layout.minimumScoreWidth).toBe(44)
})
```

- [ ] **Step 2: Add failing Mini Game adapter and true-device layout tests**

Add a `390 x 844` case to `src/minigame/layout.test.ts` using:

```ts
const input = {
  width: 390,
  height: 844,
  pixelRatio: 3,
  safeArea: { left: 0, top: 47, right: 390, bottom: 810 },
  menuButton: { left: 296, top: 52, right: 383, bottom: 84 },
}
const layout = calculateMiniGameLayout(input)

expect(layout.pipe.y).toBe(0)
expect(layout.settingsButton.x + layout.settingsButton.width + 8).toBe(296)
expect(layout.settingsButton.y).toBeGreaterThanOrEqual(input.safeArea.top)
expect(Math.abs(
  layout.settingsButton.y + layout.settingsButton.height / 2 - (52 + 84) / 2,
)).toBeLessThanOrEqual(2)
expect(layout.settingsButton.width).toBeGreaterThanOrEqual(44)
expect(layout.settingsButton.height).toBeGreaterThanOrEqual(44)
expect(overlaps(layout.settingsButton, layout.swapButton)).toBe(false)
expect(layout.score.width).toBeGreaterThanOrEqual(44)
expect(layout.board.y).toBeGreaterThanOrEqual(
  Math.max(
    layout.pipe.y + layout.pipe.height,
    layout.settingsButton.y + layout.settingsButton.height,
    layout.score.y + layout.score.height,
  ) + 8,
)
```

Add a `375 x 667` preferred-placement case and a deliberately narrow case whose assertion is:

```ts
expect(layout.settingsButton.y).toBeGreaterThanOrEqual(input.menuButton.bottom + 8)
expect(overlaps(layout.settingsButton, layout.swapButton)).toBe(false)
expect(overlaps(layout.settingsButton, layout.board)).toBe(false)
```

Add malformed menu rectangles (`right <= left`, `bottom <= top`, non-finite coordinates) and assert every output coordinate/dimension is finite and non-negative.

- [ ] **Step 3: Run the layout tests and verify RED**

Run:

```powershell
npx vitest run src/ui/bubbleStarUiDesign.test.ts src/ui/bubbleStarUiLayout.test.ts src/minigame/layout.test.ts
```

Expected: FAIL because the tokens and `topRightReserved` layout behavior do not exist and the pipe currently starts below the capsule.

- [ ] **Step 4: Add the shared input and normalize the adapter rectangle**

Extend the shared input:

```ts
export interface BubbleStarUiLayoutInput {
  width: number
  height: number
  safeInsets: { top: number; right: number; bottom: number; left: number }
  topReserved: number
  topRightReserved?: Rect
}
```

In `src/minigame/layout.ts`, convert a valid WeChat rectangle without importing `wx` into shared code:

```ts
const menuWidth = input.menuButton.right - input.menuButton.left
const menuHeight = input.menuButton.bottom - input.menuButton.top
const topRightReserved = Number.isFinite(menuWidth)
  && Number.isFinite(menuHeight)
  && menuWidth > 0
  && menuHeight > 0
  ? {
      x: input.menuButton.left,
      y: input.menuButton.top,
      width: menuWidth,
      height: menuHeight,
    }
  : undefined
```

Pass `topRightReserved` to `calculateBubbleStarUiLayout`. Clamp the rectangle to the viewport inside the shared layout; invalid or empty intersections become `undefined`.

- [ ] **Step 5: Implement the preferred and fallback HUD geometry**

Add the exact shared tokens:

```ts
layout: {
  // existing values
  capsuleGap: 8,
  minimumScoreWidth: 44,
}
```

Use these rules in `calculateBubbleStarUiLayout`:

```ts
const pipeY = 0
const preferredSettingsX = reserved.x - design.layout.capsuleGap - settingsSize
const preferredSettingsY = Math.max(
  safeTopInset,
  reserved.y + (reserved.height - settingsSize) / 2,
)
const minimumPipeX = safeLeft + design.layout.minimumScoreWidth + edgeInset
const maximumPipeX = preferredSettingsX - edgeInset - pipeWidth
const preferredFits = preferredSettingsX >= safeLeft
  && maximumPipeX >= minimumPipeX
```

When `preferredFits`, place settings at the preferred coordinates and clamp the centered pipe x-coordinate into `[minimumPipeX, maximumPipeX]`. Otherwise place settings below the reserved rectangle, keep the pipe centered within safe horizontal bounds, and include both in the HUD bottom calculation. Define score from `safeLeft` to `pipe.x - edgeInset`, with height equal to the visible pipe height and y aligned to the settings/capsule row.

Set `swapButton` to the full pipe interaction rectangle, and calculate `boardAreaTop` from `max(bottom(score), bottom(pipe), bottom(settingsButton)) + edgeInset`, also respecting `safeContent.y`.

- [ ] **Step 6: Run layout and hit-map regression tests**

Run:

```powershell
npx vitest run src/ui/bubbleStarUiDesign.test.ts src/ui/bubbleStarUiLayout.test.ts src/minigame/layout.test.ts src/minigame/hitMap.test.ts
```

Expected: PASS with preferred left-of-capsule placement at `390 x 844` and `375 x 667`, safe fallback, no overlap, and positive `420:640` board geometry.

- [ ] **Step 7: Commit capsule-aware layout**

```powershell
git add src/ui/bubbleStarUiDesign.ts src/ui/bubbleStarUiDesign.test.ts src/ui/bubbleStarUiLayout.ts src/ui/bubbleStarUiLayout.test.ts src/minigame/layout.ts src/minigame/layout.test.ts
git commit -m "fix: align mini game HUD with system capsule"
```

---

### Task 2: Clip the cream board to the inner rounded frame

**Files:**

- Modify: `src/game/canvas2d.ts`
- Modify: `src/ui/bubbleStarCanvasPrimitives.ts`
- Modify: `src/ui/bubbleStarCanvasPrimitives.test.ts`
- Modify: `src/minigame/MiniGameRenderer.ts`
- Modify: `src/minigame/MiniGameRenderer.test.ts`
- Modify test Canvas contexts in: `src/game/BubbleStarBoardRenderer.test.ts`, `src/game/starDrawing.test.ts`, `src/minigame/WxGameSurface.test.ts`, `src/minigame/startMiniGame.test.ts`

**Interfaces:**

- Produces: required `Canvas2D.clip(): void`.
- Produces: `clipRoundedRect(context: Canvas2D, rect: CanvasRect, radius: number): void`.
- Consumes: Task 1's unchanged `layout.board` and `layout.boardFrame` rectangles.

- [ ] **Step 1: Write a failing rounded-clip primitive test**

Add `clip: vi.fn()` to the test context, import `clipRoundedRect`, and add:

```ts
it('clips to the portable rounded rectangle path', () => {
  const { context } = createRecordingContext()

  clipRoundedRect(context, { x: 10, y: 20, width: 80, height: 40 }, 12)

  expect(context.moveTo).toHaveBeenCalledWith(22, 20)
  expect(context.quadraticCurveTo).toHaveBeenCalledWith(90, 20, 90, 32)
  expect(context.clip).toHaveBeenCalledOnce()
})
```

- [ ] **Step 2: Write a failing renderer integration test**

Extend the Mini Game recording context with `clip: vi.fn()` and an operation list. Render a playing view, read `mock.invocationCallOrder`, and assert:

```ts
expect(context.clip).toHaveBeenCalledOnce()
const clipOrder = vi.mocked(context.clip).mock.invocationCallOrder[0]
const boardTranslateIndex = vi.mocked(context.translate).mock.calls
  .findIndex(([x, y]) => x === layout.board.x && y === layout.board.y)
const boardTranslateOrder = vi.mocked(context.translate).mock.invocationCallOrder[
  boardTranslateIndex
]
expect(vi.mocked(context.beginPath).mock.invocationCallOrder[0]).toBeLessThan(clipOrder)
expect(clipOrder).toBeLessThan(boardTranslateOrder)
expect(vi.mocked(context.restore).mock.invocationCallOrder.some(
  order => order > clipOrder,
)).toBe(true)
```

Also record the active path at `clip()` time and assert its first point is:

```ts
const border = layout.board.x - layout.boardFrame.x
const outerRadius = BUBBLE_STAR_UI_DESIGN.radius.mobileGameCard
expect(recording.clips[0][0]).toEqual({
  kind: 'moveTo',
  x: layout.board.x + Math.max(0, outerRadius - border),
  y: layout.board.y,
})
```

- [ ] **Step 3: Run the Canvas tests and verify RED**

Run:

```powershell
npx vitest run src/ui/bubbleStarCanvasPrimitives.test.ts src/minigame/MiniGameRenderer.test.ts
```

Expected: FAIL because `Canvas2D.clip` and `clipRoundedRect` do not exist and the board renderer does not clip.

- [ ] **Step 4: Implement the portable clip primitive**

Add to `Canvas2D`:

```ts
clip(): void
```

Export from `bubbleStarCanvasPrimitives.ts`:

```ts
export const clipRoundedRect = (
  context: Canvas2D,
  rect: CanvasRect,
  radius: number,
): void => {
  roundedPath(context, rect, radius)
  context.clip()
}
```

Update every structural Canvas test double to provide `clip: vi.fn()`; do not weaken the production type with an optional method.

- [ ] **Step 5: Clip only the board drawing scope**

In `MiniGameRenderer.drawPlaying`, derive the inner radius and wrap only `drawBubbleStarBoard`:

```ts
const boardBorder = Math.max(0, board.x - boardFrame.x)
const boardInnerRadius = Math.max(0, boardRadius - boardBorder)

context.save()
clipRoundedRect(context, board, boardInnerRadius)
context.translate(board.x, board.y)
context.scale(board.width / 420, board.height / 640)
drawBubbleStarBoard(context, view.snapshot)
context.restore()
```

Keep the white frame/shadow before this block and score/pipe/settings after it.

- [ ] **Step 6: Run Canvas, game renderer, and Mini Game tests**

Run:

```powershell
npx vitest run src/ui/bubbleStarCanvasPrimitives.test.ts src/game/BubbleStarBoardRenderer.test.ts src/game/starDrawing.test.ts src/minigame/MiniGameRenderer.test.ts src/minigame/WxGameSurface.test.ts src/minigame/startMiniGame.test.ts
npm run typecheck:minigame
```

Expected: PASS; the cream board and all stars/effects are clipped, while HUD/overlay drawing occurs after `restore()`.

- [ ] **Step 7: Commit rounded board clipping**

```powershell
git add src/game/canvas2d.ts src/ui/bubbleStarCanvasPrimitives.ts src/ui/bubbleStarCanvasPrimitives.test.ts src/minigame/MiniGameRenderer.ts src/minigame/MiniGameRenderer.test.ts src/game/BubbleStarBoardRenderer.test.ts src/game/starDrawing.test.ts src/minigame/WxGameSurface.test.ts src/minigame/startMiniGame.test.ts
git commit -m "fix: round mini game board content"
```

---

### Task 3: Give settings a compact purpose-specific dialog

**Files:**

- Modify: `src/ui/bubbleStarUiDesign.ts`
- Modify: `src/ui/bubbleStarUiDesign.test.ts`
- Modify: `src/ui/bubbleStarUiLayout.ts`
- Modify: `src/ui/bubbleStarUiLayout.test.ts`
- Modify: `src/minigame/MiniGameApp.test.ts`
- Modify: `src/minigame/hitMap.test.ts`
- Modify: `src/minigame/layout.test.ts`
- Modify: `src/minigame/MiniGameRenderer.ts`
- Modify: `src/minigame/MiniGameRenderer.test.ts`

**Interfaces:**

- Produces: `BubbleStarUiLayout.settingsDialog: Rect`.
- Produces tokens: `layout.settingsDialogHeight = 224`, `layout.settingsOptionGap = 10`, `layout.settingsHeaderHeight = 44`, `layout.settingsHeaderGap = 18`, `layout.settingsDialogPadding = 20`.
- Preserves: `BubbleStarUiLayout.dialog` as the game-over/fatal dialog.
- `closeButton`, `soundToggle`, and `previewToggle` are contained by `settingsDialog`.

- [ ] **Step 1: Write failing design and geometry tests**

Add token assertions:

```ts
expect(BUBBLE_STAR_UI_DESIGN.layout.settingsDialogHeight).toBe(224)
expect(BUBBLE_STAR_UI_DESIGN.layout.settingsOptionGap).toBe(10)
expect(BUBBLE_STAR_UI_DESIGN.layout.settingsHeaderHeight).toBe(44)
expect(BUBBLE_STAR_UI_DESIGN.layout.settingsHeaderGap).toBe(18)
expect(BUBBLE_STAR_UI_DESIGN.layout.settingsDialogPadding).toBe(20)
```

At `390 x 844`, assert:

```ts
expect(layout.settingsDialog.height).toBe(224)
expect(layout.previewToggle.y - (layout.soundToggle.y + layout.soundToggle.height)).toBe(10)
expect(contains(layout.settingsDialog, {
  x: layout.closeButton.x,
  y: layout.closeButton.y,
})).toBe(true)
expect(layout.previewToggle.y + layout.previewToggle.height)
  .toBeLessThanOrEqual(layout.settingsDialog.y + layout.settingsDialog.height)
expect(layout.dialog.height).toBe(350)
```

At `320 x 480`, assert both options are at least `44px` high, do not overlap the close button or each other, and remain inside `settingsDialog`.

- [ ] **Step 2: Write a failing renderer test for the separate rectangle**

Create a test layout whose `settingsDialog` differs visibly from `dialog`, render `settingsOpen: true`, and assert the yellow dialog border path lies inside `settingsDialog` and not the game-over `dialog`. Assert the header title and both option labels lie within `settingsDialog` using the existing `textBounds` helper.

- [ ] **Step 3: Run settings tests and verify RED**

Run:

```powershell
npx vitest run src/ui/bubbleStarUiDesign.test.ts src/ui/bubbleStarUiLayout.test.ts src/minigame/layout.test.ts src/minigame/MiniGameRenderer.test.ts
```

Expected: FAIL because `settingsDialog` and compact layout tokens do not exist and settings still uses `dialog`.

- [ ] **Step 4: Calculate the compact settings content stack**

Add `settingsDialog` to `BubbleStarUiLayout`, `emptyLayout`, the returned object, and the typed layout fixtures in `MiniGameApp.test.ts`, `hitMap.test.ts`, and `MiniGameRenderer.test.ts`. Center it in `safeContent` at `min(safeContent.height, 224 * scale)`, but enforce enough height for:

```ts
const optionHeight = Math.max(44, design.control.optionHeight * scale)
const optionGap = design.layout.settingsOptionGap * scale
const headerBand = Math.max(44, design.layout.settingsHeaderHeight * scale)
const settingsPadding = design.layout.settingsDialogPadding * scale
const minimumSettingsHeight = settingsPadding * 2
  + headerBand
  + design.layout.settingsHeaderGap * scale
  + optionHeight * 2
  + optionGap
```

Clamp the final height to `safeContent.height`. Position the close control inside the header band. Position `soundToggle` immediately after the header gap and `previewToggle` exactly `optionGap` below `soundToggle`. When safe content is shorter than the minimum, reduce only scalable padding/header gaps before reducing option height; never reduce either hit region below `44px`.

- [ ] **Step 5: Render settings from `settingsDialog`**

In `drawSettings`, replace `dialog` with `settingsDialog` for `drawDialog`, header placement, scaling, and containment. Derive header icon, title font, and close-face sizes from:

```ts
const settingsScale = Math.max(0, Math.min(
  1,
  settingsDialog.width / 340,
  settingsDialog.height / BUBBLE_STAR_UI_DESIGN.layout.settingsDialogHeight,
))
```

Do not change `drawGameOver` or `drawFatalError`.

- [ ] **Step 6: Run settings and hit-map regressions**

Run:

```powershell
npx vitest run src/ui/bubbleStarUiDesign.test.ts src/ui/bubbleStarUiLayout.test.ts src/minigame/layout.test.ts src/minigame/hitMap.test.ts src/minigame/MiniGameRenderer.test.ts
```

Expected: PASS with a `224px` normal settings dialog, exact `10px` option gap, accessible short-screen controls, and unchanged game-over/fatal geometry.

- [ ] **Step 7: Commit compact settings layout**

```powershell
git add src/ui/bubbleStarUiDesign.ts src/ui/bubbleStarUiDesign.test.ts src/ui/bubbleStarUiLayout.ts src/ui/bubbleStarUiLayout.test.ts src/minigame/MiniGameApp.test.ts src/minigame/hitMap.test.ts src/minigame/layout.test.ts src/minigame/MiniGameRenderer.ts src/minigame/MiniGameRenderer.test.ts
git commit -m "fix: compact mini game settings dialog"
```

---

### Task 4: Document and run release-level acceptance

**Files:**

- Modify: `docs/wechat-minigame-ui-parity-acceptance.md`

**Interfaces:**

- No production API changes.
- Produces a true-device checklist for the reported `390px`-class geometry.

- [ ] **Step 1: Add the four regression checks to the acceptance matrix**

Add a section with these exact unchecked observations:

```markdown
### 2026-08-12 true-device HUD polish

- [ ] The WeChat system capsule remains at the client-controlled upper-right position.
- [ ] The yellow settings control is immediately left of the capsule with no overlap.
- [ ] The pipe stem touches the physical top edge and the revealing star never appears above it.
- [ ] The cream board content follows the rounded inner frame at all four corners.
- [ ] The two settings rows use compact PWA-like vertical spacing.
```

Do not mark a true-device item passed until the rebuilt upload is observed on the device.

- [ ] **Step 2: Run all source and Mini Game tests**

Run:

```powershell
npm test
npm run test:minigame
npm run typecheck:minigame
```

Expected: all tests pass; the Windows symbolic-link test may remain an explicit environment skip.

- [ ] **Step 3: Build and verify both release targets**

Run:

```powershell
npm run build
npm run verify:web-build
npm run build:minigame
npm run verify:minigame-build
```

Expected: all commands pass. The Mini Game output contains only `game.js`, `game.json`, and `project.config.json`; configured AppID logs remain redacted.

- [ ] **Step 4: Run source and diff hygiene checks**

Run:

```powershell
git diff --check
rg -n "window|document|navigator|React|serviceWorker|\bwx\." src/ui src/minigame
```

Expected: shared design/layout/primitives have no DOM, React, service-worker, or `wx` dependency; Mini Game adapter/surface files may reference `wx` types or APIs.

- [ ] **Step 5: Commit acceptance documentation**

```powershell
git add docs/wechat-minigame-ui-parity-acceptance.md
git commit -m "docs: add mini game HUD polish acceptance"
```

- [ ] **Step 6: Perform honest true-device acceptance**

Upload/import the rebuilt `dist/minigame` project, reproduce the supplied true-device state, and evaluate every new checkbox. Record failures verbatim and leave unavailable checks pending; do not infer a pass from automated layout tests or Developer Tools alone.

---

## Final verification checklist

- [ ] The capsule rectangle reaches the shared layout only as a platform-neutral exclusion rectangle.
- [ ] The representative `390 x 844` layout places the yellow settings control left of the capsule.
- [ ] The `375 x 667` layout uses preferred placement and a deliberately narrow layout uses the safe fallback.
- [ ] Pipe `y` is exactly zero and the next-star draw order remains behind the pipe.
- [ ] Score, pipe/swap, settings, capsule exclusion, and board do not overlap.
- [ ] Cream board drawing is clipped to the derived inner radius.
- [ ] Settings uses `settingsDialog`; game-over/fatal continue to use `dialog`.
- [ ] Settings option gap is `10px` at normal scale and both rows remain at least `44px` high.
- [ ] PWA tests and build remain unchanged and green.
- [ ] Mini Game tests, typecheck, build, and verifier pass.
- [ ] Real AppID values are not logged.
- [ ] True-device results are recorded only after observation.
