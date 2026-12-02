# 合成大西瓜 SPA Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 构建一个支持真实物理碰撞、桌面鼠标与移动触控、本机最高分持久化的单页“合成大西瓜”游戏。

**Architecture:** React 只维护分数、弹窗、预览和设置等低频 UI 状态；`WatermelonGame` 类独占 Matter.js 世界、逐帧更新、Canvas 绘制和输入。水果配置、合成判定、危险线计时与存储均为独立纯模块，以便测试而不依赖浏览器物理循环。

**Tech Stack:** React、TypeScript、Vite、Matter.js、Vitest、Testing Library、Canvas 2D、Web Audio API、localStorage

## Global Constraints

- 无后端、用户账户、联网排行榜、多人模式、关卡、道具、付费或广告。
- 同时支持现代桌面浏览器鼠标和移动浏览器 Pointer Events 触控。
- 最高分只保存在固定键 `merge-watermelon:high-score:v1`，存储失败不影响游戏。
- React 不参与逐帧物理更新；Matter.js 与 Canvas 资源必须在卸载时清理。
- 程序绘制全部水果与效果，不依赖外部图片或音频资源。
- 水果短暂越线不结束；只有连续越线达到阈值才结束游戏。
- 设计基线：`docs/superpowers/specs/2026-07-16-merge-watermelon-design.md`。

---

## File Map

- `package.json`：脚本和运行、测试依赖。
- `vite.config.ts`、`tsconfig*.json`、`index.html`：Vite/TypeScript 入口配置。
- `src/main.tsx`：挂载 React 根节点。
- `src/App.tsx`：组合 HUD、游戏画布与结束弹窗，维护低频状态。
- `src/styles.css`：响应式卡通视觉、面板和弹窗样式。
- `src/game/fruitConfig.ts`：水果等级、尺寸、配色、分数和随机投放规则。
- `src/game/gameRules.ts`：纯合成规则、碰撞去重和危险线计时器。
- `src/game/scoreStorage.ts`：最高分安全读写。
- `src/game/audio.ts`：用户手势后启用的程序化合成音效。
- `src/game/WatermelonGame.ts`：Matter.js 生命周期、输入、投放、合成、越线和 Canvas 绘制。
- `src/components/GameCanvas.tsx`：React 与 `WatermelonGame` 的窄适配层。
- `src/components/GameHUD.tsx`：分数、最高分、下一个水果和声音按钮。
- `src/components/GameOverDialog.tsx`：结束信息和重开按钮。
- `src/test/setup.ts`：DOM 测试初始化。
- `src/**/*.test.ts(x)`：对应模块与界面行为测试。

---

### Task 1: 工程骨架与水果升级链

**Files:**

- Create: `package.json`
- Create: `vite.config.ts`
- Create: `tsconfig.json`
- Create: `tsconfig.app.json`
- Create: `tsconfig.node.json`
- Create: `index.html`
- Create: `src/vite-env.d.ts`
- Create: `src/test/setup.ts`
- Create: `src/game/fruitConfig.test.ts`
- Create: `src/game/fruitConfig.ts`

**Interfaces:**

- Produces: `FruitLevel`, `FruitDefinition`, `FRUITS`, `SPAWNABLE_LEVELS`, `getFruit(level)`, `getNextFruit(level)`, `randomSpawnLevel(random?)`.

- [ ] **Step 1: 创建最小 Vite/Vitest 配置**

`package.json` 必须包含：

```json
{
  "name": "to-the-melon",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "dependencies": {
    "@vitejs/plugin-react": "latest",
    "matter-js": "latest",
    "react": "latest",
    "react-dom": "latest"
  },
  "devDependencies": {
    "@testing-library/jest-dom": "latest",
    "@testing-library/react": "latest",
    "@types/matter-js": "latest",
    "@types/react": "latest",
    "@types/react-dom": "latest",
    "jsdom": "latest",
    "typescript": "latest",
    "vite": "latest",
    "vitest": "latest"
  }
}
```

`vite.config.ts` 配置 React 插件与 `test.environment = 'jsdom'`、`setupFiles = ['./src/test/setup.ts']`。三个 TypeScript 配置采用 Vite React 标准配置并开启 `strict`、`noUnusedLocals`、`noUnusedParameters`。`index.html` 只包含 `#root` 与 `/src/main.tsx` 模块入口。

- [ ] **Step 2: 安装依赖**

Run: `npm install`

Expected: 生成 `node_modules` 与 `package-lock.json`，命令退出码为 0。

- [ ] **Step 3: 先写失败的水果规则测试**

```ts
import { describe, expect, it } from 'vitest'
import { FRUITS, SPAWNABLE_LEVELS, getNextFruit, randomSpawnLevel } from './fruitConfig'

describe('fruitConfig', () => {
  it('forms a continuous upgrade chain ending at watermelon', () => {
    expect(FRUITS).toHaveLength(11)
    FRUITS.slice(0, -1).forEach((fruit, index) => {
      expect(fruit.level).toBe(index)
      expect(fruit.nextLevel).toBe(index + 1)
      expect(fruit.score).toBeGreaterThan(0)
    })
    expect(FRUITS.at(-1)).toMatchObject({ name: '大西瓜', nextLevel: null })
  })

  it('only spawns one of the four smallest fruits', () => {
    expect(SPAWNABLE_LEVELS).toEqual([0, 1, 2, 3])
    expect(randomSpawnLevel(() => 0)).toBe(0)
    expect(randomSpawnLevel(() => 0.9999)).toBe(3)
  })

  it('returns no successor for the watermelon', () => {
    expect(getNextFruit(10)).toBeNull()
  })
})
```

- [ ] **Step 4: 运行测试确认失败**

Run: `npm test -- src/game/fruitConfig.test.ts`

Expected: FAIL，提示无法解析 `./fruitConfig`。

- [ ] **Step 5: 实现水果配置**

```ts
export type FruitLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10

export interface FruitDefinition {
  level: FruitLevel
  name: string
  radius: number
  color: string
  accent: string
  score: number
  nextLevel: FruitLevel | null
}

export const FRUITS: readonly FruitDefinition[] = [
  { level: 0, name: '樱桃', radius: 16, color: '#ef476f', accent: '#b51f45', score: 2, nextLevel: 1 },
  { level: 1, name: '草莓', radius: 21, color: '#ff5d73', accent: '#d92f4d', score: 4, nextLevel: 2 },
  { level: 2, name: '葡萄', radius: 27, color: '#8b5cf6', accent: '#6035bd', score: 7, nextLevel: 3 },
  { level: 3, name: '橘子', radius: 34, color: '#ff9f1c', accent: '#e27200', score: 11, nextLevel: 4 },
  { level: 4, name: '柠檬', radius: 41, color: '#ffd23f', accent: '#e4ad00', score: 16, nextLevel: 5 },
  { level: 5, name: '猕猴桃', radius: 49, color: '#9bc53d', accent: '#638b22', score: 22, nextLevel: 6 },
  { level: 6, name: '番茄', radius: 58, color: '#f94144', accent: '#bd2528', score: 29, nextLevel: 7 },
  { level: 7, name: '桃子', radius: 68, color: '#ff8fab', accent: '#e45f82', score: 37, nextLevel: 8 },
  { level: 8, name: '菠萝', radius: 79, color: '#f9c74f', accent: '#d89d19', score: 46, nextLevel: 9 },
  { level: 9, name: '哈密瓜', radius: 91, color: '#90be6d', accent: '#5f9140', score: 56, nextLevel: 10 },
  { level: 10, name: '大西瓜', radius: 105, color: '#43aa5f', accent: '#187a38', score: 0, nextLevel: null },
]

export const SPAWNABLE_LEVELS = [0, 1, 2, 3] as const

export const getFruit = (level: FruitLevel) => FRUITS[level]
export const getNextFruit = (level: FruitLevel) => {
  const next = getFruit(level).nextLevel
  return next === null ? null : getFruit(next)
}
export const randomSpawnLevel = (random = Math.random): FruitLevel =>
  SPAWNABLE_LEVELS[Math.min(SPAWNABLE_LEVELS.length - 1, Math.floor(random() * SPAWNABLE_LEVELS.length))]
```

- [ ] **Step 6: 验证并提交**

Run: `npm test -- src/game/fruitConfig.test.ts`

Expected: 3 tests PASS。

Run: `git add package.json package-lock.json vite.config.ts tsconfig*.json index.html src/vite-env.d.ts src/test/setup.ts src/game/fruitConfig.* && git commit -m "chore: scaffold game and define fruits"`

---

### Task 2: 可测试的合成、危险线与最高分规则

**Files:**

- Create: `src/game/gameRules.test.ts`
- Create: `src/game/gameRules.ts`
- Create: `src/game/scoreStorage.test.ts`
- Create: `src/game/scoreStorage.ts`

**Interfaces:**

- Consumes: `FruitLevel`, `getFruit`, `getNextFruit` from `fruitConfig.ts`.
- Produces: `getMergeResult(a, b): MergeResult | null`, `CollisionLedger.tryConsume(a, b): boolean`, `DangerTracker.update(id, isOverLine, now): boolean`, `readHighScore(storage?)`, `writeHighScore(score, storage?)`.

- [ ] **Step 1: 写合成与危险线失败测试**

```ts
import { describe, expect, it } from 'vitest'
import { CollisionLedger, DangerTracker, getMergeResult } from './gameRules'

describe('game rules', () => {
  it('merges equal non-final levels with configured score', () => {
    expect(getMergeResult(2, 2)).toEqual({ nextLevel: 3, score: 7 })
    expect(getMergeResult(2, 3)).toBeNull()
    expect(getMergeResult(10, 10)).toBeNull()
  })

  it('consumes each body once even across different pairs', () => {
    const ledger = new CollisionLedger()
    expect(ledger.tryConsume(11, 12)).toBe(true)
    expect(ledger.tryConsume(11, 13)).toBe(false)
    expect(ledger.tryConsume(12, 11)).toBe(false)
  })

  it('requires continuous time above the danger line', () => {
    const danger = new DangerTracker(1500)
    expect(danger.update(1, true, 1000)).toBe(false)
    expect(danger.update(1, true, 2400)).toBe(false)
    expect(danger.update(1, false, 2450)).toBe(false)
    expect(danger.update(1, true, 3000)).toBe(false)
    expect(danger.update(1, true, 4500)).toBe(true)
  })
})
```

- [ ] **Step 2: 确认规则测试失败并实现最小逻辑**

Run: `npm test -- src/game/gameRules.test.ts`

Expected: FAIL，提示无法解析 `./gameRules`。

实现以下公开形状；`DangerTracker.update` 在离线时删除该 ID 的开始时间，在线首次记录 `now`，连续时间 `>= thresholdMs` 时返回 `true`：

```ts
export interface MergeResult { nextLevel: FruitLevel; score: number }

export const getMergeResult = (a: FruitLevel, b: FruitLevel): MergeResult | null => {
  if (a !== b) return null
  const source = getFruit(a)
  const next = getNextFruit(a)
  return next ? { nextLevel: next.level, score: source.score } : null
}

export class CollisionLedger {
  private consumed = new Set<number>()
  tryConsume(a: number, b: number) {
    if (this.consumed.has(a) || this.consumed.has(b)) return false
    this.consumed.add(a); this.consumed.add(b); return true
  }
  clear() { this.consumed.clear() }
}
```

- [ ] **Step 3: 写最高分失败测试**

```ts
import { describe, expect, it, vi } from 'vitest'
import { HIGH_SCORE_KEY, readHighScore, writeHighScore } from './scoreStorage'

describe('scoreStorage', () => {
  it('reads a finite non-negative integer', () => {
    const storage = { getItem: vi.fn(() => '42'), setItem: vi.fn() }
    expect(readHighScore(storage)).toBe(42)
  })

  it.each(['broken', '-2', '1.5', 'Infinity'])('falls back for %s', value => {
    const storage = { getItem: vi.fn(() => value), setItem: vi.fn() }
    expect(readHighScore(storage)).toBe(0)
  })

  it('swallows storage errors and writes only valid scores', () => {
    const storage = { getItem: vi.fn(() => { throw new Error('blocked') }), setItem: vi.fn() }
    expect(readHighScore(storage)).toBe(0)
    expect(writeHighScore(9, storage)).toBe(true)
    expect(storage.setItem).toHaveBeenCalledWith(HIGH_SCORE_KEY, '9')
  })
})
```

- [ ] **Step 4: 实现安全存储**

```ts
export const HIGH_SCORE_KEY = 'merge-watermelon:high-score:v1'
type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

const fallbackStorage = (): StorageLike | undefined => {
  try { return window.localStorage } catch { return undefined }
}

export const readHighScore = (storage = fallbackStorage()): number => {
  if (!storage) return 0
  try {
    const value = Number(storage.getItem(HIGH_SCORE_KEY))
    return Number.isSafeInteger(value) && value >= 0 ? value : 0
  } catch { return 0 }
}

export const writeHighScore = (score: number, storage = fallbackStorage()): boolean => {
  if (!storage || !Number.isSafeInteger(score) || score < 0) return false
  try { storage.setItem(HIGH_SCORE_KEY, String(score)); return true } catch { return false }
}
```

- [ ] **Step 5: 验证并提交**

Run: `npm test -- src/game/gameRules.test.ts src/game/scoreStorage.test.ts`

Expected: 所有规则与存储测试 PASS。

Run: `git add src/game/gameRules.* src/game/scoreStorage.* && git commit -m "feat: add scoring danger and storage rules"`

---

### Task 3: Matter.js 物理控制器与 Canvas 绘制

**Files:**

- Create: `src/game/WatermelonGame.ts`
- Create: `src/game/audio.ts`
- Create: `src/components/GameCanvas.tsx`
- Create: `src/components/GameCanvas.test.tsx`

**Interfaces:**

- Consumes: `FRUITS`, `FruitLevel`, `getFruit`, `randomSpawnLevel`, `getMergeResult`, `CollisionLedger`, `DangerTracker`.
- Produces: `WatermelonGame(canvas, options)`, `.start()`, `.destroy()`, `.setMuted(muted)`, `.dropAt(clientX)`, and `<GameCanvas restartKey muted onScore onNextFruit onGameOver />`.

- [ ] **Step 1: 写 React 生命周期失败测试**

Mock `WatermelonGame` and verify one instance is started on mount, receives `setMuted`, and is destroyed on unmount:

```tsx
it('owns and cleans up one game controller', () => {
  const view = render(<GameCanvas restartKey={0} muted={false} onScore={vi.fn()} onNextFruit={vi.fn()} onGameOver={vi.fn()} />)
  expect(start).toHaveBeenCalledOnce()
  view.rerender(<GameCanvas restartKey={0} muted onScore={vi.fn()} onNextFruit={vi.fn()} onGameOver={vi.fn()} />)
  expect(setMuted).toHaveBeenLastCalledWith(true)
  view.unmount()
  expect(destroy).toHaveBeenCalledOnce()
})
```

Run: `npm test -- src/components/GameCanvas.test.tsx`

Expected: FAIL，组件或控制器不存在。

- [ ] **Step 2: 实现窄 React 适配层**

`GameCanvas` 只渲染容器和 `<canvas aria-label="合成大西瓜游戏区域" />`。用 ref 持有最新回调，传给控制器的稳定包装函数从 ref 调用它们；创建控制器的 effect 只依赖 `restartKey`，避免每次加分都重建物理世界。第二个 effect 调用 `setMuted(muted)`。禁止把逐帧位置写入 React state。

- [ ] **Step 3: 实现音频控制器**

`GameAudio` 提供 `setMuted(boolean)`、`playDrop()`、`playMerge(level)`、`playGameOver()`、`destroy()`。首次播放时创建或恢复 `AudioContext`；每个音效使用 oscillator + gain，合成后断开节点；API 缺失或调用失败时静默返回。

- [ ] **Step 4: 实现物理世界生命周期**

`WatermelonGameOptions` 必须是：

```ts
export interface WatermelonGameOptions {
  onScore: (delta: number) => void
  onNextFruit: (level: FruitLevel) => void
  onGameOver: () => void
  muted: boolean
}
```

控制器使用设计坐标 `420 × 640`，危险线 `y = 112`，连续越线阈值 `1500ms`，投放冷却 `450ms`。`start()` 创建 Engine、静态地板和左右墙，注册 `collisionStart`、Pointer Events 和 `ResizeObserver`，然后启动单个 `requestAnimationFrame`。`destroy()` 取消动画帧、移除全部监听器、clear world/engine、清理音频，并设置 destroyed 防止异步回调继续工作。

- [ ] **Step 5: 实现投放、合成与结束判定**

刚体 `plugin.game` 元数据形状固定为：

```ts
interface FruitBodyData {
  kind: 'fruit'
  level: FruitLevel
  bornAt: number
  consumed: boolean
}
```

指针坐标由 canvas `getBoundingClientRect()` 映射到设计坐标，预览中心限制在 `[radius + 12, 408 - radius]`。桌面 `pointerdown` 投放；触控 `pointermove` 选择位置、`pointerup` 投放；容器设置 pointer capture。投放后 450ms 内拒绝新投放。

`collisionStart` 对同级水果调用 `getMergeResult` 与 `CollisionLedger.tryConsume`，立即标记 consumed、移除两刚体，在平均接触点生成后继水果，回调 `onScore(result.score)` 并播放合成音。每次物理更新检查出生超过 700ms 的非 consumed 水果；当其顶部 `position.y - radius < 112` 时更新 `DangerTracker`，任一达到 1500ms 即只触发一次 game over、停止输入并播放结束音。

- [ ] **Step 6: 实现 Canvas 绘制**

每帧按 canvas CSS 尺寸和 devicePixelRatio 设置实际像素，统一缩放到 `420 × 640` 坐标。按顺序绘制：奶油色容器背景、危险虚线与警示光晕、投放引导虚线、物理水果、待投放水果、合成粒子。水果绘制包含主体圆、内侧高光、两点眼睛、弧线嘴和适用等级的绿色叶片；颜色只读取 `fruitConfig`。粒子带 `bornAt`，超过 450ms 删除并限制最多 80 个。

- [ ] **Step 7: 验证并提交**

Run: `npm test -- src/components/GameCanvas.test.tsx src/game/gameRules.test.ts`

Expected: PASS，卸载清理断言成立。

Run: `git add src/game/WatermelonGame.ts src/game/audio.ts src/components/GameCanvas.* && git commit -m "feat: add physics game canvas"`

---

### Task 4: HUD、结束弹窗、应用状态与响应式视觉

**Files:**

- Create: `src/components/GameHUD.tsx`
- Create: `src/components/GameOverDialog.tsx`
- Create: `src/App.test.tsx`
- Create: `src/App.tsx`
- Create: `src/main.tsx`
- Create: `src/styles.css`

**Interfaces:**

- Consumes: `<GameCanvas />`, `FruitLevel`, `getFruit`, `readHighScore`, `writeHighScore`.
- Produces: 完整 `<App />` 与浏览器入口。

- [ ] **Step 1: 写应用状态失败测试**

Mock `GameCanvas` 为带“加分”和“结束”按钮的测试替身，其中“加分”调用 `onScore(11)`，然后验证：

```tsx
it('updates score, persists a new record, and restarts', async () => {
  localStorage.setItem('merge-watermelon:high-score:v1', '10')
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: '加分' }))
  fireEvent.click(screen.getByRole('button', { name: '结束' }))
  expect(screen.getByText('游戏结束')).toBeInTheDocument()
  expect(localStorage.getItem('merge-watermelon:high-score:v1')).toBe('11')
  fireEvent.click(screen.getByRole('button', { name: '再玩一次' }))
  expect(screen.queryByText('游戏结束')).not.toBeInTheDocument()
  expect(screen.getByText('0')).toBeInTheDocument()
})
```

Run: `npm test -- src/App.test.tsx`

Expected: FAIL，`App` 尚不存在。

- [ ] **Step 2: 实现 HUD 与弹窗**

`GameHUD` props 为 `{ score: number; highScore: number; nextLevel: FruitLevel; muted: boolean; onToggleMuted(): void }`。显示“当前分数”“最高纪录”“下一个”与带 `aria-label` 的声音按钮，并以 `getFruit(nextLevel)` 绘制 CSS 预览圆。

`GameOverDialog` props 为 `{ score: number; highScore: number; onRestart(): void }`，使用 `role="dialog"`、`aria-modal="true"`，显示“游戏结束”、本局分数、最高纪录及“再玩一次”按钮。

- [ ] **Step 3: 实现 App 状态流**

初始化：`score = 0`、`highScore = readHighScore()`、`nextLevel = 0`、`gameOver = false`、`muted = false`、`restartKey = 0`。`onScore(delta)` 使用函数式 setState；`onGameOver` 从最新 score 计算 `Math.max(score, highScore)`，只在提高时调用 `writeHighScore`，然后显示弹窗。重新开始清零 score、隐藏弹窗并递增 restartKey。页面包含标题“合成大西瓜”和提示“移动位置，点击投放，相同水果碰撞即可合成”。

- [ ] **Step 4: 实现响应式卡通样式**

`styles.css` 使用 CSS 自定义属性定义奶油色、暖黄、深绿和珊瑚红；`body` 以柔和径向渐变铺满视口。`.app-shell` 在桌面为 HUD 与最大宽度 440px 游戏卡片布局，窄于 760px 时改为单列；画布 `width: 100%`、`aspect-ratio: 420 / 640`、`touch-action: none`。按钮必须具有 hover、active、`:focus-visible` 状态；结束遮罩固定覆盖游戏卡片且不依赖全屏尺寸。

- [ ] **Step 5: 挂载入口并验证**

`src/main.tsx` 导入 React、`createRoot`、`App` 与 `styles.css`，在 `StrictMode` 下挂载到 `#root`。

Run: `npm test -- src/App.test.tsx`

Expected: PASS。

Run: `npm run build`

Expected: TypeScript 与 Vite build 均退出码 0，并生成 `dist/`。

Run: `git add src/App.* src/main.tsx src/styles.css src/components/GameHUD.tsx src/components/GameOverDialog.tsx && git commit -m "feat: add responsive game interface"`

---

### Task 5: 全量回归与浏览器交互验收

**Files:**

- Modify: only files implicated by a failing check
- Create: none

**Interfaces:**

- Consumes: 完整应用。
- Produces: 可构建、可操作且满足设计规格的 SPA。

- [ ] **Step 1: 运行全量自动化检查**

Run: `npm test`

Expected: 全部测试 PASS，无未处理异常或泄漏提示。

Run: `npm run build`

Expected: TypeScript 检查和 Vite 生产构建 PASS。

- [ ] **Step 2: 启动本地应用进行桌面验收**

Run: `npm run dev -- --host 127.0.0.1`

Expected: Vite 提供本地 URL。浏览器确认鼠标水平预览与点击投放、自然碰撞堆叠、同级合成计分、下一水果更新、声音开关、危险线延迟判定、结束后禁止投放及重开清零。

- [ ] **Step 3: 进行移动视口验收**

在浏览器设备模式使用 390×844 视口，确认单列布局无横向滚动，Pointer Events 可拖动选择位置并在松手投放，游戏区域触控不滚动页面，按钮仍可点击。

- [ ] **Step 4: 验证本机最高分持久化**

完成一局产生非零最高分，刷新页面并确认“最高纪录”保留；将 localStorage 键改为无效值后刷新，确认显示 0 且游戏仍可开始。

- [ ] **Step 5: 检查清理与仓库状态**

反复重开至少三次并改变视口尺寸，确认没有多次投放、重复计分或明显动画加速；检查控制台无 React、Matter.js 或 AudioContext 错误。

Run: `git status --short`

Expected: 只允许计划内、尚未提交的修复；不得包含 `dist/` 或 `node_modules/`。若缺少忽略规则，创建 `.gitignore`，内容为 `node_modules/`、`dist/`、`*.local` 后提交。

- [ ] **Step 6: 提交最终验收修复**

Run: `git add .gitignore src package.json package-lock.json vite.config.ts tsconfig*.json index.html && git commit -m "test: complete game acceptance checks"`

Expected: 若没有需要提交的变化，Git 报告 working tree clean；若有修复，生成一个只包含验收修复的提交。
