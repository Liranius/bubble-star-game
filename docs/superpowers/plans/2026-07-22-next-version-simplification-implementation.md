# Next Version Simplification Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the runtime difficulty system, introduce one-time onboarding and shared settings, add weighted generation protection and a three-second cross-drop combo window, and simplify score and next-star presentation.

**Architecture:** Keep React responsible for page, modal, settings, score, and permission orchestration while `BubbleStarGame` remains authoritative for physics, generation, swapping, pausing, and combo lifetime. Add small storage and generation modules with injected dependencies so migrations, probability boundaries, and failure fallbacks are deterministic. Remove compatibility exports and obsolete components only after all consumers move to the new interfaces.

**Tech Stack:** React 19, TypeScript, Matter.js, Canvas 2D, CSS, Vitest, Testing Library, Vite, localStorage.

## Global Constraints

- Do not add dependencies or production-only debug/test APIs.
- The only gameplay baseline is the former casual feature set: guide line, optional next-star swapping, and device shake.
- The board keeps the fixed 420:640 design ratio at all supported viewports.
- The new high score starts at 0 and never imports any legacy score value.
- Existing sound preference migrates; `showNext` defaults to `true`.
- Once a player has started, the home page never appears again unless local game data is cleared.
- Opening settings, phone landscape gating, and game over must pause or stop all relevant game-time input and sensor work.
- Keep the existing untracked `resume` path untouched.
- Use TDD for every behavior change and make one focused commit per task.
- Real iPhone/Android motion permission and shake physics remain an explicit external smoke-test limitation.

## File Structure

### New files

- `src/game/gameSettings.ts`: read, migrate, validate, and write `{ soundEnabled, showNext }`.
- `src/game/gameSettings.test.ts`: setting defaults, legacy migration, corruption, and write failures.
- `src/game/visitStorage.ts`: detect prior play, detect legacy users, and persist the one-time-home marker.
- `src/game/visitStorage.test.ts`: clean, current, legacy, failure, and ordering-safe visit cases.
- `src/game/starGeneration.ts`: pure state transition for ordinary and protected star generation.
- `src/game/starGeneration.test.ts`: deterministic matching, reset, weighting, and tier-distribution tests.
- `src/components/SettingsDialog.tsx`: shared accessible settings modal.
- `src/components/SettingsDialog.test.tsx`: checkbox, focus, keyboard, and callback tests.
- `src/components/SettingsIcon.tsx`: code-native SVG used by home and game settings buttons.

### Major modifications

- `src/App.tsx`: one-time home, single score, settings orchestration, immediate record persistence, modal exclusivity, and motion permission coordination.
- `src/App.test.tsx`: application-flow integration tests for the new version.
- `src/game/scoreStorage.ts`: add the v3 single-score API, then delete the v1/v2 compatibility API after consumers migrate.
- `src/game/scoreStorage.test.ts`: replace per-difficulty expectations with single-record behavior.
- `src/game/BubbleStarGame.ts`: integrate protected generation, cross-drop combo window, fixed guide/shake behavior, preview gate, and first-drop permission gate.
- `src/game/BubbleStarGame.test.ts`: controller-authority and timing regressions.
- `src/components/GameCanvas.tsx`: remove difficulty, synchronize settings without rebuilding, and forward the first-drop gate.
- `src/components/GameCanvas.test.tsx`: construction, setter, restart, pause, and permission-gate forwarding tests.
- `src/components/IntroScreen.tsx`: single score, settings, and start only.
- `src/components/GameHUD.tsx`: one score card, side-by-side preview/hidden state, and one settings action.
- `src/components/GameOverDialog.tsx`: restart-only dialog.
- `src/styles.css`: settings dialog, checkbox rows, single-score HUD, preview layout, and responsive polish.
- `tests/styles.test.ts`: lock key layout and mobile size contracts.
- `docs/ROADMAP.md`: describe the removed difficulty system and completed replacement features.

### Deleted after migration

- `src/game/difficultyConfig.ts`
- `src/game/difficultyConfig.test.ts`
- `src/game/soundSettings.ts`
- `src/game/soundSettings.test.ts`
- `src/components/LeaderboardScreen.tsx`
- `src/components/LeaderboardScreen.test.tsx`
- `src/components/ReturnHomeDialog.tsx`
- `src/components/ReturnHomeDialog.test.tsx`

---

### Task 1: Add next-version storage primitives

**Files:**

- Create: `src/game/gameSettings.ts`
- Create: `src/game/gameSettings.test.ts`
- Create: `src/game/visitStorage.ts`
- Create: `src/game/visitStorage.test.ts`
- Modify: `src/game/scoreStorage.ts`
- Modify: `src/game/scoreStorage.test.ts`

**Interfaces:**

- Produces: `GameSettings`, `DEFAULT_GAME_SETTINGS`, `readGameSettings`, `writeGameSettings`.
- Produces: `readHasStarted`, `writeHasStarted`, `HAS_STARTED_KEY`.
- Produces temporary non-conflicting migration APIs: `readSingleHighScore`, `writeSingleHighScore`, `recordSingleHighScore`, `HIGH_SCORE_KEY`.
- Temporarily preserves the old per-difficulty score exports and `soundSettings.ts` so existing App code remains buildable until Task 5.

- [ ] **Step 1: Write failing tests for settings migration and validation**

```ts
type TestStorage = Pick<Storage, 'getItem' | 'setItem'>

const memoryStorage = (seed: Record<string, string> = {}): TestStorage => {
  const values = new Map(Object.entries(seed))
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value) },
  }
}

import {
  DEFAULT_GAME_SETTINGS,
  GAME_SETTINGS_KEY,
  LEGACY_SOUND_SETTINGS_KEY,
  readGameSettings,
  writeGameSettings,
} from './gameSettings'

it('defaults to sound and next preview enabled', () => {
  expect(readGameSettings(undefined)).toEqual(DEFAULT_GAME_SETTINGS)
})

it('migrates the legacy muted value without hiding next', () => {
  const storage = memoryStorage({
    [LEGACY_SOUND_SETTINGS_KEY]: JSON.stringify({ muted: true }),
  })
  expect(readGameSettings(storage)).toEqual({ soundEnabled: false, showNext: true })
  expect(JSON.parse(storage.getItem(GAME_SETTINGS_KEY)!)).toEqual({
    soundEnabled: false,
    showNext: true,
  })
})

it('rejects partial or malformed current settings', () => {
  const storage = memoryStorage({ [GAME_SETTINGS_KEY]: '{bad json' })
  expect(readGameSettings(storage)).toEqual(DEFAULT_GAME_SETTINGS)
})

it('writes only a complete boolean settings object', () => {
  const storage = memoryStorage()
  expect(writeGameSettings({ soundEnabled: false, showNext: false }, storage)).toBe(true)
  expect(JSON.parse(storage.getItem(GAME_SETTINGS_KEY)!)).toEqual({
    soundEnabled: false,
    showNext: false,
  })
})
```

- [ ] **Step 2: Write failing tests for visit detection and the new score**

```ts
it('shows home for clean storage and skips it for current or legacy players', () => {
  expect(readHasStarted(memoryStorage())).toBe(false)
  expect(readHasStarted(memoryStorage({ [HAS_STARTED_KEY]: '1' }))).toBe(true)
  expect(readHasStarted(memoryStorage({ 'bubble-star:high-score:v1': '0' }))).toBe(true)
  expect(readHasStarted(memoryStorage({
    'bubble-star:high-scores:v2': JSON.stringify({ casual: 0, standard: 0, extreme: 0 }),
  }))).toBe(true)
})

it('writes the permanent start marker without touching legacy scores', () => {
  const storage = memoryStorage({ 'bubble-star:high-score:v1': '90' })
  expect(writeHasStarted(storage)).toBe(true)
  expect(storage.getItem(HAS_STARTED_KEY)).toBe('1')
  expect(storage.getItem('bubble-star:high-score:v1')).toBe('90')
})

it('starts the v3 score at zero even when legacy records exist', () => {
  const storage = memoryStorage({
    'bubble-star:high-scores:v2': JSON.stringify({ casual: 500, standard: 400, extreme: 300 }),
  })
  expect(readSingleHighScore(storage)).toBe(0)
})

it('records only a valid improvement', () => {
  expect(recordSingleHighScore(40, 39)).toBe(40)
  expect(recordSingleHighScore(40, 41)).toBe(41)
  expect(recordSingleHighScore(40, -1)).toBe(40)
  expect(recordSingleHighScore(40, Number.MAX_SAFE_INTEGER + 1)).toBe(40)
})
```

- [ ] **Step 3: Run the focused tests and verify RED**

Run:

```powershell
npm test -- src/game/gameSettings.test.ts src/game/visitStorage.test.ts src/game/scoreStorage.test.ts
```

Expected: FAIL because the new modules and single-score exports do not exist.

- [ ] **Step 4: Implement settings and visit storage**

Use these exact public shapes:

```ts
export const GAME_SETTINGS_KEY = 'bubble-star:settings:v2'
export const LEGACY_SOUND_SETTINGS_KEY = 'bubble-star:settings:v1'

export interface GameSettings {
  soundEnabled: boolean
  showNext: boolean
}

export const DEFAULT_GAME_SETTINGS: Readonly<GameSettings> = {
  soundEnabled: true,
  showNext: true,
}

export const HAS_STARTED_KEY = 'bubble-star:has-started:v1'
export const LEGACY_VISIT_KEYS = [
  'bubble-star:high-score:v1',
  'bubble-star:high-scores:v2',
] as const

export const readHasStarted = (storage = fallbackStorage()): boolean => {
  if (!storage) return false
  try {
    if (storage.getItem(HAS_STARTED_KEY) === '1') return true
    return LEGACY_VISIT_KEYS.some(key => storage.getItem(key) !== null)
  } catch {
    return false
  }
}
```

`readGameSettings` must prefer a valid v2 object. If v2 is absent, read `{ muted }` from v1, convert it to `soundEnabled: !muted`, set `showNext: true`, and best-effort write v2. Malformed current data returns a fresh default object without consulting legacy data.

- [ ] **Step 5: Add the non-breaking v3 single-score API**

Append these exports to `scoreStorage.ts` while keeping old exports for Task 5:

```ts
export const HIGH_SCORE_KEY = 'bubble-star:high-score:v3'

export const readSingleHighScore = (storage = fallbackStorage()): number => {
  if (!storage) return 0
  try {
    const raw = storage.getItem(HIGH_SCORE_KEY)
    if (raw === null) return 0
    const value = Number(raw)
    return validScore(value) ? value : 0
  } catch {
    return 0
  }
}

export const writeSingleHighScore = (score: number, storage = fallbackStorage()): boolean => {
  if (!storage || !validScore(score)) return false
  try {
    storage.setItem(HIGH_SCORE_KEY, String(score))
    return true
  } catch {
    return false
  }
}

export const recordSingleHighScore = (current: number, candidate: number): number =>
  validScore(candidate) && candidate > current ? candidate : current
```

- [ ] **Step 6: Run focused and full regression tests**

Run:

```powershell
npm test -- src/game/gameSettings.test.ts src/game/visitStorage.test.ts src/game/scoreStorage.test.ts
npm test
npm run build
```

Expected: focused tests PASS; the existing full suite and production build remain green because compatibility exports still exist.

- [ ] **Step 7: Commit**

```powershell
git add src/game/gameSettings.ts src/game/gameSettings.test.ts src/game/visitStorage.ts src/game/visitStorage.test.ts src/game/scoreStorage.ts src/game/scoreStorage.test.ts
git commit -m "feat: add simplified game storage"
```

---

### Task 2: Add and integrate lightweight generation protection

**Files:**

- Create: `src/game/starGeneration.ts`
- Create: `src/game/starGeneration.test.ts`
- Modify: `src/game/BubbleStarGame.ts`
- Modify: `src/game/BubbleStarGame.test.ts`

**Interfaces:**

- Consumes: `StarKind`, `StarColor`, `randomStarKind` from `starConfig.ts`.
- Produces: `GenerationState`, `INITIAL_GENERATION_STATE`, `generateNextStar`.
- `generateNextStar` returns `{ star, state, protectedGeneration }` and accepts injected `pityRandom`, `colorRandom`, and `tierRandom` functions.

- [ ] **Step 1: Write pure RED tests for four misses and the fifth protected draw**

```ts
const randoms = (pity: number, color: number, tier: number) => ({
  pityRandom: () => pity,
  colorRandom: () => color,
  tierRandom: () => tier,
})

it('uses protection only after four ordinary misses', () => {
  let state = INITIAL_GENERATION_STATE
  for (let index = 0; index < 4; index += 1) {
    const result = generateNextStar(
      [{ color: 'coral', tier: 1 }],
      state,
      randoms(0, 0.3, 0.95),
    )
    expect(result.protectedGeneration).toBe(false)
    state = result.state
  }

  const protectedResult = generateNextStar(
    [
      { color: 'coral', tier: 1 },
      { color: 'coral', tier: 2 },
      { color: 'coral', tier: 3 },
      { color: 'sky', tier: 1 },
    ],
    state,
    randoms(0.69, 0.74, 0.95),
  )
  expect(protectedResult.protectedGeneration).toBe(true)
  expect(protectedResult.star).toEqual({ color: 'coral', tier: 3 })
  expect(protectedResult.state).toEqual(INITIAL_GENERATION_STATE)
})

it('resets an ordinary streak when the generated star matches the board', () => {
  const result = generateNextStar(
    [{ color: 'sky', tier: 2 }],
    { consecutiveMisses: 3 },
    randoms(0.9, 0.7, 0.7),
  )
  expect(result.star).toEqual({ color: 'sky', tier: 2 })
  expect(result.state.consecutiveMisses).toBe(0)
})

it('falls back to ordinary color generation for an empty protected board', () => {
  const result = generateNextStar([], { consecutiveMisses: 4 }, randoms(0, 0.9, 0))
  expect(result.star).toEqual({ color: 'grape', tier: 1 })
  expect(result.state.consecutiveMisses).toBe(0)
})
```

- [ ] **Step 2: Run the pure test and verify RED**

Run:

```powershell
npm test -- src/game/starGeneration.test.ts
```

Expected: FAIL because `starGeneration.ts` does not exist.

- [ ] **Step 3: Implement the deterministic state transition**

```ts
export interface GenerationState {
  consecutiveMisses: number
}

export const INITIAL_GENERATION_STATE: Readonly<GenerationState> = {
  consecutiveMisses: 0,
}

export interface GenerationRandoms {
  pityRandom: () => number
  colorRandom: () => number
  tierRandom: () => number
}

export interface GenerationResult {
  star: StarKind
  state: GenerationState
  protectedGeneration: boolean
}

export const generateNextStar = (
  board: readonly StarKind[],
  state: GenerationState,
  randoms: GenerationRandoms = {
    pityRandom: Math.random,
    colorRandom: Math.random,
    tierRandom: Math.random,
  },
): GenerationResult => {
  const protectedGeneration = state.consecutiveMisses >= 4
  const star = protectedGeneration
    ? protectedStar(board, randoms)
    : randomStarKind(randoms.colorRandom, randoms.tierRandom)
  const matches = board.some(item => item.color === star.color && item.tier === star.tier)
  return {
    star,
    protectedGeneration,
    state: protectedGeneration || matches
      ? { consecutiveMisses: 0 }
      : { consecutiveMisses: state.consecutiveMisses + 1 },
  }
}
```

`protectedStar` must call `pityRandom` once. Values below `0.7` use a count-weighted board-color selection driven by `colorRandom`; values at or above `0.7` use the ordinary uniform color selection driven by `colorRandom`. Tier always comes from `tierRandom` using the existing 0.6/0.9 boundaries. An empty board always uses ordinary color selection and resets via the caller.

- [ ] **Step 4: Add controller RED tests for initial queue exclusion and active-body snapshots**

```ts
it('does not count the two initial queue stars toward protection', () => {
  const generation = vi.spyOn(starGeneration, 'generateNextStar')
  const { game } = startGame()
  expect(generation).not.toHaveBeenCalled()
  game.dropAt(210)
  expect(generation).toHaveBeenCalledTimes(1)
})

it('passes only active world stars into protected generation', () => {
  const { game, engine } = startGame()
  const active = starBody(101, 200, { color: 'sky', tier: 2 })
  const consumed = starBody(102, 240, { color: 'coral', tier: 1 })
  consumed.plugin.game.consumed = true
  World.add(engine.world, [active, consumed])
  const generation = vi.spyOn(starGeneration, 'generateNextStar')
  game.dropAt(210)
  expect(generation).toHaveBeenCalledWith(
    [{ color: 'sky', tier: 2 }, expect.any(Object)],
    { consecutiveMisses: 0 },
  )
})
```

Import `* as starGeneration` and Matter's mocked `World`. Extend the existing `startGame` helper to return the engine created by `matter.api.Engine.create`; the second expected board entry is the just-dropped current star. Do not add a production inspection API.

- [ ] **Step 5: Integrate generation state into `BubbleStarGame`**

Add:

```ts
private generationState: GenerationState = { ...INITIAL_GENERATION_STATE }

private activeBoardStars(): StarKind[] {
  if (!this.engine) return []
  return Composite.allBodies(this.engine.world).flatMap(body => {
    const data = starData(body)
    return data && !data.consumed ? [data.star] : []
  })
}
```

Keep the initial `currentStar` and `nextStar` calls unchanged. After a successful drop moves `nextStar` into `currentStar`, replace the direct random call with:

```ts
const generated = generateNextStar(this.activeBoardStars(), this.generationState)
this.nextStar = generated.star
this.generationState = generated.state
```

Reset `generationState` in restart-by-reconstruction and destroy paths; do not count rejected/cooldown drops.

- [ ] **Step 6: Run focused and full tests**

Run:

```powershell
npm test -- src/game/starGeneration.test.ts src/game/BubbleStarGame.test.ts
npm test
npm run build
```

Expected: all tests PASS and the build succeeds.

- [ ] **Step 7: Commit**

```powershell
git add src/game/starGeneration.ts src/game/starGeneration.test.ts src/game/BubbleStarGame.ts src/game/BubbleStarGame.test.ts
git commit -m "feat: add lightweight star generation protection"
```

---

### Task 3: Extend combos across drops with a three-second window

**Files:**

- Modify: `src/game/BubbleStarGame.ts`
- Modify: `src/game/BubbleStarGame.test.ts`
- Modify: `src/game/comboScoring.test.ts` only if its existing reward assertions need clearer naming; do not change the reward formula.

**Interfaces:**

- Consumes: existing `scoreCombo(base, count)`.
- Produces: controller-owned `COMBO_WINDOW_MS = 3000`, `comboExpiresAt`, and reset behavior.

- [ ] **Step 1: Replace drop-reset tests with RED timing tests**

```ts
it('continues a combo across two successful drops inside three seconds', () => {
  let realNow = 1_000
  vi.spyOn(performance, 'now').mockImplementation(() => realNow)
  const { game, onScore } = startGame()
  const collide = (id: number, color: StarKind['color']) => {
    matter.state.collisionHandler!({ pairs: [{
      bodyA: starBody(id, 180, { color, tier: 1 }),
      bodyB: starBody(id + 1, 220, { color, tier: 1 }),
    }] })
  }
  collide(101, 'mint')
  expect(onScore).toHaveBeenLastCalledWith(10)

  game.dropAt(210)
  realNow = 3_999
  collide(201, 'sky')
  expect(onScore).toHaveBeenLastCalledWith(20)
  expect(audio.playCombo).toHaveBeenLastCalledWith(2)
})

it('starts again at one when the three-second boundary expires', () => {
  let realNow = 1_000
  vi.spyOn(performance, 'now').mockImplementation(() => realNow)
  const { onScore } = startGame()
  matter.state.collisionHandler!({ pairs: [{
    bodyA: starBody(301, 180, { color: 'mint', tier: 1 }),
    bodyB: starBody(302, 220, { color: 'mint', tier: 1 }),
  }] })
  realNow = 4_000
  matter.state.collisionHandler!({ pairs: [{
    bodyA: starBody(303, 180, { color: 'sky', tier: 1 }),
    bodyB: starBody(304, 220, { color: 'sky', tier: 1 }),
  }] })
  expect(onScore).toHaveBeenLastCalledWith(10)
  expect(audio.playCombo).not.toHaveBeenCalled()
})

it('keeps the remaining combo window across pause time', () => {
  let realNow = 1_000
  vi.spyOn(performance, 'now').mockImplementation(() => realNow)
  const { game, onScore } = startGame()
  matter.state.collisionHandler!({ pairs: [{
    bodyA: starBody(401, 180, { color: 'mint', tier: 1 }),
    bodyB: starBody(402, 220, { color: 'mint', tier: 1 }),
  }] })
  realNow = 2_000
  game.setPaused(true)
  realNow = 12_000
  game.setPaused(false)
  realNow = 12_999
  matter.state.collisionHandler!({ pairs: [{
    bodyA: starBody(403, 180, { color: 'sky', tier: 1 }),
    bodyB: starBody(404, 220, { color: 'sky', tier: 1 }),
  }] })
  expect(onScore).toHaveBeenLastCalledWith(20)
})
```

Also assert that successful non-merging drops, cooldown attempts, and invalid attempts do not clear an active window.

- [ ] **Step 2: Run focused tests and verify RED**

Run:

```powershell
npm test -- src/game/BubbleStarGame.test.ts src/game/comboScoring.test.ts
```

Expected: cross-drop continuation fails because `dropAt` currently sets `comboCount = 0`.

- [ ] **Step 3: Implement the sliding deadline**

```ts
const COMBO_WINDOW_MS = 3_000

private comboCount = 0
private comboExpiresAt = Number.NEGATIVE_INFINITY

private nextComboCount(now: number): number {
  if (now >= this.comboExpiresAt) this.comboCount = 0
  this.comboCount += 1
  this.comboExpiresAt = now + COMBO_WINDOW_MS
  return this.comboCount
}

private resetCombo(): void {
  this.comboCount = 0
  this.comboExpiresAt = Number.NEGATIVE_INFINITY
}
```

Delete the `comboCount = 0` assignment from successful drop handling. In collision handling, call `scoreCombo(result.score, this.nextComboCount(now))`. Call `resetCombo()` during destroy and game-over transition; reconstruction handles restart. Preserve current feedback lifetime, sound pitch, and 50-point bonus cap.

- [ ] **Step 4: Run focused and full tests**

Run:

```powershell
npm test -- src/game/BubbleStarGame.test.ts src/game/comboScoring.test.ts src/game/effects.test.ts src/game/audio.test.ts
npm test
npm run build
```

Expected: all tests PASS; pause uses `gameNow`, so real paused time does not consume the window.

- [ ] **Step 5: Commit**

```powershell
git add src/game/BubbleStarGame.ts src/game/BubbleStarGame.test.ts src/game/comboScoring.test.ts
git commit -m "feat: keep combos across short drop windows"
```

---

### Task 4: Build the shared accessible settings dialog

**Files:**

- Create: `src/components/SettingsDialog.tsx`
- Create: `src/components/SettingsDialog.test.tsx`
- Create: `src/components/SettingsIcon.tsx`
- Modify: `src/styles.css`

**Interfaces:**

- Consumes: `GameSettings` from `gameSettings.ts`.
- Produces: `SettingsDialogProps { settings, focusEnabled, onChange, onClose }`.
- Produces: `SettingsIcon` with a fixed `20 × 20` SVG contract.

- [ ] **Step 1: Write RED component tests**

```tsx
const props = {
  settings: { soundEnabled: true, showNext: true },
  focusEnabled: true,
  onChange: vi.fn(),
  onClose: vi.fn(),
}

it('renders two native checkbox settings', () => {
  render(<SettingsDialog {...props} />)
  expect(screen.getByRole('dialog', { name: '设置' })).toBeInTheDocument()
  expect(screen.getByRole('checkbox', { name: '开启音效' })).toBeChecked()
  expect(screen.getByRole('checkbox', { name: '展示下一个' })).toBeChecked()
})

it('updates one field without changing the other', async () => {
  render(<SettingsDialog {...props} />)
  fireEvent.click(screen.getByRole('checkbox', { name: '展示下一个' }))
  expect(props.onChange).toHaveBeenCalledWith({ soundEnabled: true, showNext: false })
})

it('focuses close, traps Tab, and closes on Escape', () => {
  render(<SettingsDialog {...props} />)
  const close = screen.getByRole('button', { name: '关闭设置' })
  expect(close).toHaveFocus()
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
  expect(props.onClose).toHaveBeenCalledTimes(1)
})
```

- [ ] **Step 2: Run the component test and verify RED**

Run:

```powershell
npm test -- src/components/SettingsDialog.test.tsx
```

Expected: FAIL because the dialog does not exist.

- [ ] **Step 3: Implement the dialog and SVG**

Use this public component shape:

```tsx
export interface SettingsDialogProps {
  settings: GameSettings
  focusEnabled: boolean
  onChange: (settings: GameSettings) => void
  onClose: () => void
}

const SETTINGS = [
  { key: 'soundEnabled', label: '开启音效' },
  { key: 'showNext', label: '展示下一个' },
] as const
```

Render a `role="dialog"`, `aria-modal="true"`, `aria-labelledby="settings-title"` section inside a shared overlay. Each row is a `<label>` containing an `<input type="checkbox">` and custom visual mark. Focus the close button when `focusEnabled`, restore previous focus on unmount, contain Tab between close and the two inputs, and call `onClose` on Escape. Blur contained controls when phone landscape sets `focusEnabled={false}`.

`SettingsIcon` must use `viewBox="0 0 24 24"`, explicit `width="20"`, `height="20"`, `aria-hidden="true"`, and the existing color palette rather than emoji.

- [ ] **Step 4: Add minimum dialog styles**

Add `.settings-overlay`, `.settings-dialog`, `.settings-option`, `.settings-option__check`, and focus-visible rules. Reuse the existing game-over overlay depth and color tokens. Native inputs may be visually customized but must remain focusable and available to accessibility APIs.

- [ ] **Step 5: Run focused and full tests**

Run:

```powershell
npm test -- src/components/SettingsDialog.test.tsx tests/styles.test.ts
npm test
npm run build
```

Expected: all tests PASS and no existing dialog selector regresses.

- [ ] **Step 6: Commit**

```powershell
git add src/components/SettingsDialog.tsx src/components/SettingsDialog.test.tsx src/components/SettingsIcon.tsx src/styles.css
git commit -m "feat: add shared game settings dialog"
```

---

### Task 5: Remove difficulty and migrate the complete application flow

**Files:**

- Modify: `src/App.tsx`
- Modify: `src/App.test.tsx`
- Modify: `src/components/IntroScreen.tsx`
- Modify: `src/components/IntroScreen.test.tsx`
- Modify: `src/components/GameHUD.tsx`
- Modify: `src/components/GameHUD.test.tsx`
- Modify: `src/components/GameOverDialog.tsx`
- Modify: `src/components/GameOverDialog.test.tsx`
- Modify: `src/components/GameCanvas.tsx`
- Modify: `src/components/GameCanvas.test.tsx`
- Modify: `src/game/BubbleStarGame.ts`
- Modify: `src/game/BubbleStarGame.test.ts`
- Modify: `src/game/scoreStorage.ts`
- Modify: `src/game/scoreStorage.test.ts`
- Delete: `src/game/difficultyConfig.ts`
- Delete: `src/game/difficultyConfig.test.ts`
- Delete: `src/game/soundSettings.ts`
- Delete: `src/game/soundSettings.test.ts`
- Delete: `src/components/LeaderboardScreen.tsx`
- Delete: `src/components/LeaderboardScreen.test.tsx`
- Delete: `src/components/ReturnHomeDialog.tsx`
- Delete: `src/components/ReturnHomeDialog.test.tsx`

**Interfaces:**

- Consumes: Task 1 storage APIs and Task 4 settings dialog.
- Changes `BubbleStarGameOptions` to `{ onScore, onNextStar, onGameOver, muted, previewEnabled, beforeFirstDrop? }`; Task 6 activates `beforeFirstDrop` behavior.
- Changes `GameCanvasProps` to `{ restartKey, muted, previewEnabled, paused, beforeFirstDrop?, onScore, onNextStar, onGameOver }`.
- Changes `GameHUDProps` to `{ displayedScore, nextStar, showNext, onSwap, onOpenSettings }`.

- [ ] **Step 1: Rewrite App integration tests to RED**

Cover these exact flows:

```tsx
it('shows home once for a clean player and persists start', async () => {
  render(<App />)
  expect(screen.getByRole('heading', { name: '气泡星星' })).toBeInTheDocument()
  expect(screen.getByText('历史最高分')).toHaveTextContent('0')
  fireEvent.click(screen.getByRole('button', { name: '开始游戏' }))
  await screen.findByLabelText('气泡星星游戏区域')
  expect(localStorage.getItem(HAS_STARTED_KEY)).toBe('1')
})

it('skips home for a legacy player but resets score to zero', () => {
  localStorage.setItem('bubble-star:high-scores:v2', JSON.stringify({
    casual: 900,
    standard: 800,
    extreme: 700,
  }))
  render(<App />)
  expect(screen.queryByRole('heading', { name: '气泡星星' })).not.toBeInTheDocument()
  expect(screen.getByText('最高分').nextSibling).toHaveTextContent('0')
})

it('persists a record immediately and displays only the larger score', () => {
  localStorage.setItem(HAS_STARTED_KEY, '1')
  localStorage.setItem(HIGH_SCORE_KEY, '40')
  render(<App />)
  expect(screen.getByText('最高分').nextSibling).toHaveTextContent('40')
  fireEvent.click(screen.getByRole('button', { name: 'test score 30' }))
  expect(screen.getByText('最高分').nextSibling).toHaveTextContent('40')
  fireEvent.click(screen.getByRole('button', { name: 'test score 20' }))
  expect(screen.getByText('最高分').nextSibling).toHaveTextContent('50')
  expect(localStorage.getItem(HIGH_SCORE_KEY)).toBe('50')
})

it('uses the same two settings on home and in game', () => {
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: '设置' }))
  expect(screen.getAllByRole('checkbox')).toHaveLength(2)
  fireEvent.click(screen.getByRole('button', { name: '关闭设置' }))
  fireEvent.click(screen.getByRole('button', { name: '开始游戏' }))
  fireEvent.click(screen.getByRole('button', { name: '设置' }))
  expect(screen.getAllByRole('checkbox')).toHaveLength(2)
  expect(screen.queryByRole('button', { name: '返回首页' })).not.toBeInTheDocument()
})

it('closes settings before showing the restart-only game-over dialog', () => {
  localStorage.setItem(HAS_STARTED_KEY, '1')
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: '设置' }))
  fireEvent.click(screen.getByRole('button', { name: 'test game over' }))
  expect(screen.queryByRole('dialog', { name: '设置' })).not.toBeInTheDocument()
  expect(screen.getByRole('dialog', { name: '游戏结束' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '再玩一次' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '返回首页' })).not.toBeInTheDocument()
})
```

Update the GameCanvas test double to expose score, next-star, game-over, and pause controls without adding production debug APIs.

- [ ] **Step 2: Write RED component/controller tests for the new contracts**

```tsx
it('shows one score, side-by-side preview content, and one settings action', () => {
  render(<GameHUD
    displayedScore={80}
    nextStar={{ color: 'grape', tier: 3 }}
    showNext
    onSwap={vi.fn()}
    onOpenSettings={vi.fn()}
  />)
  expect(screen.getAllByText('最高分')).toHaveLength(1)
  expect(screen.queryByText('下一个')).not.toBeInTheDocument()
  expect(screen.getByText('葡萄紫 · 三阶')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /交换当前星星与待命星星/ })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '设置' })).toBeInTheDocument()
})

it('hides all next-star information and disables swap', () => {
  render(<GameHUD
    displayedScore={0}
    nextStar={{ color: 'grape', tier: 3 }}
    showNext={false}
    onSwap={vi.fn()}
    onOpenSettings={vi.fn()}
  />)
  expect(screen.getByText('已隐藏')).toBeInTheDocument()
  expect(screen.queryByText(/葡萄紫|三阶/)).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /交换/ })).not.toBeInTheDocument()
})

it('always draws the guide and allows shake without difficulty', () => {
  const { game } = startGame({ previewEnabled: true, draw: true })
  expect(canvasContext.setLineDash).toHaveBeenCalledWith([5, 9])
  expect(game.shake(1, 1)).toBe(true)
})

it('refuses swapping while preview is disabled and resumes without rebuild', () => {
  const { game, onNextStar } = startGame({ previewEnabled: false })
  expect(game.swapCurrentAndNext()).toBe(false)
  game.setPreviewEnabled(true)
  expect(game.swapCurrentAndNext()).toBe(true)
  expect(onNextStar).toHaveBeenCalled()
})
```

- [ ] **Step 3: Run the affected tests and verify RED**

Run:

```powershell
npm test -- src/App.test.tsx src/components/IntroScreen.test.tsx src/components/GameHUD.test.tsx src/components/GameOverDialog.test.tsx src/components/GameCanvas.test.tsx src/game/BubbleStarGame.test.ts
```

Expected: FAIL on obsolete difficulty/navigation props, missing settings flow, multiple score cards, and missing preview setter.

- [ ] **Step 4: Make `BubbleStarGame` and `GameCanvas` difficulty-free**

Remove `DifficultyId`, `DifficultyConfig`, and `DIFFICULTIES` imports and fields. Add:

```ts
export interface BubbleStarGameOptions {
  onScore: (delta: number) => void
  onNextStar: (star: StarKind) => void
  onGameOver: () => void
  muted: boolean
  previewEnabled: boolean
  beforeFirstDrop?: () => Promise<void>
}

private previewEnabled: boolean

setPreviewEnabled(enabled: boolean): void {
  this.previewEnabled = enabled
}

swapCurrentAndNext(): boolean {
  if (!this.previewEnabled || this.destroyed || this.gameOver || this.paused) return false
  ;[this.currentStar, this.nextStar] = [this.nextStar, this.currentStar]
  this.previewX = this.clampForRadius(
    this.previewX,
    getStarTier(this.currentStar.tier).radius,
  )
  this.options.onNextStar(this.nextStar)
  return true
}
```

Initialize `previewEnabled` from options. Always draw the guide unless game-over. Always allow `shake` when engine and lifecycle guards permit. `GameCanvas` must rebuild only for `restartKey`; `muted`, `paused`, and `previewEnabled` synchronize through separate effects.

- [ ] **Step 5: Refactor the UI components to their final props**

`IntroScreen` renders title, instructions, a `历史最高分` value, a settings button with `SettingsIcon`, and the start button. It has no difficulty, sound, or leaderboard props.

`GameHUD` renders:

```tsx
<div className="score-card score-card--single">
  <span>最高分</span>
  <strong>{displayedScore}</strong>
</div>

{showNext ? (
  <button className="next-card next-card--swap" type="button" onClick={onSwap}
    aria-label={`交换当前星星与待命星星：${name}`}>
    <div className="star-preview" role="img" aria-label={`${name}（${tierLabel}）`}>…</div>
    <strong className="next-card__label">{name}</strong>
  </button>
) : (
  <div className="next-card next-card--hidden"><strong>已隐藏</strong></div>
)}

<button className="settings-button hud-action-button" type="button"
  aria-label="设置" onClick={onOpenSettings}>
  <SettingsIcon />
  <span>设置</span>
</button>
```

`GameOverDialog` removes `onHome`, the home button, and two-control Tab wrapping. Keep current score, high score, initial focus, focus restore, phone-landscape blur, and the only `再玩一次` button.

- [ ] **Step 6: Rewrite App around one-time home and settings**

Use one initialization snapshot so old-player detection occurs before any default write:

```ts
export function App() {
  const [startedAtMount] = useState(readHasStarted)
  const [screen, setScreen] = useState<'home' | 'playing'>(() =>
    startedAtMount ? 'playing' : 'home')
  const [settings, setSettings] = useState(readGameSettings)
  const [highScore, setHighScore] = useState(readHighScore)
  const highScoreRef = useRef(highScore)
  const [settingsOpen, setSettingsOpen] = useState(false)
  // Keep scoreRef, score, nextStar, gameOver, restartKey, and motion state.
}
```

Starting from home must call `writeHasStarted()` before entering play. `handleScore` computes the next current score, then immediately records and writes a higher value:

```ts
const handleScore = (delta: number) => {
  const nextScore = scoreRef.current + delta
  scoreRef.current = nextScore
  setScore(nextScore)
  const nextHighScore = recordHighScore(highScoreRef.current, nextScore)
  if (nextHighScore !== highScoreRef.current) {
    highScoreRef.current = nextHighScore
    setHighScore(nextHighScore)
    writeHighScore(nextHighScore)
  }
}
```

Pass `Math.max(score, highScore)` to the single HUD score. `modalOpen = gameOver || settingsOpen`; only one dialog may render. Game pause is `phoneLandscape || settingsOpen`. Settings changes update React state, write v2 storage, and pass `muted={!settings.soundEnabled}` plus `previewEnabled={settings.showNext}` to Canvas.

`handleGameOver` must call `setSettingsOpen(false)` before `setGameOver(true)`, and the settings dialog render condition must also include `!gameOver`. This state-transition and render-boundary invariant prevents two simultaneous `aria-modal` dialogs.

- [ ] **Step 7: Remove compatibility code and obsolete files**

After all imports move:

- Delete per-difficulty interfaces/functions/constants from `scoreStorage.ts`, then rename the temporary v3 exports to the final `readHighScore`, `writeHighScore`, and `recordHighScore` names used by App and tests.
- Delete `difficultyConfig`, `soundSettings`, `LeaderboardScreen`, and `ReturnHomeDialog` source/tests.
- Run `rg -n "difficulty|LeaderboardScreen|ReturnHomeDialog|readMuted|writeMuted|HighScores" src` and remove every runtime/test reference. Human-readable roadmap history is exempt until Task 7.

- [ ] **Step 8: Run focused, full, build, and static checks**

Run:

```powershell
npm test -- src/App.test.tsx src/components/IntroScreen.test.tsx src/components/SettingsDialog.test.tsx src/components/GameHUD.test.tsx src/components/GameOverDialog.test.tsx src/components/GameCanvas.test.tsx src/game/BubbleStarGame.test.ts src/game/scoreStorage.test.ts
npm test
npm run build
rg -n "difficulty|LeaderboardScreen|ReturnHomeDialog|readMuted|writeMuted|HighScores" src
git diff --check
```

Expected: tests/build PASS; `rg` returns no matches; diff check is clean.

- [ ] **Step 9: Commit**

```powershell
git add src
git commit -m "feat: simplify game flow and settings"
```

---

### Task 6: Gate the returning player's first drop on motion permission

**Files:**

- Modify: `src/App.tsx`
- Modify: `src/App.test.tsx`
- Modify: `src/components/GameCanvas.tsx`
- Modify: `src/components/GameCanvas.test.tsx`
- Modify: `src/game/BubbleStarGame.ts`
- Modify: `src/game/BubbleStarGame.test.ts`
- Modify: `src/hooks/useDeviceShake.test.tsx` only if fixed-play activation changes an existing assertion.

**Interfaces:**

- Consumes: `requestDeviceMotionPermission`, `useDeviceShake`.
- Activates the optional `beforeFirstDrop(): Promise<void>` callback introduced in Task 5.
- Guarantees the callback is attempted once per controller and that rejection still commits the intended valid drop.

- [ ] **Step 1: Write controller RED tests for permission continuation**

```ts
const flushPromises = () => new Promise<void>(resolve => queueMicrotask(resolve))

const createDeferred = <T,>() => {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((nextResolve, nextReject) => {
    resolve = nextResolve
    reject = nextReject
  })
  return { promise, resolve, reject }
}

it.each(['resolve', 'reject'] as const)(
  'continues the first intended drop after the motion gate %s',
  async outcome => {
    const gate = outcome === 'resolve'
      ? vi.fn().mockResolvedValue(undefined)
      : vi.fn().mockRejectedValue(new Error('permission blocked'))
    const { game } = startGame({ beforeFirstDrop: gate })
    const before = matter.api.Bodies.circle.mock.calls.length
    game.dropAt(210)
    expect(matter.api.Bodies.circle).toHaveBeenCalledTimes(before)
    await flushPromises()
    expect(gate).toHaveBeenCalledTimes(1)
    expect(matter.api.Bodies.circle).toHaveBeenCalledTimes(before + 1)
    game.dropAt(210)
    expect(gate).toHaveBeenCalledTimes(1)
  },
)

it('ignores duplicate drops while the first permission request is pending', async () => {
  const deferred = createDeferred<void>()
  const { game } = startGame({ beforeFirstDrop: () => deferred.promise })
  const before = matter.api.Bodies.circle.mock.calls.length
  game.dropAt(100)
  game.dropAt(300)
  deferred.resolve()
  await flushPromises()
  expect(matter.api.Bodies.circle).toHaveBeenCalledTimes(before + 1)
})
```

- [ ] **Step 2: Write App RED tests for first-time and returning permission paths**

```tsx
it('requests motion from the home start gesture for a new player', async () => {
  motionPermission.mockResolvedValue('granted')
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: '开始游戏' }))
  await screen.findByLabelText('气泡星星游戏区域')
  expect(motionPermission).toHaveBeenCalledTimes(1)
})

it.each(['granted', 'denied', 'unsupported'] as const)(
  'requests on the returning first drop and continues for %s',
  async status => {
    localStorage.setItem(HAS_STARTED_KEY, '1')
    motionPermission.mockResolvedValue(status)
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'test first drop' }))
    await waitFor(() => expect(canvasDrop).toHaveBeenCalledTimes(1))
    expect(motionPermission).toHaveBeenCalledTimes(1)
  },
)
```

In the existing hoisted `GameCanvas` test double, add `const canvasDrop = vi.fn()` and render this control so the integration test has an exact continuation signal:

```tsx
<button type="button" onClick={() => {
  void Promise.resolve(props.beforeFirstDrop?.())
    .catch(() => undefined)
    .then(() => canvasDrop())
}}>
  test first drop
</button>
```

Add a rejection case where `requestDeviceMotionPermission` throws; assert `canvasDrop` is still called once and App transitions to `unsupported` without an error boundary.

- [ ] **Step 3: Run the focused tests and verify RED**

Run:

```powershell
npm test -- src/App.test.tsx src/components/GameCanvas.test.tsx src/game/BubbleStarGame.test.ts
```

Expected: the gate is never called and returning motion permission stays idle.

- [ ] **Step 4: Implement one-shot asynchronous gating in the controller**

```ts
private firstDropGateConsumed = false
private firstDropPending = false

dropAt(clientX: number): void {
  if (!this.options.beforeFirstDrop || this.firstDropGateConsumed) {
    this.commitDrop(clientX)
    return
  }
  if (this.firstDropPending) return
  this.firstDropPending = true
  let gate: Promise<void>
  try {
    gate = Promise.resolve(this.options.beforeFirstDrop())
  } catch {
    gate = Promise.resolve()
  }
  void gate.catch(() => undefined).then(() => {
    if (this.destroyed) return
    this.firstDropGateConsumed = true
    this.firstDropPending = false
    this.commitDrop(clientX)
  })
}
```

Move the previous synchronous drop body into `private commitDrop(clientX: number): void`; it must re-check engine, destroyed, game-over, paused, and cooldown after the permission resolves. Clear pending state on destroy. The callback itself must be invoked synchronously inside the pointer event so iOS sees a valid user activation.

- [ ] **Step 5: Coordinate permission once in App and forward it through Canvas**

Track the current motion status in a ref and deduplicate an active request:

```ts
const motionStatusRef = useRef<MotionPermissionStatus>('idle')
const motionRequestRef = useRef<Promise<void> | null>(null)

const ensureMotionPermission = () => {
  if (motionStatusRef.current !== 'idle') return Promise.resolve()
  if (motionRequestRef.current) return motionRequestRef.current
  const request = requestDeviceMotionPermission()
    .catch(() => 'unsupported' as const)
    .then(status => {
      motionStatusRef.current = status
      setMotionStatus(status)
    })
    .finally(() => {
      motionRequestRef.current = null
    })
  motionRequestRef.current = request
  return request
}
```

New-player start awaits `ensureMotionPermission()` before entering play. Every `GameCanvas` receives `beforeFirstDrop={ensureMotionPermission}`; for a new player it resolves immediately because status is no longer idle, while a returning player triggers the actual request from the first pointer event.

Enable `useDeviceShake` whenever screen is playing, permission is granted, the phone is portrait, and neither settings nor game-over is open. Listener failure still maps to `unsupported`.

- [ ] **Step 6: Run focused and full verification**

Run:

```powershell
npm test -- src/App.test.tsx src/components/GameCanvas.test.tsx src/game/BubbleStarGame.test.ts src/hooks/useDeviceShake.test.tsx
npm test
npm run build
```

Expected: all tests PASS; permission rejection and listener failure do not block play.

- [ ] **Step 7: Commit**

```powershell
git add src/App.tsx src/App.test.tsx src/components/GameCanvas.tsx src/components/GameCanvas.test.tsx src/game/BubbleStarGame.ts src/game/BubbleStarGame.test.ts src/hooks/useDeviceShake.test.tsx
git commit -m "feat: enable shake on returning first drop"
```

---

### Task 7: Finish responsive presentation, roadmap, and browser acceptance

**Files:**

- Modify: `src/styles.css`
- Modify: `tests/styles.test.ts`
- Modify: `docs/ROADMAP.md`
- Verify: all production and test files changed in Tasks 1–6.
- Create/update ignored acceptance artifacts under `.superpowers/sdd/` only; do not commit browser profiles, screenshots, or JSON evidence.

**Interfaces:**

- Consumes the final UI contracts from Task 5 and gameplay behavior from Tasks 2, 3, and 6.
- Produces final responsive CSS and release evidence; no new product API.

- [ ] **Step 1: Add RED style-contract tests**

```ts
it('keeps the next preview visual and label side by side', () => {
  expect(css).toMatch(/\.next-card--swap\s*\{[^}]*display:\s*grid/s)
  expect(css).toMatch(/grid-template-columns:\s*auto\s+minmax\(0,\s*1fr\)/)
})

it('keeps one compact settings action and 20px SVG on phones', () => {
  const mobile = mediaBlock(css, 'max-width: 420px')
  expect(mobile).toMatch(/\.settings-button svg\s*\{[^}]*width:\s*20px[^}]*height:\s*20px/s)
})

it('styles native setting checkboxes without removing focus visibility', () => {
  expect(css).toMatch(/\.settings-option input:focus-visible/)
  expect(css).toMatch(/\.settings-option__check/)
})
```

- [ ] **Step 2: Run style tests and verify RED**

Run:

```powershell
npm test -- tests/styles.test.ts src/components/GameHUD.test.tsx src/components/SettingsDialog.test.tsx
```

Expected: FAIL until the final layout selectors and phone overrides exist.

- [ ] **Step 3: Complete responsive CSS**

Keep `.game-hud` within the existing one-screen budget. Use a compact three-region HUD: one score card, one preview/hidden card, and one settings action. The preview card uses:

```css
.next-card--swap {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: clamp(6px, 1.8vw, 12px);
}

.next-card__label {
  min-width: 0;
  overflow-wrap: anywhere;
}

.next-card--hidden {
  display: grid;
  place-items: center;
}
```

Preserve the tier-independent preview bubble size, 18px tier badge minimum, `.56rem` badge type, 20px mobile action SVGs, 420/640 container rules, `overflow: hidden` playing shell, and phone/tablet/desktop breakpoints. Settings overlay must fit 390×844 without page scroll.

- [ ] **Step 4: Update roadmap copy**

Replace the difficulty and old leaderboard bullets with completed items that state:

1. 难度系统已移除，瞄准线、交换和摇晃成为统一玩法。
2. 本机只保存一个新版最高分，首页永久仅首次展示。
3. 连续四次生成无可匹配星星后，下一次生成启用轻量颜色保底。
4. 连击使用三秒跨投放时间窗口。
5. 首页和游戏共用音效/预览设置弹层。
6. “下一个”预览改为球与文字并排，关闭后显示“已隐藏”。

Keep the existing research list unchanged.

- [ ] **Step 5: Run the complete automated gate**

Run:

```powershell
npm test
npm run build
git diff --check
rg -n "difficulty|LeaderboardScreen|ReturnHomeDialog|readMuted|writeMuted|HighScores" src
```

Expected: full suite and build PASS; diff check clean; `rg` has no matches.

- [ ] **Step 6: Run browser acceptance at all required viewports**

Start Vite on a loopback-only test port and a dedicated headless Chrome profile. Extend `.superpowers/sdd/browser-acceptance.mjs` to record JSON assertions for:

- 390×844 at DPR 3.
- 393×852 at DPR 3.
- 412×915 at DPR 2.625.
- 768×1024 at DPR 2.
- 1440×900 at DPR 1.
- Phone landscape gate.

For each applicable viewport assert:

```text
root scrollWidth == innerWidth
root scrollHeight == innerHeight
canvas width / height ~= 420 / 640
settings dialog exposes exactly two checked native checkboxes on defaults
preview text excludes “下一个” and includes the deterministic color/tier
preview and label bounding boxes are horizontally adjacent
hidden preview text is exactly “已隐藏” and has no swap button
re-enabling preview restores swap without replacing the canvas element
game HUD exposes exactly one score card
console error collection is empty
```

Use deterministic randomness injected only with `Page.addScriptToEvaluateOnNewDocument` to drive four unmatched ordinary generations and prove the fifth generation enters the 70% board-weighted branch. Use Canvas observation only in the ignored acceptance script to prove a second merge after another drop but within three game seconds emits `连击 ×2`; then advance beyond the boundary and prove the next merge restarts without combo feedback. Do not add a production query parameter or debug global.

Record that physical device shake and iOS permission UI remain unverified unless a real device is available.

- [ ] **Step 7: Inspect screenshots and clean test processes**

Inspect at least the 390×844, 768×1024, and 1440×900 screenshots for clipping, checkbox legibility, preview alignment, modal centering, and Canvas fairness. Close the isolated browser through CDP, stop Vite, and remove only the dedicated ignored browser profile after verifying its resolved path is inside `.superpowers`.

- [ ] **Step 8: Commit final product documentation and styles**

```powershell
git add src/styles.css tests/styles.test.ts docs/ROADMAP.md
git commit -m "feat: finish simplified game presentation"
```

- [ ] **Step 9: Request final branch review and re-run release verification**

Generate a review package from the design-plan base through `HEAD`. Ask the reviewer to check spec coverage, storage ordering, probability math, async permission user activation, modal exclusivity, responsive evidence, dependency changes, and untouched `resume`. Fix all Critical/Important findings in one focused pass, then freshly run:

```powershell
npm test
npm run build
git diff --check
git status --short
```

Expected: tests/build/diff PASS; status contains only intentionally ignored evidence and the pre-existing untracked `resume` in the main checkout.

## Completion Checklist

- [ ] Runtime difficulty types, UI, branches, records, and tests are deleted.
- [ ] Clean players see home once; legacy players skip it; v3 score starts at zero.
- [ ] Shared settings migrate sound and persist preview visibility.
- [ ] Hidden preview leaks no queued-star information and controller swap is disabled.
- [ ] Four misses trigger one 70% board-color-weighted generation; tier probabilities stay unchanged.
- [ ] Combo remains active for three game-time seconds across drops and freezes while paused.
- [ ] Returning first-drop permission resolves or fails without losing the intended drop.
- [ ] Game-over offers only restart; settings and game-over dialogs never overlap.
- [ ] Five viewports, landscape gate, build, full tests, diff check, and console checks pass.
- [ ] Real-device motion limitations are reported accurately.
