# 气泡五角星玩法调整 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将现有水果连续升级玩法改造成五色三阶气泡五角星玩法，并让两个同色三阶星星碰撞后消除。

**Architecture:** 用独立的 `StarColor` 与 `StarTier` 二维模型替换单一水果等级；纯配置模块负责 5×3 组合与 60/30/10 随机规则，纯碰撞规则返回 `merge`、`clear` 或 `null`。`BubbleStarGame` 继续独占 Matter.js 与逐帧 Canvas，React 只接收 `StarKind` 预览、分数和结束事件。

**Tech Stack:** React、TypeScript、Vite、Matter.js、Vitest、Testing Library、Canvas 2D、Web Audio API、localStorage

## Global Constraints

- 五种颜色固定为珊瑚红、金黄、薄荷绿、湖蓝、葡萄紫，每种颜色等概率 20%。
- 三阶投放概率固定为一阶 60%、二阶 30%、三阶 10%。
- 只有颜色和阶级都相同的星星才能处理碰撞：一阶升二阶、二阶升三阶、三阶二合一消除。
- 气泡半径固定为一阶 24、二阶 38、三阶 54；得分固定为 10、30、80。
- 三阶消除只移除两个刚体，不生成新刚体，不影响附近星星。
- 新最高分只使用 `bubble-star:high-score:v1`；不得读取、修改或删除旧键 `merge-watermelon:high-score:v1`。
- 保留现有 420×640 设计坐标、450ms 投放冷却、700ms 出生保护和 1500ms 连续越线结束规则。
- 桌面鼠标、移动 Pointer Events、响应式布局、声音降级、模态无障碍和资源清理不得回归。
- 所有气泡、五角星与粒子由程序绘制，不增加图片或音频资源。
- 设计基线：`docs/superpowers/specs/2026-07-17-bubble-star-game-design.md`。

---

## File Map

- `src/game/starConfig.ts`：颜色/阶级类型、15 种组合、尺寸、得分、名称和随机投放。
- `src/game/starConfig.test.ts`：配置完整性与概率区间边界。
- `src/game/gameRules.ts`：星星碰撞的 merge/clear/null 纯规则，保留碰撞账本与危险计时。
- `src/game/gameRules.test.ts`：颜色、阶级、终阶消除与现有状态工具测试。
- `src/game/starDrawing.ts`：五角星路径、透明气泡和阶级装饰的 Canvas 绘制。
- `src/game/starDrawing.test.ts`：五角星几何与绘制分支行为。
- `src/game/BubbleStarGame.ts`：星星刚体、物理碰撞、终阶消除、危险线、输入和粒子。
- `src/game/BubbleStarGame.test.ts`：普通合成、三阶消除、坐标映射和计分一次性。
- `src/game/audio.ts`：接收 `StarTier` 并新增三阶破裂音。
- `src/components/GameCanvas.tsx`：实例化 `BubbleStarGame`，回调下一 `StarKind`。
- `src/components/GameHUD.tsx`：显示下一星星的颜色、阶级和 CSS 预览。
- `src/App.tsx`：气泡星星文案、下一星星状态与新最高分。
- `src/styles.css`：星空点缀、气泡五角星预览和主题颜色。
- `src/game/scoreStorage.ts`：切换固定存储键。
- `src/**/*.test.ts(x)`：对应 UI、存储和主题回归。
- Delete `src/game/fruitConfig.ts`、`src/game/fruitConfig.test.ts`、`src/game/WatermelonGame.ts`、`src/game/WatermelonGame.test.ts`。

---

### Task 1: 星星配置与碰撞规则

**Files:**

- Create: `src/game/starConfig.ts`
- Create: `src/game/starConfig.test.ts`
- Modify: `src/game/gameRules.ts`
- Modify: `src/game/gameRules.test.ts`

**Interfaces:**

- Produces: `StarColor`, `StarTier`, `StarKind`, `STAR_COLORS`, `STAR_TIERS`, `getStarColor`, `getStarTier`, `getStarName`, `randomStarKind`.
- Produces: `StarCollisionResult`, `getStarCollisionResult(a, b)`.
- Preserves: `CollisionLedger`, `DangerTracker` public behavior.

- [ ] **Step 1: 写星星配置失败测试**

```ts
import { describe, expect, it } from 'vitest'
import {
  STAR_COLORS, STAR_TIERS, getStarName, randomStarKind,
} from './starConfig'

describe('starConfig', () => {
  it('defines five colors and three fixed tiers', () => {
    expect(STAR_COLORS.map(({ id }) => id)).toEqual(['coral', 'gold', 'mint', 'sky', 'grape'])
    expect(STAR_TIERS).toEqual([
      { tier: 1, radius: 24, weight: 0.6, score: 10 },
      { tier: 2, radius: 38, weight: 0.3, score: 30 },
      { tier: 3, radius: 54, weight: 0.1, score: 80 },
    ])
    expect(STAR_COLORS.length * STAR_TIERS.length).toBe(15)
    expect(getStarName({ color: 'sky', tier: 2 })).toBe('湖蓝 · 二阶')
  })

  it.each([
    [0, 'coral'], [0.199999, 'coral'], [0.2, 'gold'], [0.4, 'mint'],
    [0.6, 'sky'], [0.8, 'grape'], [0.999999, 'grape'],
  ] as const)('maps color random %s to %s', (value, color) => {
    expect(randomStarKind(() => value, () => 0).color).toBe(color)
  })

  it.each([[0, 1], [0.599999, 1], [0.6, 2], [0.899999, 2], [0.9, 3], [0.999999, 3]] as const)(
    'maps tier random %s to tier %s',
    (value, tier) => expect(randomStarKind(() => 0, () => value).tier).toBe(tier),
  )
})
```

- [ ] **Step 2: 运行配置测试确认 RED**

Run: `npm test -- src/game/starConfig.test.ts`

Expected: FAIL，提示无法解析 `./starConfig`。

- [ ] **Step 3: 实现二维配置与随机边界**

```ts
export type StarColor = 'coral' | 'gold' | 'mint' | 'sky' | 'grape'
export type StarTier = 1 | 2 | 3
export interface StarKind { color: StarColor; tier: StarTier }
export interface StarColorConfig {
  id: StarColor; name: string; fill: string; accent: string; highlight: string
}
export interface StarTierConfig {
  tier: StarTier; radius: number; weight: number; score: number
}

export const STAR_COLORS: readonly StarColorConfig[] = [
  { id: 'coral', name: '珊瑚红', fill: '#ff6b7a', accent: '#c73b50', highlight: '#ffd1d7' },
  { id: 'gold', name: '金黄', fill: '#ffd166', accent: '#c88b16', highlight: '#fff1b8' },
  { id: 'mint', name: '薄荷绿', fill: '#65d6a4', accent: '#238a62', highlight: '#c8f7e4' },
  { id: 'sky', name: '湖蓝', fill: '#57b8ff', accent: '#2476b8', highlight: '#ccecff' },
  { id: 'grape', name: '葡萄紫', fill: '#a779e9', accent: '#6841a7', highlight: '#e4d4ff' },
]
export const STAR_TIERS: readonly StarTierConfig[] = [
  { tier: 1, radius: 24, weight: 0.6, score: 10 },
  { tier: 2, radius: 38, weight: 0.3, score: 30 },
  { tier: 3, radius: 54, weight: 0.1, score: 80 },
]
export const getStarColor = (color: StarColor) => STAR_COLORS.find(item => item.id === color)!
export const getStarTier = (tier: StarTier) => STAR_TIERS[tier - 1]
export const getStarName = (star: StarKind) => `${getStarColor(star.color).name} · ${['', '一阶', '二阶', '三阶'][star.tier]}`
export const randomStarKind = (
  colorRandom = Math.random,
  tierRandom = Math.random,
): StarKind => {
  const colorIndex = Math.min(4, Math.floor(colorRandom() * 5))
  const value = tierRandom()
  return { color: STAR_COLORS[colorIndex].id, tier: value < 0.6 ? 1 : value < 0.9 ? 2 : 3 }
}
```

- [ ] **Step 4: 写星星碰撞规则失败测试**

```ts
it('merges matching tier one and two stars, then clears tier three', () => {
  expect(getStarCollisionResult({ color: 'sky', tier: 1 }, { color: 'sky', tier: 1 })).toEqual({
    action: 'merge', next: { color: 'sky', tier: 2 }, score: 10,
  })
  expect(getStarCollisionResult({ color: 'mint', tier: 2 }, { color: 'mint', tier: 2 })).toEqual({
    action: 'merge', next: { color: 'mint', tier: 3 }, score: 30,
  })
  expect(getStarCollisionResult({ color: 'grape', tier: 3 }, { color: 'grape', tier: 3 })).toEqual({
    action: 'clear', score: 80,
  })
})

it('rejects different colors or tiers', () => {
  expect(getStarCollisionResult({ color: 'coral', tier: 1 }, { color: 'gold', tier: 1 })).toBeNull()
  expect(getStarCollisionResult({ color: 'coral', tier: 1 }, { color: 'coral', tier: 2 })).toBeNull()
})
```

- [ ] **Step 5: 运行规则测试确认 RED**

Run: `npm test -- src/game/gameRules.test.ts`

Expected: FAIL，`getStarCollisionResult` 尚未导出。

- [ ] **Step 6: 用判别联合新增星星规则**

```ts
export type StarCollisionResult =
  | { action: 'merge'; next: StarKind; score: number }
  | { action: 'clear'; score: number }

export const getStarCollisionResult = (a: StarKind, b: StarKind): StarCollisionResult | null => {
  if (a.color !== b.color || a.tier !== b.tier) return null
  const score = getStarTier(a.tier).score
  if (a.tier === 3) return { action: 'clear', score }
  return { action: 'merge', next: { color: a.color, tier: (a.tier + 1) as StarTier }, score }
}
```

暂时保留 `MergeResult` 与 `getMergeResult`，使尚未迁移的 `WatermelonGame` 在本任务提交后仍可运行；Task 3 迁移运行时后立即删除这两个过渡导出。保留 `CollisionLedger` 和 `DangerTracker` 原实现及既有测试。

- [ ] **Step 7: 验证并提交**

Run: `npm test -- src/game/starConfig.test.ts src/game/gameRules.test.ts`

Expected: 配置和规则测试全部 PASS。

Run: `npm test`

Expected: 全量测试 PASS；旧运行时尚未消费新规则，但不受影响。

Run: `git add src/game/starConfig.* src/game/gameRules.* && git commit -m "feat: define bubble star rules"`

---

### Task 2: 气泡五角星 Canvas 绘制单元

**Files:**

- Create: `src/game/starDrawing.ts`
- Create: `src/game/starDrawing.test.ts`

**Interfaces:**

- Consumes: `StarKind`, `getStarColor`, `getStarTier`.
- Produces: `buildStarPoints(outerRadius)`, `drawBubbleStar(context, x, y, star, angle, alpha?)`.

- [ ] **Step 1: 写五角星几何失败测试**

```ts
it('builds ten alternating outer and inner star points', () => {
  const points = buildStarPoints(20)
  expect(points).toHaveLength(10)
  expect(Math.hypot(points[0].x, points[0].y)).toBeCloseTo(20)
  expect(Math.hypot(points[1].x, points[1].y)).toBeCloseTo(9.6)
  expect(points[0].y).toBeCloseTo(-20)
})
```

- [ ] **Step 2: 运行几何测试确认 RED**

Run: `npm test -- src/game/starDrawing.test.ts`

Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现确定性五角星点列**

```ts
export interface Point { x: number; y: number }
export const buildStarPoints = (outerRadius: number): readonly Point[] =>
  Array.from({ length: 10 }, (_, index) => {
    const radius = index % 2 === 0 ? outerRadius : outerRadius * 0.48
    const angle = -Math.PI / 2 + index * Math.PI / 5
    return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius }
  })
```

- [ ] **Step 4: 写绘制分支测试**

使用带 `vi.fn()` 的最小 Canvas context 假对象，分别绘制一阶和三阶，断言两者都调用气泡 `arc` 与五角星路径；三阶比一阶产生更多 `arc`/`lineTo` 调用以覆盖外发光和小闪光装饰。测试不得断言浏览器私有像素实现。

- [ ] **Step 5: 实现程序化气泡星星绘制**

`drawBubbleStar` 必须按以下顺序绘制：

1. 在 `(x, y)` 保存并平移 context，应用 alpha。
2. 绘制低透明度同色圆形气泡、白色描边与屏幕方向的左上椭圆高光。
3. 仅旋转内部星形；按阶级使用半径比例 `0.55`、`0.63`、`0.70`。
4. 用 `buildStarPoints` 创建路径，填充主体色并描边强调色。
5. 二阶增加内层高光描边；三阶设置同色 shadowBlur 并绘制四个小闪光。
6. 恢复 context，保证不泄漏 transform、shadow 或 alpha。

- [ ] **Step 6: 验证并提交**

Run: `npm test -- src/game/starDrawing.test.ts`

Expected: 几何与绘制分支测试 PASS。

Run: `git add src/game/starDrawing.* && git commit -m "feat: draw bubble wrapped stars"`

---

### Task 3: 物理运行时迁移与三阶消除

**Files:**

- Create: `src/game/BubbleStarGame.ts`
- Create: `src/game/BubbleStarGame.test.ts`
- Modify: `src/game/audio.ts`
- Modify: `src/game/audio.test.ts`
- Modify: `src/components/GameCanvas.tsx`
- Modify: `src/components/GameCanvas.test.tsx`
- Modify: `src/App.tsx`
- Modify: `src/App.test.tsx`
- Modify: `src/components/GameHUD.tsx`
- Delete: `src/game/WatermelonGame.ts`
- Delete: `src/game/WatermelonGame.test.ts`
- Delete: `src/game/fruitConfig.ts`
- Delete: `src/game/fruitConfig.test.ts`

**Interfaces:**

- Consumes: `StarKind`, `randomStarKind`, `getStarTier`, `getStarColor`, `getStarCollisionResult`, `drawBubbleStar`.
- Produces: `BubbleStarGameOptions`, `BubbleStarGame.start/destroy/setMuted/dropAt`.
- Produces: `<GameCanvas onNextStar={(star: StarKind) => void} ... />`.

- [ ] **Step 1: 先改运行时测试以描述普通合成与三阶消除**

在现有 Matter.js mock 基础上创建同色同阶刚体，并断言：

```ts
it('spawns one successor for matching tier two stars', () => {
  // collision: sky tier 2 + sky tier 2
  expect(onScore).toHaveBeenCalledOnce()
  expect(onScore).toHaveBeenCalledWith(30)
  expect(worldRemove).toHaveBeenCalledWith(expect.anything(), [first, second])
  expect(createdCircles.at(-1)?.plugin.game.star).toEqual({ color: 'sky', tier: 3 })
})

it('clears matching tier three stars without creating a successor', () => {
  const countBefore = createdCircles.length
  // collision: coral tier 3 + coral tier 3
  expect(onScore).toHaveBeenCalledWith(80)
  expect(createdCircles).toHaveLength(countBefore)
  expect(worldRemove).toHaveBeenCalledWith(expect.anything(), [first, second])
})
```

另加异色同阶测试，断言不移除、不计分、不创建刚体。

- [ ] **Step 2: 运行迁移测试确认 RED**

Run: `npm test -- src/game/BubbleStarGame.test.ts`

Expected: FAIL，`BubbleStarGame` 尚不存在。

- [ ] **Step 3: 将运行时复制迁移为 StarKind，并立即删除旧类**

固定元数据与选项接口：

```ts
export interface BubbleStarGameOptions {
  onScore: (delta: number) => void
  onNextStar: (star: StarKind) => void
  onGameOver: () => void
  muted: boolean
}
interface StarBodyData {
  kind: 'star'
  star: StarKind
  bornAt: number
  consumed: boolean
}
```

将 `currentLevel/nextLevel` 改为 `currentStar/nextStar`；投放、预览 clamp、危险线和 guide 均从 `getStarTier(star.tier).radius` 读取尺寸。`spawnStar` 使用圆形 Matter 刚体并写入上述元数据。绘制物理刚体和投放预览都调用 `drawBubbleStar`。

- [ ] **Step 4: 实现碰撞的 merge/clear 两分支**

碰撞公共路径必须先：验证元数据 → 调用 `getStarCollisionResult` → `CollisionLedger.tryConsume` → 标记 consumed → 清除两 ID 危险计时 → 从 world 移除两刚体 → `onScore(result.score)`。

随后：

```ts
if (result.action === 'merge') {
  const radius = getStarTier(result.next.tier).radius
  const safeX = clampForRadius(contactX, radius)
  this.spawnStar(result.next, safeX, contactY, now)
  this.addStarParticles(safeX, contactY, result.next.color, 'merge', now)
  this.audio.playMerge(result.next.tier)
} else {
  this.addStarParticles(contactX, contactY, a.star.color, 'clear', now)
  this.audio.playClear()
}
```

`clear` 粒子数量和扩散半径大于 `merge`，但总粒子仍限制为 80。

- [ ] **Step 5: 更新音频接口与测试**

将 `playMerge(level: FruitLevel)` 改为 `playMerge(tier: StarTier)`，频率使用 `320 + tier * 70`。新增 `playClear()`，调用 `playTone(620, 0.22, 'triangle', 0.1, 980)`。现有 drop、game-over、mute 和 destroy 测试继续通过。

- [ ] **Step 6: 更新 GameCanvas 与 React 消费者的类型连接**

将实例类型改为 `BubbleStarGame`，prop `onNextFruit` 改为 `onNextStar: (star: StarKind) => void`，Canvas aria-label 改为“气泡星星游戏区域”。回调 ref 与只按 `restartKey` 重建的 effect 不变。

为保证本任务提交可独立构建，同时完成以下最小消费者迁移：

- `App` 将 `nextLevel` 改为 `nextStar`，初始值为 `{ color: 'coral', tier: 1 }`，连接 `GameCanvas.onNextStar`。
- `GameHUD` 将 `nextLevel` 改为 `nextStar: StarKind`，用 `getStarName` 显示名称，并从颜色/阶级配置填充现有预览元素的 CSS 变量；主题 class 与最终 aria-label 留给 Task 4。
- `App.test` 的 mock 改为调用 `onNextStar({ color: 'sky', tier: 2 })`，并把对应名称断言改为“珊瑚红 · 一阶”和“湖蓝 · 二阶”；标题与操作文案仍保持旧值，供 Task 4 通过 RED 测试切换。
- 删除 `fruitConfig.ts`、旧测试以及 `gameRules` 中过渡保留的 `MergeResult/getMergeResult` 和水果 import。

- [ ] **Step 7: 验证并提交**

Run: `npm test -- src/game/BubbleStarGame.test.ts src/components/GameCanvas.test.tsx src/game/audio.test.ts`

Expected: 普通合成、三阶消除、异色拒绝、生命周期与音频测试 PASS。

Run: `npm test`

Expected: 全量测试 PASS。

Run: `npm run build`

Expected: TypeScript 与 Vite 生产构建 PASS；不得保留兼容水果类型。

Run: `git add src/game/BubbleStarGame.* src/game/WatermelonGame.* src/game/fruitConfig.* src/game/gameRules.* src/game/audio.* src/components/GameCanvas.* src/components/GameHUD.tsx src/App.* && git commit -m "feat: migrate physics to bubble stars"`

---

### Task 4: HUD、主题文案与最高分迁移

**Files:**

- Modify: `src/App.tsx`
- Modify: `src/App.test.tsx`
- Modify: `src/components/GameHUD.tsx`
- Create: `src/components/GameHUD.test.tsx`
- Modify: `src/styles.css`
- Modify: `src/game/scoreStorage.ts`
- Modify: `src/game/scoreStorage.test.ts`

**Interfaces:**

- Consumes: `StarKind`, `getStarColor`, `getStarName`, `<GameCanvas onNextStar />`.
- Produces: 完整气泡星星主题 SPA。

- [ ] **Step 1: 写新存储键失败测试**

```ts
it('uses a new key and ignores the old watermelon record', () => {
  localStorage.setItem('merge-watermelon:high-score:v1', '9999')
  expect(HIGH_SCORE_KEY).toBe('bubble-star:high-score:v1')
  expect(readHighScore()).toBe(0)
})
```

Run: `npm test -- src/game/scoreStorage.test.ts`

Expected: FAIL，常量仍为旧键或读取旧值。

- [ ] **Step 2: 只替换固定键并验证 GREEN**

将 `HIGH_SCORE_KEY` 改为 `bubble-star:high-score:v1`，不添加旧键迁移、删除或读取逻辑。既有损坏数据与异常存储测试必须继续通过。

- [ ] **Step 3: 写 HUD 和 App 主题失败测试**

```tsx
render(<GameHUD score={0} highScore={0} nextStar={{ color: 'grape', tier: 3 }} muted={false} onToggleMuted={vi.fn()} />)
expect(screen.getByText('葡萄紫 · 三阶')).toBeInTheDocument()
expect(screen.getByLabelText('下一个：葡萄紫 · 三阶')).toBeInTheDocument()
```

App 测试必须断言标题“气泡星星”、眉题“星光碰碰乐”、说明“移动位置，点击投放，同色同阶星星即可合成”，并断言页面和游戏区不再包含“水果”或“大西瓜”。

- [ ] **Step 4: 完成 App 与 HUD 的主题语义**

保留 Task 3 已连接的 `nextStar` 与 `GameCanvas.onNextStar`。`GameHUD` 的稳定 props 为：

```ts
interface GameHUDProps {
  score: number
  highScore: number
  nextStar: StarKind
  muted: boolean
  onToggleMuted: () => void
}
```

将预览元素 class 改为 `star-preview`，使用 `aria-label={`下一个：${getStarName(nextStar)}`}`，CSS 变量固定为 `--star-fill`、`--star-accent`、`--bubble-size`，并显示 `getStarName(nextStar)`。同时替换 App 的标题、眉题和操作说明。

- [ ] **Step 5: 更新主题 CSS**

将 `.fruit-preview` 改为 `.star-preview`：外层圆形气泡使用透明同色背景、白色描边和 inset 高光；内部 `::before` 用 `clip-path: polygon(...)` 绘制五角星；三阶通过 `data-tier="3"` 添加 glow。页面背景加入不影响文字对比度的蓝紫径向渐变，保留现有网格、模态、focus-visible 与移动断点。

- [ ] **Step 6: 扫描旧主题残留**

Run: `rg -n "fruitConfig|FruitLevel|FRUITS|getFruit|WatermelonGame|合成大西瓜|水果碰碰乐|相同水果" src`

Expected: 无匹配。设计/历史文档不在扫描范围内。

- [ ] **Step 7: 验证并提交**

Run: `npm test -- src/App.test.tsx src/components/GameHUD.test.tsx src/game/scoreStorage.test.ts`

Expected: 主题、预览和新存储测试 PASS。

Run: `npm test`

Expected: 全量测试 PASS。

Run: `npm run build`

Expected: TypeScript 与 Vite 生产构建 PASS。

Run: `git add src/App.* src/components/GameHUD.* src/styles.css src/game/scoreStorage.* src/game/fruitConfig.* && git commit -m "feat: apply bubble star theme"`

---

### Task 5: 全量回归与真实浏览器验收

**Files:**

- Modify: only files implicated by a failing acceptance check
- Create: none

**Interfaces:**

- Consumes: 完整气泡星星 SPA。
- Produces: 满足新设计且无水果主题残留的可发布构建。

- [ ] **Step 1: 运行新鲜自动化验证**

Run: `npm test`

Expected: 全部测试 PASS，输出无未处理异常。

Run: `npm run build`

Expected: `tsc -b && vite build` 退出码 0。

Run: `git diff --check`

Expected: 无空白错误。

- [ ] **Step 2: 桌面浏览器验收**

Run: `npm run dev -- --host 127.0.0.1`

在桌面视口验证：预览随鼠标水平移动；投放可出现五种颜色与三种阶级；同色同阶一阶升二阶、二阶升三阶；异色或异阶只碰撞；同色三阶二合一后两个刚体消失、分数增加 80、没有后继刚体；破裂粒子与声音开关工作。

- [ ] **Step 3: 移动与生命周期验收**

在 390×844、DPR 2 设备模式验证：无横向溢出；touch move 不滚动页面；touch up 只投放一次；按钮可点击；危险线持续 1500ms 后结束；结束后禁投；重开清零并保留新主题最高分；控制台无运行时错误。

- [ ] **Step 4: 存储隔离验收**

在 localStorage 中将旧键设为 `9999`，删除新键并刷新，最高纪录必须显示 0。完成一局使新键非零，刷新后记录保留；将新键改为损坏值后刷新，最高纪录回退 0 且游戏仍运行。不得删除或改写旧键。

- [ ] **Step 5: 最终旧主题与仓库检查**

Run: `rg -n "fruitConfig|FruitLevel|FRUITS|getFruit|WatermelonGame|合成大西瓜|水果碰碰乐|相同水果" src`

Expected: 无匹配。

Run: `git status --short`

Expected: 只允许验收中确有必要的修复；`dist/`、`node_modules/` 和浏览器临时文件不得进入状态。

- [ ] **Step 6: 提交验收修复（如有）**

任何验收失败都必须先添加可复现的回归测试，再只修改相关文件。运行覆盖测试、全量测试和构建后提交：

Run: `git add src index.html package.json package-lock.json && git commit -m "fix: complete bubble star acceptance"`

若没有代码变化，不创建空提交。
