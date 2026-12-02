# WeChat Mini Game Bottom Utility Bar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Correct the Mini Game gear outline, center and capsule-anchor the pipe, and move the playing settings control into a dedicated bottom utility row below the board.

**Architecture:** Keep WeChat platform data normalized by the existing Mini Game adapter, and make all geometry decisions in the platform-neutral UI layout. Separate the visual pipe from its minimum-size swap hit target, introduce a first-class `utilityBar` rectangle for future tools, and retain the existing renderer/hit-map boundaries. Keep the Canvas gear portable by correcting its shared normalized polygon instead of adding SVG parsing.

**Tech Stack:** TypeScript, Vitest, WeChat Mini Game Canvas 2D adapter, Vite, Node.js

## Global Constraints

- The approved design is `docs/superpowers/specs/2026-08-12-wechat-minigame-hud-bottom-bar-design.md`.
- PWA layout, visuals, behavior, and build output remain unchanged.
- A valid WeChat capsule anchors the pipe mouth bottom exactly; the capsule never constrains the pipe horizontally.
- The pipe is horizontally centered in the safe content width.
- `utilityBar` is `44px` high at supported mobile sizes, spans the safe content width, and has no visible panel background in this iteration.
- The playing settings target is the rightmost `44 x 44` region of `utilityBar`; its left side remains empty and reserved for future tools.
- The board area ends `8px` above `utilityBar`; no setting control overlaps the board.
- Supported short screens retain `44 x 44` controls and a `420:640` board ratio; the board may shrink proportionally.
- Invalid capsule and degenerate viewport inputs produce only finite, non-negative rectangles.
- Do not add dependencies, `Path2D`, an SVG parser, DOM APIs, React, service-worker code, or direct `wx` references to shared UI modules.
- True-device acceptance remains unchecked until observed on an uploaded device build.

---

## File Structure

- `src/ui/bubbleStarUiDesign.ts`: owns the corrected normalized gear outline and the explicit `pipeVisibleHeight = 35` geometry token.
- `src/ui/bubbleStarUiDesign.test.ts`: locks gear rotational symmetry and shared geometry tokens.
- `src/ui/bubbleStarCanvasPrimitives.test.ts`: proves Canvas consumes and scales the corrected side teeth.
- `src/ui/bubbleStarUiLayout.ts`: calculates capsule-anchored top HUD geometry, separate pipe hit geometry, `utilityBar`, settings target, and remaining board area.
- `src/ui/bubbleStarUiLayout.test.ts`: locks platform-neutral geometry, fallbacks, ratios, and overlay-dialog regressions.
- `src/minigame/layout.test.ts`: locks representative true-device capsule, safe-area, and bottom-row behavior.
- `src/minigame/MiniGameRenderer.ts`: centers the `35 x 35` settings face inside its `44 x 44` bottom target.
- `src/minigame/MiniGameRenderer.test.ts`: verifies the setting visual is inside `utilityBar` and preserves pipe/star occlusion order.
- `src/minigame/hitMap.test.ts`: verifies only the rightmost bottom target opens settings.
- `src/minigame/MiniGameApp.test.ts`: extends the typed layout fixture with `utilityBar`.
- `docs/wechat-minigame-ui-parity-acceptance.md`: replaces superseded true-device checks with the approved four observations.

---

### Task 1: Make the Canvas gear rotationally symmetric

**Files:**

- Modify: `src/ui/bubbleStarUiDesign.ts:8-15`
- Modify: `src/ui/bubbleStarUiDesign.test.ts:36-41`
- Modify: `src/ui/bubbleStarCanvasPrimitives.test.ts:188-211`

**Interfaces:**

- Consumes: `GEAR_OUTLINE: readonly UiPoint[]`, `drawGearIcon(context, rect, color): void`.
- Produces: the same public interfaces with a four-way rotationally symmetric outline.

- [ ] **Step 1: Write failing design tests for quarter-turn symmetry and flat side teeth**

Add a normalized point-key helper and assertions that compare the point set with its clockwise `90°` rotation:

```ts
const pointKey = ({ x, y }: { x: number; y: number }) => `${x},${y}`

const original = new Set(GEAR_OUTLINE.map(pointKey))
const quarterTurn = new Set(GEAR_OUTLINE.map(({ x, y }) => pointKey({
  x: 24 - y,
  y: x,
})))

expect(quarterTurn).toEqual(original)
expect(GEAR_OUTLINE).toEqual(expect.arrayContaining([
  { x: 22, y: 10 },
  { x: 22, y: 14 },
  { x: 2, y: 10 },
  { x: 2, y: 14 },
]))
```

Extend the primitive test to require calls for both ends of the right flat tooth:

```ts
expect(context.lineTo).toHaveBeenCalledWith(22, 10)
expect(context.lineTo).toHaveBeenCalledWith(22, 14)
```

- [ ] **Step 2: Run the focused tests and verify RED**

Run:

```powershell
npx vitest run src/ui/bubbleStarUiDesign.test.ts src/ui/bubbleStarCanvasPrimitives.test.ts
```

Expected: the rotation-set equality and flat side-tooth assertions fail because the current outline contains the single pointed coordinate `{ x: 22, y: 12 }`.

- [ ] **Step 3: Replace the outline with an exact quarter-turn construction**

Use this clockwise point sequence in `GEAR_OUTLINE`:

```ts
export const GEAR_OUTLINE: readonly UiPoint[] = [
  { x: 10, y: 2 }, { x: 14, y: 2 }, { x: 15, y: 5 },
  { x: 18, y: 4 }, { x: 20, y: 7 }, { x: 18, y: 10 },
  { x: 22, y: 10 }, { x: 22, y: 14 }, { x: 19, y: 15 },
  { x: 20, y: 18 }, { x: 17, y: 20 }, { x: 14, y: 18 },
  { x: 14, y: 22 }, { x: 10, y: 22 }, { x: 9, y: 19 },
  { x: 6, y: 20 }, { x: 4, y: 17 }, { x: 6, y: 14 },
  { x: 2, y: 14 }, { x: 2, y: 10 }, { x: 5, y: 9 },
  { x: 4, y: 6 }, { x: 7, y: 4 }, { x: 10, y: 6 },
]
```

Do not change `SETTINGS_ICON_PATH`, `drawGearIcon`, line width, line join, or center-circle geometry.

- [ ] **Step 4: Run the focused tests and verify GREEN**

Run the Step 2 command again. Expected: both files pass and the existing non-square destination scaling test remains green.

- [ ] **Step 5: Commit the isolated gear correction**

```powershell
git add src/ui/bubbleStarUiDesign.ts src/ui/bubbleStarUiDesign.test.ts src/ui/bubbleStarCanvasPrimitives.test.ts
git diff --cached --check
git commit -m "fix: make mini game gear teeth symmetric"
```

---

### Task 2: Anchor a centered pipe and reserve a bottom utility row

**Files:**

- Modify: `src/ui/bubbleStarUiDesign.ts:90-103`
- Modify: `src/ui/bubbleStarUiDesign.test.ts:20-34`
- Modify: `src/ui/bubbleStarUiLayout.ts:12-55,105-130,180-270,430-445`
- Modify: `src/ui/bubbleStarUiLayout.test.ts:76-215`
- Modify: `src/minigame/layout.test.ts:17-230`
- Modify: `src/minigame/MiniGameRenderer.test.ts:16-42`
- Modify: `src/minigame/MiniGameApp.test.ts:21-47`
- Modify: `src/minigame/hitMap.test.ts:10-32`

**Interfaces:**

- Consumes: `BubbleStarUiLayoutInput.topRightReserved?: Rect`, `control.minimumHitSize = 44`, `layout.edgeInset = 8`, `layout.pipeWidth = 124`.
- Produces: `layout.pipeVisibleHeight = 35` and `BubbleStarUiLayout.utilityBar: Rect`.
- Preserves: `pipe`, `swapButton`, `score`, `settingsButton`, `board`, `boardFrame`, dialog, settings-dialog, and home consumers.

- [ ] **Step 1: Write failing token and layout tests**

Add the token assertion:

```ts
expect(BUBBLE_STAR_UI_DESIGN.layout.pipeVisibleHeight).toBe(35)
```

For the existing `390 x 844` Mini Game input, replace left-of-capsule expectations with:

```ts
const capsuleBottom = input.menuButton.bottom
const pipeScale = layout.pipe.width / BUBBLE_STAR_UI_DESIGN.layout.pipeWidth

expect(layout.pipe.x + layout.pipe.width / 2).toBeCloseTo(input.width / 2)
expect(layout.pipe.y + BUBBLE_STAR_UI_DESIGN.layout.pipeVisibleHeight * pipeScale)
  .toBeCloseTo(capsuleBottom)
expect(layout.swapButton.height).toBeGreaterThanOrEqual(44)
expect(layout.swapButton.x).toBeLessThanOrEqual(layout.pipe.x)
expect(layout.swapButton.x + layout.swapButton.width)
  .toBeGreaterThanOrEqual(layout.pipe.x + layout.pipe.width)
expect(layout.utilityBar).toEqual({
  x: 8,
  y: 758,
  width: 374,
  height: 44,
})
expect(layout.settingsButton).toEqual({
  x: 338,
  y: 758,
  width: 44,
  height: 44,
})
expect(layout.boardFrame.y + layout.boardFrame.height)
  .toBeLessThanOrEqual(layout.utilityBar.y - 8)
```

Use property-based geometry assertions rather than copying the numeric `utilityBar.y` to platform-neutral tests:

```ts
expect(layout.utilityBar.x).toBe(layout.safeContent.x)
expect(layout.utilityBar.width).toBe(layout.safeContent.width)
expect(layout.utilityBar.height).toBe(44)
expect(layout.settingsButton.x + layout.settingsButton.width)
  .toBe(layout.utilityBar.x + layout.utilityBar.width)
expect(layout.settingsButton.y).toBe(layout.utilityBar.y)
expect(overlaps(layout.boardFrame, layout.utilityBar)).toBe(false)
```

Add parameterized cases for `320 x 480`, `320 x 568`, `360 x 640`, `375 x 667`, and `390 x 844`. For each, assert finite non-negative rectangles, `board.width / board.height` close to `420 / 640`, `44 x 44` settings and swap targets, and no board-frame overlap with either the top swap target or bottom utility row.

Add one malformed-capsule case asserting the centered pipe remains at non-negative `y`, the bottom row remains accessible, and the board retains positive dimensions.

- [ ] **Step 2: Add `utilityBar` to typed fixtures, then run tests and verify RED**

Add a `utilityBar` rectangle to the hard-coded `MiniGameLayout` fixtures in renderer, app, and hit-map tests so TypeScript fixtures express the new interface. Do not change their settings coordinates yet.

Run:

```powershell
npx vitest run src/ui/bubbleStarUiDesign.test.ts src/ui/bubbleStarUiLayout.test.ts src/minigame/layout.test.ts
```

Expected: failures show missing `pipeVisibleHeight`, missing `utilityBar`, the pipe still shifted/anchored at `y = 0`, and the settings target still beside the capsule.

- [ ] **Step 3: Add the explicit pipe visible-height token and layout result field**

Add this shared token:

```ts
pipeVisibleHeight: 35,
```

Add `utilityBar: Rect` to `BubbleStarUiLayout`, `emptyLayout`, and the returned layout object.

- [ ] **Step 4: Replace coupled HUD geometry with capsule-anchored geometry**

After calculating `pipeWidth`, use the following structure:

```ts
const pipeScale = pipeWidth / design.layout.pipeWidth
const pipeHeight = design.layout.pipeVisibleHeight * pipeScale
const pipeAnchorBottom = reserved
  ? reserved.y + reserved.height
  : Math.max(safeTopInset, topReserved)
const pipeBottom = Math.max(pipeHeight, pipeAnchorBottom)
const pipe = createRect(
  fallbackPipeX,
  Math.max(0, pipeBottom - pipeHeight),
  pipeWidth,
  pipeHeight,
)

const swapHeight = Math.max(design.control.minimumHitSize, pipe.height)
const swapButton = createRect(
  pipe.x,
  Math.max(0, pipeBottom - swapHeight),
  pipe.width,
  swapHeight,
)
```

Center the pipe unconditionally with the already clamped `fallbackPipeX`. Remove `preferredSettingsX`, `preferredSettingsY`, `minimumPipeX`, `maximumPipeX`, `preferredFits`, and all left-of-capsule/fallback-below-capsule branches.

Calculate score without settings coupling:

```ts
const score = createRect(
  safeLeft,
  swapButton.y,
  Math.max(0, pipe.x - edgeInset - safeLeft),
  swapButton.height,
)
const hudBottom = Math.max(
  pipe.y + pipe.height,
  swapButton.y + swapButton.height,
  score.y + score.height,
)
```

- [ ] **Step 5: Create the bottom row and constrain the board area above it**

For non-empty supported layouts, calculate:

```ts
const utilityHeight = Math.min(
  safeContent.height,
  design.control.minimumHitSize,
)
const utilityBar = createRect(
  safeLeft,
  Math.max(safeContent.y, safeBottom - utilityHeight),
  safeRight - safeLeft,
  utilityHeight,
)
const settingsSize = Math.min(
  utilityBar.width,
  utilityBar.height,
  design.control.minimumHitSize,
)
const settingsButton = createRect(
  utilityBar.x + utilityBar.width - settingsSize,
  utilityBar.y + utilityBar.height - settingsSize,
  settingsSize,
  settingsSize,
)
```

Set the board-area top from the top HUD and its bottom from the row:

```ts
const boardAreaTop = Math.min(
  utilityBar.y,
  Math.max(safeContent.y, hudBottom + edgeInset),
)
const boardAreaBottom = Math.max(
  boardAreaTop,
  utilityBar.y - edgeInset,
)
const boardArea = createRect(
  safeContent.x,
  boardAreaTop,
  safeContent.width,
  boardAreaBottom - boardAreaTop,
)
```

Return `swapButton` directly instead of `{ ...pipe }`. Do not alter home, settings-dialog, game-over, or fatal-dialog calculations.

- [ ] **Step 6: Run focused layout tests and type checking**

Run:

```powershell
npx vitest run src/ui/bubbleStarUiDesign.test.ts src/ui/bubbleStarUiLayout.test.ts src/minigame/layout.test.ts src/minigame/MiniGameApp.test.ts
npm run typecheck:minigame
```

Expected: all focused tests pass; representative layouts use a centered capsule-anchored pipe and a separate bottom row; typed fixtures compile with `utilityBar`.

- [ ] **Step 7: Commit the layout model**

```powershell
git add src/ui/bubbleStarUiDesign.ts src/ui/bubbleStarUiDesign.test.ts src/ui/bubbleStarUiLayout.ts src/ui/bubbleStarUiLayout.test.ts src/minigame/layout.test.ts src/minigame/MiniGameRenderer.test.ts src/minigame/MiniGameApp.test.ts src/minigame/hitMap.test.ts
git diff --cached --check
git commit -m "fix: add mini game bottom utility row"
```

---

### Task 3: Integrate bottom-row rendering and hit behavior

**Files:**

- Modify: `src/minigame/MiniGameRenderer.ts:233-310`
- Modify: `src/minigame/MiniGameRenderer.test.ts:16-42,330-390`
- Modify: `src/minigame/hitMap.test.ts:10-105`

**Interfaces:**

- Consumes: `MiniGameLayout.utilityBar`, `settingsButton`, `board`, and the existing setting-first playing hit order.
- Produces: a centered `35 x 35` visual face inside the rightmost `44 x 44` target and regression evidence that the row's left side is reserved.

- [ ] **Step 1: Write failing renderer and hit-map tests**

Move the renderer fixture's row and settings target below its board:

```ts
utilityBar: rect(8, 792, 374, 44),
settingsButton: rect(338, 792, 44, 44),
```

Record the yellow setting face path and assert its bounds are contained by both rectangles and do not overlap the board frame:

```ts
expect(pathIsInside(settingsFacePath, layout.settingsButton)).toBe(true)
expect(pathIsInside(settingsFacePath, layout.utilityBar)).toBe(true)
expect(overlaps(layout.boardFrame, layout.utilityBar)).toBe(false)
```

Assert the visual face is centered inside the hit target by comparing its recorded bounds with:

```ts
const expectedInset = (layout.settingsButton.width
  - BUBBLE_STAR_UI_DESIGN.control.hudSettingsVisualSize) / 2
expect(settingsFaceBounds.x).toBeCloseTo(layout.settingsButton.x + expectedInset)
expect(settingsFaceBounds.y).toBeCloseTo(layout.settingsButton.y + expectedInset)
```

Update the hit-map fixture to place `utilityBar` and `settingsButton` below the board. Add:

```ts
expect(resolveMiniGameHit(layout, 'playing', {
  x: layout.utilityBar.x + 20,
  y: layout.utilityBar.y + layout.utilityBar.height / 2,
})).toEqual({ kind: 'none' })

expect(resolveMiniGameHit(
  layout,
  'playing',
  center(layout.settingsButton),
)).toEqual({ kind: 'open-settings' })
```

- [ ] **Step 2: Run renderer and hit-map tests and verify RED**

Run:

```powershell
npx vitest run src/minigame/MiniGameRenderer.test.ts src/minigame/hitMap.test.ts
```

Expected: the centering assertion fails because the current face is right/top aligned in the target. The left-row hit assertion must already return `none`; if it does not, correct the fixture so it tests a point outside both board and settings before proceeding.

- [ ] **Step 3: Center the visible settings face**

Replace the renderer's top/right placement with:

```ts
const visualRect = {
  x: settingsButton.x + (settingsButton.width - visualSize) / 2,
  y: settingsButton.y + (settingsButton.height - visualSize) / 2,
  width: visualSize,
  height: visualSize,
}
```

Keep the raised shadow, gradient, white border, gear inset, operation order, and setting hit target unchanged. Do not draw a background for `utilityBar`.

- [ ] **Step 4: Run focused renderer, hit-map, app, and startup tests**

Run:

```powershell
npx vitest run src/minigame/MiniGameRenderer.test.ts src/minigame/hitMap.test.ts src/minigame/MiniGameApp.test.ts src/minigame/startMiniGame.test.ts src/minigame/WxLifecycle.test.ts
```

Expected: all pass; existing semantic operation assertions still require `next-star` before `pipe`, and settings after the pipe.

- [ ] **Step 5: Commit renderer and interaction integration**

```powershell
git add src/minigame/MiniGameRenderer.ts src/minigame/MiniGameRenderer.test.ts src/minigame/hitMap.test.ts
git diff --cached --check
git commit -m "fix: place mini game settings in bottom row"
```

---

### Task 4: Update acceptance checks and run release gates

**Files:**

- Modify: `docs/wechat-minigame-ui-parity-acceptance.md:63-69`

**Interfaces:**

- Consumes: the four approved true-device outcomes and existing release commands.
- Produces: an honest unchecked manual checklist aligned with the new layout.

- [ ] **Step 1: Replace superseded true-device HUD checks**

Replace the old left-of-capsule/physical-top entries with exactly these unchecked checks:

```markdown
### 2026-08-12 true-device HUD and utility-row polish

- [ ] All four visible gear teeth have matching flat profiles; neither side tooth is pointed.
- [ ] The pipe is horizontally centered and its mouth bottom aligns with the WeChat capsule bottom.
- [ ] The board remains below the top HUD and at least `8px` above the bottom utility row.
- [ ] The yellow settings control occupies the rightmost `44 x 44` target below the board; the row's left side remains empty.
```

Do not mark any item complete without a new uploaded true-device observation.

- [ ] **Step 2: Run the complete automated test and type gates**

Run:

```powershell
npm test
npm run test:minigame
npm run typecheck:minigame
git diff --check 2313967..HEAD
```

Expected: all test suites and type checking pass; the existing Windows symlink capability test may remain skipped, with zero failures.

- [ ] **Step 3: Run both production build verifiers**

Run sequentially because both commands write under `dist`:

```powershell
npm run build
npm run verify:web-build
npm run build:minigame
npm run verify:minigame-build
```

Expected: Web deployed references verify; the Mini Game verifier accepts exactly three files. Report whether the current worktree used `configured AppID` or `touristappid` without exposing the AppID value.

- [ ] **Step 4: Audit scope and commit the acceptance document**

Run:

```powershell
git diff --stat 2313967..HEAD
git diff --name-only 2313967..HEAD
rg -n "document|window|navigator|serviceWorker|react|wx\." src/ui src/game
git status --short
```

Expected: production changes remain limited to shared Canvas/layout and Mini Game renderer behavior; no prohibited platform dependency enters shared modules; user-owned pre-existing dirty files remain untouched.

Then commit only the acceptance file:

```powershell
git add docs/wechat-minigame-ui-parity-acceptance.md
git diff --cached --check
git commit -m "docs: update mini game utility row acceptance"
```

- [ ] **Step 5: Request final code review and preserve manual acceptance state**

Review the complete range from `2313967` to `HEAD` against the approved design. Resolve Critical and Important findings, rerun affected focused tests and all Step 2/3 release gates, and keep all four true-device checkboxes unchecked until the user uploads and observes the result.
