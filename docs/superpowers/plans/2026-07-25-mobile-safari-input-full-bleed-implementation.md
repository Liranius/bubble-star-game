# Mobile Safari Input and Full-Bleed UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restore iOS Safari canvas input while extending the page background and pipe to the drawable top and bottom edges, with a shorter pipe stem on zero-safe-area devices.

**Architecture:** Keep canvas input and game sizing unchanged. Remove the HUD grid item's unnecessary stacking level, move the decorative backdrop to the root canvas, and derive pipe geometry from `env(safe-area-inset-top)` so the same CSS handles notched iPhones and Android browsers without user-agent detection.

**Tech Stack:** React, TypeScript, CSS, HTML metadata, Vitest, Vite.

## Global Constraints

- Target ordinary Safari tabs; do not require Home Screen or PWA mode.
- Remove `.hud-region`'s container-level `z-index`; do not replace it with pointer-event forwarding or page-level canvas listeners.
- Let the root background cover the full drawable canvas, but keep `.app-shell` on the dynamic viewport and preserve the `420:640` game-area ratio.
- Treat Safari's own status and address bars as browser-controlled; `theme-color` is best-effort color integration, not a pixel-perfect browser-chrome guarantee.
- Start the pipe stem at drawable viewport `y=0`; a cutout may cover the stem, but the complete outlet must remain below the top safe area.
- Use a `16px` visible stem when `safe-area-inset-top` is zero; do not detect Android or iOS through the user agent.
- Preserve preview ball sizes, reveal ratios, the `0.5s` linear animation, swap behavior, score placement, settings behavior, and game physics.
- Do not add dependencies, PWA metadata, game rules, or automatic deployment.
- Preserve user-owned changes in `.gitignore`, `docs/debian-github-actions-deployment-standard.md`, and the untracked `resume` item.

## File Structure

- `src/styles.css`: owns the root backdrop, dynamic viewport layout, HUD stacking, and safe-area-driven pipe geometry.
- `src/styles.test.ts`: provides CSS contract tests for hit testing, backdrop ownership, viewport sizing, and pipe geometry.
- `index.html`: declares `viewport-fit=cover` and the background-matching browser theme color.
- `src/indexMetadata.test.ts`: locks the mobile viewport and theme metadata.

---

### Task 1: Remove the Safari HUD hit-testing layer

**Files:**
- Modify: `src/styles.test.ts`
- Modify: `src/styles.css`

**Interfaces:**
- Preserves: `.hud-region` as the first `.app-shell` grid item.
- Preserves: local `z-index` values on the score, pipe parts, preview ball, swap target, and settings button.
- Produces: `.hud-region` with size constraints but no stacking level.

- [ ] **Step 1: Write the failing HUD hit-testing contract**

Add this test inside `describe('playing layout styles', ...)` in `src/styles.test.ts`:

```ts
it('keeps the HUD grid item out of the canvas hit-testing stack', () => {
  const hudRegion = compact(rule('.hud-region'))

  expect(hudRegion).toContain('min-width: 0')
  expect(hudRegion).toContain('min-height: 0')
  expect(hudRegion).not.toMatch(/(?:^|;)\s*z-index\s*:/)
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

- [ ] **Step 1: Write the failing root-backdrop contract**

Add this test inside `describe('playing layout styles', ...)` in `src/styles.test.ts`:

```ts
it('paints the viewport canvas from one root backdrop', () => {
  const root = compact(rule(':root'))
  const body = compact(rule('body'))
  const reactRoot = compact(rule('body > #root'))

  expect(root).toContain('--page-background:')
  expect(root).toContain('background: var(--page-background)')
  expect(body).toContain('background: transparent')
  expect(reactRoot).toContain('background: transparent')
})
```

- [ ] **Step 2: Replace the pipe geometry contract with the adaptive expectations**

Replace the existing `provides compact pipe geometry before gated safe-area enhancement` test in `src/styles.test.ts` with:

```ts
it('uses a short stem at zero safe area and extends it below cutouts', () => {
  const playing = compact(rule('.page-shell--playing'))
  const safeAreaSupport = findBlock(
    styles,
    /@supports\s*\(\s*top\s*:\s*max\(\s*0px\s*,\s*env\(\s*safe-area-inset-top\s*,\s*0px\s*\)\s*\)\s*\)/,
  )
  const enhancedPlaying = compact(rule('.page-shell--playing', safeAreaSupport))
  const pipe = compact(rule('.pipe-preview'))
  const stem = compact(rule('.pipe-preview__stem'))
  const mouth = compact(rule('.pipe-preview__mouth'))

  expect(playing).toContain('--safe-top: 0px')
  expect(playing).toContain('--pipe-visible-stem: 16px')
  expect(playing).toContain('--pipe-mouth-top: var(--pipe-visible-stem)')
  expect(playing).toContain('--pipe-mouth-bottom: calc(var(--pipe-mouth-top) + 19px)')
  expect(playing).toContain('--hud-height: calc(var(--pipe-mouth-bottom) + 58px)')
  expect(playing).not.toContain('env(')
  expect(enhancedPlaying).toContain('--safe-top: env(safe-area-inset-top, 0px)')
  expect(enhancedPlaying)
    .toContain('--pipe-mouth-top: calc(var(--safe-top) + var(--pipe-visible-stem))')
  expect(enhancedPlaying).toContain('--pipe-mouth-bottom: calc(var(--pipe-mouth-top) + 19px)')
  expect(enhancedPlaying).toContain('--hud-height: calc(var(--pipe-mouth-bottom) + 58px)')
  expect(playing).toContain('padding: 0 16px 16px')
  expect(pipe).toContain('inset: 0 auto auto 50%')
  expect(stem).toContain('top: 0')
  expect(mouth).toContain('top: var(--pipe-mouth-top)')
  expect(mouth).toContain('width: 124px')
})
```

- [ ] **Step 3: Write the failing browser theme metadata contract**

Add this test to `src/indexMetadata.test.ts`:

```ts
it('matches browser chrome to the page background', () => {
  expect(indexHtml).toContain(
    '<meta name="theme-color" content="#eef3ff">',
  )
})
```

- [ ] **Step 4: Run both focused suites and verify that the new contracts fail**

Run:

```bash
npm exec -- vitest run src/styles.test.ts src/indexMetadata.test.ts
```

Expected: FAIL because `--page-background`, the transparent content layers, `--pipe-visible-stem`, the new mouth formula, and `theme-color` do not exist yet.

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

### Task 3: Verify browser behavior without changing game geometry

**Files:**
- Verify only: `src/styles.css`
- Verify only: `index.html`

**Interfaces:**
- Consumes: the Task 1 and Task 2 commits.
- Produces: device-level acceptance evidence; no source changes.

- [ ] **Step 1: Start the existing LAN development server**

Run:

```bash
npm run dev:lan
```

Expected: Vite listens on `http://127.0.0.1:5173/`.

- [ ] **Step 2: Check iOS 26.5 Safari in both toolbar states**

On the real iPhone, open the LAN URL in an ordinary Safari tab and verify:

```text
[ ] Page top has no white or mismatched strip below the cutout.
[ ] Page bottom has no obvious mismatched seam behind the translucent address bar.
[ ] Pipe stem begins at the drawable top and may pass behind the cutout.
[ ] Pipe outlet, preview ball, score, and settings button remain complete.
[ ] Dragging moves the aiming star and releasing drops it.
[ ] Tapping the pipe swaps stars; tapping settings opens the dialog.
[ ] The checks remain true with the Safari address bar expanded and collapsed.
```

- [ ] **Step 3: Check Android Chrome and cross-device fairness**

On an Android phone, open the LAN URL and verify:

```text
[ ] A short, recognizable pipe stem appears below the browser-controlled top edge.
[ ] Pipe outlet and preview ball remain complete.
[ ] There is no vertical page scrollbar.
[ ] The game canvas remains at 420:640.
[ ] Drag, release, swap, and settings controls all work.
```

- [ ] **Step 4: Stop the development server and record any browser-only limitation**

Stop Vite with `Ctrl+C`. If Safari still colors part of its own opaque browser chrome differently while the page canvas itself is full, record it as browser-controlled behavior rather than expanding the game shell or changing input coordinates.
