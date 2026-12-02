# WeChat Mini Game Physical Pipe and Shared Settings Icon Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Draw the Mini Game pipe continuously from the physical screen top while making PWA and Mini Game settings icons consume one SVG path definition.

**Architecture:** Keep `SETTINGS_ICON_PATH` as the canonical outline and add a shared, platform-neutral SVG-path interpreter that executes its supported commands against the existing Canvas abstraction. Expand only the pipe visual rectangle to the physical top; preserve a separate bottom-aligned swap hit target so board spacing and interaction remain unchanged.

**Tech Stack:** TypeScript, React SVG, Canvas 2D, Vitest, WeChat Mini Game, Vite, Node.js

## Global Constraints

- The approved design is `docs/superpowers/specs/2026-08-12-wechat-minigame-physical-pipe-shared-settings-icon-design.md`.
- `SETTINGS_ICON_PATH` is the only settings-gear outer contour; do not introduce another outline or sampled point copy.
- PWA settings icon appearance and SVG path usage remain unchanged.
- Mini Game Canvas must support exactly the SVG commands currently used by `SETTINGS_ICON_PATH`: `M/m`, `L/l`, `H/h`, `V/v`, `A/a`, and `Z/z`.
- Do not add dependencies, DOM APIs, React, `Path2D`, or direct `wx` references to shared UI modules.
- With a valid capsule, `pipe.y` is `0`, `pipe.bottom` equals the capsule bottom, and the pipe stays horizontally centered.
- The swap target remains at least `44px` high and aligned around the visible mouth, not stretched to the physical top.
- Existing board, score, utility-row, settings-button, modal, and PWA layouts remain unchanged.
- True-device acceptance remains unchecked until observed on a newly uploaded build.

---

## File Structure

- `src/ui/bubbleStarUiDesign.ts`: owns the canonical `SETTINGS_ICON_PATH` and settings-icon center-circle tokens; removes `GEAR_OUTLINE`.
- `src/ui/settingsIconCanvasPath.ts`: parses the canonical path once and executes move, line, elliptical-arc, and close commands into any `Canvas2D` destination rectangle.
- `src/ui/settingsIconCanvasPath.test.ts`: locks relative coordinates, arc conversion, scaling, and invalid-input behavior.
- `src/game/canvas2d.ts`: keeps the minimum Canvas contract required by the path renderer.
- `src/ui/bubbleStarCanvasPrimitives.ts`: draws the shared settings path and full-height pipe visual.
- `src/ui/bubbleStarCanvasPrimitives.test.ts`: proves path reuse, PWA center geometry, and top-to-mouth pipe rendering.
- `src/ui/bubbleStarUiLayout.ts`: separates the full pipe visual rectangle from its mouth-local swap target.
- `src/ui/bubbleStarUiLayout.test.ts` and `src/minigame/layout.test.ts`: lock representative true-device geometry and unchanged board/utility-row placement.
- `src/minigame/MiniGameRenderer.ts`: anchors next-star placement to the pipe bottom.
- `src/minigame/MiniGameRenderer.test.ts`: locks next-star/pipe occlusion and all settings-icon call sites.
- `docs/wechat-minigame-ui-parity-acceptance.md`: adds honest unchecked true-device checks for these two corrections.

---

### Task 1: Execute the canonical SVG settings path on Canvas

**Files:**

- Create: `src/ui/settingsIconCanvasPath.ts`
- Create: `src/ui/settingsIconCanvasPath.test.ts`
- Modify: `src/ui/bubbleStarUiDesign.ts`
- Modify: `src/ui/bubbleStarUiDesign.test.ts`
- Modify: `src/ui/bubbleStarCanvasPrimitives.ts`
- Modify: `src/ui/bubbleStarCanvasPrimitives.test.ts`

**Interfaces:**

- Consumes: `SETTINGS_ICON_PATH: string`, `Canvas2D`, `CanvasRect`.
- Produces: `traceSettingsIconPath(context: Canvas2D, rect: CanvasRect): void` and shared center-circle tokens.
- Removes: `GEAR_OUTLINE`.

- [ ] **Step 1: Write failing tests for canonical path consumption**

Add tests that import `SETTINGS_ICON_PATH` and `traceSettingsIconPath`, then assert a `24 x 24` destination starts at `moveTo(12, 3.5)`, executes at least one `ellipse` for the first `a2 2 ...` command, reaches the absolute close point, and calls `closePath()`.

Add a scaling test for `{ x: 20, y: 30, width: 48, height: 12 }`:

```ts
expect(context.moveTo).toHaveBeenCalledWith(44, 31.75)
expect(context.closePath).toHaveBeenCalledTimes(1)
```

Add invalid-path tests using an exported generic helper:

```ts
expect(() => traceSvgPath(context, rect, 'M0 0 C1 1 2 2 3 3'))
  .toThrow(/Unsupported SVG path command: C/)
expect(() => traceSvgPath(context, rect, 'M0 0 A1 1 0 2 0 3 3'))
  .toThrow(/arc flag/)
```

Replace the old `GEAR_OUTLINE` design assertions with:

```ts
expect(SETTINGS_ICON_PATH).toMatch(/^M12 3\.5/)
expect(BUBBLE_STAR_UI_DESIGN.settingsIcon).toEqual({
  viewBoxSize: 24,
  strokeWidth: 1.8,
  centerX: 11.5,
  centerY: 11.56,
  centerRadius: 2.5,
})
```

- [ ] **Step 2: Run focused tests and verify RED**

Run:

```powershell
npx vitest run src/ui/settingsIconCanvasPath.test.ts src/ui/bubbleStarUiDesign.test.ts src/ui/bubbleStarCanvasPrimitives.test.ts
```

Expected: the new module and design tokens are missing; old primitive assertions still observe `GEAR_OUTLINE` points.

- [ ] **Step 3: Implement the minimal shared path interpreter**

Tokenize commands, numbers, signs, decimals, and exponent notation. Track current point and subpath start. Convert every relative endpoint to design-space absolute coordinates. For `A/a`, implement the SVG endpoint-to-center algorithm:

```ts
const rotation = xAxisRotation * Math.PI / 180
const lambda = xPrime ** 2 / rx ** 2 + yPrime ** 2 / ry ** 2
if (lambda > 1) {
  const factor = Math.sqrt(lambda)
  rx *= factor
  ry *= factor
}
const sign = largeArcFlag === sweepFlag ? -1 : 1
```

Calculate center, start angle, and delta angle; normalize the delta according to `sweepFlag`; call:

```ts
context.ellipse(
  rect.x + centerX * scaleX,
  rect.y + centerY * scaleY,
  Math.abs(rx * scaleX),
  Math.abs(ry * scaleY),
  rotation,
  startAngle,
  startAngle + deltaAngle,
  sweepFlag === 0,
)
```

Zero-radius arcs call `lineTo`. Reject unsupported commands, invalid flags, missing parameters, and non-finite numbers with descriptive errors. Parse `SETTINGS_ICON_PATH` once at module initialization and have `traceSettingsIconPath` execute those cached commands.

- [ ] **Step 4: Replace the Canvas polygon with the canonical path**

Delete `UiPoint` and `GEAR_OUTLINE`. Add:

```ts
settingsIcon: {
  viewBoxSize: 24,
  strokeWidth: 1.8,
  centerX: 11.5,
  centerY: 11.56,
  centerRadius: 2.5,
},
```

In `drawGearIcon`, use `traceSettingsIconPath`, the shared stroke width, `lineJoin = 'round'`, and the shared center-circle coordinates. Preserve save/restore and color behavior.

- [ ] **Step 5: Run focused tests and verify GREEN**

Run the Step 2 command again. Expected: all three test files pass and no test imports `GEAR_OUTLINE`.

- [ ] **Step 6: Commit the shared icon implementation**

```powershell
git add src/ui/settingsIconCanvasPath.ts src/ui/settingsIconCanvasPath.test.ts src/ui/bubbleStarUiDesign.ts src/ui/bubbleStarUiDesign.test.ts src/ui/bubbleStarCanvasPrimitives.ts src/ui/bubbleStarCanvasPrimitives.test.ts
git diff --cached --check
git commit -m "fix: share settings icon path across platforms"
```

---

### Task 2: Extend the pipe visual to the physical screen top

**Files:**

- Modify: `src/ui/bubbleStarUiLayout.ts`
- Modify: `src/ui/bubbleStarUiLayout.test.ts`
- Modify: `src/minigame/layout.test.ts`
- Modify: `src/ui/bubbleStarCanvasPrimitives.ts`
- Modify: `src/ui/bubbleStarCanvasPrimitives.test.ts`
- Modify: `src/minigame/MiniGameRenderer.ts`
- Modify: `src/minigame/MiniGameRenderer.test.ts`

**Interfaces:**

- Consumes: `pipeVisibleHeight = 35`, `pipeStemHeight = 22`, `pipeMouthHeight = 19`, capsule bottom, and `minimumHitSize = 44`.
- Produces: a full visual `pipe` from `y=0` to the mouth bottom and a separate mouth-local `swapButton`.

- [ ] **Step 1: Write failing layout tests for full-height pipe geometry**

For the existing `390 x 844` valid-capsule case assert:

```ts
expect(layout.pipe.y).toBe(0)
expect(layout.pipe.y + layout.pipe.height).toBeCloseTo(menuButton.bottom)
expect(layout.pipe.x + layout.pipe.width / 2).toBeCloseTo(390 / 2)
expect(layout.swapButton.y).toBeGreaterThan(layout.pipe.y)
expect(layout.swapButton.height).toBeGreaterThanOrEqual(44)
expect(layout.boardFrame.y).toBe(previousBoardFrameY)
expect(layout.utilityBar).toEqual(previousUtilityBar)
```

Add equivalent property assertions for `375 x 667`, `360 x 640`, `320 x 568`, and `320 x 480`. Preserve invalid-capsule finite/non-negative fallbacks.

- [ ] **Step 2: Write failing primitive and renderer tests**

Call `drawPipe(context, { x: 100, y: 0, width: 124, height: 93 })` and assert the stem fill starts at `y=0`, extends to the mouth overlap, and the rounded mouth rectangle ends at `y=93`.

In the renderer test, use a full-height pipe and verify the next-star center derives from:

```ts
const restingY = pipe.y + pipe.height - offset + diameter / 2
```

Keep the operation-order assertion that `next-star` is recorded before `pipe`.

- [ ] **Step 3: Run focused tests and verify RED**

Run:

```powershell
npx vitest run src/ui/bubbleStarUiLayout.test.ts src/minigame/layout.test.ts src/ui/bubbleStarCanvasPrimitives.test.ts src/minigame/MiniGameRenderer.test.ts
```

Expected: `pipe.y` is currently `capsule.bottom - visiblePipeHeight`; `drawPipe` pins the mouth to `rect.y + 35 * scale`; next-star placement also uses that obsolete top-relative formula.

- [ ] **Step 4: Separate full visual pipe from its hit band in layout**

Keep `pipeScale` and `visiblePipeHeight = 35 * pipeScale`. Calculate:

```ts
const pipeBottom = Math.max(visiblePipeHeight, pipeAnchorBottom)
const pipe = createRect(fallbackPipeX, 0, pipeWidth, pipeBottom)
const swapHeight = Math.max(design.control.minimumHitSize, visiblePipeHeight)
const swapButton = createRect(
  pipe.x,
  Math.max(0, pipeBottom - swapHeight),
  pipe.width,
  swapHeight,
)
```

Keep score, `hudBottom`, board area, utility bar, and settings button driven by `swapButton`, so the taller visual pipe does not alter approved spacing.

- [ ] **Step 5: Draw the stem from the top and mouth at the bottom**

Derive scale from width and the available minimum visible height, then use:

```ts
const mouth = {
  x,
  y: rect.y + rect.height - 19 * scale,
  width: pipeWidth,
  height: 19 * scale,
}
const stem = {
  x: x + 5 * scale,
  y: rect.y,
  width: 114 * scale,
  height: Math.max(0, mouth.y + 6 * scale - rect.y),
}
```

Preserve gradients, border widths, mouth radius, and drawing order. The stem bottom intentionally overlaps the mouth as before.

- [ ] **Step 6: Anchor the preview star to the pipe bottom**

Calculate `pipeScale` from `pipe.width / 124` and replace the resting position with:

```ts
const restingY = pipe.y + pipe.height - offset + diameter / 2
```

Do not use `pipe.height / 35` because the visual height now includes the extended stem.

- [ ] **Step 7: Run focused tests and type checking**

Run:

```powershell
npx vitest run src/ui/bubbleStarUiLayout.test.ts src/minigame/layout.test.ts src/ui/bubbleStarCanvasPrimitives.test.ts src/minigame/MiniGameRenderer.test.ts src/minigame/MiniGameApp.test.ts src/minigame/hitMap.test.ts
npm run typecheck:minigame
```

Expected: all pass; board/utility-row snapshots stay unchanged, while the visual pipe reaches `y=0`.

- [ ] **Step 8: Commit the pipe correction**

```powershell
git add src/ui/bubbleStarUiLayout.ts src/ui/bubbleStarUiLayout.test.ts src/minigame/layout.test.ts src/ui/bubbleStarCanvasPrimitives.ts src/ui/bubbleStarCanvasPrimitives.test.ts src/minigame/MiniGameRenderer.ts src/minigame/MiniGameRenderer.test.ts
git diff --cached --check
git commit -m "fix: draw mini game pipe from physical top"
```

---

### Task 3: Document true-device acceptance and run release gates

**Files:**

- Modify: `docs/wechat-minigame-ui-parity-acceptance.md`

**Interfaces:**

- Consumes: the approved design and existing build scripts.
- Produces: automated verification evidence plus unchecked true-device observations.

- [ ] **Step 1: Update the manual acceptance checklist**

Add these unchecked entries without changing earlier completed observations:

```markdown
### 2026-08-12 physical-top pipe and shared settings icon

- [ ] The green pipe body is continuously painted from the physical screen top behind the notch/cutout, while the mouth bottom remains aligned with the WeChat capsule bottom.
- [ ] The playing button, settings-dialog header, and home settings row use the same rounded gear outline as PWA; all eight teeth are visually identical to the PWA icon.
- [ ] The board, score, bottom utility row, and playing settings-button placement remain unchanged from the preceding accepted build.
```

- [ ] **Step 2: Run all automated tests and type gates**

Run:

```powershell
npm test
npm run test:minigame
npm run typecheck:minigame
git diff --check 968e943..HEAD
```

Expected: zero failures. The existing Windows symlink capability test may remain skipped.

- [ ] **Step 3: Run both production build verifiers sequentially**

```powershell
npm run build
npm run verify:web-build
npm run build:minigame
npm run verify:minigame-build
```

Expected: Web verification passes and Mini Game output contains exactly the expected three files. Report `configured AppID` or `touristappid` without exposing the value.

- [ ] **Step 4: Audit scope and commit acceptance documentation**

```powershell
rg -n "GEAR_OUTLINE|Path2D|wx\." src/ui src/game
git diff --stat 968e943..HEAD
git diff --name-only 968e943..HEAD
git status --short
git add docs/wechat-minigame-ui-parity-acceptance.md
git diff --cached --check
git commit -m "docs: update physical pipe acceptance"
```

Expected: no `GEAR_OUTLINE`, `Path2D`, or platform-specific `wx` dependency remains in shared UI/game files; generated `dist` files and `.env.local` are not committed.

- [ ] **Step 5: Review the completed diff and preserve manual state**

Review `968e943..HEAD` line by line against the approved spec. Resolve any correctness or compatibility issue and rerun every affected focused test plus Steps 2 and 3. Keep all three new true-device checkboxes unchecked until the user verifies an uploaded build.
