# Pipe HUD Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the game HUD cards with a physical-edge green pipe preview, a centered numeric score, and a smaller square settings button, while fixing the tier-three waiting star crossing the danger line.

**Architecture:** Keep game-state ownership in `BubbleStarGame` and `App`, but extend next-star notifications with an explicit update reason so React can animate only initial/generated stars. Add a focused `PipePreview` component for pipe rendering, normalized ball sizing, hiding, swapping, and animation; keep physical waiting-star placement in a small pure layout helper consumed by the canvas controller.

**Tech Stack:** React, TypeScript, CSS, Matter.js, Vitest, Testing Library, Vite.

## Global Constraints

- Do not add dependencies or local-storage fields.
- Preserve `max(current score, historical high score)`; only remove the visible “最高分” label.
- Pipe body starts at physical viewport `y=0`; add `viewport-fit=cover`.
- A cutout may cover the pipe body, but a visible body segment and the complete outlet must remain below it.
- Pipe outlet is `70px` wide, rounded, full, and has no recess, dark inner opening, or shadow.
- Preview diameters are exactly `30px`, `40px`, and `50px` for tiers one, two, and three.
- Reveal animation is exactly `0.5s`, linear, with no deformation, overshoot, or bounce.
- Animate initial/generated next stars only; swaps and preview re-enabling must not animate.
- Hidden preview shows an empty, non-interactive pipe and leaks no next-star information.
- Settings button is exactly `42 × 42px`; its icon is approximately `25px`; its bottom aligns with the outlet bottom.
- Preserve the `420:640` game-area ratio and one-screen layout.
- Tier-three waiting position is `y=56`; tiers one and two remain `y=70`.
- Do not narrow the existing horizontal aiming range.
- Preserve the user-owned untracked `resume` item.

---

### Task 1: Add next-star update reasons to the controller bridge

**Files:**

- Modify: `src/game/BubbleStarGame.ts`
- Modify: `src/game/BubbleStarGame.test.ts`
- Modify: `src/components/GameCanvas.tsx`
- Modify: `src/components/GameCanvas.test.tsx`
- Modify: `src/App.test.tsx`

**Interfaces:**

- Produces: `export type NextStarUpdateReason = 'initial' | 'generated' | 'swapped'`
- Produces: `BubbleStarGameOptions.onNextStar(star: StarKind, reason: NextStarUpdateReason): void`
- Produces: `GameCanvasProps.onNextStar(star: StarKind, reason: NextStarUpdateReason): void`
- Preserves: `GameCanvasHandle.swapCurrentAndNext(): boolean`

- [ ] **Step 1: Write failing controller tests for all three update reasons**

Update the helper callback type in `src/game/BubbleStarGame.test.ts` and add assertions around start, swap, and a successful drop:

```ts
import type {
  BubbleStarGameOptions,
  NextStarUpdateReason,
} from './BubbleStarGame'

// In startGame's options type:
onNextStar?: (star: StarKind, reason: NextStarUpdateReason) => void

it('labels initial, swapped, and generated next-star updates', () => {
  vi.spyOn(Math, 'random').mockReturnValue(0)
  vi.spyOn(performance, 'now').mockReturnValue(1_000)
  const onNextStar = vi.fn()
  const { game } = startGame({ onNextStar })

  expect(onNextStar).toHaveBeenNthCalledWith(
    1,
    { color: 'coral', tier: 1 },
    'initial',
  )

  expect(game.swapCurrentAndNext()).toBe(true)
  expect(onNextStar).toHaveBeenNthCalledWith(
    2,
    { color: 'coral', tier: 1 },
    'swapped',
  )

  game.dropAt(210)
  expect(onNextStar).toHaveBeenNthCalledWith(
    3,
    { color: 'coral', tier: 1 },
    'generated',
  )
  game.destroy()
})
```

Update existing exact callback assertions, for example:

```ts
expect(onNextStar).toHaveBeenLastCalledWith(
  { color: 'coral', tier: 1 },
  'swapped',
)
```

- [ ] **Step 2: Run the controller test and confirm the new expectation fails**

Run:

```bash
npm test -- src/game/BubbleStarGame.test.ts
```

Expected: FAIL because `onNextStar` currently receives only a star.

- [ ] **Step 3: Implement the reasoned controller callback**

In `src/game/BubbleStarGame.ts`, define and use the reason type:

```ts
export type NextStarUpdateReason = 'initial' | 'generated' | 'swapped'

export interface BubbleStarGameOptions {
  onScore: (delta: number) => void
  onNextStar: (star: StarKind, reason: NextStarUpdateReason) => void
  onGameOver: () => void
  muted: boolean
  previewEnabled: boolean
  beforeFirstDrop?: () => Promise<void>
}
```

Change only these three notifications:

```ts
// start()
this.options.onNextStar(this.nextStar, 'initial')

// swapCurrentAndNext()
this.options.onNextStar(this.nextStar, 'swapped')

// commitDrop()
this.options.onNextStar(this.nextStar, 'generated')
```

- [ ] **Step 4: Write the failing `GameCanvas` forwarding test**

Change `src/components/GameCanvas.test.tsx` so its latest-callback test invokes and expects the reason:

```ts
options.onNextStar({ color: 'sky', tier: 2 }, 'generated')

expect(next.onNextStar).toHaveBeenCalledWith(
  { color: 'sky', tier: 2 },
  'generated',
)
```

- [ ] **Step 5: Update `GameCanvas` to forward both callback arguments**

Import the reason type and update the prop/callback bridge in `src/components/GameCanvas.tsx`:

```ts
import {
  BubbleStarGame,
  type NextStarUpdateReason,
} from '../game/BubbleStarGame'

export interface GameCanvasProps {
  // existing props...
  onNextStar: (star: StarKind, reason: NextStarUpdateReason) => void
}

// Inside the BubbleStarGame options:
onNextStar: (star, reason) => callbacksRef.current.onNextStar(star, reason),
```

Update the existing mocked callback invocation in `src/App.test.tsx` so it satisfies the new interface:

```tsx
props.onNextStar({ color: 'sky', tier: 2 }, 'generated')
```

- [ ] **Step 6: Run the controller, bridge, and app suites**

Run:

```bash
npm test -- src/game/BubbleStarGame.test.ts src/components/GameCanvas.test.tsx src/App.test.tsx
```

Expected: all three files PASS.

- [ ] **Step 7: Commit**

```bash
git add src/game/BubbleStarGame.ts src/game/BubbleStarGame.test.ts src/components/GameCanvas.tsx src/components/GameCanvas.test.tsx src/App.test.tsx
git commit -m "feat: label next star update reasons"
```

---

### Task 2: Build the pipe preview and simplify `GameHUD`

**Files:**

- Create: `src/components/PipePreview.tsx`
- Create: `src/components/PipePreview.test.tsx`
- Modify: `src/components/GameHUD.tsx`
- Modify: `src/components/GameHUD.test.tsx`
- Modify: `src/components/SettingsIcon.tsx`
- Modify: `src/App.tsx`
- Modify: `src/App.test.tsx`
- Modify: `src/styles.css`

**Interfaces:**

- Consumes: `StarKind`
- Produces: `PipePreviewProps`
- Produces: `PIPE_PREVIEW_DIAMETERS: Record<StarTier, number>`
- Changes: `GameHUDProps` adds `nextRevealId: number`
- Temporarily: `App` passes `nextRevealId={0}` until Task 3 wires the real sequence

- [ ] **Step 1: Write failing `PipePreview` component tests**

Create `src/components/PipePreview.test.tsx`:

```tsx
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PipePreview } from './PipePreview'

afterEach(cleanup)

describe('PipePreview', () => {
  it.each([
    [1, '30px'],
    [2, '40px'],
    [3, '50px'],
  ] as const)('maps tier %s to a normalized %s ball', (tier, size) => {
    const view = render(
      <PipePreview
        nextStar={{ color: 'grape', tier }}
        showNext
        revealId={0}
        onSwap={vi.fn()}
      />,
    )

    expect(view.container.querySelector('.pipe-preview__ball')).toHaveStyle({
      '--preview-ball-size': size,
    })
    expect(screen.queryByText(/葡萄紫|一阶|二阶|三阶|下一个/)).not.toBeInTheDocument()
  })

  it('keeps an empty non-interactive pipe without leaking hidden star data', () => {
    const view = render(
      <PipePreview
        nextStar={{ color: 'grape', tier: 3 }}
        showNext={false}
        revealId={4}
        onSwap={vi.fn()}
      />,
    )

    expect(view.container.querySelector('.pipe-preview__stem')).toBeInTheDocument()
    expect(view.container.querySelector('.pipe-preview__mouth')).toBeInTheDocument()
    expect(view.container.querySelector('.pipe-preview__ball')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.queryByRole('button', { name: /交换/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/葡萄紫|三阶|已隐藏/)).not.toBeInTheDocument()
  })

  it('offers one accessible swap hit target when preview is enabled', () => {
    const onSwap = vi.fn()
    render(
      <PipePreview
        nextStar={{ color: 'sky', tier: 2 }}
        showNext
        revealId={0}
        onSwap={onSwap}
      />,
    )

    fireEvent.click(screen.getByRole('button', {
      name: '交换当前星星与待命星星：湖蓝 · 二阶',
    }))
    expect(onSwap).toHaveBeenCalledOnce()
  })
})
```

- [ ] **Step 2: Run the new suite and confirm it fails**

Run:

```bash
npm test -- src/components/PipePreview.test.tsx
```

Expected: FAIL because `PipePreview.tsx` does not exist.

- [ ] **Step 3: Implement the focused `PipePreview`**

Create `src/components/PipePreview.tsx`:

```tsx
import type { CSSProperties } from 'react'
import {
  getStarColor,
  getStarName,
  type StarKind,
  type StarTier,
} from '../game/starConfig'

export const PIPE_PREVIEW_DIAMETERS: Record<StarTier, number> = {
  1: 30,
  2: 40,
  3: 50,
}

export interface PipePreviewProps {
  nextStar: StarKind
  showNext: boolean
  revealId: number
  onSwap: () => void
}

export function PipePreview({
  nextStar,
  showNext,
  revealId,
  onSwap,
}: PipePreviewProps) {
  const color = getStarColor(nextStar.color)
  const style = {
    '--preview-ball-size': `${PIPE_PREVIEW_DIAMETERS[nextStar.tier]}px`,
    '--preview-ball-offset': `${PIPE_PREVIEW_DIAMETERS[nextStar.tier] / 3}px`,
    '--star-fill': color.fill,
    '--star-accent': color.accent,
  } as CSSProperties

  return (
    <div
      className={`pipe-preview${showNext ? '' : ' pipe-preview--empty'}`}
      role={showNext ? undefined : 'img'}
      aria-label={showNext ? undefined : '下一颗已隐藏'}
    >
      <span className="pipe-preview__stem" aria-hidden="true" />
      <span
        key={revealId}
        className={`pipe-preview__ball${revealId > 0 ? ' pipe-preview__ball--revealing' : ''}`}
        data-tier={nextStar.tier}
        data-reveal-id={revealId}
        style={style}
        aria-hidden="true"
      />
      <span className="pipe-preview__mouth" aria-hidden="true" />
      {showNext && (
        <button
          className="pipe-preview__swap"
          type="button"
          aria-label={`交换当前星星与待命星星：${getStarName(nextStar)}`}
          onClick={onSwap}
        />
      )}
    </div>
  )
}
```

The CSS animation class remains keyed by `revealId`; Task 3 guarantees the ID does not change for swaps or preview toggles.

- [ ] **Step 4: Replace the old `GameHUD` markup and tests**

Change `src/components/GameHUD.tsx` to:

```tsx
import type { StarKind } from '../game/starConfig'
import { PipePreview } from './PipePreview'
import { SettingsIcon } from './SettingsIcon'

export interface GameHUDProps {
  displayedScore: number
  nextStar: StarKind
  nextRevealId: number
  showNext: boolean
  onSwap: () => void
  onOpenSettings: () => void
}

export function GameHUD({
  displayedScore,
  nextStar,
  nextRevealId,
  showNext,
  onSwap,
  onOpenSettings,
}: GameHUDProps) {
  return (
    <aside className="game-hud" aria-label="游戏信息">
      <div className="hud-score" aria-label={`最高分 ${displayedScore}`}>
        <strong>{displayedScore}</strong>
      </div>
      <PipePreview
        nextStar={nextStar}
        showNext={showNext}
        revealId={nextRevealId}
        onSwap={onSwap}
      />
      <button
        className="hud-settings-button"
        type="button"
        aria-label="设置"
        onClick={onOpenSettings}
      >
        <SettingsIcon size={25} />
      </button>
    </aside>
  )
}
```

Update `src/components/SettingsIcon.tsx`:

```tsx
export interface SettingsIconProps {
  size?: number
}

export function SettingsIcon({ size = 20 }: SettingsIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      fill="none"
    >
      {/* preserve the existing path and circle */}
    </svg>
  )
}
```

Rewrite `src/components/GameHUD.test.tsx` expectations:

```tsx
expect(screen.queryByText('最高分')).not.toBeInTheDocument()
expect(screen.getByLabelText('最高分 80')).toHaveTextContent('80')
expect(screen.queryByText(/葡萄紫|三阶|下一个/)).not.toBeInTheDocument()
expect(screen.getByRole('button', {
  name: '交换当前星星与待命星星：葡萄紫 · 三阶',
})).toBeInTheDocument()
expect(screen.getByRole('button', { name: '设置' }).querySelector('svg'))
  .toHaveAttribute('width', '25')
```

Every `GameHUD` test render must pass `nextRevealId={0}`. The hidden test must expect an empty pipe and no `已隐藏` text.

Temporarily update the `GameHUD` call in `src/App.tsx`:

```tsx
<GameHUD
  displayedScore={Math.max(score, highScore)}
  nextStar={nextStar}
  nextRevealId={0}
  showNext={settings.showNext}
  onSwap={() => gameCanvasRef.current?.swapCurrentAndNext()}
  onOpenSettings={() => setSettingsOpen(true)}
/>
```

Update existing `src/App.test.tsx` HUD assertions so this task leaves the full suite green:

```tsx
// Score assertions:
expect(screen.getByLabelText('最高分 0')).toHaveTextContent('0')
expect(screen.getByLabelText('最高分 40')).toHaveTextContent('40')
expect(screen.getByLabelText('最高分 50')).toHaveTextContent('50')

// Hidden preview assertions:
expect(screen.getByLabelText('下一颗已隐藏')).toBeInTheDocument()
expect(screen.queryByText('已隐藏')).not.toBeInTheDocument()
expect(screen.queryByRole('button', { name: /交换/ })).not.toBeInTheDocument()

// Visible preview assertion:
expect(screen.getByRole('button', {
  name: '交换当前星星与待命星星：湖蓝 · 二阶',
})).toBeInTheDocument()
```

Replace every old `getByText('最高分').nextSibling`, `getByText('已隐藏')`, and visible color/tier text lookup with the corresponding accessible lookup above.

- [ ] **Step 5: Add component-level pipe and ball CSS**

In `src/styles.css`, remove the legacy `.score-card`, `.next-card`, `.star-preview`, `.hud-action-button`, and their mobile overrides. Add:

```css
.game-hud {
  position: relative;
  width: 100%;
  height: 100%;
}

.hud-score {
  position: absolute;
  z-index: 5;
  top: var(--safe-top);
  left: 0;
  display: grid;
  width: calc(50% - 35px);
  height: calc(var(--pipe-mouth-bottom) - var(--safe-top));
  place-items: center;
}

.hud-score strong {
  color: var(--coral-red);
  font-size: clamp(1.25rem, 5vw, 2rem);
  line-height: 1;
}

.pipe-preview {
  position: absolute;
  z-index: 4;
  inset: 0 auto auto 50%;
  width: 70px;
  height: var(--hud-height);
  transform: translateX(-50%);
}

.pipe-preview__stem {
  position: absolute;
  z-index: 2;
  top: 0;
  left: 8px;
  width: 54px;
  height: calc(var(--pipe-mouth-top) + 6px);
  border: 3px solid #176b3c;
  border-top: 0;
  background: linear-gradient(90deg, #31a95d 0 18%, #79e59a 28% 45%, #3fbd69 58% 100%);
}

.pipe-preview__mouth {
  position: absolute;
  z-index: 4;
  top: var(--pipe-mouth-top);
  left: 0;
  width: 70px;
  height: 19px;
  border: 3px solid #176b3c;
  border-radius: 5px;
  background: linear-gradient(90deg, #269b50 0 16%, #86eea5 27% 43%, #47c872 58% 100%);
}

.pipe-preview__ball {
  position: absolute;
  z-index: 3;
  top: calc(var(--pipe-mouth-bottom) - var(--preview-ball-offset));
  left: 50%;
  width: var(--preview-ball-size);
  height: var(--preview-ball-size);
  border: 3px solid rgb(255 255 255 / 90%);
  border-radius: 50%;
  background: color-mix(in srgb, var(--star-fill) 32%, transparent);
  box-shadow:
    inset 5px 5px 8px rgb(255 255 255 / 62%),
    inset -4px -5px 8px color-mix(in srgb, var(--star-accent) 30%, transparent);
  transform: translateX(-50%);
}

.pipe-preview__ball::after {
  position: absolute;
  inset: 16%;
  background: var(--star-fill);
  clip-path: polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 94%, 50% 72%, 21% 94%, 32% 57%, 2% 35%, 39% 35%);
  content: "";
  filter: drop-shadow(0 2px 1px var(--star-accent));
}

.pipe-preview__ball--revealing {
  animation: pipe-preview-reveal 0.5s linear both;
}

@keyframes pipe-preview-reveal {
  from {
    transform: translate(-50%, calc(-1 * var(--preview-ball-size)));
  }
  to {
    transform: translate(-50%, 0);
  }
}

.pipe-preview--empty .pipe-preview__ball {
  visibility: hidden;
}

.pipe-preview__swap {
  position: absolute;
  z-index: 6;
  inset: 0;
  width: 100%;
  height: var(--hud-height);
  padding: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}

.pipe-preview__swap:hover,
.pipe-preview__swap:active {
  filter: none;
  transform: none;
}

.hud-settings-button {
  position: absolute;
  z-index: 5;
  top: calc(var(--pipe-mouth-bottom) - 42px);
  right: 0;
  display: grid;
  width: 42px;
  height: 42px;
  padding: 0;
  place-items: center;
  color: #31572c;
  border: 3px solid rgb(255 255 255 / 75%);
  border-radius: 14px;
  background: linear-gradient(145deg, #ffe57f, #ffc94f);
  box-shadow: 0 5px 0 #d99c3f;
}

.hud-settings-button svg {
  width: 25px;
  height: 25px;
}

@media (prefers-reduced-motion: reduce) {
  .pipe-preview__ball--revealing {
    animation: none;
  }
}
```

- [ ] **Step 6: Run the component suites and build**

Run:

```bash
npm test -- src/components/PipePreview.test.tsx src/components/GameHUD.test.tsx src/App.test.tsx
npm run build
```

Expected: both component files and the app suite PASS, and the production build succeeds.

- [ ] **Step 7: Commit**

```bash
git add src/components/PipePreview.tsx src/components/PipePreview.test.tsx src/components/GameHUD.tsx src/components/GameHUD.test.tsx src/components/SettingsIcon.tsx src/App.tsx src/App.test.tsx src/styles.css
git commit -m "feat: replace next card with pipe preview"
```

---

### Task 3: Trigger reveal animation only for initial and generated stars

**Files:**

- Modify: `src/App.tsx`
- Modify: `src/App.test.tsx`
- Modify: `src/components/PipePreview.tsx`
- Modify: `src/components/PipePreview.test.tsx`

**Interfaces:**

- Consumes: `NextStarUpdateReason` from Task 1
- Consumes: `GameHUDProps.nextRevealId` from Task 2
- Produces: monotonically increasing `nextRevealId`
- Preserves: swaps and preview toggles leave `nextRevealId` unchanged

- [ ] **Step 1: Write failing app tests for animation sequencing**

Update the mocked `GameCanvas` controls in `src/App.test.tsx`:

```tsx
<button
  type="button"
  onClick={() => props.onNextStar({ color: 'sky', tier: 2 }, 'generated')}
>
  test generated next star
</button>
<button
  type="button"
  onClick={() => props.onNextStar({ color: 'grape', tier: 3 }, 'swapped')}
>
  test swapped next star
</button>
```

Add:

```tsx
it('advances the pipe reveal only for initial and generated updates', () => {
  localStorage.setItem(HAS_STARTED_KEY, '1')
  render(<App />)

  act(() => {
    canvasProps.at(-1)?.onNextStar({ color: 'coral', tier: 1 }, 'initial')
  })
  expect(document.querySelector('.pipe-preview__ball')).toHaveAttribute('data-reveal-id', '1')

  fireEvent.click(screen.getByRole('button', { name: 'test generated next star' }))
  expect(document.querySelector('.pipe-preview__ball')).toHaveAttribute('data-reveal-id', '2')

  fireEvent.click(screen.getByRole('button', { name: 'test swapped next star' }))
  expect(document.querySelector('.pipe-preview__ball')).toHaveAttribute('data-reveal-id', '2')
})

it('replays for identical generated stars but not after preview re-enables', () => {
  localStorage.setItem(HAS_STARTED_KEY, '1')
  render(<App />)
  const notifyGenerated = () => act(() => {
    canvasProps.at(-1)?.onNextStar({ color: 'sky', tier: 2 }, 'generated')
  })

  notifyGenerated()
  const firstId = document.querySelector('.pipe-preview__ball')?.getAttribute('data-reveal-id')
  notifyGenerated()
  const secondId = document.querySelector('.pipe-preview__ball')?.getAttribute('data-reveal-id')
  expect(Number(secondId)).toBe(Number(firstId) + 1)

  fireEvent.click(screen.getByRole('button', { name: '设置' }))
  fireEvent.click(screen.getByRole('checkbox', { name: '展示下一个' }))
  fireEvent.click(screen.getByRole('checkbox', { name: '展示下一个' }))
  expect(document.querySelector('.pipe-preview__ball')).toHaveAttribute('data-reveal-id', secondId)
})
```

Update every existing mock call to `props.onNextStar` with an explicit reason.

- [ ] **Step 2: Run the app suite and confirm sequencing fails**

Run:

```bash
npm test -- src/App.test.tsx
```

Expected: FAIL because `App` still passes `nextRevealId={0}` and ignores the reason.

- [ ] **Step 3: Implement the app-level reveal sequence**

In `src/App.tsx`:

```tsx
import type { NextStarUpdateReason } from './game/BubbleStarGame'

const [nextStar, setNextStar] = useState<StarKind>({ color: 'coral', tier: 1 })
const [nextRevealId, setNextRevealId] = useState(0)

const handleNextStar = (star: StarKind, reason: NextStarUpdateReason) => {
  setNextStar(star)
  if (reason !== 'swapped') {
    setNextRevealId(id => id + 1)
  }
}
```

Pass the values:

```tsx
<GameHUD
  displayedScore={Math.max(score, highScore)}
  nextStar={nextStar}
  nextRevealId={nextRevealId}
  showNext={settings.showNext}
  onSwap={() => gameCanvasRef.current?.swapCurrentAndNext()}
  onOpenSettings={() => setSettingsOpen(true)}
/>

<GameCanvas
  // existing props...
  onNextStar={handleNextStar}
/>
```

Do not reset `nextRevealId` on settings changes. A restart creates a controller that reports `initial`, which naturally increments it.

- [ ] **Step 4: Harden `PipePreview` against animation replay on re-enable**

CSS animation may restart when a hidden node becomes visible. Track the last seen reveal ID even while hidden and only apply the class for a new visible ID.

Replace the unconditional animation class in `src/components/PipePreview.tsx` with:

```tsx
import { useEffect, useRef, useState, type CSSProperties } from 'react'

const lastSeenRevealId = useRef(revealId)
const [animatingRevealId, setAnimatingRevealId] = useState<number | null>(null)
useEffect(() => {
  const isNewReveal = revealId !== lastSeenRevealId.current
  lastSeenRevealId.current = revealId
  if (!showNext) {
    setAnimatingRevealId(null)
  } else if (isNewReveal) {
    setAnimatingRevealId(revealId)
  }
}, [revealId, showNext])

const revealing = showNext && animatingRevealId === revealId
```

Render:

```tsx
<span
  key={revealId}
  className={`pipe-preview__ball${revealing ? ' pipe-preview__ball--revealing' : ''}`}
  onAnimationEnd={() => setAnimatingRevealId(null)}
  // existing attributes...
/>
```

- a new visible reveal ID animates;
- a swap with the same ID does not;
- a reveal ID first observed while hidden is marked seen without animation;
- re-enabling with the same ID does not animate.

- [ ] **Step 5: Add focused component transition assertions**

Extend `src/components/PipePreview.test.tsx`:

```tsx
it('animates a new visible reveal id, but not a swap or re-enable', () => {
  const props = {
    nextStar: { color: 'sky', tier: 2 } as const,
    showNext: true,
    revealId: 1,
    onSwap: vi.fn(),
  }
  const view = render(<PipePreview {...props} />)
  expect(view.container.querySelector('.pipe-preview__ball'))
    .not.toHaveClass('pipe-preview__ball--revealing')

  view.rerender(<PipePreview {...props} revealId={2} />)
  expect(view.container.querySelector('.pipe-preview__ball'))
    .toHaveClass('pipe-preview__ball--revealing')

  fireEvent.animationEnd(view.container.querySelector('.pipe-preview__ball')!)
  view.rerender(
    <PipePreview
      {...props}
      nextStar={{ color: 'grape', tier: 3 }}
      revealId={2}
    />,
  )
  expect(view.container.querySelector('.pipe-preview__ball'))
    .not.toHaveClass('pipe-preview__ball--revealing')

  view.rerender(<PipePreview {...props} showNext={false} revealId={3} />)
  view.rerender(<PipePreview {...props} showNext revealId={3} />)
  expect(view.container.querySelector('.pipe-preview__ball'))
    .not.toHaveClass('pipe-preview__ball--revealing')
})
```

- [ ] **Step 6: Run the app and preview suites**

Run:

```bash
npm test -- src/App.test.tsx src/components/PipePreview.test.tsx src/components/GameCanvas.test.tsx
```

Expected: all three files PASS.

- [ ] **Step 7: Commit**

```bash
git add src/App.tsx src/App.test.tsx src/components/PipePreview.tsx src/components/PipePreview.test.tsx
git commit -m "feat: control pipe reveal animation sources"
```

---

### Task 4: Restructure the responsive layout to the physical top edge

**Files:**

- Modify: `index.html`
- Modify: `src/indexMetadata.test.ts`
- Create: `src/styles.test.ts`
- Modify: `src/styles.css`

**Interfaces:**

- Produces CSS variables:
  - `--safe-top`
  - `--pipe-mouth-top`
  - `--pipe-mouth-bottom`
  - `--hud-height`
- Preserves: `.game-slot` size container and `420:640` canvas

- [ ] **Step 1: Write failing viewport and CSS contract tests**

Update `src/indexMetadata.test.ts`:

```ts
expect(indexHtml).toContain(
  '<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">',
)
```

Create `src/styles.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import styles from './styles.css?raw'

describe('playing layout styles', () => {
  it('defines a physical-edge pipe and cutout-aware outlet', () => {
    expect(styles).toContain('--safe-top: env(safe-area-inset-top, 0px)')
    expect(styles).toContain('--pipe-mouth-top: max(31px, calc(var(--safe-top) + 23px))')
    expect(styles).toContain('padding-top: 0')
    expect(styles).toContain('width: 70px')
  })

  it('defines the square aligned settings action', () => {
    expect(styles).toContain('top: calc(var(--pipe-mouth-bottom) - 42px)')
    expect(styles).toContain('width: 42px')
    expect(styles).toContain('height: 42px')
  })

  it('sizes the game from the remaining container while keeping the canvas ratio', () => {
    expect(styles).toContain('grid-template-rows: var(--hud-height) minmax(0, 1fr)')
    expect(styles).toContain('aspect-ratio: 420 / 640')
  })
})
```

- [ ] **Step 2: Run metadata/style tests and confirm they fail**

Run:

```bash
npm test -- src/indexMetadata.test.ts src/styles.test.ts
```

Expected: FAIL because `viewport-fit=cover` and the new layout variables are absent.

- [ ] **Step 3: Enable the physical viewport**

Change `index.html`:

```html
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
```

- [ ] **Step 4: Replace the playing-page grid and padding**

In `src/styles.css`, use:

```css
.page-shell--playing {
  --safe-top: env(safe-area-inset-top, 0px);
  --pipe-mouth-top: max(31px, calc(var(--safe-top) + 23px));
  --pipe-mouth-bottom: calc(var(--pipe-mouth-top) + 19px);
  --hud-height: calc(var(--pipe-mouth-bottom) + 34px);
  height: 100vh;
  overflow: hidden;
  padding: 0 16px 16px;
}

@supports (height: 100dvh) {
  .page-shell--playing {
    height: 100dvh;
  }
}

.page-shell--playing .app-shell {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: var(--hud-height) minmax(0, 1fr);
  width: min(100%, 760px);
  height: 100%;
  margin-inline: auto;
  gap: 0;
}

.hud-region {
  z-index: 2;
  min-width: 0;
  min-height: 0;
}

.game-slot {
  display: grid;
  min-width: 0;
  min-height: 0;
  place-items: center;
  container-type: size;
}
```

Replace the mobile playing padding with:

```css
@media (max-width: 760px) {
  .page-shell--playing {
    padding-top: 0;
    padding-right: max(8px, env(safe-area-inset-right));
    padding-bottom: max(8px, env(safe-area-inset-bottom));
    padding-left: max(8px, env(safe-area-inset-left));
  }

  .page-shell--playing .app-shell {
    width: 100%;
  }
}
```

Remove the obsolete desktop two-column and mobile `56px` HUD row rules.

Keep the existing container-unit `.game-card` formula:

```css
.game-card {
  inline-size: min(100cqw, calc(65.625cqh + 5.5px), 440px);
}

@media (max-width: 760px) {
  .game-card {
    inline-size: min(100cqw, calc(65.625cqh + 3.4375px), 440px);
  }
}
```

Correction after implementation review: the no-container-unit fallback must
derive its width from the measured `.game-slot` content box, not subtract the
full HUD and padding after scaling the viewport. When `1cqw` is unsupported,
`useGameCardFallbackSize` measures the slot and card borders and writes:

```text
min(
  slot content width,
  440px,
  (slot content height - vertical card borders) * 420 / 640
    + horizontal card borders
)
```

The CSS fallback consumes `--game-card-fallback-width`. This preserves the
inner canvas's `420:640` ratio and the border corrections while the playing
grid remains responsible for subtracting the dynamic HUD and bottom safe-area
padding exactly once.

- [ ] **Step 5: Run metadata, style, component, and build checks**

Run:

```bash
npm test -- src/indexMetadata.test.ts src/styles.test.ts src/components/GameHUD.test.tsx src/components/PipePreview.test.tsx
npm run build
```

Expected: all targeted files PASS and Vite builds successfully.

- [ ] **Step 6: Commit**

```bash
git add index.html src/indexMetadata.test.ts src/styles.test.ts src/styles.css
git commit -m "feat: align pipe hud to physical screen edge"
```

---

### Task 5: Keep every waiting star above the danger line

**Files:**

- Create: `src/game/waitingStarLayout.ts`
- Create: `src/game/waitingStarLayout.test.ts`
- Modify: `src/game/BubbleStarGame.ts`
- Modify: `src/game/BubbleStarGame.test.ts`

**Interfaces:**

- Produces: `getWaitingStarY(radius: number, dangerLineY?: number): number`
- Produces constants:
  - `DEFAULT_WAITING_STAR_Y = 70`
  - `WAITING_STAR_VISUAL_CLEARANCE = 2`
- Consumes: `getStarTier(this.currentStar.tier).radius`

- [ ] **Step 1: Write failing pure layout tests**

Create `src/game/waitingStarLayout.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_WAITING_STAR_Y,
  getWaitingStarY,
} from './waitingStarLayout'

describe('getWaitingStarY', () => {
  it.each([
    [24, 70],
    [38, 70],
    [54, 56],
  ])('places radius %s at y=%s', (radius, expected) => {
    expect(getWaitingStarY(radius)).toBe(expected)
  })

  it('keeps the visual edge below a custom danger line', () => {
    const y = getWaitingStarY(54, 100)
    expect(y + 54 + 2).toBeLessThanOrEqual(100)
  })

  it('never moves a fitting star below the default position', () => {
    expect(getWaitingStarY(10)).toBe(DEFAULT_WAITING_STAR_Y)
  })
})
```

- [ ] **Step 2: Run the pure test and confirm it fails**

Run:

```bash
npm test -- src/game/waitingStarLayout.test.ts
```

Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement the pure helper**

Create `src/game/waitingStarLayout.ts`:

```ts
export const DEFAULT_WAITING_STAR_Y = 70
export const WAITING_STAR_VISUAL_CLEARANCE = 2

export const getWaitingStarY = (
  radius: number,
  dangerLineY = 112,
): number => Math.min(
  DEFAULT_WAITING_STAR_Y,
  dangerLineY - radius - WAITING_STAR_VISUAL_CLEARANCE,
)
```

- [ ] **Step 4: Write failing controller integration tests**

Add to `src/game/BubbleStarGame.test.ts`:

```ts
it('spawns a tier-three waiting star above the danger line', () => {
  vi.spyOn(Math, 'random')
    .mockReturnValueOnce(0)
    .mockReturnValueOnce(0.95)
    .mockReturnValue(0)
  vi.spyOn(performance, 'now').mockReturnValue(1_000)
  const { game } = startGame()

  game.dropAt(210)

  expect(matter.api.Bodies.circle).toHaveBeenLastCalledWith(
    210,
    56,
    54,
    expect.any(Object),
  )
  game.destroy()
})

it('draws the tier-three preview and guide from the adjusted y position', () => {
  let animationFrame: FrameRequestCallback | undefined
  vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
    animationFrame = callback
    return 41
  }))
  vi.spyOn(Math, 'random')
    .mockReturnValueOnce(0)
    .mockReturnValueOnce(0.95)
    .mockReturnValue(0)
  const { context, game } = startGame({ draw: true })

  animationFrame?.(16)

  expect(drawing.drawBubbleStar).toHaveBeenCalledWith(
    context,
    210,
    56,
    { color: 'coral', tier: 3 },
    0,
    0.78,
  )
  expect(context?.moveTo).toHaveBeenCalledWith(210, 118)
  game.destroy()
})
```

Keep existing horizontal-coordinate assertions unchanged.

- [ ] **Step 5: Use one dynamic waiting Y everywhere**

In `src/game/BubbleStarGame.ts`:

```ts
import { getWaitingStarY } from './waitingStarLayout'

private waitingStarY(): number {
  return getWaitingStarY(getStarTier(this.currentStar.tier).radius, DANGER_LINE_Y)
}
```

Replace the three uses of `PREVIEW_Y`:

```ts
// commitDrop()
const waitingY = this.waitingStarY()
const dropped = this.spawnStar(this.currentStar, this.previewX, waitingY, now)

// draw()
if (!this.gameOver) {
  drawBubbleStar(
    context,
    this.previewX,
    this.waitingStarY(),
    this.currentStar,
    0,
    0.78,
  )
}

// drawGuide()
const waitingY = this.waitingStarY()
context.moveTo(
  this.previewX,
  waitingY + getStarTier(this.currentStar.tier).radius + 8,
)
```

Delete `PREVIEW_Y`. Do not change `clampForRadius`, `updatePreview`, or the horizontal body coordinate.

- [ ] **Step 6: Run waiting, controller, and rules regression tests**

Run:

```bash
npm test -- src/game/waitingStarLayout.test.ts src/game/BubbleStarGame.test.ts src/game/gameRules.test.ts
```

Expected: all targeted files PASS, including existing edge-aiming assertions.

- [ ] **Step 7: Commit**

```bash
git add src/game/waitingStarLayout.ts src/game/waitingStarLayout.test.ts src/game/BubbleStarGame.ts src/game/BubbleStarGame.test.ts
git commit -m "fix: keep waiting stars above danger line"
```

---

### Task 6: Final regression and browser acceptance

**Files:**

- Modify only if verification exposes a defect in an already scoped file.
- Do not commit generated `dist`, screenshots, Chrome profiles, or `.superpowers` browser artifacts.

**Interfaces:**

- Verifies the complete behavior from Tasks 1–5.

- [ ] **Step 1: Run the complete automated suite**

Run:

```bash
npm test
```

Expected: all test files PASS with no unhandled errors or duplicate-worktree collection.

- [ ] **Step 2: Run production build and diff checks**

Run:

```bash
npm run build
git diff --check
git status --short --branch
```

Expected:

- TypeScript and Vite build successfully.
- `git diff --check` prints no errors.
- Only intentional task changes are tracked; the pre-existing `resume` remains untouched.

- [ ] **Step 3: Start the LAN-safe development server**

Run:

```bash
npm run dev:lan
```

Expected: Vite reports `http://127.0.0.1:5173/`. Keep the process alive for browser checks.

- [ ] **Step 4: Verify five target viewports**

Use Chromium device emulation and inspect:

| Viewport |   DPR |
| -------- | ----: |
| 390×844  |     3 |
| 393×852  |     3 |
| 412×915  | 2.625 |
| 768×1024 |     2 |
| 1440×900 |     1 |

At each viewport verify:

```text
document.documentElement.scrollWidth <= window.innerWidth
document.documentElement.scrollHeight <= window.innerHeight
canvas.getBoundingClientRect().width / canvas.getBoundingClientRect().height ≈ 420 / 640
.pipe-preview__stem.getBoundingClientRect().top === 0
.pipe-preview__mouth.getBoundingClientRect().width === 70
.hud-settings-button.getBoundingClientRect().width === 42
.hud-settings-button.getBoundingClientRect().height === 42
abs(settings.bottom - mouth.bottom) < 1
```

Also visually confirm:

- numeric score is centered in the left blank region;
- outlet is full and has no shadow/recess;
- tier one/two/three balls render at `30/40/50px`;
- each ball rests approximately two-thirds exposed;
- generated balls reveal in 0.5 seconds;
- swapping updates immediately without animation;
- disabling preview leaves an empty pipe and disables swapping;
- tier-three waiting star stays above the orange danger line.

- [ ] **Step 5: Simulate a top cutout**

In browser devtools, temporarily set:

```css
.page-shell--playing {
  --safe-top: 59px;
}
```

Verify:

- pipe stem still begins at physical `y=0`;
- the simulated cutout region may cover the stem;
- a body segment remains visible below `59px`;
- the complete outlet is below the cutout;
- settings top is at or below `59px`;
- settings bottom remains aligned with outlet bottom;
- the page still has no scrollbar and the game ratio remains fixed.

Remove the temporary override before final screenshots.

- [ ] **Step 6: Verify reduced motion**

Emulate `prefers-reduced-motion: reduce`, generate a new next star, and confirm the ball appears directly at its final position without a translate animation.

- [ ] **Step 7: Record the real-device limitation**

In the handoff, state that real iPhone/Android notch, dynamic-island, or hole-punch occlusion still needs device smoke testing. Desktop safe-area simulation is not hardware proof.

- [ ] **Step 8: Commit any scoped verification fix, otherwise leave HEAD unchanged**

If verification required a fix, repeat the relevant targeted test first, then:

```bash
git add <only the scoped files changed by the fix>
git commit -m "fix: harden pipe hud acceptance"
```

If no fix was required, do not create an empty commit.

## Plan Self-Review

- Spec coverage: HUD layout, numeric score, pipe visuals, three preview sizes, animation sources, hidden behavior, physical-edge/cutout layout, settings alignment, responsive ratio, waiting-star clearance, high-DPR checks, and real-device limitations each map to a task.
- Placeholder scan: no placeholder markers, deferred implementation notes, or undefined neighboring interfaces remain.
- Type consistency: `NextStarUpdateReason`, `nextRevealId`, `PipePreviewProps`, and `getWaitingStarY` use the same names and signatures in producing and consuming tasks.
