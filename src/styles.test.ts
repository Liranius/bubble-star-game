import { afterEach, describe, expect, it } from 'vitest'
import styles from './styles.css?raw'

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const findBlock = (source: string, header: RegExp): string => {
  const match = header.exec(source)
  if (!match) throw new Error(`Missing CSS block matching ${header}`)

  const openingBrace = source.indexOf('{', match.index)
  let depth = 0

  for (let index = openingBrace; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1
    if (source[index] === '}') depth -= 1
    if (depth === 0) return source.slice(openingBrace + 1, index)
  }

  throw new Error(`Unclosed CSS block matching ${header}`)
}

const rule = (selector: string, source = styles): string =>
  findBlock(source, new RegExp(`(?:^|\\n)\\s*${escapeRegExp(selector)}\\s*\\{`))

const optionalRule = (selector: string, source = styles): string => {
  try {
    return rule(selector, source)
  } catch {
    return ''
  }
}

const compact = (value: string): string => value.replace(/\s+/g, ' ').trim()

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

describe('playing layout styles', () => {
  it('keeps the HUD grid item out of the canvas hit-testing stack', () => {
    mountStyles('<div class="hud-region"></div>')
    const hudRegion = document.querySelector<HTMLElement>('.hud-region')

    expect(hudRegion).not.toBeNull()
    expect(getComputedStyle(hudRegion!).zIndex).toBe('auto')
  })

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

  it('paints the full viewport from the page shell backdrop', () => {
    mountStyles('<main class="page-shell"></main>')
    const pageShell = compact(rule('.page-shell'))
    const bodyStyle = getComputedStyle(document.body)

    expect(pageShell).toContain('min-height: 100vh')
    expect(pageShell).toContain('background: var(--bubble-star-page-background)')
    expect(bodyStyle.backgroundColor).toBe('rgba(0, 0, 0, 0)')
  })

  it('uses shared variables for every parity-critical Web surface', () => {
    expect(rule('.intro-screen')).toContain('var(--bubble-star-home-radius)')
    expect(rule('.pipe-preview')).toContain('var(--bubble-star-pipe-width)')
    expect(rule('.pipe-preview__stem')).toContain('var(--bubble-star-pipe-stem-background)')
    expect(rule('.hud-settings-button__face')).toContain('var(--bubble-star-settings-background)')
    expect(rule('.game-card')).toContain('var(--bubble-star-game-radius)')
    expect(rule('.settings-overlay')).toContain('var(--bubble-star-modal-overlay)')
    expect(rule('.settings-dialog')).toContain('var(--bubble-star-dialog-max-width)')
    expect(rule('.game-over-overlay')).toContain('var(--bubble-star-game-over-overlay)')
    expect(styles).not.toContain('.settings-switch')
    expect(styles).not.toMatch(/#(?:7161d9|ffd166|eef3ff)\b/i)
  })

  it('overrides the body and playing shell with the dynamic visible viewport', () => {
    const body = compact(rule('body'))
    const dynamicBody = compact(
      optionalRule('body', findBlock(styles, /@supports\s*\(\s*min-height\s*:\s*100dvh\s*\)/)),
    )
    const dynamicPlaying = compact(
      rule('.page-shell--playing', findBlock(styles, /@supports\s*\(\s*height\s*:\s*100dvh\s*\)/)),
    )

    expect(body).toContain('min-height: 100vh')
    expect(dynamicBody).toContain('min-height: 100dvh')
    expect(dynamicPlaying).toContain('height: 100dvh')
    expect(dynamicPlaying).toContain('min-height: 100dvh')
  })

  it('sources shared shell, pipe, max-width, and control geometry from the contract', () => {
    const documentShell = compact(rule('html,\nbody,\n#root'))
    const pageShell = compact(rule('.page-shell'))
    const playing = compact(rule('.page-shell--playing'))
    const appShell = compact(rule('.page-shell--playing .app-shell'))
    const score = compact(rule('.hud-score'))
    const stem = compact(rule('.pipe-preview__stem'))
    const settingsButton = compact(rule('.settings-button'))
    const dialogHeader = compact(rule('.settings-dialog header'))
    const dialogClose = compact(rule('.settings-dialog header button'))
    const dialogCloseFace = compact(rule('.settings-dialog__close-face'))

    expect(documentShell).not.toContain('320px')
    expect(pageShell).toContain('min-width: var(--bubble-star-min-page-width)')
    expect(playing).toContain('--pipe-visible-stem: var(--bubble-star-pipe-visible-stem)')
    expect(playing).toContain('--hud-height: calc(var(--safe-top) + var(--bubble-star-hud-height))')
    expect(appShell).toContain('width: min(100%, var(--bubble-star-app-max-width))')
    expect(score).toContain('width: calc(50% - var(--bubble-star-pipe-half-width))')
    expect(stem).toContain('left: var(--bubble-star-pipe-stem-inset)')
    expect(stem).toContain(
      'height: calc(var(--pipe-mouth-top) + var(--bubble-star-pipe-stem-extension))',
    )
    expect(settingsButton).toContain('min-height: var(--bubble-star-settings-button-height)')
    expect(dialogHeader).toContain('var(--bubble-star-dialog-header-control-size)')
    expect(dialogClose).toContain('width: var(--bubble-star-min-hit-size)')
    expect(dialogClose).toContain('height: var(--bubble-star-min-hit-size)')
    expect(dialogCloseFace).toContain('width: var(--bubble-star-dialog-header-control-size)')
    expect(dialogCloseFace).toContain('height: var(--bubble-star-dialog-header-control-size)')
  })

  it('documents the media-query threshold that CSS cannot read from a custom property', () => {
    expect(styles).toContain(
      'Media queries cannot use CSS custom properties; keep 760px aligned with --bubble-star-app-max-width.',
    )
    expect(styles).toContain('@media (max-width: 760px)')
  })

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
    expect(playingStyle.getPropertyValue('--pipe-visible-stem').trim()).toBe(
      'var(--bubble-star-pipe-visible-stem)',
    )
    expect(playingStyle.getPropertyValue('--pipe-mouth-top').trim()).toBe(
      'var(--pipe-visible-stem)',
    )
    expect(getComputedStyle(pipe!).inset).toBe('0 auto auto 50%')
    expect(getComputedStyle(stem!).top).toBe('0px')
    expect(getComputedStyle(mouth!).top).toBe('var(--pipe-mouth-top)')
    expect(getComputedStyle(mouth!).width).toBe('var(--bubble-star-pipe-width)')
  })

  it('extends the pipe outlet below a supported top safe area', () => {
    const safeAreaSupport = findBlock(
      styles,
      /@supports\s*\(\s*top\s*:\s*max\(\s*0px\s*,\s*env\(\s*safe-area-inset-top\s*,\s*0px\s*\)\s*\)\s*\)/,
    )
    const enhancedPlaying = compact(rule('.page-shell--playing', safeAreaSupport))

    expect(enhancedPlaying).toContain('--safe-top: env(safe-area-inset-top, 0px)')
    expect(enhancedPlaying).toContain(
      '--pipe-mouth-top: calc(var(--safe-top) + var(--pipe-visible-stem))',
    )
    expect(enhancedPlaying).toContain(
      '--pipe-mouth-bottom: calc(var(--pipe-mouth-top) + var(--bubble-star-pipe-mouth-height))',
    )
    expect(enhancedPlaying).toContain(
      '--hud-height: calc(var(--safe-top) + var(--bubble-star-hud-height))',
    )
  })

  it('occludes true-size bubbles behind one stable pipe', () => {
    const pipe = compact(rule('.pipe-preview'))
    const score = compact(rule('.hud-score'))
    const stem = compact(rule('.pipe-preview__stem'))
    const mouth = compact(rule('.pipe-preview__mouth'))
    const ball = compact(rule('.pipe-preview__ball'))

    expect(pipe).toContain('width: var(--bubble-star-pipe-width)')
    expect(score).toContain('width: calc(50% - var(--bubble-star-pipe-half-width))')
    expect(ball).toContain('z-index: 3')
    expect(stem).toContain('z-index: 4')
    expect(stem).toContain('left: var(--bubble-star-pipe-stem-inset)')
    expect(stem).toContain('width: var(--bubble-star-pipe-stem-width)')
    expect(mouth).toContain('z-index: 5')
    expect(mouth).toContain('width: var(--bubble-star-pipe-width)')
  })

  it('suppresses native HUD tap highlights without removing focus visibility', () => {
    const tappableHud = compact(rule('.pipe-preview__swap,\n.hud-settings-button'))
    const focus = compact(rule('button:focus-visible'))

    expect(tappableHud).toContain('-webkit-tap-highlight-color: transparent')
    expect(focus).toContain('outline:')
  })

  it('keeps the numeric score stationary while retaining keyboard focus', () => {
    const score = compact(rule('.hud-score'))
    const scoreInteraction = compact(rule('.hud-score:hover,\n.hud-score:active'))
    const focus = compact(rule('button:focus-visible'))

    expect(score).toContain('transition: none')
    expect(scoreInteraction).toContain('filter: none')
    expect(scoreInteraction).toContain('transform: none')
    expect(focus).toContain('outline:')
  })

  it('keeps the compact settings action inside a zero-safe-area viewport', () => {
    mountStyles(`
      <main class="page-shell page-shell--playing">
        <div class="game-hud">
          <span class="pipe-preview__mouth"></span>
          <button class="hud-settings-button" type="button">
            <span class="hud-settings-button__face"><svg aria-hidden="true"></svg></span>
          </button>
        </div>
      </main>
    `)
    const playing = document.querySelector<HTMLElement>('.page-shell--playing')
    const mouth = document.querySelector<HTMLElement>('.pipe-preview__mouth')
    const button = document.querySelector<HTMLElement>('.hud-settings-button')
    const face = document.querySelector<HTMLElement>('.hud-settings-button__face')
    const icon = document.querySelector<SVGElement>('.hud-settings-button svg')

    expect(playing).not.toBeNull()
    expect(mouth).not.toBeNull()
    expect(button).not.toBeNull()
    expect(face).not.toBeNull()
    expect(icon).not.toBeNull()

    const playingStyle = getComputedStyle(playing!)
    const buttonRule = compact(rule('.hud-settings-button'))
    const buttonStyle = getComputedStyle(button!)
    const iconStyle = getComputedStyle(icon!)
    const faceStyle = getComputedStyle(face!)

    expect(playingStyle.getPropertyValue('--pipe-visible-stem').trim()).toBe(
      'var(--bubble-star-pipe-visible-stem)',
    )
    expect(buttonRule).toContain('top: 0')
    expect(rule('.game-utility-bar')).toContain('bottom: max(16px, env(safe-area-inset-bottom))')
    expect(rule('.game-slot')).toContain(
      'margin-bottom: calc(var(--bubble-star-min-hit-size) + 8px)',
    )
    expect(buttonStyle.width).toBe('var(--bubble-star-min-hit-size)')
    expect(buttonStyle.height).toBe('var(--bubble-star-min-hit-size)')
    expect(faceStyle.width).toBe('var(--bubble-star-hud-settings-size)')
    expect(faceStyle.height).toBe('var(--bubble-star-hud-settings-size)')
    expect(faceStyle.borderRadius).toBe('var(--bubble-star-hud-settings-radius)')
    expect(faceStyle.boxShadow).toBe('var(--bubble-star-hud-settings-shadow)')
    expect(iconStyle.width).toBe('var(--bubble-star-icon-size)')
    expect(iconStyle.height).toBe('var(--bubble-star-icon-size)')
  })

  it('keeps the settings close hit target at 44px around its unchanged 40px face', () => {
    mountStyles(`
      <section class="game-over-dialog settings-dialog">
        <header>
          <svg aria-hidden="true"></svg><h2>设置</h2>
          <button type="button" aria-label="关闭设置">
            <span class="settings-dialog__close-face">×</span>
          </button>
        </header>
      </section>
    `)
    const close = document.querySelector<HTMLElement>('.settings-dialog header button')
    const face = document.querySelector<HTMLElement>('.settings-dialog__close-face')

    expect(close).not.toBeNull()
    expect(face).not.toBeNull()
    expect(getComputedStyle(close!).width).toBe('var(--bubble-star-min-hit-size)')
    expect(getComputedStyle(close!).height).toBe('var(--bubble-star-min-hit-size)')
    expect(getComputedStyle(face!).width).toBe('var(--bubble-star-dialog-header-control-size)')
    expect(getComputedStyle(face!).height).toBe('var(--bubble-star-dialog-header-control-size)')
  })

  it('binds the remaining-height grid to the size container and canvas ratio', () => {
    const appShell = compact(rule('.page-shell--playing .app-shell'))
    const gameSlot = compact(rule('.game-slot'))
    const canvas = compact(rule('.game-canvas,\n.game-canvas canvas'))

    expect(appShell).toContain('grid-template-columns: minmax(0, 1fr)')
    expect(appShell).toContain('grid-template-rows: var(--hud-height) minmax(0, 1fr)')
    expect(appShell).toContain('height: 100%')
    expect(appShell).not.toContain('minmax(180px, 220px)')
    expect(appShell).not.toContain('gap: 22px')
    expect(gameSlot).toContain('container-type: size')
    expect(canvas).toContain('aspect-ratio: var(--bubble-star-game-aspect-ratio)')
  })

  it('binds mobile safe padding without restoring the obsolete fixed HUD row', () => {
    const mobile = findBlock(styles, /@media\s*\(\s*max-width\s*:\s*760px\s*\)/)
    const playing = compact(rule('.page-shell--playing', mobile))
    const appShell = compact(rule('.page-shell--playing .app-shell', mobile))

    expect(playing).toContain('padding-top: 0')
    expect(playing).toContain('padding-bottom: max(8px, env(safe-area-inset-bottom))')
    expect(appShell).toContain('width: 100%')
    expect(appShell).not.toContain('grid-template-rows: 56px')
    expect(appShell).not.toContain('gap: 8px')
  })
})
