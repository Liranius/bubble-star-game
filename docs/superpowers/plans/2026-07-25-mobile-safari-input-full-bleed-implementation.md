# Mobile Safari Input and Full-Bleed UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restore iOS Safari canvas input, extend the page background and pipe to the drawable edges, and keep a compact settings control fully visible beside the short pipe.

**Architecture:** Keep canvas input and game sizing unchanged. Remove the HUD grid item's unnecessary stacking level, move the decorative backdrop to the root canvas, and derive pipe geometry from `env(safe-area-inset-top)` so the same CSS handles notched iPhones and Android browsers without user-agent detection. Size the settings control against the short-stem-plus-outlet height instead of lengthening the Android pipe.

**Tech Stack:** React, TypeScript, CSS, HTML metadata, Vitest, Vite.

## Global Constraints

- Target ordinary Safari tabs; do not require Home Screen or PWA mode.
- Remove `.hud-region`'s container-level `z-index`; do not replace it with pointer-event forwarding or page-level canvas listeners.
- Let the root background cover the full drawable canvas, but keep `.app-shell` on the dynamic viewport and preserve the `420:640` game-area ratio.
- Treat Safari's own status and address bars as browser-controlled; `theme-color` is best-effort color integration, not a pixel-perfect browser-chrome guarantee.
- Start the pipe stem at drawable viewport `y=0`; a cutout may cover the stem, but the complete outlet must remain below the top safe area.
- Use a `16px` visible stem when `safe-area-inset-top` is zero; do not detect Android or iOS through the user agent.
- Accept that iOS 26.5 ordinary Safari keeps the physical cutout area outside the drawable viewport; do not use negative coordinates, game-shell oversizing, or PWA mode to bypass it.
- Use a `35 × 35px` settings button, `20 × 20px` icon, existing `14px` radius, and `0 4px 0 #d99c3f` shadow; keep the button bottom aligned with the pipe outlet.
- Use `position: fixed; inset: 0; z-index: 10` for `.settings-overlay`, above HUD level `6` and below `.orientation-gate` level `20`; do not restore a stacking level on `.hud-region`.
- Keep tier-one preview exposure at two thirds; expose tier two and tier three by one half using offsets `16px`, `38px`, and `54px` for tiers one through three.
- Preserve preview ball sizes, tier-one and tier-three exposure, the `0.5s` linear animation, swap behavior, score placement, settings behavior, and game physics; change only tier-two exposure to one half.
- Prefer computed-style and parsed-DOM assertions; retain one narrow source contract only for the iPhone safe-area `@supports` branch that jsdom cannot activate.
- Do not add dependencies, PWA metadata, game rules, or automatic deployment.
- Preserve user-owned changes in `.gitignore`, `docs/debian-github-actions-deployment-standard.md`, and the untracked `resume` item.

## File Structure

- `src/styles.css`: owns the root backdrop, dynamic viewport layout, HUD stacking, and safe-area-driven pipe geometry.
- `src/styles.test.ts`: mounts the real stylesheet in jsdom for computed-style tests and retains one narrow source contract for the unsupported safe-area environment branch.
- `index.html`: declares `viewport-fit=cover` and the background-matching browser theme color.
- `src/indexMetadata.test.ts`: locks the mobile viewport and theme metadata.
- `src/components/PipePreview.tsx`: maps gameplay diameters to pipe-preview exposure offsets.
- `src/components/PipePreview.test.tsx`: verifies real preview diameters, offsets, accessibility, swapping, and reveal animation behavior.

---

### Task 1: Remove the Safari HUD hit-testing layer

**Files:**

- Modify: `src/styles.test.ts`
- Modify: `src/styles.css`

**Interfaces:**

- Preserves: `.hud-region` as the first `.app-shell` grid item.
- Preserves: local `z-index` values on the score, pipe parts, preview ball, swap target, and settings button.
- Produces: `.hud-region` with size constraints but no stacking level.

- [ ] **Step 1: Add the real-stylesheet fixture and failing HUD behavior test**

Update the Vitest import in `src/styles.test.ts`:

```ts
import { afterEach, describe, expect, it } from 'vitest'
```

Add this fixture below `compact`:

```ts
const mountStyles = (markup: string): void => {
  const style = document.createElement('style')
  style.dataset.testStyles = 'true'
  style.textContent = styles
  document.head.append(style)
  document.body.innerHTML = markup
}

afterEach(() => {
  document.head.querySelectorAll('[data-test-styles="true"]').forEach((style) => style.remove())
  document.body.replaceChildren()
})
```

Add this test inside `describe('playing layout styles', ...)`:

```ts
it('keeps the HUD grid item out of the canvas hit-testing stack', () => {
  mountStyles('<div class="hud-region"></div>')
  const hudRegion = document.querySelector<HTMLElement>('.hud-region')

  expect(hudRegion).not.toBeNull()
  expect(getComputedStyle(hudRegion!).zIndex).toBe('auto')
})
```

- [ ] **Step 2: Run the focused test and verify that it fails**

Run:

```bash
npm exec -- vitest run src/styles.test.ts
```

Expected: FAIL in `keeps the HUD grid item out of the canvas hit-testing stack` because the declaration still contains `z-index: 2`.

- [ ] **Step 3: Remove only the container stacking level**

Replace the `.hud-region` rule in `src/styles.css` with:

```css
.hud-region {
  min-width: 0;
  min-height: 0;
}
```

Do not change any `z-index` inside `.game-hud`, `.pipe-preview`, `.pipe-preview__ball`, `.pipe-preview__stem`, `.pipe-preview__mouth`, or the HUD controls.

- [ ] **Step 4: Run the focused test and verify that it passes**

Run:

```bash
npm exec -- vitest run src/styles.test.ts
```

Expected: `src/styles.test.ts` PASS.

- [ ] **Step 5: Commit the isolated input regression fix**

```bash
git add src/styles.test.ts src/styles.css
git commit -m "fix: restore Safari canvas hit testing"
```

---

### Task 2: Add the full-bleed root backdrop and adaptive pipe stem

**Files:**

- Modify: `src/styles.test.ts`
- Modify: `src/indexMetadata.test.ts`
- Modify: `src/styles.css`
- Modify: `index.html`

**Interfaces:**

- Produces: CSS custom property `--page-background`.
- Produces: CSS custom property `--pipe-visible-stem: 16px`.
- Changes: `--pipe-mouth-top` to `calc(var(--safe-top) + var(--pipe-visible-stem))` when safe-area environment variables are supported.
- Produces: `<meta name="theme-color" content="#eef3ff">`.
- Preserves: `--pipe-mouth-bottom`, `--hud-height`, and all consumers of those two variables.

- [ ] **Step 1: Write the failing computed root-backdrop behavior test**

Add this test inside `describe('playing layout styles', ...)` in `src/styles.test.ts`:

```ts
it('paints the viewport canvas from one root backdrop', () => {
  mountStyles('<div id="root"></div>')
  const rootStyle = getComputedStyle(document.documentElement)
  const bodyStyle = getComputedStyle(document.body)
  const reactRoot = document.querySelector<HTMLElement>('#root')

  expect(rootStyle.getPropertyValue('--page-background')).toContain('radial-gradient')
  expect(rootStyle.background).toBe('var(--page-background)')
  expect(bodyStyle.backgroundColor).toBe('rgba(0, 0, 0, 0)')
  expect(reactRoot).not.toBeNull()
  expect(getComputedStyle(reactRoot!).backgroundColor).toBe('rgba(0, 0, 0, 0)')
})
```

- [ ] **Step 2: Replace the old pipe test with a computed zero-safe-area test and one narrow safe-area contract**

Replace the existing `provides compact pipe geometry before gated safe-area enhancement` test in `src/styles.test.ts` with these two tests:

```ts
it('uses a short pipe stem when the computed top safe area is zero', () => {
  mountStyles(`
    <main class="page-shell page-shell--playing">
      <div class="app-shell">
        <div class="hud-region">
          <div class="game-hud">
            <div class="pipe-preview">
              <span class="pipe-preview__stem"></span>
              <span class="pipe-preview__mouth"></span>
            </div>
          </div>
        </div>
      </div>
    </main>
  `)
  const playing = document.querySelector<HTMLElement>('.page-shell--playing')
  const pipe = document.querySelector<HTMLElement>('.pipe-preview')
  const stem = document.querySelector<HTMLElement>('.pipe-preview__stem')
  const mouth = document.querySelector<HTMLElement>('.pipe-preview__mouth')

  expect(playing).not.toBeNull()
  expect(pipe).not.toBeNull()
  expect(stem).not.toBeNull()
  expect(mouth).not.toBeNull()

  const playingStyle = getComputedStyle(playing!)
  expect(playingStyle.getPropertyValue('--safe-top').trim()).toBe('0px')
  expect(playingStyle.getPropertyValue('--pipe-visible-stem').trim()).toBe('16px')
  expect(playingStyle.getPropertyValue('--pipe-mouth-top').trim())
    .toBe('var(--pipe-visible-stem)')
  expect(getComputedStyle(pipe!).inset).toBe('0 auto auto 50%')
  expect(getComputedStyle(stem!).top).toBe('0px')
  expect(getComputedStyle(mouth!).top).toBe('var(--pipe-mouth-top)')
  expect(getComputedStyle(mouth!).width).toBe('124px')
})

it('extends the pipe outlet below a supported top safe area', () => {
  const safeAreaSupport = findBlock(
    styles,
    /@supports\s*\(\s*top\s*:\s*max\(\s*0px\s*,\s*env\(\s*safe-area-inset-top\s*,\s*0px\s*\)\s*\)\s*\)/,
  )
  const enhancedPlaying = compact(rule('.page-shell--playing', safeAreaSupport))

  expect(enhancedPlaying).toContain('--safe-top: env(safe-area-inset-top, 0px)')
  expect(enhancedPlaying)
    .toContain('--pipe-mouth-top: calc(var(--safe-top) + var(--pipe-visible-stem))')
  expect(enhancedPlaying).toContain('--pipe-mouth-bottom: calc(var(--pipe-mouth-top) + 19px)')
  expect(enhancedPlaying).toContain('--hud-height: calc(var(--pipe-mouth-bottom) + 58px)')
})
```

- [ ] **Step 3: Write the failing browser theme metadata contract**

Add this parsed-DOM test to `src/indexMetadata.test.ts`:

```ts
it('matches browser chrome to the page background', () => {
  const document = new DOMParser().parseFromString(indexHtml, 'text/html')
  const themeColor = document.querySelector('meta[name="theme-color"]')

  expect(themeColor).not.toBeNull()
  expect(themeColor).toHaveAttribute('content', '#eef3ff')
})
```

- [ ] **Step 4: Run both focused suites and verify that the new contracts fail**

Run:

```bash
npm exec -- vitest run src/styles.test.ts src/indexMetadata.test.ts
```

Expected: FAIL because the computed root backdrop, transparent content layers, short pipe variable, safe-area formula, and parsed `theme-color` element do not exist yet.

- [ ] **Step 5: Move the decorative background to the root canvas**

Replace the opening `:root` rule in `src/styles.css` with:

```css
:root {
  --cream: #eef3ff;
  --warm-yellow: #ffd166;
  --deep-green: #28335f;
  --coral-red: #7161d9;
  --paper: #fbfcff;
  --soft-green: #7dd3fc;
  --page-background:
    radial-gradient(circle at 12% 16%, rgb(125 211 252 / 34%) 0 11%, transparent 32%),
    radial-gradient(circle at 88% 82%, rgb(167 121 233 / 30%) 0 12%, transparent 34%),
    var(--cream);
  color: var(--deep-green);
  background: var(--page-background);
  font-family: "Nunito", "Microsoft YaHei", system-ui, sans-serif;
  font-synthesis: none;
  text-rendering: optimizeLegibility;
}
```

Replace the existing `body` background rule and add the explicit React-root rule:

```css
body {
  min-height: 100vh;
  background: transparent;
}

body > #root {
  background: transparent;
}
```

Keep the shared `html, body, #root` size and margin rule unchanged. This leaves the layout layers transparent so the root canvas remains visible through the top safe area, bottom browser compositing area, and any elastic exposure.

- [ ] **Step 6: Implement safe-area-driven pipe geometry**

Replace the opening variables in `.page-shell--playing` with:

```css
.page-shell--playing {
  --safe-top: 0px;
  --pipe-visible-stem: 16px;
  --pipe-mouth-top: var(--pipe-visible-stem);
  --pipe-mouth-bottom: calc(var(--pipe-mouth-top) + 19px);
  --hud-height: calc(var(--pipe-mouth-bottom) + 58px);
  height: 100vh;
  overflow: hidden;
  padding: 0 16px 16px;
}
```

Replace the declarations inside the existing safe-area `@supports` block with:

```css
@supports (top: max(0px, env(safe-area-inset-top, 0px))) {
  .page-shell--playing {
    --safe-top: env(safe-area-inset-top, 0px);
    --pipe-mouth-top: calc(var(--safe-top) + var(--pipe-visible-stem));
    --pipe-mouth-bottom: calc(var(--pipe-mouth-top) + 19px);
    --hud-height: calc(var(--pipe-mouth-bottom) + 58px);
  }
}
```

Do not change `.pipe-preview`'s top inset or the pipe stem, mouth, ball, score, and settings positioning rules. With a zero safe area the stem remains `16px`; with a cutout the environment inset is added before the complete outlet.

- [ ] **Step 7: Add the matching browser theme color**

In `index.html`, keep the existing viewport declaration and add the theme color immediately after it:

```html
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<meta name="theme-color" content="#eef3ff">
```

- [ ] **Step 8: Run the focused suites and verify that they pass**

Run:

```bash
npm exec -- vitest run src/styles.test.ts src/indexMetadata.test.ts
```

Expected: both test files PASS.

- [ ] **Step 9: Run all automated verification**

Run:

```bash
npm test
npm run build
git diff --check
```

Expected:

- all Vitest suites PASS;
- TypeScript and Vite production build complete successfully;
- `git diff --check` prints no whitespace errors.

- [ ] **Step 10: Commit the full-bleed UI change**

```bash
git add src/styles.test.ts src/indexMetadata.test.ts src/styles.css index.html
git commit -m "fix: extend mobile backdrop to viewport edges"
```

---

### Task 3: Keep the compact settings control inside the safe layout

**Files:**

- Modify: `src/styles.test.ts`
- Modify: `src/styles.css`

**Interfaces:**

- Consumes: `--pipe-visible-stem: 16px`, the `19px` pipe outlet, and `--pipe-mouth-bottom` from Task 2.
- Produces: `.hud-settings-button` at `35 × 35px` with a `20 × 20px` icon.
- Preserves: `top: calc(var(--pipe-mouth-bottom) - <button-height>)`, so the button bottom remains aligned with the pipe outlet.

- [ ] **Step 1: Write the failing computed-geometry behavior test**

Replace the existing `binds the settings action below the safe cutout` test in `src/styles.test.ts` with this self-contained computed-style test:

```ts
it('keeps the compact settings action inside a zero-safe-area viewport', () => {
  mountStyles(`
    <main class="page-shell page-shell--playing">
      <div class="game-hud">
        <span class="pipe-preview__mouth"></span>
        <button class="hud-settings-button" type="button">
          <svg aria-hidden="true"></svg>
        </button>
      </div>
    </main>
  `)
  const playing = document.querySelector<HTMLElement>('.page-shell--playing')
  const mouth = document.querySelector<HTMLElement>('.pipe-preview__mouth')
  const button = document.querySelector<HTMLElement>('.hud-settings-button')
  const icon = document.querySelector<SVGElement>('.hud-settings-button svg')

  expect(playing).not.toBeNull()
  expect(mouth).not.toBeNull()
  expect(button).not.toBeNull()
  expect(icon).not.toBeNull()

  const playingStyle = getComputedStyle(playing!)
  const mouthStyle = getComputedStyle(mouth!)
  const buttonStyle = getComputedStyle(button!)
  const iconStyle = getComputedStyle(icon!)
  const stemHeight = Number.parseFloat(
    playingStyle.getPropertyValue('--pipe-visible-stem'),
  )
  const buttonTopAtZeroSafeArea = stemHeight
    + Number.parseFloat(mouthStyle.height)
    - Number.parseFloat(buttonStyle.height)

  expect(buttonTopAtZeroSafeArea).toBeGreaterThanOrEqual(0)
  expect(buttonStyle.top).toBe('calc(var(--pipe-mouth-bottom) - 35px)')
  expect(buttonStyle.width).toBe('35px')
  expect(buttonStyle.height).toBe('35px')
  expect(buttonStyle.borderRadius).toBe('14px')
  expect(buttonStyle.boxShadow).toBe('0 4px 0 #d99c3f')
  expect(iconStyle.width).toBe('20px')
  expect(iconStyle.height).toBe('20px')
})
```

- [ ] **Step 2: Run the focused suite and verify the geometry test fails**

Run:

```bash
npm exec -- vitest run src/styles.test.ts
```

Expected: FAIL because the current `42px` button yields `16 + 19 - 42 = -7`, and its size, shadow, and icon still use the old values.

- [ ] **Step 3: Implement the approved compact settings button**

Replace the size-dependent declarations in `.hud-settings-button` in `src/styles.css`:

```css
.hud-settings-button {
  position: absolute;
  z-index: 5;
  top: calc(var(--pipe-mouth-bottom) - 35px);
  right: 0;
  display: grid;
  width: 35px;
  height: 35px;
  padding: 0;
  place-items: center;
  color: #31572c;
  border: 3px solid rgb(255 255 255 / 75%);
  border-radius: 14px;
  background: linear-gradient(145deg, #ffe57f, #ffc94f);
  box-shadow: 0 4px 0 #d99c3f;
}

.hud-settings-button svg {
  width: 20px;
  height: 20px;
}
```

Do not change `--pipe-visible-stem`, pipe outlet geometry, the settings click handler, or the HUD stacking fix.

- [ ] **Step 4: Run focused and full automated verification**

Run:

```bash
npm exec -- vitest run src/styles.test.ts
npm test
npm run build
git diff --check
```

Expected:

- `src/styles.test.ts` PASS;
- all Vitest suites PASS;
- TypeScript and Vite production build complete successfully;
- `git diff --check` prints no whitespace errors.

- [ ] **Step 5: Commit the settings geometry fix**

```bash
git add src/styles.test.ts src/styles.css
git commit -m "fix: keep mobile settings control in bounds"
```

---

### Task 4: Re-verify browser behavior and accepted platform limits

**Files:**

- Verify only: `src/styles.css`
- Verify only: `index.html`

**Interfaces:**

- Consumes: the Task 1 through Task 3 commits.
- Produces: device-level acceptance evidence; no source changes.

- [ ] **Step 1: Start or reuse the isolated LAN development server**

Run from the isolated worktree when a server is not already listening:

```bash
node node_modules/vite/bin/vite.js --host=127.0.0.1 --port=5188 --strictPort
```

Expected: Vite listens on `http://127.0.0.1:5188/`.

- [ ] **Step 2: Check iOS 26.5 Safari in both toolbar states**

On the real iPhone, open the LAN URL in an ordinary Safari tab and verify:

```text
[ ] The known physical-top safe-area gap remains accepted as Safari-controlled.
[ ] The pipe begins at Safari's drawable top; no negative-coordinate workaround is present.
[ ] Pipe outlet, preview ball, score, and the 35px settings button are complete.
[ ] Dragging moves the aiming star and releasing drops it.
[ ] Tapping the pipe swaps stars; tapping settings opens the dialog.
[ ] The checks remain true with the Safari address bar expanded and collapsed.
```

- [ ] **Step 3: Check Android Chrome and cross-device fairness**

On an Android phone, open the LAN URL and verify:

```text
[ ] The 16px short pipe stem remains recognizable below the browser-controlled top edge.
[ ] Pipe outlet, preview ball, and the 35px settings button are complete.
[ ] There is no vertical page scrollbar.
[ ] The game canvas remains at 420:640.
[ ] Drag, release, swap, and settings controls all work.
```

- [ ] **Step 4: Stop the isolated development server**

Stop only the Vite process serving port `5188`. Leave the unrelated process already using port `5173` untouched.

---

### Task 5: Raise the settings modal above the HUD without restoring the Safari regression

**Files:**

- Modify: `src/styles.test.ts`
- Modify: `src/styles.css`

**Interfaces:**

- Consumes: local HUD levels through `.pipe-preview__swap` at `z-index: 6`.
- Produces: `.settings-overlay` as a fixed viewport layer at `z-index: 10`.
- Preserves: `.orientation-gate` at `z-index: 20` and `.hud-region` without a `z-index`.

- [ ] **Step 1: Write the failing computed stacking-order test**

Add this test inside `describe('playing layout styles', ...)` in `src/styles.test.ts`:

```ts
it('places the settings modal above the HUD and below orientation guidance', () => {
  mountStyles(`
    <div class="game-over-overlay settings-overlay"></div>
    <button class="pipe-preview__swap" type="button"></button>
    <div class="orientation-gate"></div>
  `)
  const overlay = document.querySelector<HTMLElement>('.settings-overlay')
  const hudAction = document.querySelector<HTMLElement>('.pipe-preview__swap')
  const orientationGate = document.querySelector<HTMLElement>('.orientation-gate')

  expect(overlay).not.toBeNull()
  expect(hudAction).not.toBeNull()
  expect(orientationGate).not.toBeNull()

  const overlayStyle = getComputedStyle(overlay!)
  const overlayLevel = Number(overlayStyle.zIndex)
  const hudLevel = Number(getComputedStyle(hudAction!).zIndex)
  const orientationLevel = Number(getComputedStyle(orientationGate!).zIndex)

  expect(overlayStyle.position).toBe('fixed')
  expect(overlayStyle.inset).toBe('0px')
  expect(overlayLevel).toBeGreaterThan(hudLevel)
  expect(orientationLevel).toBeGreaterThan(overlayLevel)
})
```

- [ ] **Step 2: Run the focused suite and verify the stacking test fails**

Run:

```bash
npm exec -- vitest run src/styles.test.ts
```

Expected: FAIL because `.settings-overlay` currently computes to `position: absolute; z-index: 2`, below the HUD action at `z-index: 6`.

- [ ] **Step 3: Establish the settings-only modal layer**

Replace the `.settings-overlay` rule in `src/styles.css` with:

```css
.settings-overlay {
  position: fixed;
  z-index: 10;
  inset: 0;
  background: rgb(40 51 95 / 76%);
}
```

Do not modify `.game-over-overlay`, `.hud-region`, `.pipe-preview__swap`, `.orientation-gate`, Pointer Events, or dialog markup.

- [ ] **Step 4: Run focused and full automated verification**

Run:

```bash
npm exec -- vitest run src/styles.test.ts
npm test
npm run build
git diff --check
```

Expected:

- `src/styles.test.ts` PASS;
- all Vitest suites PASS;
- TypeScript and Vite production build complete successfully;
- `git diff --check` prints no whitespace errors.

- [ ] **Step 5: Commit the modal stacking fix**

```bash
git add src/styles.test.ts src/styles.css
git commit -m "fix: cover game HUD with settings modal"
```

---

### Task 6: Expose half of tier-two preview bubbles

**Files:**

- Modify: `src/components/PipePreview.test.tsx`
- Modify: `src/components/PipePreview.tsx`

**Interfaces:**

- Consumes: `PIPE_PREVIEW_DIAMETERS` values `48px`, `76px`, and `108px`.
- Changes: tier-two `--preview-ball-offset` from `76 / 3` to `76 / 2 = 38px`.
- Preserves: tier-one offset `16px`, tier-three offset `54px`, real diameters, reveal IDs, animation, hidden state, and swap action.

- [ ] **Step 1: Write the failing tier-two exposure expectation**

In the existing table inside `src/components/PipePreview.test.tsx`, replace only the tier-two row:

```ts
it.each([
  [1, 48, 16],
  [2, 76, 38],
  [3, 108, 54],
] as const)(
```

- [ ] **Step 2: Run the focused suite and verify the tier-two row fails**

Run:

```bash
npm exec -- vitest run src/components/PipePreview.test.tsx
```

Expected: FAIL for tier two because the component still produces `--preview-ball-offset: 25.333333333333332px` instead of `38px`.

- [ ] **Step 3: Change only the tier-two offset calculation**

Replace `PIPE_PREVIEW_OFFSETS` in `src/components/PipePreview.tsx` with:

```ts
const PIPE_PREVIEW_OFFSETS: Record<StarTier, number> = {
  1: PIPE_PREVIEW_DIAMETERS[1] / 3,
  2: PIPE_PREVIEW_DIAMETERS[2] / 2,
  3: PIPE_PREVIEW_DIAMETERS[3] / 2,
}
```

- [ ] **Step 4: Run focused and full automated verification**

Run:

```bash
npm exec -- vitest run src/components/PipePreview.test.tsx
npm test
npm run build
git diff --check
```

Expected:

- `src/components/PipePreview.test.tsx` PASS;
- all Vitest suites PASS;
- TypeScript and Vite production build complete successfully;
- `git diff --check` prints no whitespace errors.

- [ ] **Step 5: Commit the tier-two preview change**

```bash
git add src/components/PipePreview.test.tsx src/components/PipePreview.tsx
git commit -m "fix: expose half of tier two preview"
```

---

### Task 7: Re-verify modal coverage and preview exposure

**Files:**

- Verify only: `src/styles.css`
- Verify only: `src/components/PipePreview.tsx`

**Interfaces:**

- Consumes: the Task 5 and Task 6 commits.
- Produces: device-level acceptance evidence; no source changes.

- [ ] **Step 1: Reuse the isolated LAN development server**

Open:

```text
http://127.0.0.1:5188/
```

Expected: the server returns HTTP 200 and Vite hot reload serves the Task 5 and Task 6 changes.

- [ ] **Step 2: Verify settings coverage on iOS Safari and Android Chrome**

On both devices, open settings and verify:

```text
[ ] The dimmed backdrop covers the score, pipe body, preview bubble, and settings button.
[ ] The settings dialog remains interactive and closes normally.
[ ] Drag and release remain functional after closing settings.
[ ] If the phone is rotated to landscape, orientation guidance remains above the settings modal.
```

- [ ] **Step 3: Verify all three preview exposure ratios**

Generate or swap until each tier appears and verify:

```text
[ ] Tier one exposes two thirds of its 48px bubble.
[ ] Tier two exposes one half of its 76px bubble.
[ ] Tier three exposes one half of its 108px bubble.
[ ] The 0.5s linear reveal and no-animation swap behavior remain unchanged.
```

- [ ] **Step 4: Stop the isolated development server**

Stop only the Vite process serving port `5188`. Leave the unrelated process on port `5173` untouched.

---

### Task 8: Start each reveal animation before the first paint

**Files:**

- Modify: `src/components/PipePreview.test.tsx`
- Modify: `src/components/PipePreview.tsx`

**Interfaces:**

- Replaces: passive-effect `lastSeenRevealId` / `animatingRevealId` coordination.
- Produces: render-derived reveal state from `settledRevealId !== revealId`.
- Preserves: no animation on initial mount, swap, preview re-enable, or reduced-motion replay.
- Preserves: real preview diameters, exposure offsets, and the `0.5s` linear animation.

- [ ] **Step 1: Write a failing first-commit regression test**

Add a test wrapper to `src/components/PipePreview.test.tsx` that uses a layout effect
to inspect the committed preview ball whenever `revealId` changes. Render reveal `1`,
rerender reveal `2`, and assert that the layout observation for reveal `2` already
contains `pipe-preview__ball--revealing`.

The layout probe must run before `PipePreview`'s current passive reveal effect, so it
captures the browser-visible commit boundary rather than RTL's final effect-flushed state.

- [ ] **Step 2: Run the focused test and verify the regression fails**

Run:

```bash
npm exec -- vitest run src/components/PipePreview.test.tsx
```

Expected: the new layout observation is `false`, while the existing post-effect reveal
assertion remains green.

- [ ] **Step 3: Derive the reveal class synchronously**

In `src/components/PipePreview.tsx`:

- remove `useRef`, `lastSeenRevealId`, and `animatingRevealId`;
- initialize `settledRevealId` from the current `revealId`;
- compute `revealing` directly when preview is visible, reduced motion is off, and
  `settledRevealId !== revealId`;
- mark the current reveal settled on animation end;
- mark it settled while hidden or reduced motion is active;
- mark it settled before invoking `onSwap`;
- keep the media-query listener responsible only for updating `reducedMotion`.

- [ ] **Step 4: Run focused and full automated verification**

Run:

```bash
npm exec -- vitest run src/components/PipePreview.test.tsx
npm test
npm run build
git diff --check
```

Expected:

- the new first-commit regression test PASS;
- all existing animation, swap, hidden-preview, and reduced-motion tests PASS;
- all Vitest suites PASS;
- TypeScript and Vite production build complete successfully;
- `git diff --check` prints no whitespace errors.

- [ ] **Step 5: Commit the animation timing fix**

```bash
git add src/components/PipePreview.test.tsx src/components/PipePreview.tsx
git commit -m "fix: start pipe reveal before paint"
```

- [ ] **Step 6: Re-check on a real mobile browser**

Reuse `http://127.0.0.1:5188/` and verify:

```text
[ ] Each generated ball starts inside the opaque pipe and descends without flashing at rest.
[ ] The 0.5s linear motion is unchanged.
[ ] Swapping does not animate.
[ ] Drag, release, settings, and modal coverage remain functional.
```
