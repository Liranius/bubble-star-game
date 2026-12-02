# Pipe Preview Occlusion and True-Size Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make pipe-preview bubbles match their gameplay size, remain hidden behind an opaque fixed-width pipe during descent, use tier-specific resting exposure, and suppress native mobile tap highlights on the two game HUD actions.

**Architecture:** Keep gameplay radii as the single source of truth in `starConfig.ts`; `PipePreview` derives CSS dimensions and offsets from those radii. Keep the existing DOM and animation state machine, but update the pipe's CSS geometry and stacking order so the stem and mouth act as opaque occluders. Reserve the larger resting overhang in the playing-grid HUD row and scope WebKit tap-highlight suppression to the pipe swap target and HUD settings button.

**Tech Stack:** React, TypeScript, CSS, Vitest, Testing Library, Vite, Chromium CDP.

## Global Constraints

- Do not add dependencies or storage fields.
- Preserve gameplay radii, physics, random generation, scoring, aiming, and the `420:640` game ratio.
- Preview diameters must derive from gameplay radii and equal exactly `48px`, `76px`, and `108px`.
- Small and medium bubbles rest two-thirds exposed; the large bubble rests one-half exposed.
- The pipe mouth stays centered, fixed at `124px`, full, rounded, and shadow-free.
- The pipe stem stays centered at `114px`; the pipe must not resize by tier.
- The bubble must be invisible through the stem and mouth during descent.
- Preserve the exact `0.5s linear` reveal and existing animation-source rules.
- Preserve keyboard `:focus-visible`; suppress native tap highlight only for the pipe swap target and HUD settings button.
- Preserve `viewport-fit=cover`, safe-area geometry, one-screen layout, and the no-`cqw` fallback.
- Preserve the user-owned untracked `resume` item.

---

### Task 1: Derive true preview dimensions and tier-specific exposure

**Files:**

- Modify: `src/components/PipePreview.tsx`
- Modify: `src/components/PipePreview.test.tsx`

**Interfaces:**

- Consumes: `getStarTier(tier: StarTier): StarTierConfig`
- Preserves: `PIPE_PREVIEW_DIAMETERS: Record<StarTier, number>`
- Produces internally: `PIPE_PREVIEW_OFFSETS: Record<StarTier, number>`
- Preserves: `PipePreviewProps`, reveal IDs, swap cancellation, hidden-preview behavior, and reduced-motion behavior

- [ ] **Step 1: Replace the normalized-size test with a failing true-size and exposure test**

Update the component import:

```tsx
import {
  PIPE_PREVIEW_DIAMETERS,
  PipePreview,
} from './PipePreview'
import { getStarTier } from '../game/starConfig'
```

Replace the current `30 / 40 / 50px` parameterized test with:

```tsx
it.each([
  [1, 48, 16],
  [2, 76, 76 / 3],
  [3, 108, 54],
] as const)(
  'maps tier %s to gameplay diameter %spx and offset %spx',
  (tier, diameter, offset) => {
    const view = render(
      <PipePreview
        nextStar={{ color: 'grape', tier }}
        showNext
        revealId={0}
        onSwap={vi.fn()}
      />,
    )
    const ball = view.container.querySelector('.pipe-preview__ball')

    expect(PIPE_PREVIEW_DIAMETERS[tier])
      .toBe(getStarTier(tier).radius * 2)
    expect(ball).toHaveStyle({
      '--preview-ball-size': `${diameter}px`,
      '--preview-ball-offset': `${offset}px`,
    })
    expect(screen.queryByText(/葡萄紫|一阶|二阶|三阶|下一个/))
      .not.toBeInTheDocument()
  },
)
```

- [ ] **Step 2: Run the focused test and verify RED**

Run:

```bash
npm test -- src/components/PipePreview.test.tsx
```

Expected: FAIL because the rendered CSS sizes remain `30 / 40 / 50px`, and the current offsets remain `10 / 13.333… / 16.666…px`.

- [ ] **Step 3: Derive the preview values from gameplay tier radii**

In `src/components/PipePreview.tsx`, add `getStarTier` to the existing config import and replace the normalized mapping:

```tsx
export const PIPE_PREVIEW_DIAMETERS: Record<StarTier, number> = {
  1: getStarTier(1).radius * 2,
  2: getStarTier(2).radius * 2,
  3: getStarTier(3).radius * 2,
}

const PIPE_PREVIEW_OFFSETS: Record<StarTier, number> = {
  1: PIPE_PREVIEW_DIAMETERS[1] / 3,
  2: PIPE_PREVIEW_DIAMETERS[2] / 3,
  3: PIPE_PREVIEW_DIAMETERS[3] / 2,
}
```

Use the mapping in the existing inline style:

```tsx
const style = {
  '--preview-ball-size': `${PIPE_PREVIEW_DIAMETERS[nextStar.tier]}px`,
  '--preview-ball-offset': `${PIPE_PREVIEW_OFFSETS[nextStar.tier]}px`,
  '--star-fill': color.fill,
  '--star-accent': color.accent,
} as CSSProperties
```

Do not change reveal state, event handlers, accessible names, or DOM order.

- [ ] **Step 4: Run component regressions and verify GREEN**

Run:

```bash
npm test -- src/components/PipePreview.test.tsx src/components/GameHUD.test.tsx src/App.test.tsx
```

Expected: all three files PASS, including active-reveal swap cancellation, hidden preview, re-enable, and reduced-motion transitions.

- [ ] **Step 5: Commit Task 1**

```bash
git add src/components/PipePreview.tsx src/components/PipePreview.test.tsx
git commit -m "fix: match pipe bubbles to gameplay size"
```

---

### Task 2: Make the fixed pipe opaque and reserve the larger preview

**Files:**

- Modify: `src/styles.css`
- Modify: `src/styles.test.ts`
- Modify: `tests/styles.test.ts`

**Interfaces:**

- Consumes: `--preview-ball-size` and `--preview-ball-offset` from `PipePreview`
- Produces geometry:
  - pipe and mouth width `124px`
  - centered stem width `114px`
  - bubble/stem/mouth z-indices `3 / 4 / 5`
  - HUD height `calc(var(--pipe-mouth-bottom) + 58px)`
  - score width `calc(50% - 62px)`
- Produces scoped interaction rule for `.pipe-preview__swap` and `.hud-settings-button`

- [ ] **Step 1: Write failing selector-bound geometry and interaction tests**

In `src/styles.test.ts`, update the existing compact and enhanced HUD-height expectations from `34px` to `58px`, update the mouth width from `70px` to `124px`, and add:

```ts
it('occludes true-size bubbles behind one stable pipe', () => {
  const pipe = compact(rule('.pipe-preview'))
  const score = compact(rule('.hud-score'))
  const stem = compact(rule('.pipe-preview__stem'))
  const mouth = compact(rule('.pipe-preview__mouth'))
  const ball = compact(rule('.pipe-preview__ball'))

  expect(pipe).toContain('width: 124px')
  expect(score).toContain('width: calc(50% - 62px)')
  expect(ball).toContain('z-index: 3')
  expect(stem).toContain('z-index: 4')
  expect(stem).toContain('left: 5px')
  expect(stem).toContain('width: 114px')
  expect(mouth).toContain('z-index: 5')
  expect(mouth).toContain('width: 124px')
})

it('suppresses native HUD tap highlights without removing focus visibility', () => {
  const tappableHud = compact(rule(
    '.pipe-preview__swap,\n.hud-settings-button',
  ))
  const focus = compact(rule('button:focus-visible'))

  expect(tappableHud)
    .toContain('-webkit-tap-highlight-color: transparent')
  expect(focus).toContain('outline:')
})
```

In `tests/styles.test.ts`, update the legacy cross-checks:

```ts
it('uses a physical-top stem and a 124px cutout-aware mouth', () => {
  const stem = compact(rule('.pipe-preview__stem'))
  const mouth = compact(rule('.pipe-preview__mouth'))

  expect(stem).toContain('top: 0')
  expect(stem).toContain('height: calc(var(--pipe-mouth-top) + 6px)')
  expect(stem).toContain('width: 114px')
  expect(mouth).toContain('top: var(--pipe-mouth-top)')
  expect(mouth).toContain('width: 124px')
  expect(mouth).not.toContain('box-shadow')
  expect(mouth).not.toContain('inset')
})
```

Also change its playing-shell expectation to:

```ts
expect(playing)
  .toContain('--hud-height: calc(var(--pipe-mouth-bottom) + 58px)')
```

- [ ] **Step 2: Run style tests and verify RED**

Run:

```bash
npm test -- src/styles.test.ts tests/styles.test.ts
```

Expected: FAIL on the old `70px` pipe, `54px` stem, `+34px` HUD height, old z-index order, missing score-width update, and missing tap-highlight rule.

- [ ] **Step 3: Implement the fixed pipe, opaque stacking, and HUD reservation**

In both the base `.page-shell--playing` rule and its safe-area `@supports` override, use:

```css
--hud-height: calc(var(--pipe-mouth-bottom) + 58px);
```

Update the score and pipe geometry:

```css
.hud-score {
  /* preserve existing positioning and display declarations */
  width: calc(50% - 62px);
}

.pipe-preview {
  /* preserve existing positioning, height, and transform */
  width: 124px;
}

.pipe-preview__stem {
  position: absolute;
  z-index: 4;
  top: 0;
  left: 5px;
  width: 114px;
  height: calc(var(--pipe-mouth-top) + 6px);
  border: 3px solid #176b3c;
  border-top: 0;
  background: linear-gradient(
    90deg,
    #31a95d 0 18%,
    #79e59a 28% 45%,
    #3fbd69 58% 100%
  );
}

.pipe-preview__mouth {
  position: absolute;
  z-index: 5;
  top: var(--pipe-mouth-top);
  left: 0;
  width: 124px;
  height: 19px;
  border: 3px solid #176b3c;
  border-radius: 5px;
  background: linear-gradient(
    90deg,
    #269b50 0 16%,
    #86eea5 27% 43%,
    #47c872 58% 100%
  );
}

.pipe-preview__ball {
  /* preserve all current declarations */
  z-index: 3;
}
```

Keep the swap target at `z-index: 6`. Add the scoped WebKit rule:

```css
.pipe-preview__swap,
.hud-settings-button {
  -webkit-tap-highlight-color: transparent;
}
```

Do not add `outline: none`, global tap-highlight suppression, clipping, opacity changes, or a pipe-mouth shadow.

- [ ] **Step 4: Run style, component, and responsive fallback regressions**

Run:

```bash
npm test -- src/styles.test.ts tests/styles.test.ts src/components/PipePreview.test.tsx src/components/GameHUD.test.tsx src/hooks/useGameCardFallbackSize.test.tsx
```

Expected: all five files PASS. The no-`env()/max()` compact fallback and no-`cqw` measured game-card fallback remain green with the new `+58px` HUD height.

- [ ] **Step 5: Commit Task 2**

```bash
git add src/styles.css src/styles.test.ts tests/styles.test.ts
git commit -m "fix: occlude true-size pipe bubbles"
```

---

### Task 3: Full regression and mobile browser acceptance

**Files:**

- Modify only if verification exposes a scoped defect.
- Put CDP scripts, screenshots, profiles, and JSON under ignored `.superpowers/`.

**Interfaces:**

- Verifies the Task 1 CSS variables and Task 2 geometry in a real browser.
- Preserves tracked source when no defect is found.

- [ ] **Step 1: Run the complete automated suite**

Run:

```bash
npm test
```

Expected: all test files PASS once, with no collection from stale `.worktrees` directories.

- [ ] **Step 2: Run production and repository checks**

Run:

```bash
npm run build
git diff --check
git status --short --branch
```

Expected:

- TypeScript and Vite build successfully.
- `git diff --check` prints no errors.
- Only intentional commits are tracked.
- The untracked `resume` entry remains untouched.

- [ ] **Step 3: Start the current branch on a free LAN-only port**

First inspect port `5173`. Do not stop a process that was not created by this
task. If it is free, run:

```bash
npm run dev:lan
```

If it is occupied, run the current checkout on another LAN-only port:

```bash
npm exec vite -- --host=127.0.0.1 --port=5175
```

Expected: the current branch returns HTTP 200 on `127.0.0.1` and is not
bound to `0.0.0.0`.

- [ ] **Step 4: Verify mobile geometry and opaque reveal in Chromium**

Use a fresh Chrome profile with viewport `390×844`, DPR `3`, and deterministic
tier-three randomness. Record these values:

```js
const rect = selector =>
  document.querySelector(selector).getBoundingClientRect()
const style = selector =>
  getComputedStyle(document.querySelector(selector))

({
  scrollFits:
    document.documentElement.scrollWidth <= innerWidth
    && document.documentElement.scrollHeight <= innerHeight,
  pipeWidth: rect('.pipe-preview').width,
  stemWidth: rect('.pipe-preview__stem').width,
  mouthWidth: rect('.pipe-preview__mouth').width,
  ballWidth: rect('.pipe-preview__ball').width,
  exposedFraction:
    (rect('.pipe-preview__ball').bottom
      - rect('.pipe-preview__mouth').bottom)
    / rect('.pipe-preview__ball').height,
  layers: {
    ball: style('.pipe-preview__ball').zIndex,
    stem: style('.pipe-preview__stem').zIndex,
    mouth: style('.pipe-preview__mouth').zIndex,
    swap: style('.pipe-preview__swap').zIndex,
  },
  tapHighlights: {
    pipe: style('.pipe-preview__swap').webkitTapHighlightColor,
    settings: style('.hud-settings-button').webkitTapHighlightColor,
  },
  canvasRatio:
    rect('canvas').width / rect('canvas').height,
})
```

Expected:

```text
scrollFits = true
pipeWidth = 124
stemWidth = 114
mouthWidth = 124
ballWidth = 108
exposedFraction ≈ 0.5
layers = { ball: "3", stem: "4", mouth: "5", swap: "6" }
tapHighlights.pipe and tapHighlights.settings are transparent
canvasRatio ≈ 420 / 640
```

Trigger a generated next star and capture screenshots near the start, middle,
and end of the `0.5s linear` animation. Visually confirm:

- no bubble pixels appear over the opaque stem or mouth;
- the bubble first becomes visible below the mouth's lower edge;
- the final large bubble exposes only its lower half;
- the outlet remains full and shadow-free;
- the score, pipe, settings button, and game card remain separated.

- [ ] **Step 5: Verify the remaining tier metrics**

Component tests are authoritative for all tier mappings. In browser devtools,
temporarily apply the exact tier CSS variables to the real ball and measure:

```js
const ball = document.querySelector('.pipe-preview__ball')
const cases = [
  { size: 48, offset: 16, exposed: 2 / 3 },
  { size: 76, offset: 76 / 3, exposed: 2 / 3 },
  { size: 108, offset: 54, exposed: 1 / 2 },
]

cases.map(testCase => {
  ball.style.setProperty('--preview-ball-size', `${testCase.size}px`)
  ball.style.setProperty('--preview-ball-offset', `${testCase.offset}px`)
  const bubble = ball.getBoundingClientRect()
  const mouth = document
    .querySelector('.pipe-preview__mouth')
    .getBoundingClientRect()
  return {
    expectedSize: testCase.size,
    measuredSize: bubble.width,
    expectedExposure: testCase.exposed,
    measuredExposure: (bubble.bottom - mouth.bottom) / bubble.height,
  }
})
```

Expected: measured sizes equal `48 / 76 / 108`, and exposure fractions are
within `0.01` of `2/3`, `2/3`, and `1/2`.

Remove the temporary inline properties and reload before final screenshots.

- [ ] **Step 6: Record platform limitation and clean up**

Stop only the Vite and Chrome processes created by this task. Do not commit
browser artifacts. In the handoff, record:

```text
Chromium confirms the scoped -webkit-tap-highlight-color value is transparent.
Final visual smoke testing in mobile Safari or an iOS WebView is still
recommended because the native WebKit tap overlay is platform-specific.
```

- [ ] **Step 7: Commit only if acceptance exposed a scoped defect**

If no source change was required, do not create an empty commit.

If a defect was fixed, repeat its focused RED/GREEN test and then:

```bash
git add <only the scoped source and test files>
git commit -m "fix: harden true-size pipe acceptance"
```

## Plan Self-Review

- Spec coverage: true gameplay sizes, tier-specific exposure, fixed `124px`
  pipe, opaque layer ordering, larger HUD reservation, score spacing, scoped
  tap-highlight suppression, focus visibility, one-screen ratio, animation
  preservation, browser checks, and iOS limitation all map to explicit steps.
- Placeholder scan: no deferred implementation markers or undefined helper
  names remain.
- Type consistency: `PIPE_PREVIEW_DIAMETERS`, `PIPE_PREVIEW_OFFSETS`,
  `--preview-ball-size`, and `--preview-ball-offset` use consistent names and
  values in component code, tests, CSS, and browser acceptance.
