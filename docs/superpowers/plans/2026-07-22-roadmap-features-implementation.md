# 星光碰碰乐路线图功能 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 完成路线图中的三档难度、休闲交换与摇晃、连击奖励、首页和本地排行榜，并优化音效图标与预览角标。

**Architecture:** 以集中式 `DifficultyConfig` 驱动现有单一 `BubbleStarGame` 控制器；React 应用层负责页面、记录、权限与命令转发，控制器负责物理规则、交换、摇晃和连击。浏览器增强能力均采用可失败的窄适配层，本机存储迁移与声音设置保持纯函数边界。

**Tech Stack:** React、TypeScript、Matter.js、Canvas 2D、Web Audio、Device Motion API、Vitest、Testing Library、Vite。

## Global Constraints

- 默认难度必须是“标准”，首页难度按钮按“标准 → 极限 → 休闲 → 标准”循环。
- 休闲模式显示下一颗和瞄准线，支持交换和摇晃；标准模式禁止交换和摇晃；极限模式隐藏下一颗和瞄准线。
- 摇晃仅在休闲模式启用，每次成功触发后冷却 2 秒；拒绝授权或不支持时不得阻止进入游戏。
- 每次成功投放开启一个新连击回合；奖励为 `min((comboCount - 1) * 10, 50)`。
- 三档最高分键固定为 `bubble-star:high-scores:v2`，旧键 `bubble-star:high-score:v1` 只迁移到标准难度且不删除。
- 音效设置键固定为 `bubble-star:settings:v1`，缺失或损坏时默认开启。
- Canvas 逻辑区域和 CSS 比例保持 `420 / 640`，不同机型不得改变物理可玩区域。
- 手机端继续强制竖屏并保持一屏无滚动条；平板与桌面自适应。
- 不增加运行时依赖，不实现 `docs/ROADMAP.md` 中的“待调研的功能”。
- 所有功能和修复先写失败测试，再写最小实现。

---

## File Structure

### New files

- `src/game/difficultyConfig.ts`：难度 ID、文案、能力矩阵、循环和排行榜稳定顺序。
- `src/game/difficultyConfig.test.ts`：难度矩阵与循环测试。
- `src/game/soundSettings.ts`：共享静音设置的安全读写。
- `src/game/soundSettings.test.ts`：缺失、损坏和存储异常测试。
- `src/game/comboScoring.ts`：连击奖励纯函数。
- `src/game/comboScoring.test.ts`：奖励递增与封顶测试。
- `src/hooks/useDeviceShake.ts`：权限请求、动作采样、阈值、方向和冷却。
- `src/hooks/useDeviceShake.test.tsx`：权限、监听、冷却与清理测试。
- `src/components/LeaderboardScreen.tsx`：本机三档最高分页面。
- `src/components/LeaderboardScreen.test.tsx`：排序、同分和返回测试。
- `src/components/SoundIcon.tsx`：首页和 HUD 共用的色块 SVG。
- `src/components/ReturnHomeDialog.tsx`：进行中返回首页的确认对话框。
- `src/components/ReturnHomeDialog.test.tsx`：确认、取消和焦点测试。

### Modified files

- `src/game/scoreStorage.ts`、`src/game/scoreStorage.test.ts`：从单值最高分升级为分难度记录并迁移。
- `src/components/IntroScreen.tsx`、`src/components/IntroScreen.test.tsx`：三个功能按钮、动态说明和开始按钮。
- `src/components/GameHUD.tsx`、`src/components/GameHUD.test.tsx`：难度化下一颗卡片、交换、SVG 音效和首页操作。
- `src/components/GameCanvas.tsx`、`src/components/GameCanvas.test.tsx`：向控制器传递难度并暴露交换/摇晃命令。
- `src/components/GameOverDialog.tsx`、相关 App 测试：增加无需确认的返回首页操作。
- `src/game/BubbleStarGame.ts`、`src/game/BubbleStarGame.test.ts`：配置化瞄准线、交换、物理摇晃、连击计分和反馈。
- `src/game/effects.ts`、`src/game/effects.test.ts`：连击文字反馈数据。
- `src/game/audio.ts`、`src/game/audio.test.ts`：递进且封顶的连击提示音。
- `src/App.tsx`、`src/App.test.tsx`：页面状态、权限、记录结算、确认框和命令编排。
- `src/styles.css`、`tests/styles.test.ts`：首页、排行榜、HUD、SVG、角标和一屏布局。
- `docs/ROADMAP.md`：把本次“待实现”和“待改进”条目标记为完成，保留调研项。

---

### Task 1: Difficulty configuration and persistent settings

**Files:**

- Create: `src/game/difficultyConfig.ts`
- Create: `src/game/difficultyConfig.test.ts`
- Modify: `src/game/scoreStorage.ts:1-31`
- Modify: `src/game/scoreStorage.test.ts:1-51`
- Create: `src/game/soundSettings.ts`
- Create: `src/game/soundSettings.test.ts`

**Interfaces:**

- Produces: `DifficultyId`, `DifficultyConfig`, `DIFFICULTIES`, `DIFFICULTY_CYCLE`, `RANKING_TIE_ORDER`, `nextDifficulty(id)`.
- Produces: `HighScores`, `EMPTY_HIGH_SCORES`, `readHighScores(storage?)`, `writeHighScores(scores, storage?)`, `recordHighScore(scores, difficulty, score)`.
- Produces: `readMuted(storage?)` and `writeMuted(muted, storage?)`.

- [ ] **Step 1: Write failing configuration tests**

Create `src/game/difficultyConfig.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import {
  DIFFICULTIES,
  DIFFICULTY_CYCLE,
  RANKING_TIE_ORDER,
  nextDifficulty,
} from './difficultyConfig'

describe('difficultyConfig', () => {
  it('defines the approved capability matrix', () => {
    expect(DIFFICULTIES.casual).toMatchObject({
      label: '休闲', showNext: true, showGuide: true, canSwap: true, canShake: true,
    })
    expect(DIFFICULTIES.standard).toMatchObject({
      label: '标准', showNext: true, showGuide: true, canSwap: false, canShake: false,
    })
    expect(DIFFICULTIES.extreme).toMatchObject({
      label: '极限', showNext: false, showGuide: false, canSwap: false, canShake: false,
    })
  })

  it('cycles standard, extreme, casual, standard', () => {
    expect(DIFFICULTY_CYCLE).toEqual(['standard', 'extreme', 'casual'])
    expect(nextDifficulty('standard')).toBe('extreme')
    expect(nextDifficulty('extreme')).toBe('casual')
    expect(nextDifficulty('casual')).toBe('standard')
  })

  it('uses the approved stable order for tied leaderboard scores', () => {
    expect(RANKING_TIE_ORDER).toEqual(['standard', 'extreme', 'casual'])
  })
})
```

- [ ] **Step 2: Replace single-score tests with migration and validation tests**

Update `src/game/scoreStorage.test.ts` to assert:

```ts
import { describe, expect, it, vi } from 'vitest'
import {
  HIGH_SCORES_KEY,
  LEGACY_HIGH_SCORE_KEY,
  readHighScores,
  recordHighScore,
  writeHighScores,
} from './scoreStorage'

describe('scoreStorage', () => {
  it('migrates the legacy bubble-star score to standard once', () => {
    localStorage.setItem(LEGACY_HIGH_SCORE_KEY, '42')
    expect(readHighScores()).toEqual({ casual: 0, standard: 42, extreme: 0 })
    expect(JSON.parse(localStorage.getItem(HIGH_SCORES_KEY) ?? '')).toEqual({
      casual: 0, standard: 42, extreme: 0,
    })
    expect(localStorage.getItem(LEGACY_HIGH_SCORE_KEY)).toBe('42')
  })

  it('validates each v2 field independently', () => {
    const storage = {
      getItem: vi.fn((key: string) => key === HIGH_SCORES_KEY
        ? JSON.stringify({ casual: 9, standard: -1, extreme: 2.5 })
        : null),
      setItem: vi.fn(),
    }
    expect(readHighScores(storage)).toEqual({ casual: 9, standard: 0, extreme: 0 })
  })

  it('records only a valid improvement for the selected difficulty', () => {
    const scores = { casual: 4, standard: 8, extreme: 2 }
    expect(recordHighScore(scores, 'casual', 12)).toEqual({ casual: 12, standard: 8, extreme: 2 })
    expect(recordHighScore(scores, 'standard', 7)).toBe(scores)
    expect(recordHighScore(scores, 'extreme', Number.NaN)).toBe(scores)
  })

  it('returns false when writing fails', () => {
    const storage = { getItem: vi.fn(), setItem: vi.fn(() => { throw new Error('blocked') }) }
    expect(writeHighScores({ casual: 1, standard: 2, extreme: 3 }, storage)).toBe(false)
  })
})
```

- [ ] **Step 3: Add failing sound-setting tests**

Create `src/game/soundSettings.test.ts` covering default-on and storage failure:

```ts
import { describe, expect, it, vi } from 'vitest'
import { readMuted, SOUND_SETTINGS_KEY, writeMuted } from './soundSettings'

describe('soundSettings', () => {
  it('defaults to sound enabled', () => expect(readMuted(undefined)).toBe(false))

  it('round-trips the muted flag', () => {
    const storage = { getItem: vi.fn(() => '{"muted":true}'), setItem: vi.fn() }
    expect(readMuted(storage)).toBe(true)
    expect(writeMuted(false, storage)).toBe(true)
    expect(storage.setItem).toHaveBeenCalledWith(SOUND_SETTINGS_KEY, '{"muted":false}')
  })

  it.each(['broken', '{}', '{"muted":1}'])('defaults for %s', value => {
    expect(readMuted({ getItem: vi.fn(() => value), setItem: vi.fn() })).toBe(false)
  })
})
```

- [ ] **Step 4: Run focused tests and verify they fail**

Run: `npm test -- src/game/difficultyConfig.test.ts src/game/scoreStorage.test.ts src/game/soundSettings.test.ts`

Expected: FAIL because the new modules and v2 storage exports do not exist.

- [ ] **Step 5: Implement the pure configuration and storage modules**

Create `difficultyConfig.ts` with immutable records and exact descriptions:

```ts
export type DifficultyId = 'casual' | 'standard' | 'extreme'

export interface DifficultyConfig {
  id: DifficultyId
  label: '休闲' | '标准' | '极限'
  description: string
  showNext: boolean
  showGuide: boolean
  canSwap: boolean
  canShake: boolean
}

export const DIFFICULTIES: Readonly<Record<DifficultyId, DifficultyConfig>> = {
  casual: { id: 'casual', label: '休闲', description: '可交换星星、显示瞄准线、支持摇晃重排', showNext: true, showGuide: true, canSwap: true, canShake: true },
  standard: { id: 'standard', label: '标准', description: '显示下一颗和瞄准线，不支持交换或摇晃', showNext: true, showGuide: true, canSwap: false, canShake: false },
  extreme: { id: 'extreme', label: '极限', description: '隐藏下一颗和瞄准线', showNext: false, showGuide: false, canSwap: false, canShake: false },
}

export const DIFFICULTY_CYCLE = ['standard', 'extreme', 'casual'] as const
export const RANKING_TIE_ORDER = ['standard', 'extreme', 'casual'] as const

export const nextDifficulty = (id: DifficultyId): DifficultyId => {
  const index = DIFFICULTY_CYCLE.indexOf(id)
  return DIFFICULTY_CYCLE[(index + 1) % DIFFICULTY_CYCLE.length]
}
```

Replace `scoreStorage.ts` with:

```ts
import type { DifficultyId } from './difficultyConfig'

export const HIGH_SCORES_KEY = 'bubble-star:high-scores:v2'
export const LEGACY_HIGH_SCORE_KEY = 'bubble-star:high-score:v1'

export interface HighScores { casual: number; standard: number; extreme: number }
export const EMPTY_HIGH_SCORES: Readonly<HighScores> = { casual: 0, standard: 0, extreme: 0 }
type StorageLike = Pick<Storage, 'getItem' | 'setItem'>
const emptyScores = (): HighScores => ({ ...EMPTY_HIGH_SCORES })
const validScore = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0
const fallbackStorage = (): StorageLike | undefined => {
  try { return window.localStorage } catch { return undefined }
}
const normalizedScores = (value: unknown): HighScores => {
  if (!value || typeof value !== 'object') return emptyScores()
  const record = value as Partial<Record<DifficultyId, unknown>>
  return {
    casual: validScore(record.casual) ? record.casual : 0,
    standard: validScore(record.standard) ? record.standard : 0,
    extreme: validScore(record.extreme) ? record.extreme : 0,
  }
}

export const readHighScores = (storage = fallbackStorage()): HighScores => {
  if (!storage) return emptyScores()
  try {
    const current = storage.getItem(HIGH_SCORES_KEY)
    if (current !== null) {
      try { return normalizedScores(JSON.parse(current)) } catch { return emptyScores() }
    }
    const legacyValue = storage.getItem(LEGACY_HIGH_SCORE_KEY)
    const legacyScore = legacyValue === null ? 0 : Number(legacyValue)
    const migrated = { casual: 0, standard: validScore(legacyScore) ? legacyScore : 0, extreme: 0 }
    try { storage.setItem(HIGH_SCORES_KEY, JSON.stringify(migrated)) } catch { /* session fallback */ }
    return migrated
  } catch {
    return emptyScores()
  }
}

export const writeHighScores = (scores: HighScores, storage = fallbackStorage()): boolean => {
  if (!storage || !validScore(scores.casual) || !validScore(scores.standard) || !validScore(scores.extreme)) return false
  try { storage.setItem(HIGH_SCORES_KEY, JSON.stringify(scores)); return true } catch { return false }
}

export const recordHighScore = (scores: HighScores, difficulty: DifficultyId, score: number): HighScores => {
  if (!validScore(score) || score <= scores[difficulty]) return scores
  return { ...scores, [difficulty]: score }
}
```

Create `soundSettings.ts`:

```ts
export const SOUND_SETTINGS_KEY = 'bubble-star:settings:v1'
type StorageLike = Pick<Storage, 'getItem' | 'setItem'>
const fallbackStorage = (): StorageLike | undefined => {
  try { return window.localStorage } catch { return undefined }
}

export const readMuted = (storage = fallbackStorage()): boolean => {
  if (!storage) return false
  try {
    const raw = storage.getItem(SOUND_SETTINGS_KEY)
    if (raw === null) return false
    const value = JSON.parse(raw) as { muted?: unknown }
    return typeof value.muted === 'boolean' ? value.muted : false
  } catch {
    return false
  }
}

export const writeMuted = (muted: boolean, storage = fallbackStorage()): boolean => {
  if (!storage) return false
  try { storage.setItem(SOUND_SETTINGS_KEY, JSON.stringify({ muted })); return true } catch { return false }
}
```

- [ ] **Step 6: Run focused tests and full regression**

Run: `npm test -- src/game/difficultyConfig.test.ts src/game/scoreStorage.test.ts src/game/soundSettings.test.ts`

Expected: all focused tests PASS.

Run: `npm test`

Expected: existing App tests fail only where they still import the removed single-score API; all unrelated tests PASS.

- [ ] **Step 7: Commit the foundation**

```bash
git add src/game/difficultyConfig.ts src/game/difficultyConfig.test.ts src/game/scoreStorage.ts src/game/scoreStorage.test.ts src/game/soundSettings.ts src/game/soundSettings.test.ts
git commit -m "feat: add difficulty and settings storage"
```

---

### Task 2: Home and local leaderboard

**Files:**

- Modify: `src/components/IntroScreen.tsx:1-18`
- Modify: `src/components/IntroScreen.test.tsx:1-17`
- Create: `src/components/LeaderboardScreen.tsx`
- Create: `src/components/LeaderboardScreen.test.tsx`
- Modify: `src/App.tsx:1-103`
- Modify: `src/App.test.tsx:1-184`

**Interfaces:**

- Consumes: `DifficultyId`, `DIFFICULTIES`, `nextDifficulty`, `RANKING_TIE_ORDER`, `HighScores`, `readHighScores`, `readMuted`, `writeMuted`.
- Produces: `IntroScreenProps { difficulty, muted, starting, onCycleDifficulty, onToggleMuted, onOpenLeaderboard, onStart }`.
- Produces: `LeaderboardScreenProps { highScores, onBack }`.
- App screen type becomes `'home' | 'leaderboard' | 'playing'`, defaulting to `'home'`; `selectedDifficulty` changes on the home screen and `activeDifficulty` is frozen when a game starts.

- [ ] **Step 1: Expand IntroScreen tests first**

Test that the rendered controls are exactly “难度：标准”, “音效：开”, “排行榜”, and “开始游戏”; clicking calls the corresponding callbacks once; rerendering with `extreme` changes the explanation to “隐藏下一颗和瞄准线”; `starting` disables the start button and changes its text to “正在准备…”.

- [ ] **Step 2: Add leaderboard tests first**

Create `LeaderboardScreen.test.tsx`:

```tsx
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { LeaderboardScreen } from './LeaderboardScreen'

describe('LeaderboardScreen', () => {
  it('sorts descending and uses the stable tie order', () => {
    render(<LeaderboardScreen highScores={{ casual: 90, standard: 40, extreme: 40 }} onBack={vi.fn()} />)
    expect(screen.getAllByRole('listitem').map(item => item.textContent)).toEqual([
      expect.stringContaining('休闲90'),
      expect.stringContaining('标准40'),
      expect.stringContaining('极限40'),
    ])
  })

  it('returns to the home screen', () => {
    const onBack = vi.fn()
    render(<LeaderboardScreen highScores={{ casual: 0, standard: 0, extreme: 0 }} onBack={onBack} />)
    fireEvent.click(screen.getByRole('button', { name: '返回首页' }))
    expect(onBack).toHaveBeenCalledOnce()
  })
})
```

- [ ] **Step 3: Replace App intro expectations with home navigation tests**

Update `App.test.tsx` so its first integration group asserts:

```tsx
render(<App />)
expect(screen.getByRole('button', { name: '难度：标准' })).toBeInTheDocument()
fireEvent.click(screen.getByRole('button', { name: '难度：标准' }))
expect(screen.getByRole('button', { name: '难度：极限' })).toBeInTheDocument()
fireEvent.click(screen.getByRole('button', { name: '难度：极限' }))
expect(screen.getByRole('button', { name: '难度：休闲' })).toBeInTheDocument()
fireEvent.click(screen.getByRole('button', { name: '排行榜' }))
expect(screen.getByRole('heading', { name: '本机排行榜' })).toBeInTheDocument()
fireEvent.click(screen.getByRole('button', { name: '返回首页' }))
expect(screen.getByRole('button', { name: '开始游戏' })).toBeInTheDocument()
```

Also assert that toggling home sound writes `bubble-star:settings:v1` and the state remains muted after entering the game.

- [ ] **Step 4: Run tests and verify failures**

Run: `npm test -- src/components/IntroScreen.test.tsx src/components/LeaderboardScreen.test.tsx src/App.test.tsx`

Expected: FAIL because the new props, leaderboard component and App screens are not implemented.

- [ ] **Step 5: Implement IntroScreen and LeaderboardScreen**

`IntroScreen` must render the title/instructions, three `.intro-screen__option` buttons, the current `DIFFICULTIES[difficulty].description`, and a separate `.intro-screen__start` button. `LeaderboardScreen` must build rows with:

```ts
const rows = RANKING_TIE_ORDER
  .map((id, tieIndex) => ({ id, tieIndex, score: highScores[id] }))
  .sort((a, b) => b.score - a.score || a.tieIndex - b.tieIndex)
```

Each row renders rank, `DIFFICULTIES[id].label`, and numeric score inside an ordered list.

- [ ] **Step 6: Implement App page and shared setting state**

Replace `AppScreen` with `'home' | 'leaderboard' | 'playing'`; initialize difficulty to `standard`, highs with `readHighScores`, and muted with `readMuted`. Add a single `handleToggleMuted` that updates React state and calls `writeMuted(nextMuted)`. Render `IntroScreen` for `home`, `LeaderboardScreen` for `leaderboard`, and preserve the existing game subtree for `playing`. At this task, starting casual can enter directly; sensor permission is added in Task 5.

- [ ] **Step 7: Run focused tests and build**

Run: `npm test -- src/components/IntroScreen.test.tsx src/components/LeaderboardScreen.test.tsx src/App.test.tsx`

Expected: focused tests PASS.

Run: `npm run build`

Expected: TypeScript and Vite build PASS.

- [ ] **Step 8: Commit home and leaderboard**

```bash
git add src/components/IntroScreen.tsx src/components/IntroScreen.test.tsx src/components/LeaderboardScreen.tsx src/components/LeaderboardScreen.test.tsx src/App.tsx src/App.test.tsx
git commit -m "feat: add difficulty home and local leaderboard"
```

---

### Task 3: Configuration-driven controller and casual swap

**Files:**

- Modify: `src/game/BubbleStarGame.ts:30-458`
- Modify: `src/game/BubbleStarGame.test.ts:1-644`
- Modify: `src/components/GameCanvas.tsx:1-51`
- Modify: `src/components/GameCanvas.test.tsx:1-152`

**Interfaces:**

- Consumes: `DifficultyId` and `DIFFICULTIES`.
- `BubbleStarGameOptions` adds `difficulty: DifficultyId`.
- Produces: `BubbleStarGame.swapCurrentAndNext(): boolean`.
- Produces: `GameCanvasHandle { swapCurrentAndNext(): boolean }`; Task 5 extends this interface with the shake command after defining its types.
- `GameCanvasProps` adds `difficulty: DifficultyId` and remains fixed for a controller lifetime.

- [ ] **Step 1: Add failing controller tests for difficulty and swap**

Extend the Matter/audio fixtures, then assert:

```ts
it('swaps current and next only in casual mode', () => {
  vi.spyOn(Math, 'random')
    .mockReturnValueOnce(0).mockReturnValueOnce(0)
    .mockReturnValueOnce(0.65).mockReturnValueOnce(0.7)
  const casual = startGame({ difficulty: 'casual' })
  expect(casual.game.swapCurrentAndNext()).toBe(true)
  expect(casual.onNextStar).toHaveBeenLastCalledWith({ color: 'coral', tier: 1 })
  casual.game.dropAt(-1000)
  expect(matter.api.Bodies.circle).toHaveBeenLastCalledWith(38, 70, 38, expect.any(Object))
  casual.game.destroy()

  const standard = startGame({ difficulty: 'standard' })
  expect(standard.game.swapCurrentAndNext()).toBe(false)
  standard.game.destroy()
})
```

Add a draw test that spies on guide path calls: standard produces the guide line, extreme does not, while both still draw the current preview star.

- [ ] **Step 2: Add failing GameCanvas imperative-handle tests**

Convert the test render to create a ref:

```tsx
const ref = createRef<GameCanvasHandle>()
render(<GameCanvas ref={ref} difficulty="casual" restartKey={0} muted={false} paused={false} {...callbacks} />)
expect(constructor).toHaveBeenCalledWith(expect.any(HTMLCanvasElement), expect.objectContaining({ difficulty: 'casual' }))
expect(ref.current?.swapCurrentAndNext()).toBe(true)
expect(controller.swapCurrentAndNext).toHaveBeenCalledOnce()
```

Assert a difficulty change without a restart changes the controller instance by including `difficulty` in the creation effect dependency.

- [ ] **Step 3: Run focused tests and verify failures**

Run: `npm test -- src/game/BubbleStarGame.test.ts src/components/GameCanvas.test.tsx`

Expected: FAIL because difficulty options, swap, and the imperative handle are missing.

- [ ] **Step 4: Implement controller capability checks**

Store `private readonly difficulty = DIFFICULTIES[options.difficulty]`. Add:

```ts
swapCurrentAndNext(): boolean {
  if (!this.difficulty.canSwap || this.destroyed || this.gameOver || this.paused) return false
  ;[this.currentStar, this.nextStar] = [this.nextStar, this.currentStar]
  this.previewX = this.clampForRadius(this.previewX, getStarTier(this.currentStar.tier).radius)
  this.options.onNextStar(this.nextStar)
  return true
}
```

Guard `drawGuide` with `if (this.gameOver || !this.difficulty.showGuide) return`. Keep current preview rendering in every difficulty.

- [ ] **Step 5: Expose controller commands through GameCanvas**

Use `forwardRef<GameCanvasHandle, GameCanvasProps>` and `useImperativeHandle`:

```ts
useImperativeHandle(ref, () => ({
  swapCurrentAndNext: () => gameRef.current?.swapCurrentAndNext() ?? false,
}), [])
```

Pass `difficulty` into `BubbleStarGameOptions` and include it beside `restartKey` in the controller creation effect.

- [ ] **Step 6: Run tests and build**

Run: `npm test -- src/game/BubbleStarGame.test.ts src/components/GameCanvas.test.tsx`

Expected: focused tests PASS.

Run: `npm run build`

Expected: PASS after all App `GameCanvas` call sites supply the selected difficulty.

- [ ] **Step 7: Commit difficulty-controlled gameplay**

```bash
git add src/game/BubbleStarGame.ts src/game/BubbleStarGame.test.ts src/components/GameCanvas.tsx src/components/GameCanvas.test.tsx src/App.tsx src/App.test.tsx
git commit -m "feat: configure gameplay difficulty and swapping"
```

---

### Task 4: Difficulty-aware HUD, SVG controls, and home navigation

**Files:**

- Create: `src/components/SoundIcon.tsx`
- Modify: `src/components/GameHUD.tsx:1-71`
- Modify: `src/components/GameHUD.test.tsx:1-33`
- Create: `src/components/ReturnHomeDialog.tsx`
- Create: `src/components/ReturnHomeDialog.test.tsx`
- Modify: `src/components/GameOverDialog.tsx`
- Modify: `src/App.tsx`
- Modify: `src/App.test.tsx`

**Interfaces:**

- Consumes: `DifficultyId`, `DIFFICULTIES`, `GameCanvasHandle`.
- `GameHUDProps` adds `difficulty`, `onSwap`, and `onRequestHome`; Task 5 adds the sensor status after defining its type.
- Produces: `SoundIconProps { muted: boolean }`.
- Produces: `ReturnHomeDialogProps { focusEnabled, onCancel, onConfirm }`.
- `GameOverDialogProps` adds `onHome: () => void`.

- [ ] **Step 1: Write failing HUD tests**

Cover all three variants:

```tsx
const common = { score: 0, highScore: 0, nextStar: { color: 'grape', tier: 3 } as const, muted: false, onToggleMuted: vi.fn(), onSwap: vi.fn(), onRequestHome: vi.fn() }

render(<GameHUD {...common} difficulty="casual" />)
fireEvent.click(screen.getByRole('button', { name: /交换当前星星与下一个/ }))
expect(common.onSwap).toHaveBeenCalledOnce()

render(<GameHUD {...common} difficulty="standard" />)
expect(screen.queryByRole('button', { name: /交换当前星星/ })).not.toBeInTheDocument()
expect(screen.getByRole('img', { name: /下一个/ })).toBeInTheDocument()

render(<GameHUD {...common} difficulty="extreme" />)
expect(screen.getByText('极限模式')).toBeInTheDocument()
expect(screen.queryByRole('img', { name: /下一个/ })).not.toBeInTheDocument()
```

Assert sound and home buttons each contain an `svg`, have names “关闭声音” and “返回首页”, and no emoji exists in HUD text.

- [ ] **Step 2: Write failing confirmation and App settlement tests**

`ReturnHomeDialog.test.tsx` must verify initial focus on “继续游戏”, Tab containment, cancel and confirm callbacks. In `App.test.tsx`, score 11, click HUD “返回首页”, cancel and verify the game remains; reopen, confirm, verify home appears and the standard score is persisted. End a game and verify the game-over “返回首页” returns directly without a second dialog.

- [ ] **Step 3: Run focused tests and verify failures**

Run: `npm test -- src/components/GameHUD.test.tsx src/components/ReturnHomeDialog.test.tsx src/App.test.tsx`

Expected: FAIL because the new controls and dialogs are absent.

- [ ] **Step 4: Implement SVG and HUD variants**

`SoundIcon` renders `viewBox="0 0 24 24"`, a rounded colored `<rect>`, a speaker `<path>`, and either two wave paths or a crossed mute path, all with `aria-hidden="true"`. In `GameHUD`, factor the preview body into a local helper; render it inside a `<button className="next-card next-card--swap">` only for casual, a `<div>` for standard, and `<div className="next-card next-card--extreme"><strong>极限模式</strong></div>` for extreme. Render `.hud-actions` containing SVG sound and home buttons.

- [ ] **Step 5: Implement accessible return navigation**

Build `ReturnHomeDialog` using the same focus restoration and Tab containment pattern as `GameOverDialog`. In App, keep `returnHomeOpen`; HUD request opens it, cancel closes it, confirm calls a single `settleScore()` then sets screen to `home`. Add `onHome` to `GameOverDialog`; because `handleGameOver` already settles the score, this handler directly sets screen to `home`.

Implement `settleScore()` with refs so a same-frame `onScore` followed by navigation saves the latest value:

```ts
const settleScore = () => {
  const next = recordHighScore(highScoresRef.current, activeDifficulty, scoreRef.current)
  if (next !== highScoresRef.current) {
    highScoresRef.current = next
    setHighScores(next)
    writeHighScores(next)
  }
}
```

- [ ] **Step 6: Run focused and full tests**

Run: `npm test -- src/components/GameHUD.test.tsx src/components/ReturnHomeDialog.test.tsx src/App.test.tsx`

Expected: focused tests PASS.

Run: `npm test`

Expected: all tests PASS.

- [ ] **Step 7: Commit HUD and navigation**

```bash
git add src/components/SoundIcon.tsx src/components/GameHUD.tsx src/components/GameHUD.test.tsx src/components/ReturnHomeDialog.tsx src/components/ReturnHomeDialog.test.tsx src/components/GameOverDialog.tsx src/App.tsx src/App.test.tsx
git commit -m "feat: add game navigation and compact controls"
```

---

### Task 5: Device-motion shake and physical rearrangement

**Files:**

- Create: `src/hooks/useDeviceShake.ts`
- Create: `src/hooks/useDeviceShake.test.tsx`
- Modify: `src/game/BubbleStarGame.ts`
- Modify: `src/game/BubbleStarGame.test.ts`
- Modify: `src/components/GameCanvas.tsx`
- Modify: `src/components/GameCanvas.test.tsx`
- Modify: `src/App.tsx`
- Modify: `src/App.test.tsx`

**Interfaces:**

- Produces: `MotionPermissionStatus = 'idle' | 'granted' | 'denied' | 'unsupported'`.
- Produces: `ShakeDirection = -1 | 1`, `ShakeCommand { direction, strength }`.
- Produces: `requestDeviceMotionPermission(): Promise<MotionPermissionStatus>`.
- Produces: `useDeviceShake({ enabled, onShake }): void`.
- Produces: `BubbleStarGame.shake(direction, strength): boolean`.
- Extends: `GameCanvasHandle` with `shake(direction: ShakeDirection, strength: number): boolean`.
- Extends: `GameHUDProps` with `motionStatus: MotionPermissionStatus`.

- [ ] **Step 1: Write permission and sensor hook tests**

Use a small harness component and fake `DeviceMotionEvent`. Test these exact cases:

- undefined `DeviceMotionEvent` returns `unsupported`;
- static `requestPermission` resolving `granted`/`denied` maps correctly;
- a constructor without `requestPermission` returns `granted`;
- direct `acceleration.x = 9` triggers right once;
- a second event inside 1999 ms is ignored and an event at 2000 ms triggers;
- gravity samples `1` then `-8` produce a left command from the `-9` delta;
- `enabled=false` and unmount remove the listener;
- `null`, `NaN`, and below-threshold values do not trigger.

- [ ] **Step 2: Write controller force tests**

Add `Body.applyForce` to the Matter mock and body `mass`. Start casual, place two star bodies and three static walls in the world, call `game.shake(1, 1.2)`, then assert `applyForce` was called exactly for the two star bodies with positive `x` and negative `y`. Assert standard returns false and applies no force; paused/game-over/destroyed states also return false.

- [ ] **Step 3: Write App permission-flow tests**

Mock `requestDeviceMotionPermission` and `useDeviceShake`. Assert only casual start requests permission; denied and unsupported still mount `GameCanvas` and show `摇晃功能不可用`; granted shake calls the newly extended `GameCanvasHandle.shake`; phone landscape, game over, and non-casual play pass `enabled=false` to the hook.

- [ ] **Step 4: Run tests and verify failures**

Run: `npm test -- src/hooks/useDeviceShake.test.tsx src/game/BubbleStarGame.test.ts src/components/GameCanvas.test.tsx src/App.test.tsx`

Expected: FAIL because motion support and controller force methods do not exist.

- [ ] **Step 5: Implement permission, threshold and cooldown**

In `useDeviceShake.ts`, use constants `SHAKE_THRESHOLD = 8` and `SHAKE_COOLDOWN_MS = 2000`. Prefer finite `event.acceleration?.x`; otherwise retain the previous finite gravity X and use the delta. Compute:

```ts
const direction: ShakeDirection = value < 0 ? -1 : 1
const strength = Math.min(1.5, Math.max(0.75, Math.abs(value) / 12))
```

Use a callback ref so listener registration is not repeated when App rerenders. Clear previous gravity and cooldown timestamps whenever disabled or unmounted.

- [ ] **Step 6: Implement physical force**

Destructure `Body` from Matter and add:

```ts
shake(direction: ShakeDirection, strength: number): boolean {
  if (!this.difficulty.canShake || !this.engine || this.destroyed || this.gameOver || this.paused) return false
  const safeStrength = Math.min(1.5, Math.max(0.75, strength))
  let affected = 0
  for (const body of Composite.allBodies(this.engine.world)) {
    const data = starData(body)
    if (!data || data.consumed) continue
    Body.applyForce(body, body.position, {
      x: direction * body.mass * 0.0008 * safeStrength,
      y: -body.mass * 0.00018 * safeStrength,
    })
    affected += 1
  }
  return affected > 0
}
```

- [ ] **Step 7: Wire permission and commands through React**

Make `handleStart` asynchronous. For casual, await permission, store the result, then enter play; for other modes store `idle` and enter immediately. Call:

```ts
useDeviceShake({
  enabled: screen === 'playing'
    && activeDifficulty === 'casual'
    && motionStatus === 'granted'
    && !phoneLandscape
    && !gameOver,
  onShake: command => gameCanvasRef.current?.shake(command.direction, command.strength),
})
```

Pass `motionStatus` to HUD for the unavailable note, and reset it when returning home.

- [ ] **Step 8: Run focused tests and build**

Run: `npm test -- src/hooks/useDeviceShake.test.tsx src/game/BubbleStarGame.test.ts src/components/GameCanvas.test.tsx src/App.test.tsx`

Expected: focused tests PASS.

Run: `npm run build`

Expected: PASS with DOM motion-event typings resolved locally and no type assertions leaking into consumers.

- [ ] **Step 9: Commit sensor gameplay**

```bash
git add src/hooks/useDeviceShake.ts src/hooks/useDeviceShake.test.tsx src/game/BubbleStarGame.ts src/game/BubbleStarGame.test.ts src/components/GameCanvas.tsx src/components/GameCanvas.test.tsx src/App.tsx src/App.test.tsx
git commit -m "feat: add casual device shake physics"
```

---

### Task 6: Per-drop combo scoring, feedback, and sound

**Files:**

- Create: `src/game/comboScoring.ts`
- Create: `src/game/comboScoring.test.ts`
- Modify: `src/game/effects.ts:1-67`
- Modify: `src/game/effects.test.ts:1-78`
- Modify: `src/game/audio.ts:18-29`
- Modify: `src/game/audio.test.ts`
- Modify: `src/game/BubbleStarGame.ts:50-530`
- Modify: `src/game/BubbleStarGame.test.ts`

**Interfaces:**

- Produces: `ComboScore { count, base, bonus, total }` and `scoreCombo(base, count)`.
- Produces: `ComboFeedback { x, y, count, bonus, color, bornAt }`, `COMBO_FEEDBACK_LIFETIME_MS = 700`, and `getComboFeedbackProgress(feedback, now): number | null`.
- Produces: `GameAudio.playCombo(count): void`.

- [ ] **Step 1: Write failing pure scoring tests**

Create `comboScoring.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { scoreCombo } from './comboScoring'

describe('scoreCombo', () => {
  it.each([
    [1, 0], [2, 10], [3, 20], [4, 30], [5, 40], [6, 50], [7, 50], [20, 50],
  ])('scores event %s with bonus %s', (count, bonus) => {
    expect(scoreCombo(30, count)).toEqual({ count, base: 30, bonus, total: 30 + bonus })
  })

  it('normalizes invalid counts to the first event', () => {
    expect(scoreCombo(10, 0)).toEqual({ count: 1, base: 10, bonus: 0, total: 10 })
  })
})
```

- [ ] **Step 2: Write failing audio and effect tests**

Assert `playCombo(2)` starts at 520 Hz, higher counts rise by 80 Hz, and counts 7 and 20 use the same capped pitch. Assert a combo feedback stores exact contact coordinates, `count`, `bonus`, color and birth time, and expires after 700 game-time milliseconds.

- [ ] **Step 3: Write failing controller combo tests**

Simulate three valid collision pairs after one drop and assert `onScore` receives base, base + 10, and base + 20. Perform the next allowed drop 450 ms later, collide another pair, and assert it receives base only. Simulate seven events in one drop and assert the last two bonuses both equal 50. Verify `playCombo` and text feedback begin only at event 2 and paused real time does not age feedback.

- [ ] **Step 4: Run tests and verify failures**

Run: `npm test -- src/game/comboScoring.test.ts src/game/effects.test.ts src/game/audio.test.ts src/game/BubbleStarGame.test.ts`

Expected: FAIL because combo exports and controller state are missing.

- [ ] **Step 5: Implement the scoring and feedback primitives**

Create:

```ts
export interface ComboScore { count: number; base: number; bonus: number; total: number }

export const scoreCombo = (base: number, rawCount: number): ComboScore => {
  const count = Number.isSafeInteger(rawCount) && rawCount > 0 ? rawCount : 1
  const bonus = Math.min((count - 1) * 10, 50)
  return { count, base, bonus, total: base + bonus }
}
```

Add combo feedback creation to `effects.ts`; do not mix it into the 80-particle cap. `getComboFeedbackProgress` returns `null` after 700 ms and otherwise returns a value clamped to `[0, 1]`. `BubbleStarGame` owns a small feedback array and draws centered `连击 ×N` plus `+bonus` using Canvas `fillText`, fading and moving upward during that lifetime.

- [ ] **Step 6: Implement controller combo boundaries and audio**

Add `private comboCount = 0`; reset it only after a successful `spawnStar` in `dropAt`. In the collision success branch increment the count, call `scoreCombo(result.score, this.comboCount)`, and emit `options.onScore(combo.total)`. Keep base merge/clear audio; when `combo.bonus > 0`, enqueue feedback and call `audio.playCombo(combo.count)`.

Implement `playCombo` with:

```ts
playCombo(count: number): void {
  const level = Math.min(5, Math.max(0, count - 2))
  const frequency = 520 + level * 80
  this.playTone(frequency, 0.12, 'sine', 0.055, frequency + 120)
}
```

Clear feedback in `destroy()` and draw it after particles so the text stays legible.

- [ ] **Step 7: Run focused and full tests**

Run: `npm test -- src/game/comboScoring.test.ts src/game/effects.test.ts src/game/audio.test.ts src/game/BubbleStarGame.test.ts`

Expected: focused tests PASS.

Run: `npm test`

Expected: all tests PASS.

- [ ] **Step 8: Commit combo gameplay**

```bash
git add src/game/comboScoring.ts src/game/comboScoring.test.ts src/game/effects.ts src/game/effects.test.ts src/game/audio.ts src/game/audio.test.ts src/game/BubbleStarGame.ts src/game/BubbleStarGame.test.ts
git commit -m "feat: add per-drop combo rewards"
```

---

### Task 7: Responsive polish, roadmap status, and release verification

**Files:**

- Modify: `src/styles.css:64-463`
- Modify: `tests/styles.test.ts:1-57`
- Modify: `docs/ROADMAP.md`

**Interfaces:**

- Consumes: all component class names established in Tasks 2–6.
- Produces: phone one-screen CSS, desktop adaptive layout, compact preview badge, and documented roadmap completion.

- [ ] **Step 1: Add failing stylesheet contract tests**

Extend `tests/styles.test.ts` to require:

```ts
expect(styles).toContain('.intro-screen__options')
expect(styles).toContain('.leaderboard-screen')
expect(styles).toContain('.hud-actions')
expect(styles).toContain('.sound-icon')
expect(styles).toContain('.next-card--swap')
expect(styles).toContain('.next-card--extreme')

const badge = styles.match(/\.star-preview__tier\s*\{([^}]*)\}/)?.[1] ?? ''
expect(badge).toContain('min-width: 18px')
expect(badge).toContain('font-size: 0.56rem')
```

Also assert the mobile `.game-hud` remains four columns, `.hud-actions` owns the two small buttons, and `.page-shell--playing` retains `overflow: hidden` plus the `420 / 640` card formula.

- [ ] **Step 2: Run stylesheet test and verify failure**

Run: `npm test -- tests/styles.test.ts`

Expected: FAIL on missing new classes and old 24 px / 0.68 rem badge values.

- [ ] **Step 3: Implement responsive visual styles**

Add home option-stack and dynamic-description styles without increasing the 520 px card maximum. Add a matching leaderboard card and compact score rows. Convert `.game-hud` to four logical columns on mobile; place sound/home SVG buttons in a two-column `.hud-actions`, each at least 26 CSS px while the `<svg>` is 18–20 px. Keep desktop hit targets at least 44 px.

Change `.star-preview__tier` to `min-width: 18px`, `padding: 1px 3px`, `font-size: 0.56rem`, with `top/right` values that keep it inside the card. Style `.next-card--swap` without the global pill border radius overriding the card, and give it a visible focus ring. Ensure `.next-card--extreme` keeps the same dimensions as the preview variants.

Use `clamp()` for intro gaps and padding on short phones. Preserve the existing `.game-card` container query/fallback formulas and `height: 100dvh`/safe-area behavior.

- [ ] **Step 4: Update the roadmap status**

Rename the first two headings to `## 已实现的功能` and `## 已改进项`, preserving their item text. Leave `## 待调研的功能` unchanged so no research item is represented as delivered.

- [ ] **Step 5: Run all automated verification**

Run: `npm test`

Expected: every Vitest test PASS with no unhandled errors.

Run: `npm run build`

Expected: `tsc -b` and Vite production build PASS.

Run: `git diff --check`

Expected: no whitespace errors.

- [ ] **Step 6: Run browser acceptance**

Start the LAN-capable development server using the existing script:

```bash
npm run dev:lan
```

Use the repository browser acceptance helper or Chrome DevTools at these viewports: 390×844, 393×852, 412×915, 768×1024, and 1440×900. For each applicable viewport verify:

- home and leaderboard have no vertical scrollbar;
- phone landscape shows the orientation gate and pauses the game;
- the Canvas CSS box preserves `420 / 640`;
- casual swaps current/next and shows a guide;
- standard cannot swap or shake;
- extreme exposes neither next-star identity nor guide;
- denied sensor permission still enters casual play;
- score settlement updates only the active difficulty;
- return confirmation cancel/confirm and game-over direct home work;
- sound state persists after reload and both sound controls use SVG;
- combo feedback is visible during a forced chain and no console error occurs.

Expected: all checks pass; real-device shake is additionally smoke-tested on one iPhone or Android device because desktop motion emulation does not validate sensor hardware.

- [ ] **Step 7: Commit polish and roadmap completion**

```bash
git add src/styles.css tests/styles.test.ts docs/ROADMAP.md
git commit -m "feat: finish roadmap interface polish"
```

- [ ] **Step 8: Final repository audit**

Run: `git status --short`

Expected: only pre-existing unrelated user files remain untracked; specifically, do not add or modify `resume`.

Run: `git log -7 --oneline`

Expected: the seven implementation commits are present after the two approved design-document commits.

## Self-Review Results

- Spec coverage: every included requirement maps to Tasks 1–7; all research items remain excluded.
- Boundary coverage: permission denial, storage failure, same-frame scoring, duplicate collision, pause, cleanup, keyboard focus, DPR-safe preview and phone one-screen behavior have explicit tests or browser checks.
- Type consistency: `DifficultyId`, `HighScores`, `MotionPermissionStatus`, `ShakeDirection`, `GameCanvasHandle`, `ComboScore` and all component prop names are introduced before consumption.
- Dependency check: no package installation or new runtime dependency is required.
- Workspace safety: every commit stages an explicit path list and leaves the pre-existing `resume` file untouched.
