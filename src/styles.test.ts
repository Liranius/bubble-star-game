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

const rule = (selector: string, source = styles): string => findBlock(
  source,
  new RegExp(`(?:^|\\n)\\s*${escapeRegExp(selector)}\\s*\\{`),
)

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

  it('paints the viewport canvas from one root backdrop', () => {
    mountStyles('<div id="root"></div>')
    const rootStyle = getComputedStyle(document.documentElement)
    const bodyStyle = getComputedStyle(document.body)
    const reactRoot = document.querySelector<HTMLElement>('#root')

    expect(rootStyle.getPropertyValue('--page-background')).toContain('radial-gradient')
    expect(rootStyle.background).toBe('var(--page-background)')
    expect(bodyStyle.backgroundColor).toBe('rgba(0, 0, 0, 0)')
    expect(reactRoot).not.toBeNull()
    expect(getComputedStyle(reactRoot!).backgroundColor).toBe('rgba(0, 0, 0, 0)')
  })

  it('overrides the body and playing shell with the dynamic visible viewport', () => {
    const body = compact(rule('body'))
    const dynamicBody = compact(optionalRule(
      'body',
      findBlock(styles, /@supports\s*\(\s*min-height\s*:\s*100dvh\s*\)/),
    ))
    const dynamicPlaying = compact(rule(
      '.page-shell--playing',
      findBlock(styles, /@supports\s*\(\s*height\s*:\s*100dvh\s*\)/),
    ))

    expect(body).toContain('min-height: 100vh')
    expect(dynamicBody).toContain('min-height: 100dvh')
    expect(dynamicPlaying).toContain('height: 100dvh')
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
    expect(playingStyle.getPropertyValue('--pipe-visible-stem').trim()).toBe('16px')
    expect(playingStyle.getPropertyValue('--pipe-mouth-top').trim())
      .toBe('var(--pipe-visible-stem)')
    expect(getComputedStyle(pipe!).inset).toBe('0 auto auto 50%')
    expect(getComputedStyle(stem!).top).toBe('0px')
    expect(getComputedStyle(mouth!).top).toBe('var(--pipe-mouth-top)')
    expect(getComputedStyle(mouth!).width).toBe('124px')
  })

  it('extends the pipe outlet below a supported top safe area', () => {
    const safeAreaSupport = findBlock(
      styles,
      /@supports\s*\(\s*top\s*:\s*max\(\s*0px\s*,\s*env\(\s*safe-area-inset-top\s*,\s*0px\s*\)\s*\)\s*\)/,
    )
    const enhancedPlaying = compact(rule('.page-shell--playing', safeAreaSupport))

    expect(enhancedPlaying).toContain('--safe-top: env(safe-area-inset-top, 0px)')
    expect(enhancedPlaying)
      .toContain('--pipe-mouth-top: calc(var(--safe-top) + var(--pipe-visible-stem))')
    expect(enhancedPlaying).toContain('--pipe-mouth-bottom: calc(var(--pipe-mouth-top) + 19px)')
    expect(enhancedPlaying).toContain('--hud-height: calc(var(--pipe-mouth-bottom) + 58px)')
  })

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

  it('keeps the compact settings action inside a zero-safe-area viewport', () => {
    mountStyles(`
      <main class="page-shell page-shell--playing">
        <div class="game-hud">
          <span class="pipe-preview__mouth"></span>
          <button class="hud-settings-button" type="button">
            <svg aria-hidden="true"></svg>
          </button>
        </div>
      </main>
    `)
    const playing = document.querySelector<HTMLElement>('.page-shell--playing')
    const mouth = document.querySelector<HTMLElement>('.pipe-preview__mouth')
    const button = document.querySelector<HTMLElement>('.hud-settings-button')
    const icon = document.querySelector<SVGElement>('.hud-settings-button svg')

    expect(playing).not.toBeNull()
    expect(mouth).not.toBeNull()
    expect(button).not.toBeNull()
    expect(icon).not.toBeNull()

    const playingStyle = getComputedStyle(playing!)
    const mouthStyle = getComputedStyle(mouth!)
    const buttonStyle = getComputedStyle(button!)
    const iconStyle = getComputedStyle(icon!)
    const stemHeight = Number.parseFloat(
      playingStyle.getPropertyValue('--pipe-visible-stem'),
    )
    const buttonTopAtZeroSafeArea = stemHeight
      + Number.parseFloat(mouthStyle.height)
      - Number.parseFloat(buttonStyle.height)

    expect(buttonTopAtZeroSafeArea).toBeGreaterThanOrEqual(0)
    expect(buttonStyle.top).toBe('calc(var(--pipe-mouth-bottom) - 35px)')
    expect(buttonStyle.width).toBe('35px')
    expect(buttonStyle.height).toBe('35px')
    expect(buttonStyle.borderRadius).toBe('14px')
    expect(buttonStyle.boxShadow).toBe('0 4px 0 #d99c3f')
    expect(iconStyle.width).toBe('20px')
    expect(iconStyle.height).toBe('20px')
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
    expect(canvas).toContain('aspect-ratio: 420 / 640')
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
