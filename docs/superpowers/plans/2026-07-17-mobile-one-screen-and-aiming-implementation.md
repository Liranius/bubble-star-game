# Mobile One-Screen Game Layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 增加每次刷新出现的开屏页，让游戏主体在主流手机竖屏中以固定 420:640 比例一屏展示，并明确显示下一气泡的“小 / 中 / 大”阶级，同时修正左右靠边瞄准。

**Architecture:** `App` 用不持久化的 `intro / playing` 状态控制是否挂载游戏；`GameHUD` 负责阶级角标；CSS size container 负责固定比例的视口内缩放。`usePhoneLandscape` 只识别粗指针短横屏，`GameCanvas` 将暂停状态转给 `BubbleStarGame`，控制器以扣除暂停时长的逻辑时间统一驱动物理、危险线和视觉效果。

**Tech Stack:** React、TypeScript、Vite、Matter.js、Vitest、Testing Library、CSS Container Query Units、Pointer Events、matchMedia、ResizeObserver

## Global Constraints

- 每次页面首次加载或刷新都显示开屏；“再玩一次”不得返回开屏。
- 开屏期间不得挂载 `GameCanvas` 或创建 Matter.js 世界。
- 手机竖屏最低验收尺寸为 `360×640`；游戏页不得产生纵向或横向滚动条。
- 棋盘内容和 Matter.js 世界始终保持 `420×640` 与 `420:640`，只允许等比显示缩放。
- 手机横屏判定固定为 `(orientation: landscape) and (pointer: coarse) and (max-height: 500px)`；横屏必须暂停，平板和桌面不得被误拦截。
- 暂停期间 Matter、450ms 投放冷却、700ms 出生保护、1500ms 危险线、粒子、扩散环和后继缩放均不得推进。
- 下一星星角标固定为一阶“小”、二阶“中”、三阶“大”；手机直径固定为 `28 / 36 / 44px`。
- 左右可达圆心边界固定为 `radius` 与 `420-radius`；不得再加入 `WALL_THICKNESS / 2`。
- 五色、三阶概率、半径、分数、合成、三阶清除、最高分键、音频和物理常量保持不变。
- 平板和桌面可自适应双栏；普通网页不调用不可靠的系统方向锁 API。
- 设计基线：`docs/superpowers/specs/2026-07-17-mobile-one-screen-and-aiming-design.md`。

## File Map

- Create `src/components/IntroScreen.tsx`: 纯开屏内容与开始按钮。
- Create `src/components/IntroScreen.test.tsx`: 开屏语义与开始回调。
- Create `src/components/OrientationGate.tsx`: 手机横屏覆盖提示。
- Create `src/hooks/usePhoneLandscape.ts`: 封装媒体查询订阅。
- Create `src/hooks/usePhoneLandscape.test.tsx`: 媒体查询初值、切换和清理。
- Modify `src/App.tsx`: `intro / playing`、方向门禁、游戏页结构。
- Modify `src/App.test.tsx`: 开屏、开始、重开和横屏状态流。
- Modify `src/components/GameHUD.tsx`: 小/中/大角标与预览尺寸变量。
- Modify `src/components/GameHUD.test.tsx`: 三阶 presentation 与无障碍名称。
- Modify `src/components/GameCanvas.tsx`: 新增 `paused` 窄适配属性。
- Modify `src/components/GameCanvas.test.tsx`: 暂停转发且不重建实例。
- Modify `src/game/BubbleStarGame.ts`: 逻辑时间、暂停和统一水平边界。
- Modify `src/game/BubbleStarGame.test.ts`: 暂停时间与一至三阶边界。
- Modify `src/styles.css`: 开屏、紧凑 HUD、size container、方向门禁和视口适配。

---

### Task 1: 开屏页与游戏挂载状态

**Files:**

- Create: `src/components/IntroScreen.tsx`
- Create: `src/components/IntroScreen.test.tsx`
- Modify: `src/App.tsx`
- Modify: `src/App.test.tsx`

**Interfaces:**

- Produces: `IntroScreen({ onStart }: { onStart: () => void })`.
- Produces: `AppScreen = 'intro' | 'playing'` internal state.
- Preserves: existing score, high-score, game-over, restart and mute behavior after entering `playing`.

- [ ] **Step 1: 写开屏组件失败测试**

Create `src/components/IntroScreen.test.tsx`:

```tsx
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { IntroScreen } from './IntroScreen'

describe('IntroScreen', () => {
  it('presents the game instructions and starts once', () => {
    const onStart = vi.fn()
    render(<IntroScreen onStart={onStart} />)

    expect(screen.getByRole('heading', { name: '气泡星星' })).toBeInTheDocument()
    expect(screen.getByText('星光碰碰乐')).toBeInTheDocument()
    expect(screen.getByText('移动位置，点击投放，同色同阶星星即可合成')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '开始游戏' }))
    expect(onStart).toHaveBeenCalledOnce()
  })
})
```

- [ ] **Step 2: 运行组件测试确认 RED**

Run: `npm test -- src/components/IntroScreen.test.tsx`

Expected: FAIL，无法解析 `./IntroScreen`。

- [ ] **Step 3: 实现纯开屏组件**

Create `src/components/IntroScreen.tsx`:

```tsx
export interface IntroScreenProps {
  onStart: () => void
}

export function IntroScreen({ onStart }: IntroScreenProps) {
  return (
    <section className="intro-screen" aria-labelledby="intro-title">
      <p className="intro-screen__eyebrow">星光碰碰乐</p>
      <h1 id="intro-title">气泡星星</h1>
      <p className="intro-screen__instructions">
        移动位置，点击投放，同色同阶星星即可合成
      </p>
      <button className="intro-screen__start" type="button" onClick={onStart}>
        开始游戏
      </button>
    </section>
  )
}
```

- [ ] **Step 4: 写 App 挂载状态失败测试**

Update the `GameCanvas` mock in `src/App.test.tsx` unchanged, then add a helper and tests:

```tsx
const enterGame = () => {
  fireEvent.click(screen.getByRole('button', { name: '开始游戏' }))
}

it('does not mount the game until the intro starts it', () => {
  render(<App />)

  expect(screen.getByRole('heading', { name: '气泡星星' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '开始游戏' })).toBeInTheDocument()
  expect(canvasProps).toHaveLength(0)

  enterGame()

  expect(screen.queryByRole('button', { name: '开始游戏' })).not.toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: '气泡星星' })).not.toBeInTheDocument()
  expect(canvasProps).toHaveLength(1)
})

it('restarts inside the game without returning to the intro', () => {
  render(<App />)
  enterGame()
  fireEvent.click(screen.getByRole('button', { name: '结束' }))
  fireEvent.click(screen.getByRole('button', { name: '再玩一次' }))

  expect(screen.queryByRole('button', { name: '开始游戏' })).not.toBeInTheDocument()
  expect(canvasProps.at(-1)?.restartKey).toBe(1)
})
```

At the beginning of the existing score, record, game-over modal and restart tests, call `enterGame()` immediately after `render(<App />)`. In `shows the bubble star theme...`, keep these assertions before entering, then call `enterGame()` before querying “珊瑚红 · 一阶” or any mocked game button:

```tsx
expect(screen.getByRole('heading', { name: '气泡星星' })).toBeInTheDocument()
expect(screen.getByText('星光碰碰乐')).toBeInTheDocument()
expect(screen.getByText('移动位置，点击投放，同色同阶星星即可合成')).toBeInTheDocument()
expect(document.body).not.toHaveTextContent(/水果|大西瓜/)
enterGame()
expect(screen.getByText('珊瑚红 · 一阶')).toBeInTheDocument()
```

In `isolates the HUD and game background while the modal is open`, remove the old in-game heading lookup and assertion because the heading now belongs only to the unmounted intro. Keep the mute-button and end-button inert assertions:

```tsx
render(<App />)
enterGame()
const muteButton = screen.getByRole('button', { name: '关闭声音' })
const endButton = screen.getByRole('button', { name: '结束' })

fireEvent.click(endButton)

expect(muteButton.closest('[inert]')).not.toBeNull()
expect(endButton.closest('[inert]')).not.toBeNull()
expect(screen.queryByRole('button', { name: '关闭声音' })).not.toBeInTheDocument()
expect(screen.queryByRole('button', { name: '结束' })).not.toBeInTheDocument()
```

- [ ] **Step 5: 运行 App 测试确认 RED**

Run: `npm test -- src/App.test.tsx`

Expected: FAIL，`GameCanvas` 仍在首次渲染时挂载，且没有“开始游戏”按钮。

- [ ] **Step 6: 实现 App 页面状态和游戏结构**

Modify `src/App.tsx`:

```tsx
import { useRef, useState } from 'react'
import { GameCanvas } from './components/GameCanvas'
import { GameHUD } from './components/GameHUD'
import { GameOverDialog } from './components/GameOverDialog'
import { IntroScreen } from './components/IntroScreen'
import { readHighScore, writeHighScore } from './game/scoreStorage'
import type { StarKind } from './game/starConfig'

type AppScreen = 'intro' | 'playing'

export function App() {
  const [screen, setScreen] = useState<AppScreen>('intro')
  const [score, setScore] = useState(0)
  const scoreRef = useRef(0)
  const [highScore, setHighScore] = useState(readHighScore)
  const [nextStar, setNextStar] = useState<StarKind>({ color: 'coral', tier: 1 })
  const [gameOver, setGameOver] = useState(false)
  const [muted, setMuted] = useState(false)
  const [restartKey, setRestartKey] = useState(0)

  const handleScore = (delta: number) => {
    scoreRef.current += delta
    setScore((currentScore) => currentScore + delta)
  }

  const handleGameOver = () => {
    const nextHighScore = Math.max(scoreRef.current, highScore)
    if (nextHighScore > highScore) {
      writeHighScore(nextHighScore)
      setHighScore(nextHighScore)
    }
    setGameOver(true)
  }

  const handleRestart = () => {
    scoreRef.current = 0
    setScore(0)
    setGameOver(false)
    setRestartKey((key) => key + 1)
  }

  if (screen === 'intro') {
    return (
      <main className="page-shell page-shell--intro">
        <IntroScreen onStart={() => setScreen('playing')} />
      </main>
    )
  }

  return (
    <main className="page-shell page-shell--playing">
      <div className="app-shell">
        <div className="hud-region" inert={gameOver} aria-hidden={gameOver || undefined}>
          <GameHUD
            score={score}
            highScore={highScore}
            nextStar={nextStar}
            muted={muted}
            onToggleMuted={() => setMuted((isMuted) => !isMuted)}
          />
        </div>
        <div className="game-slot">
          <div className="game-card">
            <div className="game-surface" inert={gameOver} aria-hidden={gameOver || undefined}>
              <GameCanvas
                restartKey={restartKey}
                muted={muted}
                paused={false}
                onScore={handleScore}
                onNextStar={setNextStar}
                onGameOver={handleGameOver}
              />
            </div>
            {gameOver && (
              <GameOverDialog score={score} highScore={highScore} onRestart={handleRestart} />
            )}
          </div>
        </div>
      </div>
    </main>
  )
}
```

Task 4 will replace the staged `paused={false}` value with the orientation state. Add `paused: boolean` to `GameCanvasProps` in this task, but do not call a controller pause method yet:

```ts
export interface GameCanvasProps {
  restartKey: number
  muted: boolean
  paused: boolean
  onScore: (delta: number) => void
  onNextStar: (star: StarKind) => void
  onGameOver: () => void
}
```

Update every direct `<GameCanvas>` test render to pass `paused={false}` so this task builds independently.

- [ ] **Step 7: 验证并提交**

Run: `npm test -- src/components/IntroScreen.test.tsx src/App.test.tsx src/components/GameCanvas.test.tsx`

Expected: PASS，开屏与既有游戏状态测试全部通过。

Run: `npm test && npm run build`

Expected: 全量测试与生产构建 PASS。

```bash
git add src/components/IntroScreen.* src/App.* src/components/GameCanvas.*
git commit -m "feat: add bubble star intro screen"
```

---

### Task 2: 小中大阶级角标

**Files:**

- Modify: `src/components/GameHUD.tsx`
- Modify: `src/components/GameHUD.test.tsx`
- Modify: `src/styles.css`

**Interfaces:**

- Consumes: `StarTier`, `getStarName(nextStar)`.
- Produces: CSS variables `--bubble-size` and `--mobile-bubble-size`.
- Produces: `.star-preview__tier` visible text and accessible preview name with size semantic.

- [ ] **Step 1: 写三阶 presentation 失败测试**

Replace `src/components/GameHUD.test.tsx` with parameterized coverage while preserving the fruit-variable regression assertion:

```tsx
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { GameHUD } from './GameHUD'

describe('GameHUD', () => {
  it.each([
    [1, '小', '28px', '24px'],
    [2, '中', '36px', '38px'],
    [3, '大', '44px', '54px'],
  ] as const)('shows tier %s as %s', (tier, label, mobileSize, desktopSize) => {
    render(
      <GameHUD
        score={0}
        highScore={0}
        nextStar={{ color: 'grape', tier }}
        muted={false}
        onToggleMuted={vi.fn()}
      />,
    )

    const preview = screen.getByRole('img', {
      name: `下一个：葡萄紫 · ${['', '一阶', '二阶', '三阶'][tier]}（${label}）`,
    })
    expect(preview).toHaveAttribute('data-tier', String(tier))
    expect(preview).toHaveStyle({
      '--bubble-size': desktopSize,
      '--mobile-bubble-size': mobileSize,
    })
    expect(screen.getByText(label)).toHaveClass('star-preview__tier')
    expect(preview).not.toHaveStyle({ '--fruit-color': '#a779e9' })
  })
})
```

- [ ] **Step 2: 运行 HUD 测试确认 RED**

Run: `npm test -- src/components/GameHUD.test.tsx`

Expected: FAIL，缺少带尺寸语义的名称、角标和 `--mobile-bubble-size`。

- [ ] **Step 3: 实现阶级 presentation**

Modify `src/components/GameHUD.tsx`:

```tsx
const TIER_PRESENTATION = {
  1: { label: '小', mobileSize: 28 },
  2: { label: '中', mobileSize: 36 },
  3: { label: '大', mobileSize: 44 },
} as const

export function GameHUD(props: GameHUDProps) {
  const { score, highScore, nextStar, muted, onToggleMuted } = props
  const nextColor = getStarColor(nextStar.color)
  const nextTier = getStarTier(nextStar.tier)
  const presentation = TIER_PRESENTATION[nextStar.tier]
  const name = getStarName(nextStar)
  const previewStyle = {
    '--star-fill': nextColor.fill,
    '--star-accent': nextColor.accent,
    '--bubble-size': `${nextTier.radius}px`,
    '--mobile-bubble-size': `${presentation.mobileSize}px`,
  } as CSSProperties

  return (
    <aside className="game-hud" aria-label="游戏信息">
      <div className="score-card">
        <span>当前分数</span>
        <strong>{score}</strong>
      </div>
      <div className="score-card score-card--record">
        <span>最高纪录</span>
        <strong>{highScore}</strong>
      </div>
      <div className="next-card">
        <span>下一个</span>
        <div
          className="star-preview"
          data-tier={nextStar.tier}
          style={previewStyle}
          role="img"
          aria-label={`下一个：${name}（${presentation.label}）`}
        >
          <span className="star-preview__tier" aria-hidden="true">
            {presentation.label}
          </span>
        </div>
        <strong>{name}</strong>
      </div>
      <button
        className="sound-button"
        type="button"
        aria-label={muted ? '开启声音' : '关闭声音'}
        aria-pressed={muted}
        onClick={onToggleMuted}
      >
        <span aria-hidden="true">{muted ? '🔇' : '🔊'}</span>
        <span className="sound-button__label">
          {muted ? '声音已关' : '声音已开'}
        </span>
      </button>
    </aside>
  )
}
```

Add to `src/styles.css` next to `.star-preview`:

```css
.star-preview__tier {
  position: absolute;
  z-index: 1;
  top: -8px;
  right: -10px;
  min-width: 24px;
  padding: 2px 5px;
  border: 2px solid var(--paper);
  border-radius: 999px;
  color: var(--paper);
  background: var(--coral-red);
  font-size: 0.68rem;
  font-weight: 900;
  line-height: 1.2;
  text-align: center;
  box-shadow: 0 2px 0 rgb(40 51 95 / 18%);
}
```

Task 5 will switch mobile `.star-preview` width to `--mobile-bubble-size`.

- [ ] **Step 4: 验证并提交**

Run: `npm test -- src/components/GameHUD.test.tsx src/App.test.tsx`

Expected: PASS，三档角标、尺寸和 App 消费者通过。

Run: `npm test && npm run build`

Expected: 全量测试与生产构建 PASS。

```bash
git add src/components/GameHUD.* src/styles.css
git commit -m "feat: label next star sizes"
```

---

### Task 3: 统一靠边瞄准与物理边界

**Files:**

- Modify: `src/game/BubbleStarGame.ts`
- Modify: `src/game/BubbleStarGame.test.ts`

**Interfaces:**

- Preserves: `dropAt(clientX)` and merged-successor clamping.
- Changes: horizontal center clamp to `[radius, DESIGN_WIDTH - radius]`.

- [ ] **Step 1: 写三阶左右边界失败测试**

Add to `src/game/BubbleStarGame.test.ts`. Each case creates a fresh controller so the two constructor-time random stars are deterministic:

```ts
it.each([
  [0.1, 24],
  [0.7, 38],
  [0.95, 54],
] as const)('clamps tier random %s to the left wall', (tierRandom, radius) => {
  vi.spyOn(Math, 'random')
    .mockReturnValueOnce(0)
    .mockReturnValueOnce(tierRandom)
    .mockReturnValue(0)
  vi.spyOn(performance, 'now').mockReturnValue(1_000)
  const { game } = startGame()

  game.dropAt(-1_000)
  expect(matter.api.Bodies.circle).toHaveBeenLastCalledWith(radius, 70, radius, expect.any(Object))
  game.destroy()
})

it.each([
  [0.1, 24],
  [0.7, 38],
  [0.95, 54],
] as const)('clamps tier random %s to the right wall', (tierRandom, radius) => {
  vi.spyOn(Math, 'random')
    .mockReturnValueOnce(0)
    .mockReturnValueOnce(tierRandom)
    .mockReturnValue(0)
  vi.spyOn(performance, 'now').mockReturnValue(1_000)
  const { game } = startGame()

  game.dropAt(1_000)
  expect(matter.api.Bodies.circle).toHaveBeenLastCalledWith(
    420 - radius,
    70,
    radius,
    expect.any(Object),
  )
  game.destroy()
})
```

Do not add a public test-only clamp method.

- [ ] **Step 2: 运行边界测试确认 RED**

Run: `npm test -- src/game/BubbleStarGame.test.ts`

Expected: FAIL；旧一阶左右边界为 36/384，而不是 24/396，二、三阶同样多 12px 空隙。

- [ ] **Step 3: 最小修正统一 clamp**

Modify only `clampForRadius` in `src/game/BubbleStarGame.ts`:

```ts
private clampForRadius(x: number, radius: number): number {
  return Math.min(DESIGN_WIDTH - radius, Math.max(radius, x))
}
```

Update the existing near-wall merge expectation from x=50 to x=38 for a tier-two successor, while keeping its ring at contact x=10:

```ts
expect(drawing.drawBubbleStar).toHaveBeenCalledWith(
  context,
  38,
  220,
  { color: 'sky', tier: 2 },
  0,
  1,
  expect.any(Number),
)
```

- [ ] **Step 4: 验证并提交**

Run: `npm test -- src/game/BubbleStarGame.test.ts`

Expected: 所有坐标映射、靠墙后继、合成和清除测试 PASS。

Run: `npm test && npm run build`

Expected: 全量测试与生产构建 PASS。

```bash
git add src/game/BubbleStarGame.*
git commit -m "fix: align aiming with physical walls"
```

---

### Task 4: 手机横屏门禁与逻辑时间暂停

**Files:**

- Create: `src/hooks/usePhoneLandscape.ts`
- Create: `src/hooks/usePhoneLandscape.test.tsx`
- Create: `src/components/OrientationGate.tsx`
- Modify: `src/App.tsx`
- Modify: `src/App.test.tsx`
- Modify: `src/components/GameCanvas.tsx`
- Modify: `src/components/GameCanvas.test.tsx`
- Modify: `src/game/BubbleStarGame.ts`
- Modify: `src/game/BubbleStarGame.test.ts`

**Interfaces:**

- Produces: `PHONE_LANDSCAPE_QUERY` and `usePhoneLandscape(): boolean`.
- Produces: `<OrientationGate />`.
- Changes: `GameCanvasProps.paused: boolean` becomes active and calls `BubbleStarGame.setPaused(paused)`.
- Produces: `BubbleStarGame.setPaused(paused: boolean): void`.

- [ ] **Step 1: 写方向 hook 失败测试**

Create `src/hooks/usePhoneLandscape.test.tsx`:

```tsx
import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PHONE_LANDSCAPE_QUERY, usePhoneLandscape } from './usePhoneLandscape'

describe('usePhoneLandscape', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('tracks the exact phone-landscape media query and removes its listener', () => {
    let matches = false
    const listeners = new Set<(event: MediaQueryListEvent) => void>()
    const media = {
      get matches() { return matches },
      media: PHONE_LANDSCAPE_QUERY,
      addEventListener: vi.fn((_name: string, listener: (event: MediaQueryListEvent) => void) => listeners.add(listener)),
      removeEventListener: vi.fn((_name: string, listener: (event: MediaQueryListEvent) => void) => listeners.delete(listener)),
    } as unknown as MediaQueryList
    const matchMedia = vi.fn(() => media)
    vi.stubGlobal('matchMedia', matchMedia)

    const view = renderHook(() => usePhoneLandscape())
    expect(matchMedia).toHaveBeenCalledWith('(orientation: landscape) and (pointer: coarse) and (max-height: 500px)')
    expect(view.result.current).toBe(false)

    act(() => {
      matches = true
      listeners.forEach(listener => listener({ matches: true } as MediaQueryListEvent))
    })
    expect(view.result.current).toBe(true)

    view.unmount()
    expect(media.removeEventListener).toHaveBeenCalledOnce()
  })
})
```

- [ ] **Step 2: 运行 hook 测试确认 RED**

Run: `npm test -- src/hooks/usePhoneLandscape.test.tsx`

Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现媒体查询 hook 与提示组件**

Create `src/hooks/usePhoneLandscape.ts`:

```ts
import { useEffect, useState } from 'react'

export const PHONE_LANDSCAPE_QUERY =
  '(orientation: landscape) and (pointer: coarse) and (max-height: 500px)'

const readMatch = () =>
  typeof matchMedia === 'function' && matchMedia(PHONE_LANDSCAPE_QUERY).matches

export function usePhoneLandscape(): boolean {
  const [matches, setMatches] = useState(readMatch)

  useEffect(() => {
    if (typeof matchMedia !== 'function') return
    const media = matchMedia(PHONE_LANDSCAPE_QUERY)
    const update = (event: MediaQueryListEvent) => setMatches(event.matches)
    setMatches(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  return matches
}
```

Create `src/components/OrientationGate.tsx`:

```tsx
export function OrientationGate() {
  return (
    <div className="orientation-gate" role="status" aria-live="polite">
      <span className="orientation-gate__icon" aria-hidden="true">↻</span>
      <strong>请旋转手机至竖屏</strong>
      <span>游戏已暂停，转回竖屏后继续</span>
    </div>
  )
}
```

- [ ] **Step 4: 写控制器逻辑时间失败测试**

First add a reusable draw context and change the local helper so tests can inspect game-over callbacks and opt into canvas drawing:

```ts
const drawingContext = () => ({
  arc: vi.fn(),
  beginPath: vi.fn(),
  clearRect: vi.fn(),
  closePath: vi.fn(),
  fill: vi.fn(),
  fillRect: vi.fn(),
  lineTo: vi.fn(),
  moveTo: vi.fn(),
  restore: vi.fn(),
  rotate: vi.fn(),
  save: vi.fn(),
  scale: vi.fn(),
  setLineDash: vi.fn(),
  setTransform: vi.fn(),
  stroke: vi.fn(),
  translate: vi.fn(),
}) as unknown as CanvasRenderingContext2D

const startGame = ({
  onScore = vi.fn(),
  onGameOver = vi.fn(),
  draw = false,
}: {
  onScore?: ReturnType<typeof vi.fn>
  onGameOver?: ReturnType<typeof vi.fn>
  draw?: boolean
} = {}) => {
  const canvas = document.createElement('canvas')
  vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(canvasRect())
  vi.spyOn(canvas, 'getContext').mockReturnValue(draw ? drawingContext() : null)
  const game = new BubbleStarGame(canvas, {
    muted: true,
    onScore,
    onNextStar: vi.fn(),
    onGameOver,
  })
  game.start()
  return { game, onScore, onGameOver }
}
```

Then add to `src/game/BubbleStarGame.test.ts`:

```ts
it('freezes physics and game time while paused, then resumes without a time jump', () => {
  let animationFrame: FrameRequestCallback | undefined
  let realNow = 1_000
  vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
    animationFrame = callback
    return 41
  }))
  vi.spyOn(performance, 'now').mockImplementation(() => realNow)
  const { game } = startGame()

  animationFrame?.(1_000)
  const updatesBeforePause = matter.api.Engine.update.mock.calls.length
  realNow = 2_000
  game.setPaused(true)
  realNow = 12_000
  animationFrame?.(12_000)
  expect(matter.api.Engine.update).toHaveBeenCalledTimes(updatesBeforePause)

  const circlesBeforePausedDrop = matter.api.Bodies.circle.mock.calls.length
  game.dropAt(210)
  expect(matter.api.Bodies.circle).toHaveBeenCalledTimes(circlesBeforePausedDrop)

  game.setPaused(false)
  realNow = 12_016
  animationFrame?.(12_016)
  expect(matter.api.Engine.update).toHaveBeenLastCalledWith(expect.anything(), 1000 / 60)
  game.destroy()
})

it('freezes successor animation progress throughout a long pause', () => {
  let animationFrame: FrameRequestCallback | undefined
  let realNow = 1_000
  vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
    animationFrame = callback
    return 41
  }))
  vi.spyOn(performance, 'now').mockImplementation(() => realNow)
  const { game } = startGame({ draw: true })
  const first = starBody(101, 180, { color: 'sky', tier: 1 })
  const second = starBody(102, 220, { color: 'sky', tier: 1 })
  matter.state.collisionHandler?.({ pairs: [{ bodyA: first, bodyB: second }] })

  realNow = 1_050
  animationFrame?.(1_050)
  const beforePause = drawing.drawBubbleStar.mock.calls.find(
    call => call[1] === 200 && call[2] === 220,
  )?.[6]
  drawing.drawBubbleStar.mockClear()
  game.setPaused(true)

  realNow = 5_000
  animationFrame?.(5_000)
  const duringPause = drawing.drawBubbleStar.mock.calls.find(
    call => call[1] === 200 && call[2] === 220,
  )?.[6]
  expect(duringPause).toBe(beforePause)

  game.setPaused(false)
  drawing.drawBubbleStar.mockClear()
  realNow = 5_190
  animationFrame?.(5_190)
  const afterResume = drawing.drawBubbleStar.mock.calls.find(
    call => call[1] === 200 && call[2] === 220,
  )?.[6]
  expect(afterResume).toBe(1)
  game.destroy()
})

it('excludes paused real time from the danger threshold', () => {
  let animationFrame: FrameRequestCallback | undefined
  let realNow = 1_000
  vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
    animationFrame = callback
    return 41
  }))
  vi.spyOn(performance, 'now').mockImplementation(() => realNow)
  const { game, onGameOver } = startGame()
  const engine = matter.api.Engine.create.mock.results.at(-1)?.value as {
    world: { bodies: unknown[] }
  }
  const dangerBody = starBody(301, 210, { color: 'coral', tier: 1 })
  dangerBody.position.y = 100
  dangerBody.plugin.game.bornAt = 0
  engine.world.bodies.push(dangerBody)

  animationFrame?.(1_000)
  realNow = 1_100
  game.setPaused(true)
  realNow = 5_000
  animationFrame?.(5_000)
  expect(onGameOver).not.toHaveBeenCalled()

  game.setPaused(false)
  realNow = 6_399
  animationFrame?.(6_399)
  expect(onGameOver).not.toHaveBeenCalled()
  realNow = 6_401
  animationFrame?.(6_401)
  expect(onGameOver).toHaveBeenCalledOnce()
  game.destroy()
})
```

- [ ] **Step 5: 运行控制器测试确认 RED**

Run: `npm test -- src/game/BubbleStarGame.test.ts`

Expected: FAIL，`setPaused` 不存在，暂停期间 Engine 仍更新。

- [ ] **Step 6: 实现逻辑时间与 setPaused**

Modify `src/game/BubbleStarGame.ts` fields:

```ts
private paused = false
private pauseStartedAt: number | null = null
private totalPausedMs = 0
```

Add methods:

```ts
setPaused(paused: boolean): void {
  if (this.destroyed || this.paused === paused) return
  const now = performance.now()
  if (paused) {
    this.paused = true
    this.pauseStartedAt = now
    return
  }

  if (this.pauseStartedAt !== null) {
    this.totalPausedMs += Math.max(0, now - this.pauseStartedAt)
  }
  this.pauseStartedAt = null
  this.paused = false
  this.lastFrameAt = null
}

private gameNow(realNow = performance.now()): number {
  const activePause = this.pauseStartedAt === null ? 0 : Math.max(0, realNow - this.pauseStartedAt)
  return realNow - this.totalPausedMs - activePause
}
```

Apply logical time consistently. In `dropAt`, replace:

```ts
if (!this.engine || this.destroyed || this.gameOver) return
const now = performance.now()
```

with:

```ts
if (!this.engine || this.destroyed || this.gameOver || this.paused) return
const now = this.gameNow()
```

In `handleCollisions`, replace:

```ts
if (!engine || this.destroyed || this.gameOver) return
const now = performance.now()
```

with:

```ts
if (!engine || this.destroyed || this.gameOver || this.paused) return
const now = this.gameNow()
```

Replace `animate` in full:

```ts
private readonly animate = (realNow: number): void => {
  if (this.destroyed) return
  const now = this.gameNow(realNow)
  const engine = this.engine
  if (engine && !this.paused) {
    const elapsed = this.lastFrameAt === null
      ? 1000 / 60
      : Math.min(34, Math.max(1, now - this.lastFrameAt))
    this.lastFrameAt = now
    Engine.update(engine, elapsed)
    this.checkDanger(now)
  }
  if (engine) this.draw(now)
  if (!this.destroyed) this.animationFrameId = requestAnimationFrame(this.animate)
}
```

Reset `pauseStartedAt`, `totalPausedMs`, `paused`, and `lastFrameAt` only as part of controller construction/destruction; a pause toggle must not recreate or clear the world.

- [ ] **Step 7: 写 GameCanvas 和 App 暂停转发失败测试**

Extend the hoisted controller in `src/components/GameCanvas.test.tsx`:

```ts
setPaused: vi.fn(),
```

Expose it on the mocked class, then add:

```tsx
it('forwards pause changes without rebuilding the controller', () => {
  const callbacks = { onScore: vi.fn(), onNextStar: vi.fn(), onGameOver: vi.fn() }
  const view = render(
    <GameCanvas restartKey={0} muted={false} paused={false} {...callbacks} />,
  )
  view.rerender(
    <GameCanvas restartKey={0} muted={false} paused {...callbacks} />,
  )

  expect(constructor).toHaveBeenCalledOnce()
  expect(controller.setPaused).toHaveBeenLastCalledWith(true)
})
```

Mock `usePhoneLandscape` in `src/App.test.tsx` with a hoisted mutable boolean, then add:

```tsx
const phoneLandscape = vi.hoisted(() => ({ value: false }))

vi.mock('./hooks/usePhoneLandscape', () => ({
  usePhoneLandscape: () => phoneLandscape.value,
}))

beforeEach(() => {
  localStorage.clear()
  canvasProps.length = 0
  phoneLandscape.value = false
})

it('pauses the mounted game behind the phone landscape gate', () => {
  phoneLandscape.value = false
  const view = render(<App />)
  enterGame()
  expect(canvasProps.at(-1)?.paused).toBe(false)

  phoneLandscape.value = true
  view.rerender(<App />)
  expect(screen.getByRole('status')).toHaveTextContent('请旋转手机至竖屏')
  expect(canvasProps.at(-1)?.paused).toBe(true)
})
```

- [ ] **Step 8: 连接方向门禁和暂停**

Modify `src/components/GameCanvas.tsx` by adding `paused` to the explicit parameter list and this independent forwarding effect after the muted effect:

```tsx
export function GameCanvas({
  restartKey,
  muted,
  paused,
  onScore,
  onNextStar,
  onGameOver,
}: GameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const gameRef = useRef<BubbleStarGame | null>(null)
  const callbacksRef = useRef({ onScore, onNextStar, onGameOver })
  callbacksRef.current = { onScore, onNextStar, onGameOver }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const game = new BubbleStarGame(canvas, {
      muted,
      onScore: (delta) => callbacksRef.current.onScore(delta),
      onNextStar: (star) => callbacksRef.current.onNextStar(star),
      onGameOver: () => callbacksRef.current.onGameOver(),
    })
    gameRef.current = game
    game.start()

    return () => {
      gameRef.current = null
      game.destroy()
    }
    // A restart intentionally replaces the entire imperative game world.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restartKey])

  useEffect(() => {
    gameRef.current?.setMuted(muted)
  }, [muted])

  useEffect(() => {
    gameRef.current?.setPaused(paused)
  }, [paused])

  return (
    <div className="game-canvas">
      <canvas
        ref={canvasRef}
        aria-label="气泡星星游戏区域"
        style={{ display: 'block', width: '100%', aspectRatio: '420 / 640', touchAction: 'none' }}
      />
    </div>
  )
}
```

Modify `src/App.tsx`: import `OrientationGate` and `usePhoneLandscape`, call the hook at the top of `App`, and replace the two return branches from Task 1 with the following exact markup:

```tsx
const phoneLandscape = usePhoneLandscape()

if (screen === 'intro') {
  return (
    <main className="page-shell page-shell--intro">
      <div inert={phoneLandscape || undefined} aria-hidden={phoneLandscape || undefined}>
        <IntroScreen onStart={() => setScreen('playing')} />
      </div>
      {phoneLandscape && <OrientationGate />}
    </main>
  )
}

return (
  <main className="page-shell page-shell--playing">
    <div
      className="app-shell"
      inert={phoneLandscape || undefined}
      aria-hidden={phoneLandscape || undefined}
    >
      <div className="hud-region" inert={gameOver} aria-hidden={gameOver || undefined}>
        <GameHUD
          score={score}
          highScore={highScore}
          nextStar={nextStar}
          muted={muted}
          onToggleMuted={() => setMuted((isMuted) => !isMuted)}
        />
      </div>
      <div className="game-slot">
        <div className="game-card">
          <div className="game-surface" inert={gameOver} aria-hidden={gameOver || undefined}>
            <GameCanvas
              restartKey={restartKey}
              muted={muted}
              paused={phoneLandscape}
              onScore={handleScore}
              onNextStar={setNextStar}
              onGameOver={handleGameOver}
            />
          </div>
          {gameOver && (
            <GameOverDialog score={score} highScore={highScore} onRestart={handleRestart} />
          )}
        </div>
      </div>
    </div>
    {phoneLandscape && <OrientationGate />}
  </main>
)
```

Do not include `paused` in the controller-creation effect dependency; only `restartKey` may rebuild the instance.

- [ ] **Step 9: 验证并提交**

Run: `npm test -- src/hooks/usePhoneLandscape.test.tsx src/components/GameCanvas.test.tsx src/game/BubbleStarGame.test.ts src/App.test.tsx`

Expected: hook、暂停、逻辑时间、App 门禁与既有生命周期测试 PASS。

Run: `npm test && npm run build`

Expected: 全量测试与生产构建 PASS。

```bash
git add src/hooks src/components/OrientationGate.tsx src/components/GameCanvas.* src/game/BubbleStarGame.* src/App.*
git commit -m "feat: pause phone landscape sessions"
```

---

### Task 5: 一屏响应式布局与真实浏览器矩阵

**Files:**

- Modify: `src/styles.css`
- Modify: `src/App.test.tsx`
- Modify: `src/components/GameHUD.tsx`
- Modify: `src/components/GameHUD.test.tsx`

**Interfaces:**

- Consumes: `.page-shell--intro`, `.page-shell--playing`, `.app-shell`, `.game-slot`, `.game-card`, `.orientation-gate`.
- Produces: fixed-ratio one-screen phone layout with desktop/tablet adaptation.

- [ ] **Step 1: 添加布局结构回归断言**

In the `GameCanvas` mock in `src/App.test.tsx`, add a canvas as the first child of the returned wrapper so the mock preserves the production component's structural contract:

```tsx
<canvas aria-label="气泡星星游戏区域" />
```

Then add this test:

```tsx
it('uses the compact playing structure without the intro hero', () => {
  render(<App />)
  enterGame()
  const playingPage = document.querySelector('.page-shell--playing')
  expect(playingPage).not.toBeNull()
  expect(playingPage?.querySelector('.game-slot .game-card canvas')).not.toBeNull()
  expect(playingPage?.querySelector('.hero')).toBeNull()
})
```

Keep HUD tests asserting `--mobile-bubble-size` for all three tiers. These are semantic structure tests; viewport fit will be verified in a real browser rather than by jsdom computed layout.

- [ ] **Step 2: 更新基础与开屏 CSS**

Replace the old hero-dependent page rules with:

```css
html,
body,
#root {
  min-width: 320px;
  min-height: 100%;
  margin: 0;
}

body {
  min-height: 100vh;
  background:
    radial-gradient(circle at 12% 16%, rgb(125 211 252 / 34%) 0 11%, transparent 32%),
    radial-gradient(circle at 88% 82%, rgb(167 121 233 / 30%) 0 12%, transparent 34%),
    var(--cream);
}

.page-shell {
  width: 100%;
  margin-inline: auto;
}

.page-shell--intro {
  display: grid;
  min-height: 100vh;
  place-items: center;
  padding: max(24px, env(safe-area-inset-top)) 20px max(24px, env(safe-area-inset-bottom));
}

@supports (min-height: 100dvh) {
  .page-shell--intro { min-height: 100dvh; }
}

.intro-screen {
  width: min(100%, 520px);
  padding: 34px 24px;
  border: 5px solid var(--paper);
  border-radius: 32px;
  background: rgb(251 252 255 / 92%);
  text-align: center;
  box-shadow: 0 18px 0 rgb(40 51 95 / 14%), 0 24px 44px rgb(40 51 95 / 18%);
}

.intro-screen__eyebrow {
  display: inline-block;
  margin: 0 0 6px;
  padding: 5px 14px;
  border-radius: 999px;
  color: var(--paper);
  background: var(--coral-red);
  font-size: 0.82rem;
  font-weight: 900;
  letter-spacing: 0.12em;
}

.intro-screen h1 {
  margin: 0;
  color: var(--deep-green);
  font-size: clamp(2.25rem, 8vw, 4rem);
  line-height: 1;
  letter-spacing: -0.06em;
  text-shadow: 0 4px 0 rgb(255 255 255 / 65%);
}
.intro-screen__instructions { margin: 16px 0 24px; font-weight: 700; }
.intro-screen__start {
  min-width: 180px;
  min-height: 52px;
  padding: 12px 24px;
  color: var(--paper);
  background: var(--coral-red);
  box-shadow: 0 6px 0 #5747bd;
}
```

- [ ] **Step 3: 实现桌面和平板 game-slot 自适应**

Use the following concrete layout:

```css
.page-shell--playing {
  height: 100vh;
  overflow: hidden;
  padding: 16px;
}

@supports (height: 100dvh) {
  .page-shell--playing { height: 100dvh; }
}

.page-shell--playing .app-shell {
  display: grid;
  grid-template-columns: minmax(180px, 220px) minmax(0, 1fr);
  width: min(100%, 760px);
  height: 100%;
  margin-inline: auto;
  gap: 22px;
}

.game-slot {
  display: grid;
  min-width: 0;
  min-height: 0;
  place-items: center;
  container-type: size;
}

.game-card {
  inline-size: min(100cqw, calc(65.625cqh + 5.5px), 440px);
  max-inline-size: 100%;
  overflow: hidden;
  border: 8px solid var(--paper);
  border-radius: 30px;
  background: var(--cream);
  box-shadow: 0 12px 0 rgb(40 51 95 / 14%), 0 18px 34px rgb(40 51 95 / 18%);
}

@supports not (width: 1cqw) {
  .game-card {
    width: min(100%, 440px);
    max-height: 100%;
  }
}
```

Keep `.game-canvas` and canvas at `width:100%; aspect-ratio:420/640; touch-action:none`.

- [ ] **Step 4: 实现 360×640 手机紧凑布局**

Replace the old `@media (max-width: 760px)` block with:

```css
@media (max-width: 760px) {
  .page-shell--playing {
    padding:
      max(8px, env(safe-area-inset-top))
      max(8px, env(safe-area-inset-right))
      max(8px, env(safe-area-inset-bottom))
      max(8px, env(safe-area-inset-left));
  }

  .page-shell--playing .app-shell {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: 56px minmax(0, 1fr);
    width: 100%;
    gap: 8px;
  }

  .game-hud {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    height: 56px;
    gap: 5px;
  }

  .score-card,
  .next-card,
  .sound-button {
    min-width: 0;
    min-height: 56px;
    height: 56px;
    padding: 4px;
    border-width: 2px;
    border-radius: 14px;
    box-shadow: 0 3px 0 rgb(40 51 95 / 12%);
  }

  .score-card span,
  .next-card > span {
    font-size: 0.62rem;
    letter-spacing: 0;
  }

  .score-card strong { font-size: 1.25rem; }

  .next-card {
    grid-template-columns: 1fr;
    grid-template-areas: "label" "star";
    gap: 1px;
  }

  .next-card strong,
  .sound-button__label {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .star-preview { width: var(--mobile-bubble-size); }

  .sound-button {
    grid-column: auto;
    padding: 0;
    font-size: 1.2rem;
  }

  .game-card {
    inline-size: min(100cqw, calc(65.625cqh + 3.4375px), 440px);
    border-width: 5px;
    border-radius: 20px;
    box-shadow: 0 7px 0 rgb(40 51 95 / 14%);
  }
}
```

Task 2 already wraps the visible sound copy in `.sound-button__label`; hide only that label. The icon remains visible and the button keeps its `aria-label`.

- [ ] **Step 5: 实现方向门禁 CSS**

Add:

```css
.orientation-gate {
  position: fixed;
  z-index: 20;
  inset: 0;
  display: grid;
  align-content: center;
  justify-items: center;
  gap: 10px;
  padding: 24px;
  color: var(--deep-green);
  background: var(--cream);
  text-align: center;
}

.orientation-gate__icon {
  font-size: 3rem;
  line-height: 1;
}

.orientation-gate strong { font-size: 1.35rem; }
.orientation-gate span:last-child { font-weight: 700; }
```

- [ ] **Step 6: 运行自动化验证**

Run: `npm test -- src/App.test.tsx src/components/GameHUD.test.tsx src/hooks/usePhoneLandscape.test.tsx src/components/GameCanvas.test.tsx src/game/BubbleStarGame.test.ts`

Expected: 开屏、HUD、方向、暂停、边界和结构测试 PASS。

Run: `npm test`

Expected: 全部测试 PASS，无未处理异常。

Run: `npm run build`

Expected: TypeScript 与 Vite 构建 PASS。

Run: `git diff --check`

Expected: 无空白错误。

- [ ] **Step 7: 真实浏览器一屏矩阵**

Run the Vite dev server on loopback for acceptance:

```powershell
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4173
```

For each viewport, assert `document.documentElement.scrollWidth <= clientWidth` and `scrollHeight <= clientHeight`, then confirm the complete HUD and canvas bounding boxes are inside the viewport:

| Viewport                          | Expected                                                           |
| --------------------------------- | ------------------------------------------------------------------ |
| 360×640, coarse pointer, portrait | Intro and playing both one screen; 4-cell HUD; full canvas visible |
| 375×667, coarse pointer, portrait | Same; no overflow                                                  |
| 390×844, DPR 2, coarse pointer    | Same; touch move does not scroll; touch end drops once             |
| 412×915, coarse pointer           | Same; tier badge visible                                           |
| 768×1024                          | Adaptive tablet layout; no orientation gate                        |
| 1280×800                          | Side HUD and fixed-ratio board; no overflow                        |

For 844×390 with coarse pointer:

- Start a game in portrait first, record current score and next-star label.
- Switch to landscape and wait more than 1600ms.
- Confirm `role="status"` says “请旋转手机至竖屏”.
- Confirm input does not change next-star label or score.
- Return to portrait and confirm the same score/next star remains and the game resumes.

For aiming:

- Deterministically generate each tier using the existing Math.random injection technique.
- Move pointer/touch to the left and right canvas extremes.
- Compare screenshots or Canvas draw-call instrumentation to confirm preview centers are 24/396, 38/382 and 54/366 in design coordinates.
- Drop at both extremes and confirm the body starts at the same x as the preview.

For the intro:

- Refresh and confirm the game canvas is absent.
- Click “开始游戏” and confirm exactly one canvas appears.
- Trigger game over and “再玩一次”; confirm the intro does not return.

Console must contain no React, Matter, Canvas, ResizeObserver, matchMedia or Audio errors.

- [ ] **Step 8: 提交最终布局**

If acceptance finds a bug, first add a focused regression test, then make only the implicated fix and repeat Steps 6-7.

```bash
git add src/styles.css src/App.* src/components/GameHUD.* src/hooks src/components/GameCanvas.* src/game/BubbleStarGame.*
git commit -m "feat: fit bubble stars to mobile screens"
```
