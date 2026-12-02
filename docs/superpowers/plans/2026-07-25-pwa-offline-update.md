# 气泡星星 PWA、离线游玩与版本更新 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让“气泡星星”可安装、在首次成功在线加载后完整离线游玩，并只在首页或游戏结束时提示新版本。

**Architecture:** 使用 `vite-plugin-pwa` 的 `generateSW` 策略预缓存完整静态应用，通过 `virtual:pwa-register/react` 封装更新状态。`App` 只根据现有页面状态判断是否处于安全提示时机，独立的更新弹层负责可访问交互，发布校验脚本负责阻止错误的 manifest、Service Worker 或子路径资源进入部署包。

**Tech Stack:** React、TypeScript、Vite、Vitest、Testing Library、vite-plugin-pwa、Workbox、@vite-pwa/assets-generator、Node.js test runner

## Global Constraints

- 设计规格以 `docs/superpowers/specs/2026-07-25-pwa-offline-update-design.md` 为准。
- 应用 `id`、`start_url` 和 `scope` 固定为 `/bubble-star-game/`。
- 应用 `name` 和 `short_name` 固定为“气泡星星”。
- `theme_color` 和 `background_color` 固定为 `#eef3ff`。
- manifest 不设置 `orientation`。
- 更新提示只在首页或游戏结束时显示；游戏中、设置打开或手机横屏时不得显示。
- “稍后”只在当前页面生命周期内生效，不得写入任何 Web Storage。
- 不增加自定义安装按钮、云同步、推送、后台同步或第三方运行时资源。
- 不改变最高分、设置和首次访问的现有 localStorage key 或数据格式。
- 生产和 preview 的 Vite base 保持 `/bubble-star-game/`，本地开发 base 保持 `/`。
- Service Worker 在开发服务器中保持禁用，只验证生产构建。

---

### Task 1: PWA manifest、图标与离线应用壳

**Files:**

- Modify: `package.json`
- Modify: `package-lock.json`
- Modify: `vite.config.ts`
- Modify: `src/viteConfig.test.ts`
- Modify: `index.html`
- Modify: `src/indexMetadata.test.ts`
- Create: `public/pwa-icon.svg`
- Create by generator: `public/pwa-64x64.png`
- Create by generator: `public/pwa-192x192.png`
- Create by generator: `public/pwa-512x512.png`
- Create by generator: `public/maskable-icon-512x512.png`
- Create by generator: `public/apple-touch-icon-180x180.png`
- Create by generator: `public/favicon.ico`

**Interfaces:**

- Produces: exported `pwaOptions` checked with `satisfies Partial<VitePWAOptions>`, used by the Vite plugin and configuration tests.
- Produces: production `manifest.webmanifest` and `sw.js` scoped to `/bubble-star-game/`.
- Produces: committed icon files consumed by both `index.html` and the manifest.

- [ ] **Step 1: Write failing Vite PWA configuration tests**

Extend `src/viteConfig.test.ts` to import `pwaOptions` and add exact contract tests:

```ts
import config, { pwaOptions } from '../vite.config'

describe('PWA configuration', () => {
  it('uses prompt updates and keeps development service workers disabled', () => {
    expect(pwaOptions.registerType).toBe('prompt')
    expect(pwaOptions.devOptions).toEqual({ enabled: false })
  })

  it('declares the deployed app identity and adaptive orientation', () => {
    expect(pwaOptions.manifest).toMatchObject({
      id: '/bubble-star-game/',
      name: '气泡星星',
      short_name: '气泡星星',
      description: '合成并消除气泡星星的轻量小游戏',
      lang: 'zh-CN',
      start_url: '/bubble-star-game/',
      scope: '/bubble-star-game/',
      display: 'standalone',
      theme_color: '#eef3ff',
      background_color: '#eef3ff',
    })
    expect(pwaOptions.manifest).not.toHaveProperty('orientation')
  })

  it('separates ordinary and maskable icon purposes', () => {
    expect(pwaOptions.manifest?.icons).toEqual([
      {
        src: 'pwa-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: 'pwa-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: 'maskable-icon-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ])
  })

  it('precaches the static app shell without runtime network caching', () => {
    expect(pwaOptions.workbox).toMatchObject({
      cleanupOutdatedCaches: true,
      navigateFallback: 'index.html',
      globPatterns: ['**/*.{js,css,html,ico,png,svg,webmanifest}'],
    })
    expect(pwaOptions.workbox).not.toHaveProperty('runtimeCaching')
  })
})
```

- [ ] **Step 2: Write failing HTML metadata tests**

Replace the inline-favicon assertion in `src/indexMetadata.test.ts` with:

```ts
it('declares base-aware PWA icons', () => {
  const document = new DOMParser().parseFromString(indexHtml, 'text/html')
  expect(document.querySelector('link[rel="icon"][type="image/svg+xml"]'))
    .toHaveAttribute('href', '%BASE_URL%pwa-icon.svg')
  expect(document.querySelector('link[rel="icon"][sizes="48x48"]'))
    .toHaveAttribute('href', '%BASE_URL%favicon.ico')
  expect(document.querySelector('link[rel="apple-touch-icon"]'))
    .toHaveAttribute('href', '%BASE_URL%apple-touch-icon-180x180.png')
})
```

- [ ] **Step 3: Run the focused tests and confirm they fail**

Run:

```bash
npx vitest run src/viteConfig.test.ts src/indexMetadata.test.ts
```

Expected: FAIL because `pwaOptions` is not exported and the PWA icon links do not exist.

- [ ] **Step 4: Install the build dependencies and add the asset command**

Run:

```bash
npm install --save-dev vite-plugin-pwa workbox-window @vite-pwa/assets-generator
```

Add this script to `package.json`:

```json
"generate:pwa-assets": "pwa-assets-generator --preset minimal-2023 public/pwa-icon.svg"
```

Expected: `package.json` and `package-lock.json` contain all three packages; normal `build` does not invoke the generator.

- [ ] **Step 5: Add the PWA configuration**

Change `vite.config.ts` to export and consume this configuration:

```ts
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { VitePWA, type VitePWAOptions } from 'vite-plugin-pwa'

export const pwaOptions = {
  registerType: 'prompt',
  includeAssets: [
    'favicon.ico',
    'pwa-icon.svg',
    'pwa-64x64.png',
    'apple-touch-icon-180x180.png',
  ],
  manifest: {
    id: '/bubble-star-game/',
    name: '气泡星星',
    short_name: '气泡星星',
    description: '合成并消除气泡星星的轻量小游戏',
    lang: 'zh-CN',
    start_url: '/bubble-star-game/',
    scope: '/bubble-star-game/',
    display: 'standalone',
    theme_color: '#eef3ff',
    background_color: '#eef3ff',
    icons: [
      {
        src: 'pwa-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: 'pwa-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: 'maskable-icon-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  },
  workbox: {
    cleanupOutdatedCaches: true,
    navigateFallback: 'index.html',
    globPatterns: ['**/*.{js,css,html,ico,png,svg,webmanifest}'],
  },
  devOptions: {
    enabled: false,
  },
} satisfies Partial<VitePWAOptions>

export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/bubble-star-game/' : '/',
  plugins: [react(), VitePWA(pwaOptions)],
  test: {
    css: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
  },
}))
```

- [ ] **Step 6: Create the round bubble-star SVG source**

Create `public/pwa-icon.svg` as a square vector. Keep the bubble as a true SVG circle, not an ellipse:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="bubble" cx="35%" cy="28%" r="72%">
      <stop offset="0" stop-color="#ffffff" stop-opacity=".92"/>
      <stop offset=".28" stop-color="#dff8ff" stop-opacity=".78"/>
      <stop offset="1" stop-color="#75d6ee" stop-opacity=".9"/>
    </radialGradient>
    <linearGradient id="star" x1="0" y1="0" x2="1" y2="1">
      <stop stop-color="#fff59a"/>
      <stop offset="1" stop-color="#ffc94f"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="112" fill="#eef3ff"/>
  <circle cx="256" cy="256" r="220" fill="url(#bubble)" stroke="#ffffff" stroke-width="14"/>
  <circle cx="190" cy="176" r="44" fill="#ffffff" opacity=".58"/>
  <path
    d="M256 116 293 211 395 217 316 282 342 381 256 326 170 381 196 282 117 217 219 211Z"
    fill="url(#star)"
    stroke="#f0a93b"
    stroke-linejoin="round"
    stroke-width="14"
  />
</svg>
```

- [ ] **Step 7: Generate and retain the committed platform assets**

Run:

```bash
npm run generate:pwa-assets
```

Confirm these files exist in `public/`:

```text
favicon.ico
pwa-64x64.png
pwa-192x192.png
pwa-512x512.png
maskable-icon-512x512.png
apple-touch-icon-180x180.png
```

Open at least `pwa-512x512.png` and `maskable-icon-512x512.png`. Confirm both canvases are square, the bubble remains circular, and the maskable star stays inside the safe center.

- [ ] **Step 8: Replace the empty favicon with base-aware links**

Use Vite’s `%BASE_URL%` token in `index.html`:

```html
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<meta name="theme-color" content="#eef3ff">
<link rel="icon" href="%BASE_URL%favicon.ico" sizes="48x48">
<link rel="icon" href="%BASE_URL%pwa-icon.svg" sizes="any" type="image/svg+xml">
<link rel="apple-touch-icon" href="%BASE_URL%apple-touch-icon-180x180.png">
<div id="root"></div>
<script type="module" src="/src/main.tsx"></script>
```

- [ ] **Step 9: Run tests and inspect the production PWA output**

Run:

```bash
npx vitest run src/viteConfig.test.ts src/indexMetadata.test.ts
npm run build
```

Expected:

- both test files PASS;
- `dist/manifest.webmanifest` and `dist/sw.js` exist;
- built HTML uses `/bubble-star-game/` for manifest and icon links;
- manifest has no `orientation`;
- generated Service Worker precaches `index.html`, hashed JS/CSS and the icon files.

- [ ] **Step 10: Commit the PWA app shell**

```bash
git add package.json package-lock.json vite.config.ts index.html src/viteConfig.test.ts src/indexMetadata.test.ts public
git commit -m "feat: add installable offline PWA shell"
```

---

### Task 2: Service Worker 更新状态适配

**Files:**

- Modify: `src/vite-env.d.ts`
- Create: `src/hooks/usePwaUpdate.ts`
- Create: `src/hooks/usePwaUpdate.test.tsx`

**Interfaces:**

- Consumes: `useRegisterSW()` from `virtual:pwa-register/react`.
- Produces:

```ts
export interface PwaUpdateState {
  updateAvailable: boolean
  applyUpdate: () => Promise<void>
  dismissUpdate: () => void
}

export function usePwaUpdate(): PwaUpdateState
```

- [ ] **Step 1: Write failing hook tests**

Create `src/hooks/usePwaUpdate.test.tsx` with a hoisted mock for the virtual module:

```tsx
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { usePwaUpdate } from './usePwaUpdate'

const sw = vi.hoisted(() => ({
  needRefresh: false,
  setNeedRefresh: vi.fn(),
  updateServiceWorker: vi.fn<() => Promise<void>>(),
  registerOptions: undefined as { onRegisterError?: (error: unknown) => void } | undefined,
}))

vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: (options: typeof sw.registerOptions) => {
    sw.registerOptions = options
    return {
      needRefresh: [sw.needRefresh, sw.setNeedRefresh],
      offlineReady: [false, vi.fn()],
      updateServiceWorker: sw.updateServiceWorker,
    }
  },
}))

describe('usePwaUpdate', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    sw.needRefresh = false
    sw.setNeedRefresh.mockReset()
    sw.updateServiceWorker.mockReset()
    sw.updateServiceWorker.mockResolvedValue()
    sw.registerOptions = undefined
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('exposes a waiting service worker as an available update', () => {
    sw.needRefresh = true
    const { result } = renderHook(() => usePwaUpdate())
    expect(result.current.updateAvailable).toBe(true)
  })

  it('dismisses the update only in hook memory', () => {
    sw.needRefresh = true
    const { result } = renderHook(() => usePwaUpdate())
    act(() => result.current.dismissUpdate())
    expect(result.current.updateAvailable).toBe(false)
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
  })

  it('activates the waiting worker and requests a reload', async () => {
    const { result } = renderHook(() => usePwaUpdate())
    await act(() => result.current.applyUpdate())
    expect(sw.updateServiceWorker).toHaveBeenCalledWith(true)
  })

  it('keeps the current version playable when activation fails', async () => {
    const error = new Error('activation failed')
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    sw.updateServiceWorker.mockRejectedValue(error)
    const { result } = renderHook(() => usePwaUpdate())

    await act(() => result.current.applyUpdate())

    expect(sw.setNeedRefresh).toHaveBeenCalledWith(false)
    expect(consoleError).toHaveBeenCalledWith('PWA update failed', error)
  })

  it('reports registration failure without throwing into the app', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    renderHook(() => usePwaUpdate())
    const error = new Error('registration failed')
    expect(() => sw.registerOptions?.onRegisterError?.(error)).not.toThrow()
    expect(consoleError).toHaveBeenCalledWith('PWA registration failed', error)
  })
})
```

- [ ] **Step 2: Run the hook test and confirm it fails**

Run:

```bash
npx vitest run src/hooks/usePwaUpdate.test.tsx
```

Expected: FAIL because `usePwaUpdate.ts` does not exist.

- [ ] **Step 3: Add the virtual module type**

Append to `src/vite-env.d.ts`:

```ts
/// <reference types="vite-plugin-pwa/react" />
```

- [ ] **Step 4: Implement the update adapter**

Create `src/hooks/usePwaUpdate.ts`:

```ts
import { useCallback, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'

export interface PwaUpdateState {
  updateAvailable: boolean
  applyUpdate: () => Promise<void>
  dismissUpdate: () => void
}

const registerOptions = {
  onRegisterError(error: unknown) {
    console.error('PWA registration failed', error)
  },
}

export function usePwaUpdate(): PwaUpdateState {
  const [dismissed, setDismissed] = useState(false)
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW(registerOptions)

  const applyUpdate = useCallback(async () => {
    try {
      await updateServiceWorker(true)
    } catch (error) {
      console.error('PWA update failed', error)
      setNeedRefresh(false)
    }
  }, [setNeedRefresh, updateServiceWorker])

  const dismissUpdate = useCallback(() => {
    setDismissed(true)
  }, [])

  return {
    updateAvailable: needRefresh && !dismissed,
    applyUpdate,
    dismissUpdate,
  }
}
```

- [ ] **Step 5: Run the focused hook tests**

Run:

```bash
npx vitest run src/hooks/usePwaUpdate.test.tsx
```

Expected: all hook tests PASS.

- [ ] **Step 6: Commit the update adapter**

```bash
git add src/vite-env.d.ts src/hooks/usePwaUpdate.ts src/hooks/usePwaUpdate.test.tsx
git commit -m "feat: expose prompt-based PWA updates"
```

---

### Task 3: 可访问的版本更新弹层

**Files:**

- Create: `src/components/UpdateDialog.tsx`
- Create: `src/components/UpdateDialog.test.tsx`
- Modify: `src/styles.css`

**Interfaces:**

- Produces:

```ts
export interface UpdateDialogProps {
  focusEnabled: boolean
  onUpdate: () => void
  onDismiss: () => void
}

export function UpdateDialog(props: UpdateDialogProps): JSX.Element
```

- [ ] **Step 1: Write failing update-dialog tests**

Create `src/components/UpdateDialog.test.tsx`:

```tsx
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { UpdateDialog } from './UpdateDialog'

afterEach(cleanup)

const createProps = () => ({
  focusEnabled: true,
  onUpdate: vi.fn(),
  onDismiss: vi.fn(),
})

describe('UpdateDialog', () => {
  it('announces the update and exposes both decisions', () => {
    render(<UpdateDialog {...createProps()} />)
    expect(screen.getByRole('dialog', { name: '发现新版本' })).toBeInTheDocument()
    expect(screen.getByText('更新后将重新载入游戏。')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '立即更新' })).toHaveFocus()
    expect(screen.getByRole('button', { name: '稍后' })).toBeInTheDocument()
  })

  it('dispatches update and dismissal actions', () => {
    const props = createProps()
    render(<UpdateDialog {...props} />)
    fireEvent.click(screen.getByRole('button', { name: '立即更新' }))
    fireEvent.click(screen.getByRole('button', { name: '稍后' }))
    expect(props.onUpdate).toHaveBeenCalledOnce()
    expect(props.onDismiss).toHaveBeenCalledOnce()
  })

  it('contains Tab focus and treats Escape as later', () => {
    const props = createProps()
    render(<UpdateDialog {...props} />)
    const dialog = screen.getByRole('dialog', { name: '发现新版本' })
    const update = screen.getByRole('button', { name: '立即更新' })
    const later = screen.getByRole('button', { name: '稍后' })

    expect(fireEvent.keyDown(update, { key: 'Tab', shiftKey: true })).toBe(false)
    expect(later).toHaveFocus()
    expect(fireEvent.keyDown(later, { key: 'Tab' })).toBe(false)
    expect(update).toHaveFocus()
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(props.onDismiss).toHaveBeenCalledOnce()
  })

  it('removes dialog focus when focus is disabled', () => {
    const props = createProps()
    const view = render(<UpdateDialog {...props} />)
    const update = screen.getByRole('button', { name: '立即更新' })
    update.focus()
    view.rerender(<UpdateDialog {...props} focusEnabled={false} />)
    expect(update).not.toHaveFocus()
  })
})
```

- [ ] **Step 2: Run the component test and confirm it fails**

Run:

```bash
npx vitest run src/components/UpdateDialog.test.tsx
```

Expected: FAIL because the component does not exist.

- [ ] **Step 3: Implement the dialog and focus containment**

Create `src/components/UpdateDialog.tsx`:

```tsx
import { useEffect, useRef, type KeyboardEvent } from 'react'

export interface UpdateDialogProps {
  focusEnabled: boolean
  onUpdate: () => void
  onDismiss: () => void
}

export function UpdateDialog({
  focusEnabled,
  onUpdate,
  onDismiss,
}: UpdateDialogProps) {
  const dialogRef = useRef<HTMLElement>(null)
  const updateButtonRef = useRef<HTMLButtonElement>(null)
  const laterButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null
    return () => previousFocus?.focus()
  }, [])

  useEffect(() => {
    if (focusEnabled) {
      updateButtonRef.current?.focus()
      return
    }
    const activeElement = document.activeElement
    if (activeElement instanceof HTMLElement && dialogRef.current?.contains(activeElement)) {
      activeElement.blur()
    }
  }, [focusEnabled])

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      onDismiss()
      return
    }
    if (!focusEnabled || event.key !== 'Tab') return
    if (event.shiftKey && event.target === updateButtonRef.current) {
      event.preventDefault()
      laterButtonRef.current?.focus()
    } else if (!event.shiftKey && event.target === laterButtonRef.current) {
      event.preventDefault()
      updateButtonRef.current?.focus()
    }
  }

  return (
    <div className="game-over-overlay update-overlay">
      <section
        ref={dialogRef}
        className="game-over-dialog update-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="update-title"
        onKeyDown={handleKeyDown}
      >
        <h2 id="update-title">发现新版本</h2>
        <p>更新后将重新载入游戏。</p>
        <div className="dialog-actions update-dialog__actions">
          <button ref={updateButtonRef} type="button" onClick={onUpdate}>
            立即更新
          </button>
          <button ref={laterButtonRef} type="button" onClick={onDismiss}>
            稍后
          </button>
        </div>
      </section>
    </div>
  )
}
```

- [ ] **Step 4: Add update-specific styling**

Add beside the existing modal styles in `src/styles.css`:

```css
.update-overlay {
  position: fixed;
  z-index: 20;
  inset: 0;
  background: rgb(40 51 95 / 76%);
}

.update-dialog {
  width: min(100%, 330px);
}

.update-dialog p {
  margin: -6px 0 20px;
  color: var(--deep-green);
  font-weight: 700;
}

.update-dialog__actions {
  grid-template-columns: 1fr 1fr;
}

.update-dialog__actions button:last-child {
  color: var(--deep-green);
  background: var(--cream);
  box-shadow: 0 6px 0 rgb(40 51 95 / 16%);
}
```

- [ ] **Step 5: Run the dialog and stylesheet tests**

Run:

```bash
npx vitest run src/components/UpdateDialog.test.tsx src/styles.test.ts
```

Expected: all tests PASS.

- [ ] **Step 6: Commit the update dialog**

```bash
git add src/components/UpdateDialog.tsx src/components/UpdateDialog.test.tsx src/styles.css
git commit -m "feat: add accessible version update dialog"
```

---

### Task 4: 在安全游戏状态展示更新

**Files:**

- Modify: `src/App.tsx`
- Modify: `src/App.test.tsx`

**Interfaces:**

- Consumes: `usePwaUpdate(): PwaUpdateState`.
- Consumes: `UpdateDialog`.
- Preserves: current `AppScreen`, local score, high score, settings, motion permission and game restart behavior.

- [ ] **Step 1: Mock PWA state in the existing App test**

Add a hoisted state object and module mock near the existing mocks in `src/App.test.tsx`:

```tsx
const pwaUpdate = vi.hoisted(() => ({
  updateAvailable: false,
  applyUpdate: vi.fn<() => Promise<void>>(),
  dismissUpdate: vi.fn(),
}))

vi.mock('./hooks/usePwaUpdate', () => ({
  usePwaUpdate: () => pwaUpdate,
}))
```

Reset it in `beforeEach`:

```ts
pwaUpdate.updateAvailable = false
pwaUpdate.applyUpdate.mockReset()
pwaUpdate.applyUpdate.mockResolvedValue()
pwaUpdate.dismissUpdate.mockReset()
```

- [ ] **Step 2: Write failing safe-timing integration tests**

Add these cases to `src/App.test.tsx`:

```tsx
it('offers an update on the first-visit home screen', () => {
  pwaUpdate.updateAvailable = true
  render(<App />)
  expect(screen.getByRole('dialog', { name: '发现新版本' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: '气泡星星' }).closest('[inert]'))
    .not.toBeNull()
})

it('waits until game over before offering an update to a returning player', () => {
  localStorage.setItem(HAS_STARTED_KEY, '1')
  pwaUpdate.updateAvailable = true
  render(<App />)
  expect(screen.queryByRole('dialog', { name: '发现新版本' })).not.toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'test game over' }))

  expect(screen.getByRole('dialog', { name: '发现新版本' })).toBeInTheDocument()
  expect(screen.queryByRole('dialog', { name: '游戏结束' })).not.toBeInTheDocument()
})

it('restores game over after choosing later', () => {
  localStorage.setItem(HAS_STARTED_KEY, '1')
  pwaUpdate.updateAvailable = true
  pwaUpdate.dismissUpdate.mockImplementation(() => {
    pwaUpdate.updateAvailable = false
  })
  const view = render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'test game over' }))
  fireEvent.click(screen.getByRole('button', { name: '稍后' }))
  view.rerender(<App />)

  expect(pwaUpdate.dismissUpdate).toHaveBeenCalledOnce()
  expect(screen.getByRole('dialog', { name: '游戏结束' })).toBeInTheDocument()
})

it('defers an arriving update while settings are open', () => {
  const view = render(<App />)
  fireEvent.click(screen.getByRole('button', { name: '设置' }))
  pwaUpdate.updateAvailable = true
  view.rerender(<App />)
  expect(screen.getByRole('dialog', { name: '设置' })).toBeInTheDocument()
  expect(screen.queryByRole('dialog', { name: '发现新版本' })).not.toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: '关闭设置' }))
  expect(screen.getByRole('dialog', { name: '发现新版本' })).toBeInTheDocument()
})

it('defers an update while the phone landscape gate is active', () => {
  pwaUpdate.updateAvailable = true
  phoneLandscape.value = true
  const view = render(<App />)
  expect(screen.queryByRole('dialog', { name: '发现新版本' })).not.toBeInTheDocument()

  phoneLandscape.value = false
  view.rerender(<App />)
  expect(screen.getByRole('dialog', { name: '发现新版本' })).toBeInTheDocument()
})

it('applies an accepted update', () => {
  pwaUpdate.updateAvailable = true
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: '立即更新' }))
  expect(pwaUpdate.applyUpdate).toHaveBeenCalledOnce()
})
```

- [ ] **Step 3: Run the focused App tests and confirm they fail**

Run:

```bash
npx vitest run src/App.test.tsx
```

Expected: new update-dialog assertions FAIL because `App` does not consume the hook.

- [ ] **Step 4: Integrate safe update visibility into App**

Import the new units in `src/App.tsx`:

```ts
import { UpdateDialog } from './components/UpdateDialog'
import { usePwaUpdate } from './hooks/usePwaUpdate'
```

Inside `App`, read the update state:

```ts
const {
  updateAvailable,
  applyUpdate,
  dismissUpdate,
} = usePwaUpdate()
```

After the existing UI state is known, compute one visibility predicate:

```ts
const updateDialogOpen = updateAvailable
  && !phoneLandscape
  && !settingsOpen
  && (screen === 'home' || gameOver)
```

For the home branch:

- include `updateDialogOpen` in the intro container’s `inert` and `aria-hidden`;
- render `UpdateDialog` after `SettingsDialog`;
- call `void applyUpdate()` from the update callback.

```tsx
<div
  inert={phoneLandscape || settingsOpen || updateDialogOpen || undefined}
  aria-hidden={phoneLandscape || settingsOpen || updateDialogOpen || undefined}
>
  {/* existing IntroScreen */}
</div>
{settingsOpen && (/* existing SettingsDialog */)}
{updateDialogOpen && (
  <UpdateDialog
    focusEnabled={!phoneLandscape}
    onUpdate={() => void applyUpdate()}
    onDismiss={dismissUpdate}
  />
)}
{phoneLandscape && <OrientationGate />}
```

For the playing branch:

- include `updateDialogOpen` in `modalOpen`;
- include it in the `GameCanvas` paused expression;
- render `GameOverDialog` only when `gameOver && !updateDialogOpen`;
- render `UpdateDialog` outside `.app-shell`, beside the other fixed overlays.

```ts
const modalOpen = gameOver || settingsOpen || updateDialogOpen
```

```tsx
paused={phoneLandscape || settingsOpen || updateDialogOpen}
```

```tsx
{gameOver && !updateDialogOpen && (
  <GameOverDialog
    score={score}
    highScore={highScore}
    focusEnabled={!phoneLandscape}
    onRestart={handleRestart}
  />
)}
```

```tsx
{updateDialogOpen && (
  <UpdateDialog
    focusEnabled={!phoneLandscape}
    onUpdate={() => void applyUpdate()}
    onDismiss={dismissUpdate}
  />
)}
```

- [ ] **Step 5: Run App and modal regression tests**

Run:

```bash
npx vitest run src/App.test.tsx src/components/UpdateDialog.test.tsx src/components/SettingsDialog.test.tsx src/components/GameOverDialog.test.tsx
```

Expected: all tests PASS, including existing scoring, settings, restart, shake and preview behavior.

- [ ] **Step 6: Commit safe update timing**

```bash
git add src/App.tsx src/App.test.tsx
git commit -m "feat: prompt for updates at safe game states"
```

---

### Task 5: 阻止不完整或路径错误的 PWA 发布包

**Files:**

- Modify: `scripts/verify-web-build.mjs`
- Modify: `scripts/verify-web-build.test.mjs`

**Interfaces:**

- Preserves: `verifyWebBuild(rootInput = 'dist'): Promise<number>`.
- Adds validation for:
  - `/bubble-star-game/manifest.webmanifest`
  - root-level `sw.js`
  - exact manifest identity and colors
  - exact ordinary/maskable icons
  - all icon paths remaining inside `/bubble-star-game/`
  - PWA HTML links
  - Service Worker precache references to entry HTML, hashed JS/CSS and icons

- [ ] **Step 1: Upgrade test fixtures with a valid PWA build**

In `scripts/verify-web-build.test.mjs`, add reusable constants and make `withWebBuild` create these files by default:

```js
const validManifest = {
  id: '/bubble-star-game/',
  name: '气泡星星',
  short_name: '气泡星星',
  start_url: '/bubble-star-game/',
  scope: '/bubble-star-game/',
  display: 'standalone',
  theme_color: '#eef3ff',
  background_color: '#eef3ff',
  icons: [
    {
      src: 'pwa-192x192.png',
      sizes: '192x192',
      type: 'image/png',
      purpose: 'any',
    },
    {
      src: 'pwa-512x512.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'any',
    },
    {
      src: 'maskable-icon-512x512.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'maskable',
    },
  ],
}

const validHead = [
  '<link rel="manifest" href="/bubble-star-game/manifest.webmanifest">',
  '<link rel="icon" href="/bubble-star-game/favicon.ico" sizes="48x48">',
  '<link rel="icon" href="/bubble-star-game/pwa-icon.svg" type="image/svg+xml">',
  '<link rel="apple-touch-icon" href="/bubble-star-game/apple-touch-icon-180x180.png">',
].join('')

const validPwaFiles = [
  'favicon.ico',
  'pwa-icon.svg',
  'pwa-64x64.png',
  'pwa-192x192.png',
  'pwa-512x512.png',
  'maskable-icon-512x512.png',
  'apple-touch-icon-180x180.png',
  'manifest.webmanifest',
  'sw.js',
]
```

When writing the default `manifest.webmanifest`, use `JSON.stringify(validManifest)`. Write a default `sw.js` fixture containing:

```js
self.__WB_MANIFEST = [
  "index.html",
  "assets/app.js",
  "assets/app.css",
  "favicon.ico",
  "pwa-icon.svg",
  "pwa-64x64.png",
  "apple-touch-icon-180x180.png",
  "pwa-192x192.png",
  "pwa-512x512.png",
  "maskable-icon-512x512.png"
]
```

Prefix the existing valid HTML fixtures with `validHead`. Keep each security test’s intentionally unsafe reference unchanged.

- [ ] **Step 2: Add failing PWA artifact tests**

Add explicit rejection cases:

```js
test('rejects a missing service worker', async () => {
  await withWebBuild({
    html: validHead + [
      '<script src="/bubble-star-game/assets/app.js"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
    ].join(''),
    files: ['assets/app.js', 'assets/app.css'],
    omitPwaFiles: ['sw.js'],
  }, async root => {
    await assert.rejects(verifyWebBuild(root), /missing PWA file: sw\.js/)
  })
})

test('rejects a manifest outside the deployment prefix', async () => {
  await withWebBuild({
    html: validHead.replace(
      '/bubble-star-game/manifest.webmanifest',
      '/manifest.webmanifest',
    ) + [
      '<script src="/bubble-star-game/assets/app.js"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
    ].join(''),
    files: ['assets/app.js', 'assets/app.css'],
  }, async root => {
    await assert.rejects(verifyWebBuild(root), /manifest link must use/)
  })
})

test('rejects manifest identity that escapes the application scope', async () => {
  await withWebBuild({
    html: validHead + [
      '<script src="/bubble-star-game/assets/app.js"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
    ].join(''),
    files: ['assets/app.js', 'assets/app.css'],
    manifest: { ...validManifest, start_url: '/' },
  }, async root => {
    await assert.rejects(verifyWebBuild(root), /invalid manifest start_url/)
  })
})

test('rejects combined any and maskable icon purpose', async () => {
  await withWebBuild({
    html: validHead + [
      '<script src="/bubble-star-game/assets/app.js"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
    ].join(''),
    files: ['assets/app.js', 'assets/app.css'],
    manifest: {
      ...validManifest,
      icons: validManifest.icons.map((icon, index) => (
        index === 2 ? { ...icon, purpose: 'any maskable' } : icon
      )),
    },
  }, async root => {
    await assert.rejects(verifyWebBuild(root), /invalid manifest icon purpose/)
  })
})

test('rejects a service worker missing a built asset from its precache', async () => {
  await withWebBuild({
    html: validHead + [
      '<script src="/bubble-star-game/assets/app.js"></script>',
      '<link rel="stylesheet" href="/bubble-star-game/assets/app.css">',
    ].join(''),
    files: ['assets/app.js', 'assets/app.css'],
    serviceWorker: 'self.__WB_MANIFEST = ["index.html"]',
  }, async root => {
    await assert.rejects(verifyWebBuild(root), /service worker does not precache/)
  })
})
```

Extend `withWebBuild` with the exact optional fields used above: `manifest`, `serviceWorker`, and `omitPwaFiles`.

- [ ] **Step 3: Run release tests and confirm the new cases fail**

Run:

```bash
npm run test:release
```

Expected: existing path-safety cases still pass; new PWA requirements FAIL because the verifier does not inspect them yet.

- [ ] **Step 4: Implement strict PWA build verification**

In `scripts/verify-web-build.mjs`:

1. Add `readJson` logic using the existing `readFile`.
2. Add a reusable regular-file assertion:

```js
async function assertRegularFile(root, relative, message = `missing PWA file: ${relative}`) {
  const candidate = resolve(root, relative)
  let metadata
  try {
    metadata = await lstat(candidate)
  } catch {
    throw new Error(message)
  }
  if (!metadata.isFile()) throw new Error(message)
  return candidate
}
```

3. Require HTML links with these exact deployment URLs:

```js
const requiredHtmlLinks = [
  ['manifest', '/bubble-star-game/manifest.webmanifest'],
  ['apple-touch-icon', '/bubble-star-game/apple-touch-icon-180x180.png'],
]
```

Also require `/bubble-star-game/favicon.ico` and `/bubble-star-game/pwa-icon.svg` among icon links.

4. Read and validate `manifest.webmanifest`:

```js
const expectedManifest = {
  id: '/bubble-star-game/',
  name: '气泡星星',
  short_name: '气泡星星',
  start_url: '/bubble-star-game/',
  scope: '/bubble-star-game/',
  display: 'standalone',
  theme_color: '#eef3ff',
  background_color: '#eef3ff',
}
```

Reject a missing key, a different value, any `orientation` field, a non-array `icons`, any icon with a path outside the deployment prefix after URL resolution, or any purpose other than exactly `any` or exactly `maskable`. For icon URLs, reuse `ENCODED_SEPARATOR_OR_NUL`, `assertSafePathSyntax` and `decodeSafely` so raw or decoded traversal, backslashes, NUL bytes and encoded separators fail before filesystem resolution. Require one 192×192 ordinary icon, one 512×512 ordinary icon and one 512×512 maskable icon.

5. Resolve each manifest icon relative to `https://bubble-star-game.invalid/bubble-star-game/`, strip the deployment prefix, and call `assertRegularFile`.
6. Require `sw.js` as a regular root-level file.
7. Read `sw.js` and require it to contain `index.html`, every built JavaScript/CSS relative path found in HTML, every manifest icon filename, and the linked `favicon.ico`, `pwa-icon.svg`, `pwa-64x64.png` and `apple-touch-icon-180x180.png`.
8. Keep the existing return value as the count of executable/style asset references.

- [ ] **Step 5: Run release tests and real-build validation**

Run:

```bash
npm run test:release
npm run build
npm run verify:web-build
```

Expected:

- all release tests PASS;
- the real Vite build PASSes strict PWA validation;
- CLI output remains `verified N deployed asset references`.

- [ ] **Step 6: Commit publish-time PWA validation**

```bash
git add scripts/verify-web-build.mjs scripts/verify-web-build.test.mjs
git commit -m "test: verify deployable PWA artifacts"
```

---

### Task 6: 完整回归与离线浏览器验收

**Files:**

- Verify only; no source changes expected.

**Interfaces:**

- Validates the complete output of Tasks 1–5.

- [ ] **Step 1: Run all automated checks from a clean build**

Run:

```bash
npm test
npm run test:release
npm run build
npm run verify:web-build
git diff --check
```

Expected: every command exits 0.

- [ ] **Step 2: Inspect the generated manifest**

Run:

```bash
Get-Content -LiteralPath dist\manifest.webmanifest -Raw
```

Expected: exact app name, description, colors, `/bubble-star-game/` identity/scope/start URL, three required manifest icons, and no `orientation`.

- [ ] **Step 3: Start production preview**

Run:

```bash
npx vite preview --host 127.0.0.1 --port 4173
```

Open:

```text
http://127.0.0.1:4173/bubble-star-game/
```

Expected: the game loads normally and browser Application tooling shows an active manifest and Service Worker whose scope ends in `/bubble-star-game/`.

- [ ] **Step 4: Verify a real offline reload**

In browser developer tools:

1. wait until the Service Worker reports activated;
2. enable Network → Offline;
3. hard reload `/bubble-star-game/`;
4. close and reopen the same URL while still offline;
5. start or continue a game, drop stars, merge stars, score, open settings and restart after game over.

Expected: all actions work without a network request succeeding; no browser offline error page appears.

- [ ] **Step 5: Verify install metadata**

Use browser Application → Manifest and the browser installation surface.

Expected:

- installed name is “气泡星星”;
- normal and maskable previews are square;
- the bubble is a circle rather than a flattened ellipse;
- the five-point star remains inside maskable safe bounds;
- installed window uses standalone display.

- [ ] **Step 6: Verify update timing with a second production build**

After the browser is controlled by the first build, stop preview. Use `apply_patch` to insert this temporary marker immediately before `<div id="root"></div>` in `index.html`:

```html
<meta name="pwa-test-build" content="v2">
```

Run `npm run build`, restart the same preview URL, and keep the already-open controlled page available so it can detect the new worker. In browser DevTools, use this exact expression to distinguish the second build after updating:

```js
document.querySelector('meta[name="pwa-test-build"]')?.getAttribute('content')
```

It must return `"v2"` only after the accepted update reloads.

Validate:

1. a returning player already in a game receives no modal;
2. after game over, “发现新版本” appears;
3. “稍后” returns to the game-over dialog and does not prompt again during that page run;
4. reopening the page presents the still-waiting update again at a safe state;
5. “立即更新” activates the waiting worker, reloads once and shows the second build.

Expected: there is no mid-game refresh, reload loop, blank page or lost local score/settings data.

Before continuing, use `apply_patch` to remove the temporary `<meta name="pwa-test-build" content="v2">` line, run `npm run build` once more, and confirm `git diff -- index.html` is empty.

- [ ] **Step 7: Run mobile regression**

On iOS Safari and Android Chrome, validate:

- dragging and releasing still place the bubble;
- the full-bleed background and safe-area behavior remain unchanged;
- the pipe preview remains correctly occluded and sized;
- settings continues to cover HUD, pipe, preview and controls;
- update dialog never competes with settings or the landscape gate;
- installed/offline launch still uses the same local highest score and settings.

- [ ] **Step 8: Confirm the branch contains only intended changes**

Run:

```bash
git status --short
git log --oneline -5
```

Expected: no temporary marker, generated `dist`, browser profile or unrelated user-owned file is staged; the five implementation commits are present.
